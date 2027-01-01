"""au_sales.py (1 Jan 2027): marking which sales in the ledger were made on eBay Australia. The lookup service is a
stand-in here and every row is synthetic: nothing came from a marketplace."""
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import au_sales          # noqa: E402
import market_intel as mi  # noqa: E402

D = dt.date(2027, 1, 1)


def sale(i, price=10.0, day="2026-12-20", **more):
    return {"url": f"https://www.ebay.com/itm/{100000000000 + i}", "price": price, "sold": day, "offer": False, "grade": "Raw", **more}


class Fake:
    """CompsAPI stand-in: /usage says what is left; /sold with site=AU answers with the item numbers given per search."""
    def __init__(self, left=4000, au=None, fail=()):
        self.left, self.au, self.fail, self.calls = left, au or {}, set(fail), []

    def __call__(self, path, key, **params):
        if path == "usage":
            return {"monthly_quota": 5000, "monthly_used": 5000 - self.left}
        self.calls.append((path, params))
        self.left -= 1
        if params["q"] in self.fail:
            return {"ok": False, "error": "HTTP 500"}
        return {"ok": True, "items": [{"item_id": str(i), "title": "anything at all", "price": 1.0} for i in self.au.get(params["q"], [])]}


class AuTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        cards = [[str(i), "S1", f"OP01-00{i}", f"Card {i}", "L", "card", 10.0, 9.0, []] for i in (1, 2, 3)]
        self.put("market_catalog.json", {"meta": {"fx": 1.5}, "cards": cards})
        self.put("jp_catalog.json", {"cards": []})
        led = mi.Ledger(self.d, today=D).load_all()
        led.add("t:1", [sale(i, us=0) for i in range(1, 9)])                 # 8 sales
        led.add("t:2", [sale(i) for i in range(20, 26)])                     # 6 sales
        led.add("t:3", [sale(i) for i in range(40, 43)])                     # 3 sales: under MIN_SALES, not worth a lookup
        led.add("t:1|PSA 10", [sale(90, price=300.0, grade="PSA 10")], grade="PSA 10")
        led.save()
        self.put("ebay_comps.json", {"items": {"t:1": {"q": "q one"}, "t:2": {"q": "q two"}, "t:3": {"q": "q three"}}})

    def put(self, name, obj):
        with open(os.path.join(self.d, name), "w") as f:
            json.dump(obj, f)

    def state(self):
        with open(os.path.join(self.d, "au_lookups.json")) as f:
            return json.load(f)

    def rows(self, key):
        return {r["id"][-2:]: r for r in mi.Ledger(self.d, today=D).load_all().rows(key)}

    def run_it(self, fake, **kw):
        return au_sales.run("k", here=self.d, call=fake, pause=0, today=D, log=lambda *a: None, **kw)

    def test_only_sales_already_held_are_marked_and_none_is_added(self):
        before = {k: (r["price"], r["day"]) for k, r in self.rows("t:1").items()}
        fake = Fake(au={"q one": [100000000002, 100000000005, 100000000090, 555000000001], "q two": []})
        rep = self.run_it(fake)
        r = self.rows("t:1")
        self.assertEqual({k for k, x in r.items() if x["region"] == "AU"}, {"02", "05"})
        self.assertEqual({k for k, x in r.items() if x["region"] == "INT"}, {"01", "03", "04", "06", "07", "08"})
        self.assertEqual({k: (x["price"], x["day"]) for k, x in r.items()}, before)            # no price or day moved, no row added
        self.assertEqual(self.rows("t:1|PSA 10")["90"]["region"], "AU")                       # the same item under its grade
        self.assertEqual((rep["asked"], rep["found"], rep["tagged"], rep["not_held"]), (2, 4, 3, 1))
        self.assertTrue(all(x["region"] is None for x in self.rows("t:2").values()))          # none of its sales were Australian
        self.assertEqual([p["site"] for _path, p in fake.calls], ["AU", "AU"])
        self.assertEqual([p["q"] for _path, p in fake.calls], ["q one", "q two"])              # most sales first; t:3 has too few

    def test_a_card_is_not_asked_about_twice_in_a_month(self):
        fake = Fake(au={"q one": [100000000002]})
        self.run_it(fake)
        again = Fake(au={"q one": [100000000003]})
        rep = self.run_it(again)
        self.assertEqual((rep["asked"], again.calls), (0, []))
        state = self.state()
        self.assertEqual(state["cards"]["t:1"], {"at": "2027-01-01", "found": 1, "tagged": 1, "not_held": 0})

    def test_it_stops_at_the_number_asked_for(self):
        fake = Fake()
        self.assertEqual(self.run_it(fake, max_cards=1)["asked"], 1)
        self.assertEqual(len(fake.calls), 1)

    def test_it_does_not_start_when_the_month_is_nearly_spent(self):
        fake = Fake(left=au_sales.MIN_LEFT - 1)
        rep = self.run_it(fake)
        self.assertEqual((rep.get("skipped"), fake.calls), ("low quota", []))
        self.assertFalse(os.path.exists(os.path.join(self.d, "au_lookups.json")))

    def test_a_failed_lookup_marks_nothing_and_is_asked_again_next_time(self):
        rep = self.run_it(Fake(fail={"q one"}, au={"q two": [100000000021]}))
        self.assertEqual((rep["failed"], rep["tagged"]), (1, 1))
        state = self.state()
        self.assertNotIn("t:1", state["cards"])
        self.assertIn("t:2", state["cards"])

    def test_a_dry_run_asks_nothing_and_writes_nothing(self):
        fake = Fake()
        rep = self.run_it(fake, dry=True)
        self.assertEqual((rep["cards"], fake.calls), (2, []))
        self.assertFalse(os.path.exists(os.path.join(self.d, "au_lookups.json")))


if __name__ == "__main__":
    unittest.main()
