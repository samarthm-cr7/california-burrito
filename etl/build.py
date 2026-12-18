"""ETL: workbook -> validated model -> (1) columnar snapshot for the browser, (2) SQLite for the API.

    python etl/build.py data/data.xlsx
"""
from __future__ import annotations

import gzip
import json
import sqlite3
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
WEB_OUT = ROOT / "web" / "public" / "data"
DB_OUT = ROOT / "api" / "orders.db"

COLUMNS = ["BillNo", "Outlet_Name", "Order_Datetime", "Group", "Order_Type",
           "Item", "Price", "Quantity", "Settlement", "Brand"]
TYPE_ORDER = ["Dine-In", "Takeaway", "Delivery"]
PAY_ORDER = ["Cash/Card/Coupon", "ZomatoPay", "SwiggyPay", "Dineout"]
GROUP_ORDER = ["Burgers", "Combos", "Sides", "Drinks", "Wraps", "Desserts", "Extras"]


def fail(msg: str) -> None:
    raise SystemExit(f"ETL validation failed: {msg}")


def ordered(values: pd.Series, preferred: list[str]) -> list[str]:
    seen = set(values.unique())
    return [v for v in preferred if v in seen] + sorted(seen - set(preferred))


def load(path: Path) -> pd.DataFrame:
    df = pd.read_excel(path, engine="calamine")
    missing = set(COLUMNS) - set(df.columns)
    if missing:
        fail(f"missing columns {sorted(missing)}")
    if df[COLUMNS].isna().any().any():
        fail("null values present")
    df["Order_Datetime"] = pd.to_datetime(df["Order_Datetime"], dayfirst=True)
    if (df["Quantity"] <= 0).any() or (df["Price"] < 0).any():
        fail("non-positive quantity or negative price")
    return df.sort_values("BillNo", kind="stable").reset_index(drop=True)


def check_model(df: pd.DataFrame) -> None:
    """The compact format depends on these invariants, so enforce rather than assume them."""
    per_bill = df.groupby("BillNo")[["Outlet_Name", "Order_Datetime", "Order_Type", "Settlement"]].nunique()
    if (per_bill > 1).any().any():
        fail("a BillNo has conflicting outlet/time/type/settlement")
    per_item = df.groupby("Item")[["Price", "Group"]].nunique()
    if (per_item > 1).any().any():
        fail("an item has more than one price or category")
    bills = df["BillNo"].unique()
    if bills.max() - bills.min() + 1 != len(bills):
        fail("BillNo is not a contiguous sequence")


