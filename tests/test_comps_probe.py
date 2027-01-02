"""comps_probe.py: the hand-run CompsAPI source test. No network here: the service is faked."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import comps_probe as cp  # noqa: E402

HERE = os.path.join(os.path.dirname(__file__), "..")


def fake(counted=1, left=4000):
    seen = []

    def call(path, key, **params):
        seen.append((path, params))
        if path == "usage":
            return {"monthly_quota": 5000, "monthly_used": 5000 - left}
        if params.get("ids"):
            ids = params["ids"].split(",")
            return {"ok": True, "requests_counted": len(ids), "ids": [{"item_id": i, "status": "ok"} for i in ids],
                    "items": [{"item_id": i, "price": 42.0, "best_offer": True, "asking_price": 50.0, "url": f"https://www.ebay.com/itm/{i}"} for i in ids]}
        return {"ok": True, "count": 2, "requests_counted": counted,
                "items": [{"item_id": "1", "title": "x" * 200, "price": 10.0, "last_sold": "2026-12-20T01:02:03Z", "url": "https://www.ebay.com.au/itm/1", "best_offer": False},
                          {"item_id": "2", "title": "y", "price": 12.0, "last_sold": "2026-12-01T01:02:03Z", "url": "https://www.mercari.com/us/item/2", "best_offer": True}]}
    return call, seen


class ProbeTest(unittest.TestCase):
    def test_the_cards_and_offers_come_from_saved_lookups(self):
        cards = cp.pick_cards(HERE)
        self.assertEqual(len(cards), 8)
        self.assertEqual(len({c["key"] for c in cards}), 8)
        self.assertEqual(sum(1 for c in cards if c["key"].startswith("j:")), 3)
        self.assertTrue(all(c["q"] and c["saved_count"] >= 8 for c in cards))
        for i, _k, _d, _p in cp.pick_offers({c["key"] for c in cards}, HERE):
            self.assertTrue(i.isdigit())

    def test_a_run_asks_each_option_and_stays_under_the_cap(self):
        call, seen = fake()
        with tempfile.TemporaryDirectory() as tmp:
            for d in ("ebay_sold", "market_ledger"):
                os.symlink(os.path.abspath(os.path.join(HERE, d)), os.path.join(tmp, d))
            os.symlink(os.path.abspath(os.path.join(HERE, "market_catalog.json")), os.path.join(tmp, "market_catalog.json"))
            rep = cp.run("SECRETKEY123", here=tmp, call=call, pause=0, log=lambda *a: None)
            with open(os.path.join(tmp, cp.OUT), encoding="utf-8") as f:
                saved = json.load(f)
        tests = [c["test"] for c in rep["calls"]]
        for t in ("ebay", "au", "all", "tcg", "mercari", "year", "active"):
            self.assertIn(t, tests)
        self.assertLessEqual(rep["counted"], cp.MAX_REQUESTS)
        self.assertEqual(saved["counted"], rep["counted"])
        au = next(c for c in rep["calls"] if c["test"] == "au")
        self.assertEqual((au["params"]["site"], au["params"]["native_price"]), ("AU", 1))
        self.assertEqual(au["answer"]["hosts"], {"ebay.com.au": 1, "mercari.com": 1})
        self.assertEqual((au["answer"]["oldest"], au["answer"]["newest"], au["answer"]["offers"]), ("2026-12-01", "2026-12-20", 1))
        self.assertLessEqual(len(au["answer"]["sample"][0]["title"]), 90)
        self.assertEqual(next(p for p, q in seen if p == "active"), "active")
        self.assertNotIn("SECRETKEY123", json.dumps(saved))                                    # the key is never written down

    def test_it_stops_at_the_cap(self):
        call, seen = fake(counted=10)
        with tempfile.TemporaryDirectory() as tmp:
            for d in ("ebay_sold", "market_ledger"):
                os.symlink(os.path.abspath(os.path.join(HERE, d)), os.path.join(tmp, d))
            os.symlink(os.path.abspath(os.path.join(HERE, "market_catalog.json")), os.path.join(tmp, "market_catalog.json"))
            rep = cp.run("k", here=tmp, call=call, pause=0, log=lambda *a: None)
        self.assertTrue(rep["stopped_at_cap"])
        self.assertEqual(len(rep["calls"]), 5)                                      # five answers of ten reach the cap
        self.assertEqual(sum(1 for p, _q in seen if p != "usage"), 5)

    def test_it_does_not_start_on_a_low_quota(self):
        call, seen = fake(left=100)
        rep = cp.run("k", here=HERE, call=call, pause=0, log=lambda *a: None)
        self.assertEqual(rep["skipped"], "low quota")
        self.assertEqual([p for p, _q in seen], ["usage"])


if __name__ == "__main__":
    unittest.main()
