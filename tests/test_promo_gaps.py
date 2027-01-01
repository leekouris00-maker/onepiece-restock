"""Promo gaps (1 Jan 2027): Japanese cards added by hand until Bandai's list has them (jp_extra_cards.json),
the Nike Monkey.D.Luffy card, and eBay lookups for English prize cards TCGplayer has no price for. No network.

Run:  python -m unittest discover -s tests
"""
import json
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import ebay_comps as ec  # noqa: E402
import jp_catalog as jc  # noqa: E402
import market_catalog as mc  # noqa: E402,F401

PACKS = {"550901": {"raw_title": "プロモーションカード"}, "550109": {"raw_title": "ブースターパック 新たなる皇帝【OP-09】"}}
CATALOG = {"sets": [{"id": "1", "code": "OP09", "name": "Emperors in the New World", "date": "2024-12-13", "kind": "booster"},
                    {"id": "4", "code": "OP-PR", "name": "One Piece Promotion Cards", "date": "", "kind": "promo"}],
           "cards": [["597046", "1", "OP09-102", "Professor Clover", "R", "card", 0.13, 0.05, []],
                     ["727895", "4", "P-160", "Nefeltari Vivi (Pirates Party 2026 Vol. 4)", "PR", "card", 2.26, 1, []]]}
LISTED = {"OP09-102": {"card_id": "OP09-102", "pack_id": "550109", "name": "クローバー博士", "rarity": "Rare"},
          "P-162": {"card_id": "P-162", "pack_id": "550901", "name": "Mr.プリンス", "rarity": "Promo"}}
EXTRA = {"cards": [
    {"id": "P-160", "pack": "550901", "name": "ネフェルタリ・ビビ", "en_name": "Nefeltari Vivi", "rarity": "Promo", "source_ja": "交流会 2026年11月開催記念品"},
    {"id": "P-163", "pack": "550901", "name": "ジュラキュール・ミホーク", "en_name": "Dracule Mihawk", "rarity": "Promo", "source": "Meetup events"},
    {"id": "OP09-102_p1", "pack": "550901", "name": "クローバー博士", "rarity": "Rare", "source_ja": "プロモーションパックVol.10", "guess": True},
    {"id": "P-162", "pack": "550901", "name": "Mr.プリンス", "rarity": "Promo", "source": "ours"},
]}


