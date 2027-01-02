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


# 3 Jan 2027: titles of sales the check had really kept (read from eBay's sold results that day)
CAT2 = {"sets": [{"id": "1", "code": "PRB01", "name": "PRB01: Premium Booster -The Best-"},
                 {"id": "2", "code": "PRB02", "name": "PRB02: Premium Booster -The Best- Vol. 2"},
                 {"id": "3", "code": "EB03", "name": "EB03: Extra Booster One Piece Heroines Edition"},
                 {"id": "4", "code": "OP-PR", "name": "One Piece Promotion Cards"}],
        "cards": [[pid, g, "", f"DON!! Card {n}", "DON!!", "don", 50.0] for pid, g, n in (
            ("law", "1", "(Trafalgar Law) (Gold)"), ("ace", "1", "(Ace) (Gold)"), ("kaido", "1", "(Kaido) (Gold)"), ("mom", "1", "(Big Mom) (Gold)"),
            ("yamato", "1", "(Yamato) (Gold)"), ("yamato2", "2", "(Yamato) (Gold)"), ("chopper", "2", "(Chopper) (Gold)"), ("croc", "1", "(Crocodile) (Gold)"),
            ("uta", "3", "(Uta) (Gold)"), ("nami", "3", "(Nami) (Gold)"), ("robin", "3", "(Nico Robin) (Gold)"), ("boa", "3", "(Boa Hancock) (Gold)"),
            ("special", "3", "(Heroines Special Set) (Gold)"), ("red", "4", "(Red)"), ("silver", "4", "(Silver)"), ("green", "4", "(Green)"),
            ("double", "4", "(Red Bull Double Don!!)"), ("elbaph", "4", "(Elbaph Luffy)"))]}
TG2 = ec.targets(CAT2, {})