def build(source: Path) -> None:
    t0 = time.time()
    df = load(source)
    check_model(df)

    outlets = sorted(df["Outlet_Name"].unique())
    types = ordered(df["Order_Type"], TYPE_ORDER)
    pays = ordered(df["Settlement"], PAY_ORDER)
    groups = ordered(df["Group"], GROUP_ORDER)

    items = df.drop_duplicates("Item")[["Item", "Group", "Price"]].copy()
    items["g"] = items["Group"].map({g: i for i, g in enumerate(groups)})
    items = items.sort_values(["g", "Item"]).reset_index(drop=True)
    item_id = {n: i for i, n in enumerate(items["Item"])}

    df["item"] = df["Item"].map(item_id)
    df["rev"] = df["Price"] * df["Quantity"]

    orders = df.groupby("BillNo", sort=True).agg(
        ts=("Order_Datetime", "first"), outlet=("Outlet_Name", "first"),
        type=("Order_Type", "first"), pay=("Settlement", "first"),
        nlines=("item", "size"), units=("Quantity", "sum"), total=("rev", "sum"),
    ).reset_index()
    start = orders["ts"].min().normalize()
    orders["day"] = (orders["ts"].dt.normalize() - start).dt.days
    orders["sec"] = orders["ts"].dt.hour * 3600 + orders["ts"].dt.minute * 60 + orders["ts"].dt.second
    orders["outlet"] = orders["outlet"].map({v: i for i, v in enumerate(outlets)})
    orders["type"] = orders["type"].map({v: i for i, v in enumerate(types)})
    orders["pay"] = orders["pay"].map({v: i for i, v in enumerate(pays)})

    # ---- columnar snapshot (little-endian; widest columns first keeps typed arrays aligned) ----
    columns = [
        ("sec", orders["sec"], "<u4"), ("day", orders["day"], "<u2"),
        ("outlet", orders["outlet"], "u1"), ("type", orders["type"], "u1"),
        ("pay", orders["pay"], "u1"), ("nlines", orders["nlines"], "u1"),
        ("item", df["item"], "u1"), ("qty", df["Quantity"], "u1"),
    ]
    blob, layout = bytearray(), []
    for name, series, dtype in columns:
        info = np.iinfo(np.dtype(dtype))
        if series.max() > info.max or series.min() < 0:
            fail(f"column {name} does not fit {dtype}")
        arr = series.to_numpy().astype(dtype)
        layout.append({"name": name, "offset": len(blob), "length": len(arr), "bytes": arr.itemsize})
        blob += arr.tobytes()

    meta = {
        "start": start.strftime("%Y-%m-%d"),
        "days": int(orders["day"].max()) + 1,
        "billBase": int(orders["BillNo"].min()),
        "rows": len(df), "orders": len(orders),
        "brand": sorted(df["Brand"].unique())[0],
        "outlets": outlets, "types": types, "pays": pays, "groups": groups,
        "items": [{"name": r.Item, "g": int(r.g), "price": int(r.Price)} for r in items.itertuples()],
        "columns": layout,
        "quality": {
            "freeLines": int((df["Price"] == 0).sum()),
            "freeItems": sorted(df.loc[df["Price"] == 0, "Item"].unique()),
            "zeroOrders": int((orders["total"] == 0).sum()),
            "duplicateRows": int(df[COLUMNS].duplicated().sum()),
            "sourceBytes": source.stat().st_size,
            "snapshotBytes": len(blob),
        },
        "control": {"revenue": int(df["rev"].sum()), "units": int(df["Quantity"].sum())},
    }
    WEB_OUT.mkdir(parents=True, exist_ok=True)
    (WEB_OUT / "sales.bin").write_bytes(bytes(blob))  # read by the tests
    # pre-compressed, so the transfer is small on any static host; mtime=0 keeps builds reproducible
    (WEB_OUT / "sales.bin.gz").write_bytes(gzip.compress(bytes(blob), 9, mtime=0))
    (WEB_OUT / "meta.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")

    write_db(orders, df, items, outlets, types, pays, groups, start)

    print(f"rows={len(df):,} orders={len(orders):,} revenue={meta['control']['revenue']:,}")
    print(f"snapshot {len(blob)/1e6:.2f} MB · sqlite {DB_OUT.stat().st_size/1e6:.1f} MB · {time.time()-t0:.1f}s")


def write_db(orders, df, items, outlets, types, pays, groups, start) -> None:
    DB_OUT.unlink(missing_ok=True)
    con = sqlite3.connect(DB_OUT)
    con.executescript("""
        CREATE TABLE info(key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
        CREATE TABLE outlets(id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE order_types(id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE payments(id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE categories(id INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT, category INTEGER, price INTEGER);
        CREATE TABLE orders(bill INTEGER PRIMARY KEY, day INTEGER, sec INTEGER, hour INTEGER, dow INTEGER,
            outlet INTEGER, type INTEGER, pay INTEGER, units INTEGER, total INTEGER);
        CREATE TABLE lines(bill INTEGER, item INTEGER, qty INTEGER);
    """)
    con.execute("INSERT INTO info VALUES('start', ?)", (start.strftime("%Y-%m-%d"),))
    for table, names in [("outlets", outlets), ("order_types", types), ("payments", pays), ("categories", groups)]:
        con.executemany(f"INSERT INTO {table} VALUES(?,?)", list(enumerate(names)))
    con.executemany("INSERT INTO items VALUES(?,?,?,?)",
                    [(i, r.Item, int(r.g), int(r.Price)) for i, r in enumerate(items.itertuples())])
    hour = (orders["sec"] // 3600).to_numpy()
    dow = orders["ts"].dt.dayofweek.to_numpy()  # 0 = Monday
    cols = [orders[c].to_numpy().tolist() for c in ["BillNo", "day", "sec"]]
    cols += [hour.tolist(), dow.tolist()]
    cols += [orders[c].to_numpy().tolist() for c in ["outlet", "type", "pay", "units", "total"]]
    con.executemany("INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?)", zip(*cols))
    con.executemany("INSERT INTO lines VALUES(?,?,?)",
                    zip(*[df[c].to_numpy().tolist() for c in ["BillNo", "item", "Quantity"]]))
    con.executescript("""
        CREATE INDEX ix_orders_day ON orders(day, outlet);
        CREATE INDEX ix_orders_total ON orders(total);
        CREATE INDEX ix_lines_bill ON lines(bill, item, qty);
        ANALYZE;
    """)
    con.commit()
    con.execute("VACUUM")
    con.close()


if __name__ == "__main__":
    build(Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "data" / "data.xlsx"))