class JpExtraCards(unittest.TestCase):
    def rows(self, cards=LISTED, extra=EXTRA, sources=None):
        merged, own, notes = jc.merge_extra(cards, PACKS, extra, sources)
        _sets, rows = jc.build(merged, PACKS, CATALOG, sources, own)
        return {r[0]: r for r in rows}, notes, merged

    def test_added_with_name_source_and_promo_set(self):
        rows, _notes, _m = self.rows()
        r = rows["P-163"]
        self.assertEqual(r[1:6], ["jp550901", "P-163", "Dracule Mihawk", "P", "ジュラキュール・ミホーク"])
        self.assertEqual(r[9:], ["Meetup events", ""])

    def test_bandai_wording_is_translated_and_kept(self):
        rows, _n, _m = self.rows()
        self.assertEqual(rows["P-160"][9:], ["Meetup event Nov 2026 prize", "交流会 2026年11月開催記念品"])
        self.assertEqual(rows["P-160"][3], "Nefeltari Vivi")            # the one English card of that number
        self.assertEqual(rows["P-160"][6], "727895")

    def test_pack_version_is_a_promo_version_of_the_card(self):
        rows, _n, _m = self.rows()
        r = rows["OP09-102_p1"]
        self.assertEqual((r[1], r[2], r[3], r[4], r[8]), ("jp550901", "OP09-102", "Professor Clover", "R", "Promo"))
        self.assertEqual(r[9], "Promotion Pack Vol. 10")
        self.assertEqual(rows["OP09-102"][1], "jp550109")               # the regular card is untouched

    def test_the_list_wins_and_says_ours_can_go(self):
        rows, notes, merged = self.rows()
        self.assertEqual(merged["P-162"], LISTED["P-162"])
        self.assertEqual(len(rows["P-162"]), 9)                         # no source from our file
        self.assertTrue(any("P-162" in n and "can be removed" in n for n in notes))

    def test_bandais_own_source_line_wins_over_ours(self):
        rows, _n, _m = self.rows(sources={"P-163": ["交流会 2027年1月開催記念品"]})
        self.assertEqual(rows["P-163"][9:], ["Meetup event Jan 2027 prize", "交流会 2027年1月開催記念品"])

    def test_guessed_id_given_to_another_card_is_left_out(self):
        rows, notes, _m = self.rows(sources={"OP09-102_p1": ["スタンダードバトルパックVol.19"]})
        self.assertNotIn("OP09-102_p1", rows)
        self.assertTrue(any("guessed id is wrong" in n for n in notes))
        rows, notes, _m = self.rows(sources={"OP09-102_p1": ["プロモーションパックVol.10"]})
        self.assertIn("OP09-102_p1", rows)

    def test_guessed_id_on_the_list_asks_for_a_check(self):
        cards = dict(LISTED, **{"OP09-102_p1": {"card_id": "OP09-102_p1", "pack_id": "550901", "name": "クローバー博士", "rarity": "Rare"}})
        _rows, notes, _m = self.rows(cards=cards)
        self.assertTrue(any("OP09-102_p1" in n and "same card" in n for n in notes))

    def test_bad_entries_are_left_out_with_a_note(self):
        bad = {"cards": [{"id": "p163", "pack": "550901", "name": "x"}, {"id": "P-170", "pack": "999", "name": "x"},
                         {"id": "P-171", "pack": "550901", "name": " "}]}
        rows, notes, _m = self.rows(extra=bad)
        self.assertEqual(sorted(rows), ["OP09-102", "P-162"])
        self.assertEqual(len(notes), 3)

    def test_no_file_changes_nothing(self):
        self.assertEqual(jc.load_extra("/nonexistent/none.json"), {})
        merged, own, notes = jc.merge_extra(LISTED, PACKS, {})
        self.assertEqual((merged, own, notes), (LISTED, {}, []))

    def test_the_real_file_is_well_formed(self):
        extra = jc.load_extra()
        self.assertGreaterEqual(len(extra["cards"]), 7)
        packs = dict(PACKS)
        merged, own, notes = jc.merge_extra({}, packs, extra)
        self.assertEqual(notes, [])
        self.assertEqual(len(merged), len(extra["cards"]))
        self.assertEqual(set(own), set(merged))                         # every one says where it came from
        self.assertEqual(len({x["id"] for x in extra["cards"]}), len(extra["cards"]))


def nike_catalog():
    extra = json.load(open(os.path.join(ROOT, "extra_cards.json"), encoding="utf-8"))
    rows = [[x["id"], x["set"], x.get("num", ""), x["name"], x.get("rarity", ""), x.get("kind", "card"), None, None, [], x.get("lang", "")]
            for x in extra["cards"]]
    return {"sets": extra["sets"], "cards": rows}, extra