class RealTitles(unittest.TestCase):
    def no(self, key, title, reason=None):
        got = ec.sale_why(title, 30.0, dict(TG2["t:" + key], want="en"))
        self.assertIsNotNone(got, title)
        if reason:
            self.assertEqual(got, reason, title)

    def yes(self, key, title):
        self.assertIsNone(ec.sale_why(title, 30.0, dict(TG2["t:" + key], want="en")), title)

    def test_japanese_copies_that_dont_say_so(self):
        for t in ("DON !! Card Gold Frame Tony Tony Chopper ONE PIECE Card The Best Vol.2",                  # US$62; the English card US$117-178
                  "DON !! Card [Gold Frame] (Tony Tony Chopper) ONE PIECE Card The Best Vol.2"):
            self.no("chopper", t, "language")
        self.no("ace", "DON!! Karte Portgas D. Ace Gold ONE PIECE CARD THE BEST Japanische", "language")
        self.yes("chopper", "Namco Chopper Don!! Card Gold Frame Premium Booster -The Best- Vol. 2 Foil")      # US$178.50
        # somebody tracking the Japanese copy still gets them
        self.assertIsNone(ec.sale_why("DON !! Card Gold Frame Tony Tony Chopper ONE PIECE Card The Best Vol.2", 60.0, dict(TG2["t:chopper"], want="ja")))

    def test_another_dons_same_character(self):
        for t in ("One Piece DON!! Card Your Turn +1000 Gold Big Mom Kaido Shanks Foil English NM",
                  "One Piece Card Game DON!! Card Monkey D Luffy Kaido Art Gold Foil Promo English"):
            self.no("kaido", t, "version")
        self.no("croc", "2026 One Piece Time Of Battle Monkey D Luffy Crocodile Gold Alt Art Don Card", "version")
        self.no("ace", "One Piece Card Game DON!! GOLD ACE", "version")                                        # US$38: no set said
        self.no("yamato2", "DON!! Card (Yamato) (Gold)", "version")                                            # two sets have one

    def test_the_cards_own_sales_stay(self):
        for k, t in (("law", "DON!! Card (Trafalgar Law) (Gold)  Foil"), ("law", "One Piece DON!! Card (Trafalgar Law) Gold Premium Booster PRB-01"),
                     ("ace", "GOLD ACE DON!! Card English One-Piece Card SP SR Premium Booster TCG B"), ("kaido", "2024 One Piece PRB01 Kaido Gold Don!!"),
                     ("kaido", "DON!! Card (Kaido) (Gold) Premium Booster -The Best- Foil"), ("mom", "DON!! Card (Big Mom) (Gold) PRB-01 The Best"),
                     ("chopper", "DON!! Card Chopper Gold Premium Booster The Best Vol. 2 PRB-02 One Piece"),
                     ("yamato", "One Piece DON!! Card (Yamato) (Gold) - Premium Booster -The Best- (PRB-01)"),
                     ("uta", "UTA GOLD DON!! - One Piece TCG Don Card - Extra Booster: Heroines Edition"),
                     ("silver", "DON!! Card (Silver) - One Piece Promotion Cards (OP-PR)"),
                     ("elbaph", "One Piece English Don!! Card Elbaph Monkey D Luffy Treasure Cup Top 32 Sealed")):
            self.yes(k, t)

    def test_one_heroine_or_all_of_them(self):
        both = "ONE PIECE Card Game Heroines Special Set Gold DON!! Nami Uta Robin Hancock"                     # US$82-130; Uta alone US$15-45
        allof = "GOLD HEROINES DON!! CARD ONE PIECE NAMI NICO ROBIN BOA HANDCOCK UTA J Q5110"
        for t in (both, allof, "One Piece Card Uta Gold Don Parallel Heroines Special Set"):
            self.no("uta", t, "version")
        self.yes("special", both)
        self.no("special", "DON!! Uta Gold Extra Booster Card: One Piece Heroines NM", "version")

    def test_don_krieg_decks_and_shoes(self):
        self.no("silver", "One Piece Card Game CCG Don Krieg Silver Rare The Quest Begins 2005", "number")
        self.no("green", "One Piece TCG Don Krieg Prebuilt Competitive Deck (Red/Green)", "number")
        for t in ("Koby Red Black Complete Tournament Ready Deck 5 Alternate Art W/ 10 DON", "One Piece TCG: 10 Don Cards (Red Film Back)",
                  "Nike Air Max Plus TN x One Piece “Gomu Gomu” Space Red | UK 8.5 | +DON Card"):
            self.no("red", t, "junk")
        self.no("red", "Bandai One Piece Card Game Don!! Card Film Red Promo Foil Monkey D. Luffy EN", "version")

    def test_a_number_before_don_is_not_always_a_lot(self):
        for k, t in (("chopper", "One Piece PRB-02 DON!! Chopper Gold The Best Vol. 2"), ("chopper", "One Piece The Best Vol. 2 DON!! Chopper Gold")):
            self.yes(k, t)

    def test_chinese_is_not_english(self):
        self.no("elbaph", "One Piece DON!! Card Elbaph Luffy Chinese 3rd Anniversary Promo Holo", "language")
        it = {"title": "DON!! Card Elbaph Luffy Promo", "price": 51.77, "last_sold": "2026-12-20", "url": "https://www.ebay.com/itm/200000000001", "card": {"language": "zh"}}
        t = dict(TG2["t:elbaph"], want="en")
        self.assertEqual(ec.version_entry([it], t)["count"], 0)                                                # eBay's own field says so
        self.assertEqual(ec.version_entry([dict(it, card={"language": "en"})], t)["count"], 1)
        self.assertEqual(ec.version_entry([dict(it, card={})], t)["count"], 1)

    def test_the_two_red_bull_dons(self):
        self.yes("double", "DON!! Card (Red Bull Double Don!!) One Piece Promotion Cards Foil")                # US$110
        for t in ("One Piece English Red Bull Double Don!! Participant Don!! Card",                            # US$20
                  "Bandai One Piece Card Game Red Bull Double Don!! Don!! Promo Blue Rare Don",
                  "One Piece Card Game Red Bull Luffy and Red Bull Double Don!! Promo Card Full Set"):
            self.no("double", t)


