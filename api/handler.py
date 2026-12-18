"""Read-only HTTP API over the SQLite database (AWS Lambda behind API Gateway).

GET /api/health
GET /api/summary            headline totals in SQL, used to audit the browser engine
GET /api/tickets            paginated bills (?sort=recent|oldest|largest&page=1&q=<bill prefix>)
GET /api/tickets/{bill}     one bill with its line items

All endpoints accept the dashboard's filter string: from, to, o, g, i, y, p, d, h.
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from datetime import date, timedelta
from pathlib import Path

DB = Path(__file__).with_name("orders.db")
PAGE_SIZE = 25
ORDER_DIMS = {"o": "o.outlet", "y": "o.type", "p": "o.pay", "d": "o.dow", "h": "o.hour"}
SORTS = {
    "recent": "o.day DESC, o.sec DESC, o.bill DESC",
    "oldest": "o.day, o.sec, o.bill",
    "largest": "o.total DESC, o.bill",
}

_local = threading.local()


def connection() -> sqlite3.Connection:
    """One connection per thread: Lambda has one, the local threaded server has several."""
    con = getattr(_local, "con", None)
    if con is None:
        # immutable: the file ships with the code and never changes, so skip all locking
        con = _local.con = sqlite3.connect(f"file:{DB.as_posix()}?mode=ro&immutable=1", uri=True)
        con.row_factory = sqlite3.Row
    return con


class BadRequest(ValueError):
    pass


def ints(value: str) -> list[int]:
    try:
        out = [int(v) for v in value.split(".") if v != ""]
    except ValueError as exc:
        raise BadRequest(f"not a list of integers: {value[:40]!r}") from exc
    if len(out) > 100:
        raise BadRequest("too many values")
    return out


def where(params: dict) -> tuple[list[str], list, list[str], list]:
    """Split the filter string into order-level and line-level SQL, always parameterised."""
    order_sql, order_args, line_sql, line_args = [], [], [], []
    for key, op in (("from", ">="), ("to", "<=")):
        if params.get(key, "") != "":
            values = ints(params[key])
            if len(values) != 1 or not 0 <= values[0] <= 100_000:
                raise BadRequest(f"{key} must be a day index")
            order_sql.append(f"o.day {op} ?")
            order_args.append(values[0])
    for key, column in ORDER_DIMS.items():
        values = ints(params.get(key, ""))
        if values:
            order_sql.append(f"{column} IN ({','.join('?' * len(values))})")
            order_args += values
    groups = ints(params.get("g", ""))
    if groups:
        line_sql.append(f"it.category IN ({','.join('?' * len(groups))})")
        line_args += groups
    items = ints(params.get("i", ""))
    if items:
        line_sql.append(f"l.item IN ({','.join('?' * len(items))})")
        line_args += items
    return order_sql, order_args, line_sql, line_args


def clause(parts: list[str]) -> str:
    return ("WHERE " + " AND ".join(parts)) if parts else ""


def summary(params: dict) -> dict:
    o_sql, o_args, l_sql, l_args = where(params)
    row = connection().execute(
        f"""SELECT COALESCE(SUM(l.qty * it.price), 0) AS revenue, COUNT(DISTINCT o.bill) AS orders,
                   COALESCE(SUM(l.qty), 0) AS units, COUNT(*) AS lines
            FROM orders o
            JOIN lines l ON l.bill = o.bill
            JOIN items it ON it.id = l.item
            {clause(o_sql + l_sql)}""",
        o_args + l_args,
    ).fetchone()
    return dict(row)


def start_date() -> date:
    return date.fromisoformat(connection().execute("SELECT value FROM info WHERE key='start'").fetchone()[0])


TICKET_COLUMNS = """o.bill, o.day, o.sec, o.units, o.total,
    ou.name AS outlet, ty.name AS type, pm.name AS payment"""
TICKET_JOINS = """JOIN outlets ou ON ou.id = o.outlet
    JOIN order_types ty ON ty.id = o.type
    JOIN payments pm ON pm.id = o.pay"""


def ticket(row: sqlite3.Row, start: date) -> dict:
    out = dict(row)
    sec = out.pop("sec")
    out["date"] = (start + timedelta(days=out.pop("day"))).isoformat()
    out["time"] = f"{sec // 3600:02d}:{sec % 3600 // 60:02d}"
    return out


def tickets(params: dict) -> dict:
    o_sql, o_args, l_sql, l_args = where(params)
    if l_sql:
        o_sql.append(f"""EXISTS (SELECT 1 FROM lines l JOIN items it ON it.id = l.item
                         WHERE l.bill = o.bill AND {' AND '.join(l_sql)})""")
        o_args += l_args
    q = params.get("q", "").strip().lstrip("#")
    if q:
        if not q.isdigit() or len(q) > 9:
            raise BadRequest("search by bill number (digits only)")
        o_sql.append("CAST(o.bill AS TEXT) LIKE ?")
        o_args.append(q + "%")
    sort = params.get("sort", "recent")
    if sort not in SORTS:
        raise BadRequest(f"sort must be one of {sorted(SORTS)}")
    page = ints(params.get("page", "1") or "1")
    if len(page) != 1 or not 1 <= page[0] <= 100_000:
        raise BadRequest("page out of range")

    con = connection()
    total = con.execute(f"SELECT COUNT(*) FROM orders o {clause(o_sql)}", o_args).fetchone()[0]
    rows = con.execute(
        f"""SELECT {TICKET_COLUMNS} FROM orders o {TICKET_JOINS} {clause(o_sql)}
            ORDER BY {SORTS[sort]} LIMIT ? OFFSET ?""",
        o_args + [PAGE_SIZE, (page[0] - 1) * PAGE_SIZE],
    ).fetchall()
    start = start_date()
    return {"total": total, "page": page[0], "pageSize": PAGE_SIZE, "rows": [ticket(r, start) for r in rows]}


def ticket_detail(bill: int) -> dict | None:
    con = connection()
    head = con.execute(f"SELECT {TICKET_COLUMNS} FROM orders o {TICKET_JOINS} WHERE o.bill = ?", (bill,)).fetchone()
    if head is None:
        return None
    lines = con.execute(
        """SELECT it.name AS item, c.name AS category, it.price, l.qty
           FROM lines l JOIN items it ON it.id = l.item JOIN categories c ON c.id = it.category
           WHERE l.bill = ?""",
        (bill,),
    ).fetchall()
    return {**ticket(head, start_date()), "lines": [dict(r) for r in lines]}


def route(path: str, params: dict) -> tuple[int, dict]:
    parts = [p for p in path.split("/") if p]
    if parts[:1] == ["api"]:
        parts = parts[1:]
    if parts == ["health"]:
        n = connection().execute("SELECT COUNT(*) FROM lines").fetchone()[0]
        return 200, {"status": "ok", "lines": n}
    if parts == ["summary"]:
        return 200, summary(params)
    if parts == ["tickets"]:
        return 200, tickets(params)
    if len(parts) == 2 and parts[0] == "tickets" and parts[1].isdigit() and len(parts[1]) <= 9:
        found = ticket_detail(int(parts[1]))
        return (200, found) if found else (404, {"error": "no such bill"})
    return 404, {"error": "not found"}


def handler(event: dict, context: object = None) -> dict:
    t0 = time.perf_counter()
    try:
        status, body = route(event.get("rawPath", "/"), event.get("queryStringParameters") or {})
    except BadRequest as exc:
        status, body = 400, {"error": str(exc)}
    body["ms"] = round((time.perf_counter() - t0) * 1000, 1)
    return {
        "statusCode": status,
        "headers": {
            "content-type": "application/json",
            # data is immutable per deployment, so identical queries can safely be cached
            "cache-control": "public, max-age=300, s-maxage=86400" if status == 200 else "no-store",
        },
        "body": json.dumps(body, separators=(",", ":")),
    }
