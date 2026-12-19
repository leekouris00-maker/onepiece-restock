"""Tests for the DON!! title check on eBay sold prices (19 Dec 2026). Lee: "how has this card showed up on the eb05
gold don": a Trafalgar Law gold DON!! from PRB-01 counted as a sale of the EB05 Gold DON!!. No network.

Run:  python -m unittest tests.test_don_sold
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_comps as ec  # noqa: E402

CAT = {"sets": [{"id": "1", "code": "EB05", "name": "EB05: Extra Booster One Piece Heroines Edition Vol. 2"},
                {"id": "2", "code": "PRB01", "name": "PRB01: Premium Booster -The Best-"},
                {"id": "3", "code": "EB03", "name": "EB03: Extra Booster One Piece Heroines Edition"},
                {"id": "4", "code": "OP16", "name": "OP16"}, {"id": "5", "code": "OP-PR", "name": "Promos"}],
       "cards": [["10", "1", "", "DON!! Card (Gold)", "DON!!", "don", 13.6], ["11", "1", "", "DON!! Card (Alternate Art) (Gold)", "DON!!", "don", 22.6],
                 ["12", "1", "", "DON!! Card", "DON!!", "don", 0.7],
                 ["20", "2", "", "DON!! Card (Trafalgar Law) (Gold)", "DON!!", "don", 360.0], ["21", "2", "", "DON!! Card (Zoro) (Gold)", "DON!!", "don", 780.0],
                 ["30", "3", "", "DON!! Card (Nami) (Gold)", "DON!!", "don", 39.5],
                 ["40", "4", "", "DON!! Card (Alternate Art)", "DON!!", "don", 0.3], ["41", "4", "", "DON!! Card", "DON!!", "don", 0.2],
                 ["50", "5", "", "DON!! Card (Gold)", "DON!!", "don", 6.1],
                 ["60", "1", "EB05-001", "Nami", "L", "card", 5.0]]}
TG = ec.targets(CAT, {})
LAW = "DON !! Card [Gold Frame] (Trafalger Law) ONE PIECE Card The Best PRB-01 Japanese"
ROBIN = "DON!! Card Gold Nami & Nico Robin Heroines Edition Vol.2 ONE PIECE Japanese NM"
MAID = "DON!! Card Gold Maid Heroines Edition Vol.2 EB-05 ONE PIECE Card Japanese NM"


def why(title, k, **kw):
    return ec.sale_why(title, 30.0, dict(TG[k], **kw))


class DonSales(unittest.TestCase):
    def test_another_sets_gold_don_is_not_this_card(self):
        self.assertEqual(why(LAW, "t:10"), "version")
        self.assertIsNone(why(LAW, "t:20"))
        self.assertEqual(why(LAW, "t:21"), "version")          # Law is not Zoro

    def test_the_two_gold_dons_of_one_set_are_told_apart_by_who_is_on_them(self):
        self.assertEqual((why(ROBIN, "t:10"), why(ROBIN, "t:11")), (None, "version"))
        self.assertEqual((why(MAID, "t:10"), why(MAID, "t:11")), ("version", None))

    def test_the_same_character_in_two_sets_needs_the_set(self):
        self.assertEqual(why("DON !! Card Gold Frame Nami ONE PIECE Card The Best Vol.2 PRB-02 Japanese", "t:10"), "version")
        self.assertEqual(why("One Piece Gold DON!! Nami", "t:10"), "version")
        self.assertIsNone(why("One Piece EB03 Gold Don!! Card Nami Heroines", "t:30"))
        self.assertEqual(why(ROBIN, "t:30"), "version")         # "Heroines Edition Vol.2" is not EB03

    def test_gold_and_plain_are_different_cards(self):
        self.assertEqual(why("DON!! Card Nami & Nico Robin Heroines Edition Vol.2 EB05", "t:10"), "version")
        self.assertEqual(why(ROBIN, "t:12"), "version")
        self.assertIsNone(why("DON!! Card Nami & Nico Robin Heroines Edition Vol.2 EB05", "t:12"))

    def test_slabs_lots_and_other_things_are_out(self):
        self.assertEqual(why("2025 One Piece JP EB05 Gold Don!! Card Nami Robin 10 PSA", "t:10"), "flag")
        self.assertEqual(why("[PRE-ORDER] One Piece Luffy WT100 Leader + 10 DON!! Set Gold Foil Shonen Jump JP", "t:10"), "junk")
        self.assertEqual(why("One Piece EB05 Gold DON!! Nami Robin x4", "t:10"), "junk")
        self.assertEqual(why("One Piece EB05 Nami Robin gold sleeve", "t:10"), "number")

    def test_a_bare_pair_with_nobody_known_goes_by_alt_art(self):
        self.assertEqual((why("One Piece OP16 DON!! Card Alt Art", "t:40"), why("One Piece OP16 DON!! Card Alt Art", "t:41")), (None, "version"))
        self.assertEqual((why("One Piece OP-16 DON!! Card", "t:40"), why("One Piece OP-16 DON!! Card", "t:41")), ("version", None))
        self.assertEqual(why("One Piece DON!! Card", "t:41"), "version")     # no set said: can't tell

    def test_the_language_of_the_lookup(self):
        self.assertEqual(why(ROBIN, "t:10", want="en"), "language")
        self.assertIsNone(why(ROBIN, "t:10", want="ja"))
        self.assertEqual(why("DON!! Card Gold Nami & Nico Robin Heroines Vol.2 English", "t:10", want="ja"), "language")

    def test_a_promo_with_nothing_to_tell_it_by_is_left_alone(self):
        self.assertNotIn("t:50", TG)
        self.assertNotIn("don", TG["t:60"])

    def test_the_search_names_the_set(self):
        sets, codes = ec.set_names(CAT), ec.set_codes(CAT)
        q = {c[0]: ec.en_query(c, sets, codes) for c in CAT["cards"]}
        self.assertEqual((q["10"], q["11"]), ("one piece DON Card Gold Heroines", "one piece DON Card Gold Heroines"))
        self.assertEqual((q["40"], q["20"]), ("one piece DON Card Alternate Art OP16", "one piece DON Card Trafalgar Law Gold"))
        self.assertEqual(q["60"], "one piece EB05-001 Nami")

    def test_saved_sales_are_cleaned_once_and_looked_up_again(self):
        sale = lambda t, p: {"title": t, "price": p, "sold": "2026-12-18", "url": "", "offer": False, "grade": "Raw"}  # noqa: E731
        items = {"t:10": {"q": "one piece DON Card Gold", "at": "2026-12-18T21:47+00:00", "v": 2, "count": 3, "median": 79.71,
                          "sales": [sale(LAW, 79.71), sale(ROBIN, 24.0), sale(MAID, 27.55)]}}
        self.assertEqual(ec.clean_old(items, TG), (1, 0))
        e = items["t:10"]
        self.assertEqual((e["count"], e["median"], e["v"], [x["title"] for x in e["sales"]]), (1, 24.0, 2, [ROBIN]))
        self.assertLess(e["v"], TG["t:10"]["jv"])               # still due for a fresh lookup
        self.assertEqual(ec.clean_old(items, TG), (0, 0))       # and not cleaned twice


if __name__ == "__main__":
    unittest.main()