class TakenDownFirst(unittest.TestCase):
    def test_a_price_the_new_rules_took_down_is_looked_up_before_anything_new(self):
        import contextlib
        import io
        import json
        import tempfile
        from unittest import mock
        cat = {"meta": {"fx": 1.5}, "sets": CAT2["sets"], "cards": [[*c[:6], 50.0, 45.0, []] for c in CAT2["cards"] if c[0] in ("law", "croc")]
               + [["big", "1", "PRB01-001", "Sanji", "L", "card", 900.0, 850.0, []]]}
        asked = []

        def call(path, key, **p):
            if path == "usage":
                return {"ok": True, "plan": "paid", "remaining": 4000, "limit": 5000}
            asked.append(p["q"])
            return {"ok": True, "items": []}
        with tempfile.TemporaryDirectory() as d:
            cwd = os.getcwd()
            os.chdir(d)
            try:
                with open("market_catalog.json", "w") as f:
                    json.dump(cat, f)
                os.makedirs(ec.SOLD_DIR)
                with open(os.path.join(ec.SOLD_DIR, "1.json"), "w") as f:
                    json.dump({"items": {"t:croc": {"q": "one piece DON Card Crocodile Gold", "at": "2026-12-25T00:00+00:00", "auto": True, "sweep": True,
                                                    "count": 3, "median": 85.5, "v": ec.DON_CHECK - 1, "sales": [{"price": 85.5, "url": "", "sold": "2026-12-01"}]}}}, f)
                with mock.patch.object(ec, "call", call), mock.patch.object(ec, "supabase_watch", lambda: []), mock.patch.object(ec, "supabase_owned", lambda: []), \
                        mock.patch.object(ec.time, "sleep", lambda s: None), mock.patch.object(sys, "argv", ["ebay_comps.py", "--max", "3"]), \
                        mock.patch.dict(os.environ, {"COMPSAPI_KEY": "k", "SOLD_CHECKS": "off"}), contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(ec.main(), 0)
            finally:
                os.chdir(cwd)
        self.assertEqual(asked[0], "one piece DON Card Crocodile Gold")
        self.assertIn("one piece PRB01-001 Sanji", asked)


class DonLedger(unittest.TestCase):
    """The sales ledger counts a DON!! sale only when its title passed the rules in force now."""
    def test_old_rows_stay_on_record_and_value_nothing(self):
        import datetime as dt
        import json
        import tempfile
        import market_intel as mi
        with tempfile.TemporaryDirectory() as tmp:
            for name, v in (("market_catalog.json", CAT2), ("jp_catalog.json", {"cards": []})):
                with open(os.path.join(tmp, name), "w") as f:
                    json.dump(v, f)
            sale = lambda n, p: {"url": f"https://www.ebay.com/itm/{300000000000 + n}", "price": p, "sold": f"2026-12-{10 + n}", "offer": False, "grade": "Raw"}  # noqa: E731
            old = {"at": "2026-12-28T00:00+00:00", "v": ec.DON_CHECK - 1, "count": 2, "sales": [sale(1, 62.0), sale(2, 51.0)]}
            with open(os.path.join(tmp, "ebay_comps.json"), "w") as f:
                json.dump({"items": {"t:chopper": old}}, f)
            L = mi.Ledger(tmp, CAT2, {"cards": []}, dt.date(2027, 1, 3)).load_all()
            L.add("t:chopper", [sale(1, 62.0)], days={"from": "2026-12-11", "p": [[0, 62.0]]}, n90=2)      # saved before the rule
            self.assertEqual(L.absorb(), 1)
            self.assertEqual((len(L.rows("t:chopper")), L.eligible_rows("t:chopper")), (1, ([], 0)))
            L.sink("t:chopper", None, [sale(3, 165.0)])                                                     # a lookup under today's rules
            self.assertEqual([r["price"] for r in L.eligible_rows("t:chopper")[0]], [165.0])
            self.assertNotIn("d", L.card("t:chopper"))


if __name__ == "__main__":
    unittest.main()
