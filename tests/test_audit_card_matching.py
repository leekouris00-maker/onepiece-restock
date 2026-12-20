"""Card-matching audit: regression tests and known failures (20 Dec 2026). No network, no data files.

Phase 1 of the audit of eBay matching, sold prices, the Deals board, the Deal Checker and the scanner. Nothing in the
matching code is changed by this file. It pins down, with real listing titles:

  Guards       what already works and must keep working (a different printing, language, slab or lot is never
               counted as the card).
  KnownFailures  what is wrong or undecided today. Each is written as the behaviour we want and marked
               @unittest.expectedFailure, so the suite stays green while it documents the gap. When a later phase
               fixes one, that test starts to pass, unittest reports "unexpected success", and the marker comes off.

The rule behind all of it (Lee, 12 Dec 2026): a card's sold prices must NEVER include another printing's sales, and
an uncertain identity must never be accepted as a verified exact-printing sale.

Run:  python -m unittest tests.test_audit_card_matching -v
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import checked_sold as cs  # noqa: E402
import ebay_comps as ec  # noqa: E402
import ebay_value as ev  # noqa: E402
import printing_identity as pid  # noqa: E402
import top_pick as tp  # noqa: E402

# A small catalogue in market_catalog.json's shape: [product id, set id, number, name, rarity, kind, market US$]
CAT = {"sets": [{"id": "1", "code": "EB05", "name": "EB05: Extra Booster One Piece Heroines Edition Vol. 2"},
                {"id": "2", "code": "PRB01", "name": "PRB01: Premium Booster -The Best-"},
                {"id": "3", "code": "OP18", "name": "OP18: The Dominance of God"},
                {"id": "4", "code": "OP01", "name": "OP01: Romance Dawn"},
                {"id": "5", "code": "ST31", "name": "ST31: Starter Deck"},
                {"id": "6", "code": "EB03", "name": "EB03: Extra Booster One Piece Heroines Edition"},
                {"id": "x-nike", "code": "NIKE", "name": "Nike x One Piece DON!! cards"}],
       "cards": [
           # DON!! cards (no card number)
           ["728606", "1", "", "DON!! Card (Gold)", "DON!!", "don", 13.6],
           ["728607", "1", "", "DON!! Card (Alternate Art) (Gold)", "DON!!", "don", 22.6],
           ["620001", "2", "", "DON!! Card (Trafalgar Law) (Gold)", "DON!!", "don", 360.0],
           ["735289", "3", "", "DON!! Card (Alternate Art) (Gold)", "DON!!", "don", 3.47],
           ["735288", "3", "", "DON!! Card (Gold)", "DON!!", "don", 2.1],
           ["x-nike-gomu-ja", "x-nike", "", "Gomu Gomu DON!! (Nike x One Piece) (Japanese)", "DON", "don", None],
           ["x-nike-mera-ja", "x-nike", "", "Mera Mera DON!! (Nike x One Piece) (Japanese)", "DON", "don", None],
           ["x-nike-ope-ja", "x-nike", "", "Ope Ope DON!! (Nike x One Piece) (Japanese)", "DON", "don", None],
           ["x-nike-ope-en", "x-nike", "", "Ope Ope DON!! (Nike x One Piece) (English)", "DON", "don", None],
           # one number, several English printings
           ["454534", "4", "OP01-016", "Nami", "R", "card", 2.13],
           ["485265", "4", "OP01-016", "Nami - OP01-016 (Alternate Art)", "PR", "card", 58.67],
           ["527035", "4", "OP01-016", "Nami (SP)", "R", "card", 492.12],
           ["587966", "4", "OP01-016", "Nami (OP01-016) (Manga)", "R", "card", 1969.06],
           ["706310", "5", "OP01-016", "Nami", "R", "card", 0.49],          # the starter-deck reprint: same words, a different drawing
           ["672767", "6", "EB03-024", "Nefeltari Vivi (024)", "SR", "card", 15.43],
           ["672768", "6", "EB03-024", "Nefeltari Vivi (024) (Alternate Art)", "SR", "card", 34.64],
       ]}
# jp_catalog.json's shape: [card id, set, number, name, rarity, Japanese name, matched English product, _, version, source]
JP = {"cards": [["EB05-055", "jp550205", "EB05-055", "Nami", "SR", "ナミ", "", 0, ""],
                ["EB05-055_p1", "jp550205", "EB05-055", "Nami", "SR", "ナミ", "", 0, "Parallel 1"],
                ["EB05-055_p2", "jp550205", "EB05-055", "Nami", "SR", "ナミ", "", 0, "Parallel 2"],
                ["OP01-016", "jp550101", "OP01-016", "Nami", "R", "ナミ", "454534", 0, ""],
                ["OP01-016_p1", "jp550101", "OP01-016", "Nami", "R", "ナミ", "485265", 0, "Parallel"]]}
JPC = ec.jp_cards(JP, CAT)
TG = ec.targets(CAT, JPC)

# Real titles from saved sales and listings (19 Dec 2026)
LAW_PRB01 = "DON !! Card [Gold Frame] (Trafalger Law) ONE PIECE Card The Best PRB-01 Japanese"
ROBIN_EB05 = "DON!! Card Gold Nami & Nico Robin Heroines Edition Vol.2 ONE PIECE Japanese NM"
MAID_EB05 = "DON!! Card Gold Maid Heroines Edition Vol.2 EB-05 ONE PIECE Card Japanese NM"
NAMI_PRB02 = "DON !! Card Gold Frame Nami ONE PIECE Card The Best Vol.2 PRB-02 Japanese"
SLAB_EB03 = "2025 One Piece JP EB03 Gold Don!! Card Nami 10 PSA"
LEADER_SET = "[PRE-ORDER] One Piece Luffy WT100 Leader + 10 DON!! Set Gold Foil Shonen Jump JP"
NIKE_BUNDLE = "NIKE x ONE PIECE 3 DON!! Cards Set Gomu Mera Ope Japanese Promo NO LUFFY"      # eBay item 366683562606
NIKE_GOMU = "ONE PIECE Card Game DON Card Nike Air Max Plus SP Gomu Gomu Promo Sealed Japan"
NIKE_OPE_JA = "One Piece x Nike Air Max Plus Ope Ope Don Promo Card (Japanese) Limited Edition"  # eBay item 198667415263
NIKE_OPE_EN = "One Piece x Nike Air Max Plus Ope Ope Don Promo Card (English) Limited Edition"
NIKE_NO_LANGUAGE = "ONE PIECE Card Game DON Card Nike Air Max Plus SP Gomu Gomu Promo (SEALED)"   # US$104.99 under the English card
OP18_GOLD_ALT = ["DON!! Card (Alternate Art) (Gold) [OP18] DON!! NM", "DON!! Card OP18 GOLD ALTERNATE ART FOIL NM English"]


def why(title, key, price=30.0, graded=False, **kw):
    return ec.sale_why(title, price, dict(TG[key], **kw), graded)


class Guards(unittest.TestCase):
    """Behaviour that is right today. A change that breaks one of these has made matching worse."""

    def test_the_law_gold_don_from_prb01_is_never_the_eb05_gold_don(self):
        # Lee, 19 Dec: "how has this card showed up on the eb05 gold don" (eBay item 147196562754)
        self.assertEqual(why(LAW_PRB01, "t:728606"), "version")
        self.assertIsNone(why(LAW_PRB01, "t:620001"))

    def test_the_saved_eb05_gold_don_entry_cleans_down_to_its_own_card(self):
        # the entry as it was saved on 18 Dec: every gold DON!! on eBay under one card
        sales = [{"title": t, "price": p, "sold": "2026-12-18", "url": f"https://www.ebay.com/itm/14719656275{i}"}
                 for i, (t, p) in enumerate([(LEADER_SET, 85.0), (LAW_PRB01, 79.71), (ROBIN_EB05, 24.0), (MAID_EB05, 27.55),
                                             (NAMI_PRB02, 52.72), (SLAB_EB03, 50.53)])]
        items = {"t:728606": {"q": "one piece DON Card Gold", "at": "2026-12-18T21:47+00:00", "count": 39, "median": 28.68, "sales": sales}}
        ec.clean_old(items, TG)
        self.assertEqual([s["title"] for s in items["t:728606"]["sales"]], [ROBIN_EB05])
        self.assertEqual((items["t:728606"]["count"], items["t:728606"]["median"]), (1, 24.0))

    def test_the_two_gold_dons_of_one_set_are_told_apart(self):
        self.assertEqual((why(ROBIN_EB05, "t:728606"), why(ROBIN_EB05, "t:728607")), (None, "version"))
        self.assertEqual((why(MAID_EB05, "t:728606"), why(MAID_EB05, "t:728607")), ("version", None))

    def test_slabs_lots_and_preorders_are_not_a_raw_don(self):
        self.assertEqual(why(SLAB_EB03, "t:728606"), "flag")
        self.assertEqual(why(LEADER_SET, "t:728606"), "junk")

    def test_another_printing_of_the_number_is_never_this_card(self):
        plain, aa, sp, manga = "t:454534", "t:485265", "t:527035", "t:587966"
        self.assertEqual(why("One Piece Nami OP01-016 Alt Art Romance Dawn English", plain, 2.0), "version")
        self.assertEqual(why("One Piece Nami OP01-016 R Romance Dawn English NM", aa, 58.0), "version")
        self.assertEqual(why("One Piece Nami OP01-016 SP Special Card English", aa, 58.0), "version")
        self.assertEqual(why("One Piece Nami OP01-016 Manga Rare English", sp, 490.0), "version")
        self.assertIsNone(why("One Piece Nami OP01-016 Alt Art Romance Dawn English", aa, 58.0))
        self.assertIsNone(why("One Piece Nami OP01-016 Manga Rare English", manga, 1900.0))

    def test_a_plain_title_at_another_printings_price_is_that_printing(self):
        # "EB03-024 R Foil" selling at the alt art's price is the alt art (12 Dec 2026)
        self.assertEqual(why("Bandai One Piece Card Game Nefeltari Vivi EB03-024 R Foil Blocker 4000 EN", "t:672767", 36.0), "price")
        self.assertIsNone(why("Bandai One Piece CCG Nefeltari Vivi EB03-024  SR", "t:672767", 13.0))

    def test_language_keeps_english_and_japanese_sales_apart(self):
        self.assertEqual(why("One Piece Nami OP01-016 R Japanese Romance Dawn", "t:454534", 2.0), "language")
        self.assertEqual(why("One Piece Nami OP01-016 R English Romance Dawn", "j:OP01-016", 2.0), "language")
        self.assertIsNone(why("ONE PIECE Nami OP01-016 R Japanese", "j:OP01-016", 2.0))

    def test_a_slab_is_not_a_raw_sale_and_a_raw_card_is_not_a_slab_sale(self):
        self.assertEqual(why("One Piece Nami OP01-016 Alt Art PSA 10 GEM MINT", "t:485265", 300.0), "flag")
        self.assertIsNone(why("One Piece Nami OP01-016 Alt Art PSA 10 GEM MINT", "t:485265", 300.0, graded=True))

    def test_lots_proxies_and_damaged_cards_are_out(self):
        for title in ("One Piece Nami OP01-016 Alt Art x4 playset", "One Piece Nami OP01-016 Alt Art PROXY custom card",
                      "One Piece Nami OP01-016 Alt Art damaged creased", "One Piece lot OP01-016 Nami OP01-017 Nico Robin Alt Art"):
            self.assertIsNotNone(why(title, "t:485265", 58.0), title)

    def test_a_sale_with_no_card_number_is_never_counted(self):
        self.assertEqual(why("Nefeltari Vivi  Alt-art", "t:672768", 40.0), "number")

    def test_a_plain_japanese_listing_gets_no_live_sold_check(self):
        # sellers leave "parallel" out of titles, so a plain Japanese pool mixes in dearer printings (16 Dec 2026)
        x = {"lang": "ja", "num": "EB05-055", "title": "ONE PIECE Nami EB05-055 SR Japanese"}
        self.assertTrue(tp.plain_ja(x))
        checks = {tp.check_key(x): {"at": 1e12, "sales": [["2026-12-18", 71.5]] * 14}}
        self.assertIsNone(tp.sold_for(x, 2, {"items": {}}, checks, 1.5, 1e12))

    def test_a_board_check_is_only_given_to_a_card_when_one_version_has_those_words(self):
        vers = cs.versions(JP, CAT)
        checks = {"ja|EB05-055|aa": {"at": 1e12, "q": "q", "sales": [["2026-12-18", 80.0]] * 6}}
        items, skipped = cs.build(checks, vers, {"items": {}}, {}, 1e12)
        self.assertEqual((items, skipped["shared"]), ({}, 1))


class KnownFailures(unittest.TestCase):
    """What the audit found wrong or undecided. Each test states the behaviour we want; the ones still marked
    @unittest.expectedFailure fail today, and the marker keeps the suite green. Do not delete a marker without the
    fix: unittest flags an unexpected success. Fixed on 20 Dec 2026 (markers removed): the Nike DON!! title check,
    the OP18 gold alt art DON!!, and checked sold prices carrying their sales. Later the same day, with
    printing_identity.py, the last three (one sale counted for two parallels, a live check shared by two parallels, an
    English listing valued as the cheapest printing) were each investigated and are ordinary tests now: none is left."""

    def test_nike_don_cards_have_a_title_check(self):
        """Cards outside TCGplayer (extra_cards.json, ids "x-…") are skipped by don_targets, so their sales are never
        checked: the three-card Nike bundle (eBay 366683562606) is saved as a sale of each of the three cards."""
        t = ec.target_of("t:x-nike-gomu-ja", TG)
        self.assertIsNotNone(t, "no title check exists for this card")
        self.assertIsNotNone(ec.sale_why(NIKE_BUNDLE, 18.99, t))
        self.assertIsNone(ec.sale_why(NIKE_GOMU, 108.13, t))

    def test_a_japanese_nike_don_is_not_a_sale_of_the_english_one(self):
        """eBay 198667415263 "… Ope Ope Don Promo Card (Japanese)" is saved under both the Japanese and the English card."""
        t = ec.target_of("t:x-nike-ope-en", TG)
        self.assertIsNotNone(t, "no title check exists for this card")
        self.assertIsNotNone(ec.sale_why(NIKE_OPE_JA, 45.0, t))

    def test_one_sale_is_not_counted_for_two_japanese_parallels(self):
        """Parallel 1 and Parallel 2 of EB05-055 are different drawings, but a title only says "parallel". The same
        sale used to be accepted for both, so both cards showed one price (US$14.36 from 58 sales on 16 Dec).
        Fixed 20 Dec 2026 (printing_identity.py): a sale the title can't place on one printing is "ambiguous" until
        its own photo settles it, and is counted for neither."""
        title = "ONE PIECE Nami EB05-055 SR Parallel Japanese Heroines Edition Vol.2"
        ok = [k for k in ("j:EB05-055_p1", "j:EB05-055_p2") if ec.sale_ok(title, 14.0, TG[k])]
        self.assertEqual(ok, [], f"accepted as a sale of {ok}")
        self.assertEqual({ec.sale_why(title, 14.0, TG[k]) for k in ("j:EB05-055_p1", "j:EB05-055_p2")}, {"ambiguous"})
        self.assertEqual(ec.version_entry([{"title": title, "price": 14.0, "last_sold": "2026-12-01"}], TG["j:EB05-055_p1"])["held"], "unproven")

    def test_two_parallels_never_share_a_live_sold_check(self):
        """top_pick.check_key is number + version words, so one live check pools both parallels' sales. First written
        as "the key must include the photo-matched printing". Investigated 20 Dec 2026: a per-printing key would not
        help, because the check's sales are still chosen by title and so are the same pool under two names. What is
        enforced instead: a pooled check is NEVER used for a number whose words fit several printings. With no photo
        answer the listing has no sold value at all; with one (pcheck.k) it is valued on that printing's own sweep
        entry, which must itself be proven sale by sale ("xp")."""
        ident = pid.Catalogue(CAT, JP)
        a = {"lang": "ja", "num": "EB05-055", "title": "Nami EB05-055 SR Parallel Japanese", "pcheck": {"v": "match", "name": "Nami (Parallel 1)"}}
        check = {"at": 1e9, "sales": [["2026-12-18", 14.0 + i] for i in range(8)]}
        checks = {tp.check_key(a): check}
        day = "2026-12-18"
        items = {"j:EB05-055_p1": {"v": 2, "xp": 1, "pv": 6, "count": 6, "median": 12.0, "newest": day},
                 "j:EB05-055_p2": {"v": 2, "xp": 1, "pv": 5, "count": 5, "median": 40.0, "newest": day}}
        comps = {"items": items, "ident": ident}
        now = 1e9 + 3600
        self.assertTrue(tp.sold_for(a, 2, {"items": {}}, checks, 1.5, now))             # the old behaviour: pooled check used
        self.assertIsNone(tp.sold_for(a, 2, comps, checks, 1.5, now))                   # now: which parallel? no value
        self.assertIn("several printings", tp.printing_unconfirmed(a, comps))
        import calendar
        import time
        now = calendar.timegm(time.strptime("2026-12-19", "%Y-%m-%d"))
        one = tp.sold_for(dict(a, pcheck={"v": "match", "k": "j:EB05-055_p1"}), 2, comps, checks, 1.5, now)
        two = tp.sold_for(dict(a, pcheck={"v": "match", "k": "j:EB05-055_p2"}), 2, comps, checks, 1.5, now)
        self.assertEqual((one["median"], one["src"], two["median"], two["src"]), (18.0, "sweep", 60.0, "sweep"))
        # ...and an unproven sweep entry never gets that far: the guard holds it
        safe, held = pid.guard({"j:EB05-055_p1": {"v": 2, "count": 58, "median": 14.36}}, ident)
        self.assertEqual((safe, held), ({}, {"j:EB05-055_p1": "twins"}))

    def test_an_english_listing_that_names_no_printing_is_not_picked_as_the_cheapest_one(self):
        """ebay_value.en_value takes the cheapest product that shares the title's words (the US$0.49 starter-deck Nami
        for any plain "Nami OP01-016"). Lee, 20 Dec 2026: "Never assign ambiguous sales to a printing simply because
        it is the cheapest or most common version." en_value still gives that cautious provisional value (it can
        never invent a deal), but the listing is now ambiguous everywhere it matters: it can't be a Top pick, Solid
        value or board row, and no sold check is used for it, until its photo names the printing it is valued as."""
        idx = ev.catalog_index(CAT)
        title = "One Piece Nami OP01-016 R Romance Dawn English NM"
        (_market, key, _name), _num = ev.en_value(idx, title)
        self.assertEqual(ev.en_fits(idx, title), 2)
        comps = {"items": {}, "ident": pid.Catalogue(CAT, JP)}
        x = {"lang": "en", "num": "OP01-016", "title": title, "card": key, "lang_by": "title", "seller": ["100", 500], "total": 1.0}
        self.assertIn("several printings", tp.printing_unconfirmed(x, comps))
        self.assertIn("printing not confirmed", tp.solid(x, {}, comps, 1.5, 1e9)[1])
        self.assertIn("printing not confirmed", tp.assess(x, 2, {}, comps, 1.5, 1e9)[1])
        self.assertIsNone(tp.printing_unconfirmed(dict(x, pcheck={"v": "match", "k": key}), comps))      # the photo is that printing
        self.assertIsNotNone(tp.printing_unconfirmed(dict(x, pcheck={"v": "match", "k": "t:454534"}), comps))

    def test_a_checked_sold_price_carries_the_sales_it_was_made_from(self):
        """checked_sold.entry keeps the median and count but not the sales, and the card page only shows "Last sold"
        and the price guide when an entry has a sales list: 16 of 16 such cards on 19 Dec show a price with no evidence."""
        e = cs.entry({"at": 1e9, "q": "q", "sales": [["2026-12-18", 30.0 + i] for i in range(6)]}, 1797700000)
        self.assertTrue(e.get("sales"))

    def test_the_op18_gold_alt_art_don_accepts_its_own_sales(self):
        """Found by this audit in the 19 Dec DON!! check, before its first run. The OP18 alt art DON!! is listed in
        DON_ART as "Luffy live", so a title must say "luffy" or "live". Sellers write "OP18 Gold Alternate Art":
        the card's own sales are rejected (all 10 saved ones, 4 of them plainly this card). Safe side, but the card
        loses its price. Wanted: set code + gold + alt art is enough when no other DON!! of the set fits those words."""
        for title in OP18_GOLD_ALT:
            self.assertIsNone(why(title, "t:735289", 4.0), title)


class NikeDonCards(unittest.TestCase):
    """The title check for cards outside TCGplayer (20 Dec 2026), on the sales saved on 18 Dec."""

    def why(self, title, key, graded=False):
        return ec.sale_why(title, 100.0, TG[key], graded)

    def test_each_card_takes_its_own_sales(self):
        self.assertIsNone(self.why(NIKE_GOMU, "t:x-nike-gomu-ja"))
        self.assertIsNone(self.why("Nike ONE PIECE TCG Gomu Gomu DON!! Card Japanese Promo Unopened Tokyo 2026 rare", "t:x-nike-gomu-ja"))
        self.assertIsNone(self.why("PRESALE Promo Card Nike x ONE PIECE TCG Mera Mera DON!! Ace (JPN)", "t:x-nike-mera-ja"))
        self.assertIsNone(self.why(NIKE_OPE_JA, "t:x-nike-ope-ja"))
        self.assertIsNone(self.why(NIKE_OPE_EN, "t:x-nike-ope-en"))
        self.assertIsNone(self.why("Nike One Piece Ope Ope DON!! Trafalgar Law Promo EN sealed brand new", "t:x-nike-ope-en"))

    def test_the_three_card_bundle_is_no_cards_sale(self):
        for k in ("t:x-nike-gomu-ja", "t:x-nike-mera-ja", "t:x-nike-ope-ja"):
            self.assertEqual(self.why(NIKE_BUNDLE, k), "junk", k)

    def test_another_card_of_the_set_is_not_this_card(self):
        self.assertEqual(self.why(NIKE_GOMU, "t:x-nike-mera-ja"), "version")
        self.assertEqual(self.why(NIKE_OPE_JA, "t:x-nike-gomu-ja"), "version")

    def test_the_language_has_to_be_said_and_be_the_cards(self):
        self.assertEqual(self.why(NIKE_OPE_JA, "t:x-nike-ope-en"), "language")
        self.assertEqual(self.why(NIKE_OPE_EN, "t:x-nike-ope-ja"), "language")
        self.assertEqual(self.why("One Piece X Nike Air Max Plus Ope Ope DON!! Promo Card", "t:x-nike-ope-en"), "language")
        self.assertEqual(self.why(NIKE_NO_LANGUAGE, "t:x-nike-gomu-ja"), "language")

    def test_damaged_cards_slabs_and_other_things_are_out(self):
        self.assertEqual(self.why("Bandai One Piece Card Game Ope Ope No Mi Nike DON!! Card Holo English DAMAGED", "t:x-nike-ope-en"), "junk")
        self.assertEqual(self.why("Nike One Piece Ope Ope DON!! English PSA 10", "t:x-nike-ope-en"), "flag")
        self.assertIsNone(self.why("Nike One Piece Ope Ope DON!! English PSA 10", "t:x-nike-ope-en", graded=True))
        self.assertEqual(self.why("Nike Air Max Plus One Piece Ope Ope shoes English size 10", "t:x-nike-ope-en"), "number")
        self.assertEqual(self.why("One Piece Ope Ope no Mi DON!! card English", "t:x-nike-ope-en"), "version")     # not the Nike one

    def test_saved_entries_are_cleaned_and_looked_up_again(self):
        sales = [{"title": t, "price": p, "sold": "2026-12-18", "url": f"https://www.ebay.com/itm/36668356260{i}"}
                 for i, (t, p) in enumerate([(NIKE_BUNDLE, 18.99), (NIKE_GOMU, 108.13), (NIKE_NO_LANGUAGE, 104.99)])]
        items = {"t:x-nike-gomu-ja": {"q": "nike one piece gomu gomu don card", "at": "2026-12-18T21:47+00:00", "always": True,
                                      "count": 5, "median": 108.13, "sales": sales, "v": 2}}
        ec.clean_old(items, TG)
        e = items["t:x-nike-gomu-ja"]
        self.assertEqual(([s["title"] for s in e["sales"]], e["count"], e["always"]), ([NIKE_GOMU], 1, True))
        # 20 Dec 2026: every sale left passed today's title check, so the entry shows now (v at the card's check)
        # instead of staying hidden; "cleaned" still puts it first in line for a full lookup (ebay_comps.main's age())
        self.assertEqual((e["v"], e["cleaned"]), (TG["t:x-nike-gomu-ja"]["jv"], 1))
        ec.clean_old(items, TG)                                          # and a second run leaves it alone
        self.assertEqual(items["t:x-nike-gomu-ja"]["count"], 1)


class Op18GoldAltDon(unittest.TestCase):
    """20 Dec 2026: a set's one gold alt art DON!! is known by set + gold + "alt art"; the character isn't needed."""

    def test_its_own_sales_count(self):
        for title in OP18_GOLD_ALT + ["DON!! Card (Alternate Art) (Gold) The Dominance of God DON!! Foil NM"]:
            self.assertIsNone(why(title, "t:735289", 4.0), title)

    def test_a_title_that_doesnt_say_alt_art_still_needs_the_character(self):
        # "OP18 Gold Don" could be the set's plain gold one or the alt art
        self.assertEqual(why("One Piece TCG - OP18 Gold Don ENG NM/M", "t:735289", 4.5), "version")
        self.assertIsNone(why("One Piece OP18 Gold DON!! Luffy live", "t:735289", 4.5))

    def test_other_sets_and_the_plain_gold_one_stay_out(self):
        self.assertEqual(why("Namco One Piece CCG DON!! Card OP17 Luffy & Loki Alt Art Gold Foil", "t:735289", 10.0), "version")
        self.assertEqual(why("One Piece CCG Don!! Card Nami EB05 Alt Art Full Art Foil English GOLD", "t:735289", 20.0), "version")
        self.assertEqual(why("DON!! Card OP18 ALTERNATE ART FOIL NM English", "t:735289", 1.0), "version")      # not gold
        self.assertEqual(why(OP18_GOLD_ALT[1], "t:735288", 4.0), "version")                                     # the plain gold one

    def test_eb05_is_unchanged(self):
        self.assertEqual((why(ROBIN_EB05, "t:728606"), why(ROBIN_EB05, "t:728607")), (None, "version"))
        self.assertEqual((why(MAID_EB05, "t:728606"), why(MAID_EB05, "t:728607")), ("version", None))
        self.assertEqual(why(LAW_PRB01, "t:728606"), "version")


if __name__ == "__main__":
    unittest.main()