class NikeLuffy(unittest.TestCase):
    def setUp(self):
        self.cat, self.extra = nike_catalog()
        self.tg = ec.extra_targets(self.cat)

    def why(self, key, title):
        return ec.extra_sale_why(title, self.tg[key])

    def test_both_languages_are_in_the_catalogue_with_a_picture_and_a_search(self):
        by = {x["id"]: x for x in self.extra["cards"]}
        for k in ("x-nike-luffy-ja", "x-nike-luffy-en"):
            self.assertTrue(by[k]["img"].startswith("https://en.onepiece-cardgame.com/"))
            self.assertTrue(by[k]["q"])
            self.assertIn("t:" + k, self.tg)
        self.assertEqual(by["x-nike-luffy-ja"]["ebay_lang"], "ja")
        self.assertEqual(len({x["id"] for x in self.extra["cards"]}), len(self.extra["cards"]))   # no id twice (was a count of 8 until the English P-163 was added)

    def test_its_own_sales_count(self):
        self.assertIsNone(self.why("t:x-nike-luffy-ja", "ONE PIECE Card Game Nike Monkey D Luffy P-099 Japanese Promo"))
        self.assertIsNone(self.why("t:x-nike-luffy-en", "One Piece x Nike Monkey.D.Luffy P-099 English promo card"))

    def test_a_don_card_sale_is_never_the_luffy_card(self):
        self.assertEqual(self.why("t:x-nike-luffy-ja", "Nike One Piece Gomu Gomu DON!! card Monkey D Luffy Japanese"), "version")
        self.assertEqual(self.why("t:x-nike-luffy-ja", "Nike One Piece DON card Monkey D Luffy Japanese"), "version")

    def test_other_luffy_cards_and_the_other_language_are_refused(self):
        self.assertEqual(self.why("t:x-nike-luffy-ja", "One Piece Monkey D Luffy P-099 Event Pack Japanese"), "version")   # no Nike
        self.assertEqual(self.why("t:x-nike-luffy-ja", "Nike One Piece Monkey D Luffy P-099 English"), "language")
        self.assertEqual(self.why("t:x-nike-luffy-en", "Nike One Piece Monkey D Luffy P-099"), "language")               # none said

    def test_the_don_cards_check_is_unchanged_by_the_new_card(self):
        t = self.tg["t:x-nike-gomu-ja"]["extra"]
        self.assertEqual(t["mates"], ["mera", "ope"])                   # Luffy's words are not set-mates of the DON!! cards
        self.assertIsNone(self.why("t:x-nike-gomu-ja", "Nike One Piece Gomu Gomu DON!! card Monkey D Luffy Japanese"))
        self.assertIsNone(self.why("t:x-nike-mera-en", "Nike x One Piece Mera Mera DON!! Portgas D Ace English"))


PROMO_CAT = {
    "sets": [{"id": "1", "code": "OP01", "name": "Romance Dawn", "date": "2022-12-02", "kind": "booster"},
             {"id": "4", "code": "OP-PR", "name": "One Piece Promotion Cards", "date": "", "kind": "promo"}],
    "cards": [
        ["10", "1", "OP01-121", "Yamato", "SEC", "card", 8.0, 7, []],
        ["11", "1", "OP01-121", "Yamato (Parallel)", "SEC", "card", 60.0, 50, []],
        ["12", "4", "OP01-121", "Yamato (Treasure Cup)", "PR", "card", None, 2999.0, []],          # prize card, no market price
        ["20", "1", "OP02-053", "Crocodile", "SR", "card", 2.0, 1, []],
        ["21", "4", "OP02-053", "Crocodile (Offline Regional 2023) [Finalist]", "PR", "card", None, 300, []],
        ["22", "4", "OP02-053", "Crocodile (Online Regional 2023) [Finalist]", "PR", "card", 250.0, 200, []],
        ["30", "4", "P-001", "Monkey.D.Luffy (Treasure Cup)", "PR", "card", 900.0, 800, []],       # has a price: en_sweep's job
        ["31", "1", "OP01-001", "Roronoa Zoro", "L", "card", None, None, []],                      # not a promo set
        ["x-nike-luffy-en", "4", "", "Monkey.D.Luffy (Nike x One Piece) (English)", "P", "card", None, None, [], "EN"],
    ],
}


class PromoSweep(unittest.TestCase):
    def test_unpriced_prize_card_with_words_of_its_own_is_looked_up(self):
        got = {w["id"]: w for w in ec.promo_sweep(PROMO_CAT, set())}
        self.assertEqual(sorted(got), ["t:12"])
        w = got["t:12"]
        self.assertEqual((w["sweep"], w["tier"], w["refresh"], w["graded"]), (True, ec.EN_TIER, ec.PROMO_SWEEP_DAYS, False))
        self.assertIn("OP01-121", w["q"])
        self.assertIn("Treasure Cup", w["q"])

    def test_two_printings_the_title_cannot_tell_apart_are_left_out(self):
        self.assertNotIn("t:21", {w["id"] for w in ec.promo_sweep(PROMO_CAT, set())})

    def test_already_watched_cards_are_skipped(self):
        self.assertEqual(ec.promo_sweep(PROMO_CAT, {"t:12"}), [])

    def test_a_base_card_sale_is_not_the_prize_card(self):
        tg = ec.targets(PROMO_CAT, {})
        t = tg["t:12"]
        self.assertTrue(t["tags"])
        self.assertFalse(any(o[0] == t["tags"] for o in t["others"]))


if __name__ == "__main__":
    unittest.main()
