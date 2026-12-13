"""jp_cardmarket.py: Japanese prices from Cardmarket's public price guide (13 Dec 2026)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import jp_cardmarket as cm  # noqa: E402

JP = {"sets": [{"id": "jp550101", "code": "OP01"}, {"id": "jp550901", "code": "P"}, {"id": "jp550301", "code": "PRB-01"}],
      "cards": [
          ["OP01-120", "jp550101", "OP01-120", "Shanks", "SEC", "シャンクス", "1", 0, ""],
          ["OP01-120_p2", "jp550101", "OP01-120", "Shanks", "SEC", "シャンクス", "3", 2, "Parallel 2"],
          ["OP01-120_p1", "jp550101", "OP01-120", "Shanks", "SEC", "シャンクス", "2", 2, "Parallel 1"],
          ["OP01-120_r1", "jp550101", "OP01-120", "Shanks", "SEC", "シャンクス", "1", 0, "Reprint"],
          ["OP01-016", "jp550101", "OP01-016", "Nami", "R", "ナミ", "4", 0, ""],
          ["OP01-016_p2", "jp550101", "OP01-016", "Nami", "R", "ナミ", "5", 1, "Parallel"],
          ["OP01-001", "jp550101", "OP01-001", "Zoro", "L", "ゾロ", "6", 0, ""],
          ["P-001", "jp550901", "P-001", "Luffy", "P", "ルフィ", "", 0, ""]]}

FILES = {
    "created": "2026-12-11",
    "sealed": [{"idProduct": 1, "name": "Romance Dawn Booster (Non-English)", "idExpansion": 5484},
               {"idProduct": 2, "name": "Romance Dawn Booster", "idExpansion": 5229}],
    "singles": [
        # English expansion: never used
        {"idProduct": 10, "name": "Shanks (OP01-120)", "idExpansion": 5229},
        # Japanese expansion, ids out of order on purpose
        {"idProduct": 768389, "name": "Shanks (OP01-120)", "idExpansion": 5484},
        {"idProduct": 768386, "name": "Shanks (OP01-120)", "idExpansion": 5484},
        {"idProduct": 768387, "name": "Shanks (OP01-120)", "idExpansion": 5484},
        {"idProduct": 768256, "name": "Nami (OP01-016)", "idExpansion": 5484},
        {"idProduct": 768257, "name": "Nami (OP01-016)", "idExpansion": 5484},
        {"idProduct": 768258, "name": "Nami (OP01-016)", "idExpansion": 5484},   # a third version Bandai doesn't list
        {"idProduct": 768200, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 5484}],
    "prices": [
        {"idProduct": 10, "avg30": 4000, "trend": 4000},
        {"idProduct": 768386, "avg30": 2.49, "trend": 1.13, "low": 0.5, "avg7": 1.2},
        {"idProduct": 768387, "avg30": 29.54, "trend": 18.45, "low": 8.44, "avg7": 20},
        {"idProduct": 768389, "avg30": 950.79, "trend": 730.56, "low": 399, "avg7": 734.12},
        {"idProduct": 768200, "avg30": None, "trend": 0, "low": 0.02}]}


class CardmarketTest(unittest.TestCase):
    def setUp(self):
        self.data, self.stats, self.sets = cm.build(FILES, JP, 1.08, "test")

    def test_versions_in_order(self):
        it = self.data["items"]
        self.assertEqual(it["j:OP01-120"], [2.49, 1.13, 0.5, 1.2, 768386])
        self.assertEqual(it["j:OP01-120_p1"][4], 768387)
        self.assertEqual(it["j:OP01-120_p2"], [950.79, 730.56, 399.0, 734.12, 768389])

    def test_left_out(self):
        it = self.data["items"]
        self.assertNotIn("j:OP01-120_r1", it)       # reprints aren't matched
        self.assertNotIn("j:OP01-016", it)          # Cardmarket has 3 versions, Bandai 2: can't tell which is which
        self.assertNotIn("j:OP01-001", it)          # no price on Cardmarket
        self.assertNotIn("j:P-001", it)             # promos aren't matched
        self.assertEqual(self.stats["versions_differ"], 1)

    def test_english_expansion_never_used(self):
        self.assertNotIn(10, [v[4] for v in self.data["items"].values()])
        self.assertEqual(self.sets["OP01"][0], 5484)

    def test_meta(self):
        m = self.data["meta"]
        self.assertEqual((m["currency"], m["eur_usd"], m["items"]), ("EUR", 1.08, 3))

    def test_japanese_expansions(self):
        self.assertEqual(cm.jp_expansions(FILES["sealed"] + [{"name": "Egghead Crisis Booster (Asia Region Legal)", "idExpansion": 6478},
                                                             {"name": "Starter Deck: Uta (Japanese)", "idExpansion": 5591}]), {5484, 6478, 5591})


if __name__ == "__main__":
    unittest.main()
