"""python -m unittest discover api   (needs the database: python etl/build.py)"""
import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from handler import DB, handler

META = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "meta.json"


def get(path, **params):
    res = handler({"rawPath": path, "queryStringParameters": params})
    return res["statusCode"], json.loads(res["body"])


@unittest.skipUnless(DB.exists() and META.exists(), "build the data first")
class ApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta = json.loads(META.read_text(encoding="utf-8"))

    def test_summary_matches_workbook_control_totals(self):
        _, body = get("/api/summary")
        self.assertEqual(body["revenue"], self.meta["control"]["revenue"])
        self.assertEqual(body["units"], self.meta["control"]["units"])
        self.assertEqual((body["orders"], body["lines"]), (self.meta["orders"], self.meta["rows"]))

    def test_filters_partition_the_total(self):
        parts = [get("/api/summary", g=str(i))[1]["revenue"] for i in range(len(self.meta["groups"]))]
        self.assertEqual(sum(parts), self.meta["control"]["revenue"])

    def test_ticket_lines_add_up_to_its_total(self):
        _, page = get("/api/tickets", sort="largest")
        top = page["rows"][0]
        _, one = get(f"/api/tickets/{top['bill']}")
        self.assertEqual(sum(l["price"] * l["qty"] for l in one["lines"]), top["total"])

    def test_hostile_input_is_rejected_not_executed(self):
        for params in ({"o": "1) OR 1=1--"}, {"q": "7'; DROP TABLE orders"}, {"sort": "total;--"}):
            status, _ = get("/api/tickets", **params)
            self.assertEqual(status, 400, params)

    def test_concurrent_requests_do_not_share_a_connection(self):
        def hit(page):
            status, body = get("/api/tickets", sort="largest", page=str(page % 5 + 1))
            return status, len(body["rows"]), get(f"/api/tickets/{body['rows'][0]['bill']}")[0]

        with ThreadPoolExecutor(8) as pool:
            self.assertEqual(set(pool.map(hit, range(48))), {(200, 25, 200)})

    def test_unknown_routes_and_bills(self):
        self.assertEqual(get("/api/nope")[0], 404)
        self.assertEqual(get("/api/tickets/1")[0], 404)


if __name__ == "__main__":
    unittest.main()
