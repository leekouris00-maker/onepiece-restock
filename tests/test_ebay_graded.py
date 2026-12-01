"""Graded copies (PSA 10, BGS 9.5…) get their own eBay lookup and a median of that grade only."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import ebay_comps as e  # noqa: E402

CAT = {"cards": [[123, "g1", "OP16-080", "Marshall.D.Teach (Alternate Art)", "L", "card", 16.5],
                 [456, "g1", None, "The Dominance of God Booster Box", None, "sealed", 90]], "sets": []}


class Graded(unittest.TestCase):
    def test_grade_of(self):
        self.assertEqual(e.grade_of("PSA 10"), "PSA 10")
        self.assertEqual(e.grade_of("Beckett 9.5"), "BGS 9.5")
        self.assertEqual(e.grade_of("cgc 9"), "CGC 9")
        for raw in ("Raw", "Sealed", "Other graded 9", "", None):
            self.assertIsNone(e.grade_of(raw))

    def test_watch_one_per_card_and_grade(self):
        owned = [{"card": "t:123", "cond": "PSA 10", "qty": 1}, {"card": "t:123", "cond": "PSA 10", "qty": 2},
                 {"card": "t:123", "cond": "PSA 9"}, {"card": "t:123", "cond": "Raw"}, {"card": "t:456", "cond": "PSA 10"}]
        w = {x["id"]: x for x in e.graded_watch(owned, CAT, set())}
        self.assertEqual(set(w), {"t:123|PSA 10", "t:123|PSA 9"})
        self.assertEqual(w["t:123|PSA 10"]["q"], "one piece OP16-080 Marshall.D.Teach Alternate Art PSA 10")
        self.assertTrue(w["t:123|PSA 10"]["graded"])
        self.assertEqual(w["t:123|PSA 10"]["value"], 16.5 * 3 * 3)

    def test_skip_already_tracked(self):
        self.assertEqual(e.graded_watch([{"card": "t:123", "cond": "PSA 10"}], CAT, {"t:123|PSA 10"}), [])

    def test_only_grade(self):
        r = {"sales": [{"grade": "PSA 10", "price": 80, "sold": "2026-11-20"}, {"grade": "PSA 9", "price": 40, "sold": "2026-11-25"},
                       {"grade": "PSA 10.0", "price": 100, "sold": "2026-11-22"}, {"grade": "Raw", "price": 10}]}
        g = e.only_grade(r, "PSA 10")
        self.assertEqual((g["count"], g["median"], g["newest"], g["none"]), (2, 90.0, "2026-11-22", False))
        self.assertTrue(e.only_grade(r, "BGS 10")["none"])


if __name__ == "__main__":
    unittest.main()
