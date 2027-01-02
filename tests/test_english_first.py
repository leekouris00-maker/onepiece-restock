"""English cards first in the eBay sold lookups (1 Jan 2027). No network."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_comps as ec  # noqa: E402

CAT = {"sets": [{"id": "1", "code": "OP01", "name": "Romance Dawn", "date": "2022-12-02", "kind": "booster"}],
       "cards": [["10", "1", "OP01-120", "Shanks", "SEC", "card", 25.0, 20, []],
                 ["11", "1", "OP01-016", "Nami", "R", "card", 10.0, 8, []],
                 ["12", "1", "OP01-006", "Otama", "UC", "card", 9.99, 8, []],
                 ["13", "1", "", "Romance Dawn Booster Box", "", "sealed", 400.0, 380, []]]}


def w(i, **kw):
    return dict({"id": i, "q": "q", "sweep": True, "refresh": 28}, **kw)


class Order(unittest.TestCase):
    def test_english_sweep_goes_before_japanese(self):
        self.assertLess(ec.EN_TIER, ec.JP_TIER)
        self.assertGreater(ec.EN_TIER, 1)                   # still after tracked (0) and owned (1) cards
        en = ec.en_sweep(CAT, set())
        self.assertTrue(all(x["tier"] == ec.EN_TIER for x in en))
        jp = ec.jp_sweep({"j:OP01-120_p1": ("OP01-120", "Shanks", "Parallel", 300.0, "Shanks (Parallel)"),
                          "j:OP01-016": ("OP01-016", "Nami", "", 5.0, "Nami")}, set())
        by = {x["id"]: x for x in jp}
        self.assertEqual((by["j:OP01-120_p1"]["tier"], by["j:OP01-016"]["tier"]), (ec.JP_TIER, 3))

    def test_english_sweep_reaches_ten_dollar_cards(self):
        self.assertEqual(ec.EN_SWEEP_MIN, 10)
        self.assertEqual(sorted(x["id"] for x in ec.en_sweep(CAT, set())), ["t:10", "t:11", "t:13"])


class Refresh(unittest.TestCase):
    def test_tracked_and_owned_cards_keep_their_own_figure(self):
        self.assertEqual(ec.sweep_refresh({"id": "t:1", "q": "q"}, {"at": "2026-12-01", "count": 0}), ec.REFRESH_DAYS)
        self.assertEqual(ec.sweep_refresh({"id": "t:1", "q": "q", "auto": True, "refresh": 7}, {"at": "2026-12-01", "count": 9}), 7)

    def test_never_looked_up_is_due_as_before(self):
        self.assertEqual(ec.sweep_refresh(w("t:1"), None), 28)
        self.assertEqual(ec.sweep_refresh(w("t:1"), {}), 28)

    def test_nothing_sold_waits_longer_by_language(self):
        self.assertEqual(ec.sweep_refresh(w("t:1"), {"at": "2026-12-01", "count": 0}), 56)
        self.assertEqual(ec.sweep_refresh(w("j:OP01-001_p1"), {"at": "2026-12-01", "count": 0, "none": True}), 84)
        self.assertEqual(ec.sweep_refresh(w("j:OP01-001", refresh=90), {"at": "2026-12-01", "count": 0}), 90)   # never sooner than its own

    def test_english_card_that_sells_comes_round_sooner(self):
        self.assertEqual(ec.sweep_refresh(w("t:1"), {"at": "2026-12-01", "count": 3}), ec.EN_SELLING_DAYS)
        self.assertEqual(ec.sweep_refresh(w("t:1"), {"at": "2026-12-01", "count": 2}), 28)
        self.assertEqual(ec.sweep_refresh(w("j:OP01-001_p1"), {"at": "2026-12-01", "count": 40}), 28)          # Japanese: unchanged

    def test_a_card_on_hold_or_cleaned_is_never_made_to_wait(self):
        self.assertEqual(ec.sweep_refresh(w("j:OP09-004_p6"), {"at": "2026-12-20", "count": 0, "held": "same-art"}), 28)
        self.assertEqual(ec.sweep_refresh(w("t:1"), {"at": "2026-12-20", "count": 0, "cleaned": True}), 28)


if __name__ == "__main__":
    unittest.main()
