"""Where a sale was made (1 Jan 2027): every sold row from the lookup service says whether it was on eBay's US site.
That is kept in the sales ledger (and nowhere the app reads), so Australian and overseas sales can be told apart later.
Synthetic rows only: nothing here came from a marketplace."""
import datetime as dt
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import ebay_comps as ec      # noqa: E402
import market_intel as mi    # noqa: E402
import market_value as mv    # noqa: E402
from tests import test_ebay_comps_version as ver  # noqa: E402

D = dt.date(2027, 1, 1)


def sale(i, price=10.0, **more):
    return {"url": f"https://www.ebay.com/itm/{100000000000 + i}", "price": price, "sold": "2026-12-20", "offer": False, "grade": "Raw", **more}


class RowTest(unittest.TestCase):
    def test_the_provider_flag_becomes_a_region(self):
        self.assertEqual(mv.norm_sale(sale(1, us=1))["region"], "US")
        self.assertEqual(mv.norm_sale(sale(1, us=0))["region"], "INT")
        self.assertIsNone(mv.norm_sale(sale(1))["region"])                          # not said: not guessed
        self.assertEqual(mv.norm_sale(sale(1, region="AU", us=0))["region"], "AU")    # a lookup of eBay Australia alone
        self.assertIsNone(mv.norm_sale(sale(1, region="Mars"))["region"])
        self.assertIsNone(mv.norm_sale(sale(1, us="yes"))["region"])                  # only a real yes / no counts

    def test_a_lookup_keeps_the_flag_for_the_ledger_and_out_of_the_apps_file(self):
        tg = ec.targets(ver.CAT, {})
        items = ver.rows(ver.VIVI)
        for i, it in enumerate(items):
            it["url"] = f"https://www.ebay.com/itm/{200000000000 + i}"
            if i % 3 != 2:
                it["us_sale"] = i % 3 == 0                                            # the third of every three doesn't say
        got = []
        ec.SALES_SINK = lambda key, grade, keep: got.extend(keep)
        try:
            entry = ec.version_entry(items, tg["t:672767"], key="t:672767")
        finally:
            ec.SALES_SINK = None
        self.assertTrue(got and all(x.get("us") in (0, 1, None) for x in got))
        self.assertTrue(any("us" in x for x in got))
        self.assertTrue(entry["sales"] and all("us" not in x for x in entry["sales"]))
        self.assertEqual(entry["count"], len(got))                                   # the figures themselves are untouched


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        with open(os.path.join(self.d, "market_catalog.json"), "w") as f:
            json.dump({"meta": {"fx": 1.5}, "cards": [["1", "S1", "OP01-001", "Luffy", "L", "card", 10.0, 9.0, []]]}, f)
        with open(os.path.join(self.d, "jp_catalog.json"), "w") as f:
            json.dump({"cards": []}, f)

    def led(self):
        return mi.Ledger(self.d, today=D).load_all()

    def test_a_new_sale_is_saved_with_its_region_and_one_without_is_saved_as_before(self):
        a = self.led()
        self.assertEqual(a.add("t:1", [sale(1, us=1), sale(2, us=0), sale(3)]), 3)
        s = a.card("t:1")["s"]
        self.assertEqual([len(s[str(100000000000 + i)]) for i in (1, 2, 3)], [7, 7, 6])
        self.assertEqual({r["id"][-1]: r["region"] for r in a.rows("t:1")}, {"1": "US", "2": "INT", "3": None})

    def test_an_old_row_gains_its_region_when_a_later_lookup_says(self):
        a = self.led()
        a.add("t:1", [sale(1), sale(2)])
        a.save()
        b = self.led()
        self.assertEqual(b.add("t:1", [sale(1, us=0), sale(2)]), 0)                   # no new sale...
        self.assertEqual(b.save(), 1)                                                 # ...but the file is saved again
        c = self.led()
        self.assertEqual({r["id"][-1]: r["region"] for r in c.rows("t:1")}, {"1": "INT", "2": None})
        self.assertEqual(c.add("t:1", [sale(1, us=0), sale(2)]), 0)
        self.assertEqual(c.save(), 0)                                                 # told the same again: nothing to save

    def test_australia_is_the_more_exact_answer_and_is_never_overwritten(self):
        a = self.led()
        a.add("t:1", [sale(1, us=0)])
        a.add("t:1", [sale(1, region="AU")])
        self.assertEqual(a.rows("t:1")[0]["region"], "AU")
        a.add("t:1", [sale(1, us=0)])                                                 # the ordinary lookup sees it again
        self.assertEqual(a.rows("t:1")[0]["region"], "AU")

    def test_price_day_and_grade_of_a_saved_sale_never_change(self):
        a = self.led()
        a.add("t:1", [sale(1, price=10.0)])
        before = list(a.card("t:1")["s"]["100000000001"])
        a.add("t:1", [sale(1, price=99.0, us=1)])
        after = a.card("t:1")["s"]["100000000001"]
        self.assertEqual(after[:6], before[:6])
        self.assertEqual(after[6], "US")

    def test_values_are_the_same_with_or_without_regions(self):
        rows = [sale(i, price=10.0 + i) for i in range(1, 7)]
        a = self.led()
        a.add("t:1", rows)
        plain = [(r["id"], r["price"], r["day"], r["offer"], r["grade"]) for r in a.rows("t:1")]
        shutil.rmtree(os.path.join(self.d, "market_ledger"), True)
        b = self.led()
        b.add("t:1", [dict(r, us=i % 2) for i, r in enumerate(rows)])
        self.assertEqual([(r["id"], r["price"], r["day"], r["offer"], r["grade"]) for r in b.rows("t:1")], plain)


if __name__ == "__main__":
    unittest.main()
