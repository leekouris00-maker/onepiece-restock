"""en_cardmarket.py: English prices from Cardmarket's public price guide (1 Jan 2027). A Cardmarket product is tied to
one of our printings only when it can't be another version's."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import en_cardmarket as en  # noqa: E402


def card(pid, set_id, num, name, market, low=None, kind="card"):
    return [str(pid), str(set_id), num, name, "R", kind, market, low, []]


CAT = {"cards": [
    # OP01 (our set 3188): one version, two clear versions, two close versions, three versions against two
    card(1, 3188, "OP01-016", "Nami", 1.50),
    card(2, 3188, "OP01-001", "Roronoa Zoro (001)", 1.39),
    card(3, 3188, "OP01-001", "Roronoa Zoro (001) (Parallel)", 649.92),
    card(4, 3188, "OP01-006", "Otama", 0.20),
    card(5, 3188, "OP01-006", "Otama (Jolly Roger Foil)", 0.26),
    card(6, 3188, "OP01-120", "Shanks", 3.14),
    card(7, 3188, "OP01-120", "Shanks (Parallel)", 67.92),
    card(8, 3188, "OP01-120", "Shanks (Parallel) (Manga)", 3998.0),
    card(9, 3188, "OP01-070", "Dracule Mihawk", None, 4.10),                 # no market price: the low price stands in
    card(10, 3188, "OP01-002", "Trafalgar Law", 1.30),
    card(11, 3188, "OP01-002", "Trafalgar Law (Parallel)", 420.0),
    card(12, 3188, "", "DON!! Card", 2.0),                                    # no number: never tied
    card(13, 3188, "OP01-003", "Romance Dawn Booster Box", 300.0, kind="sealed"),
    # the promo set: no expansion shares its numbers
    card(20, 17675, "P-001", "Monkey.D.Luffy (Promo)", 5.0),
    card(21, 17675, "P-002", "Nami (Promo)", 5.0),
    card(22, 17675, "P-003", "Zoro (Promo)", 5.0),
]}

FILES = {
    "created": "2026-12-11",
    "sealed": [{"idProduct": 900, "name": "Romance Dawn Booster (Non-English)", "idExpansion": 5484},
               {"idProduct": 901, "name": "Romance Dawn Booster", "idExpansion": 5229}],
    "singles": [
        {"idProduct": 100, "name": "Nami (OP01-016)", "idExpansion": 5229},
        {"idProduct": 111, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 5229},       # dearer one listed first on purpose
        {"idProduct": 110, "name": "Roronoa Zoro (OP01-001)", "idExpansion": 5229},
        {"idProduct": 120, "name": "Otama (OP01-006)", "idExpansion": 5229},
        {"idProduct": 121, "name": "Otama (OP01-006)", "idExpansion": 5229},
        {"idProduct": 130, "name": "Shanks (OP01-120)", "idExpansion": 5229},
        {"idProduct": 131, "name": "Shanks (OP01-120)", "idExpansion": 5229},
        {"idProduct": 140, "name": "Dracule Mihawk (OP01-070)", "idExpansion": 5229},
        {"idProduct": 150, "name": "Trafalgar Law (OP01-002)", "idExpansion": 5229},
        {"idProduct": 151, "name": "Trafalgar Law (OP01-002)", "idExpansion": 5229},
        {"idProduct": 160, "name": "DON!! (OP01)", "idExpansion": 5229},
        # the Japanese expansion is jp_cardmarket.py's: never read here
        {"idProduct": 500, "name": "Nami (OP01-016)", "idExpansion": 5484},
        {"idProduct": 600, "name": "Sanji (P-009)", "idExpansion": 5230}],
    "prices": [
        {"idProduct": 100, "avg30": 0.9, "trend": 0.8, "low": 0.3, "avg7": 0.85},
        {"idProduct": 110, "avg30": 2.11, "trend": 3.63, "low": 0.8, "avg7": 2.7},
        {"idProduct": 111, "avg30": 604.59, "trend": 565.92, "low": 450, "avg7": 580},
        {"idProduct": 120, "avg30": 0.21, "trend": 0.17},
        {"idProduct": 121, "avg30": 0.16, "trend": 0.13},
        {"idProduct": 130, "avg30": 2.5, "trend": 2.4},
        {"idProduct": 131, "avg30": 55.0, "trend": 50.0},
        {"idProduct": 140, "avg30": None, "trend": 3.66, "low": 2.0},
        {"idProduct": 150, "avg30": 1.27, "trend": 1.33},
        {"idProduct": 151, "avg30": 40.0, "trend": 41.0},                   # far under our US$420 parallel: not the same card
        {"idProduct": 500, "avg30": 9999, "trend": 9999}]}


class EnglishCardmarketTest(unittest.TestCase):
    def setUp(self):
        self.data, self.stats, self.sets = en.build(FILES, CAT, 1.06, "test")
        self.it = self.data["items"]

    def test_one_version_on_both_sides_is_tied(self):
        self.assertEqual(self.it["t:1"], [0.9, 0.8, 0.3, 0.85, 100, en.EXACT])
        self.assertEqual(self.it["t:9"], [None, 3.66, 2.0, None, 140, en.EXACT])     # trend stands in for a missing 30-day average

    def test_two_clear_versions_are_tied_by_price_whatever_order_they_are_listed_in(self):
        self.assertEqual(self.it["t:2"][4:], [110, en.BY_PRICE])
        self.assertEqual(self.it["t:3"][4:], [111, en.BY_PRICE])

    def test_versions_priced_close_together_are_left_out(self):
        self.assertNotIn("t:4", self.it)
        self.assertNotIn("t:5", self.it)

    def test_a_different_number_of_versions_is_left_out(self):
        for k in ("t:6", "t:7", "t:8"):
            self.assertNotIn(k, self.it)
        self.assertEqual(self.stats["versions_differ"], 3)

    def test_a_pair_whose_prices_are_far_apart_stops_the_whole_number(self):
        self.assertNotIn("t:10", self.it)       # its own pair fits, but the parallel's doesn't: neither is trusted
        self.assertNotIn("t:11", self.it)
        self.assertEqual(self.stats["versions_unclear"], 4)                            # Otama x2, Law x2

    def test_never_tied(self):
        for k in ("t:12", "t:13", "t:20", "t:21", "t:22"):
            self.assertNotIn(k, self.it)
        self.assertEqual(self.stats["sets_without_expansion"], 1)
        self.assertNotIn(500, [v[4] for v in self.it.values()])                        # a Japanese product is never used

    def test_sets_are_paired_once_each(self):
        ours = {"A": {"OP01-001": [1], "OP01-002": [1]}, "B": {"OP01-001": [1]}}
        theirs = {7: {"OP01-001": [1], "OP01-002": [1]}}
        self.assertEqual(en.pair_sets(ours, theirs), {"A": 7})                         # the better fit takes it; B gets none

    def test_meta(self):
        self.assertEqual(self.data["meta"]["items"], len(self.it))
        self.assertEqual(self.data["meta"]["currency"], "EUR")


if __name__ == "__main__":
    unittest.main()
