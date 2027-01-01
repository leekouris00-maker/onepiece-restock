"""en_cardmarket.py: English prices from Cardmarket's public price guide (1 Jan 2027). No network."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import en_cardmarket as cm  # noqa: E402

CATALOG = {
    "sets": [{"id": "1", "code": "OP01", "name": "Romance Dawn", "kind": "booster"},
             {"id": "2", "code": "OP14-EB04", "name": "The Azure Sea's Seven", "kind": "booster"},
             {"id": "3", "code": "OP01 PR", "name": "Romance Dawn Pre-Release Cards", "kind": "pre-release"},
             {"id": "4", "code": "OP-PR", "name": "One Piece Promotion Cards", "kind": "promo"}],
    "cards": [
        ["100", "1", "OP01-001", "Roronoa Zoro", "L", "card", 0.5, 0.2, []],                       # one version each
        ["110", "1", "OP01-016", "Nami", "R", "card", 1.0, 0.5, []],                               # two each, clear order
        ["111", "1", "OP01-016", "Nami (Parallel)", "R", "card", 40.0, 30, []],
        ["120", "1", "OP01-120", "Shanks", "SEC", "card", 10.0, 8, []],                            # we have 2, they have 3
        ["121", "1", "OP01-120", "Shanks (Parallel)", "SEC", "card", 300.0, 250, []],
        ["130", "1", "OP01-024", "Monkey.D.Luffy", "SR", "card", 5.0, 4, []],                      # order unclear on our side
        ["131", "1", "OP01-024", "Monkey.D.Luffy (Parallel)", "SR", "card", 5.5, 4, []],
        ["140", "1", "OP01-025", "Roronoa Zoro", "SR", "card", 2.0, 1, []],                        # far apart
        ["141", "1", "OP01-025", "Roronoa Zoro (Parallel)", "SR", "card", 20.0, 15, []],
        ["150", "1", "OP01-030", "Uta", "C", "card", 0.1, 0.05, []],                               # not on Cardmarket
        ["160", "1", "OP01-031", "Kouzuki Oden", "SR", "card", 3.0, 2, []],                        # a version with no price
        ["161", "1", "OP01-031", "Kouzuki Oden (Parallel)", "SR", "card", None, 2, []],
        ["170", "1", "", "Romance Dawn Booster Box", "", "sealed", 300.0, 280, []],
        ["200", "2", "OP14-001", "Trafalgar Law", "L", "card", 0.4, 0.2, []],
        ["210", "2", "EB04-001", "Someone", "L", "card", 0.6, 0.2, []],
        ["300", "3", "OP01-001", "Roronoa Zoro (Pre-Release)", "L", "card", 50.0, 40, []],         # pre-release set: never matched
        ["400", "4", "P-001", "Monkey.D.Luffy (Promotion Pack 2022)", "P", "card", 13.0, 10, []],
        ["x-nike-gomu-en", "4", "", "Gomu Gomu DON!!", "DON", "don", None, None, [], "EN"],
    ],
}
FILES = {
    "created": "2027-01-01",
    "sealed": [{"idProduct": 1, "name": "Romance Dawn Booster (Non-English)", "idExpansion": 900},
               {"idProduct": 2, "name": "Romance Dawn Booster", "idExpansion": 10}],
    "singles": [
        {"idProduct": 9001, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 900},                # Japanese expansion: never used
        {"idProduct": 1001, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 10},
        {"idProduct": 1017, "name": "Nami (OP01-016)", "idExpansion": 10},                         # the dear one has the lower id
        {"idProduct": 1018, "name": "Nami (OP01-016)", "idExpansion": 10},
        {"idProduct": 1120, "name": "Shanks (OP01-120)", "idExpansion": 10},
        {"idProduct": 1121, "name": "Shanks (OP01-120)", "idExpansion": 10},
        {"idProduct": 1122, "name": "Shanks (OP01-120)", "idExpansion": 10},
        {"idProduct": 1024, "name": "Monkey.D.Luffy (OP01-024)", "idExpansion": 10},
        {"idProduct": 1124, "name": "Monkey.D.Luffy (OP01-024)", "idExpansion": 10},
        {"idProduct": 1025, "name": "Roronoa Zoro (OP01-025)", "idExpansion": 10},
        {"idProduct": 1125, "name": "Roronoa Zoro (OP01-025)", "idExpansion": 10},
        {"idProduct": 1031, "name": "Kouzuki Oden (OP01-031)", "idExpansion": 10},
        {"idProduct": 1131, "name": "Kouzuki Oden (OP01-031)", "idExpansion": 10},
        {"idProduct": 1401, "name": "Trafalgar Law (OP14-001)", "idExpansion": 14},
        {"idProduct": 2401, "name": "Someone (EB04-001)", "idExpansion": 24},
        {"idProduct": 3001, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 30},                 # a pre-release expansion
    ],
    "prices": [
        {"idProduct": 9001, "avg30": 99, "trend": 99},
        {"idProduct": 1001, "avg30": 0.45, "trend": 0.4, "low": 0.1, "avg7": 0.42},
        {"idProduct": 1017, "avg30": 35.0, "trend": 33.0, "low": 25, "avg7": 34},
        {"idProduct": 1018, "avg30": 0.9, "trend": 0.8, "low": 0.3, "avg7": 0.85},
        {"idProduct": 1024, "avg30": 4, "trend": 4}, {"idProduct": 1124, "avg30": 40, "trend": 40},
        {"idProduct": 1025, "avg30": 100, "trend": 100}, {"idProduct": 1125, "avg30": 900, "trend": 900},
        {"idProduct": 1031, "avg30": 2, "trend": 2}, {"idProduct": 1131, "avg30": 30, "trend": 30},
        {"idProduct": 1401, "avg30": None, "trend": 0.3},
        {"idProduct": 2401, "avg30": 0.5, "trend": 0},
        {"idProduct": 3001, "avg30": 45, "trend": 45},
    ],
}


class EnglishCardmarket(unittest.TestCase):
    def setUp(self):
        self.shared = cm.MIN_SHARED
        cm.MIN_SHARED = 1
        self.data, self.stats, self.sets = cm.build(FILES, CATALOG, 1.08, "test")
        self.it = self.data["items"]

    def tearDown(self):
        cm.MIN_SHARED = self.shared

    def test_one_version_each_is_a_certain_match(self):
        self.assertEqual(self.it["t:100"], [0.45, 0.4, 0.1, 0.42, 1001, 0])

    def test_two_versions_go_by_price_order_not_id_order(self):
        self.assertEqual(self.it["t:110"], [0.9, 0.8, 0.3, 0.85, 1018, 2])
        self.assertEqual(self.it["t:111"][4:], [1017, 2])

    def test_left_out_when_it_cannot_be_told(self):
        for k in ("t:120", "t:121", "t:130", "t:131", "t:140", "t:141", "t:150", "t:160", "t:161"):
            self.assertNotIn(k, self.it)
        s = self.stats
        self.assertEqual((s["versions_differ"], s["order_unclear"], s["far_apart"], s["card_not_on_cardmarket"], s["version_without_price"]),
                         (1, 1, 1, 1, 1))

    def test_other_sets_and_things_are_never_matched(self):
        for k in ("t:300", "t:400", "t:170", "t:x-nike-gomu-en"):
            self.assertNotIn(k, self.it)
        self.assertNotIn(9001, [v[4] for v in self.it.values()])       # the Japanese expansion's product
        self.assertNotIn(3001, [v[4] for v in self.it.values()])

    def test_a_set_sold_as_two_codes_is_paired_per_code(self):
        self.assertEqual(self.it["t:200"][:2] + self.it["t:200"][4:], [None, 0.3, 1401, 0])
        self.assertEqual(self.it["t:210"][:2] + self.it["t:210"][4:], [0.5, None, 2401, 0])
        self.assertEqual((self.sets["OP14"], self.sets["EB04"]), (1, 1))

    def test_meta_carries_the_counts(self):
        m = self.data["meta"]
        self.assertEqual((m["currency"], m["eur_usd"], m["file_date"], m["items"]), ("EUR", 1.08, "2027-01-01", 5))
        self.assertEqual((m["stats"]["matched"], m["stats"]["certain"]), (5, 3))

    def test_a_set_needs_enough_shared_numbers_to_be_paired(self):
        cm.MIN_SHARED = 5
        data, stats, _sets = cm.build(FILES, CATALOG, 1.08, "test")
        self.assertNotIn("t:200", data["items"])                        # one shared number is not a pairing
        self.assertIn("t:100", data["items"])                           # OP01 shares 6 of its 8 numbers
        self.assertEqual(stats["sets_without_expansion"], 2)


if __name__ == "__main__":
    unittest.main()
