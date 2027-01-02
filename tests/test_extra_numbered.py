"""Hand-added numbered cards (1 Jan 2027). No network.

The one in extra_cards.json today is the English P-163 Dracule Mihawk (Pirates Party 2027 Vol. 1). The Japanese P-163,
P-158 and the Promotion Pack Vol. 10 versions went into jp_extra_cards.json the same day (tests/test_promo_gaps.py),
and the Nike Monkey.D.Luffy is in extra_cards.json without a number; the Japanese, "must" and "say_lang" rules are
tested here on cards of this file's own (MORE), so they hold for the next card that needs them.

What has to hold:
  - their catalogue rows keep an empty number field (so every by-number job leaves them alone) and carry the
    language, the official card that replaced them and their number in the three fields after the price history;
  - a hand-added card retires by itself once TCGplayer / Bandai's list has it, and is no longer looked up;
  - a sale counts only for exactly that printing (Lee, 12 Dec 2026): its number alone in the title, the words that
    set the printing apart, and its language.

Run:  python -m unittest tests.test_extra_numbered -v
"""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import ebay_comps as ec  # noqa: E402
import market_catalog as mc  # noqa: E402

with open(os.path.join(ROOT, "extra_cards.json"), encoding="utf-8") as _f:
    REAL = json.load(_f)
# cards of the kinds the rules cover, beside the real file's
MORE = [
    {"id": "x-p163-ja", "set": "x-new", "num": "P-163", "name": "Dracule Mihawk (Japan event promo) (Japanese)", "rarity": "PR", "kind": "card",
     "lang": "JP", "q": "one piece P-163 dracule mihawk", "ebay_lang": "ja", "until": {"jp": "P-163"}},
    {"id": "x-p158-ja", "set": "x-new", "num": "P-158", "name": "Minotaur (Promotion Pack Vol. 10) (Japanese)", "rarity": "PR", "kind": "card",
     "lang": "JP", "q": "one piece P-158 minotaur", "ebay_lang": "ja", "until": {"jp": "P-158"}},
    {"id": "x-pp10-op09-102-ja", "set": "x-new", "num": "OP09-102", "name": "Professor Clover (Promotion Pack Vol. 10) (Japanese)", "rarity": "PR",
     "kind": "card", "lang": "JP", "q": "one piece OP09-102 promotion pack vol.10", "ebay_lang": "ja", "must": ["promotion|promo", "10|vol10"],
     "until": {"jp_src": "OP09-102", "words": "promotion pack vol. 10"}},
    {"id": "x-luffy-en", "set": "x-new", "num": "P-099", "name": "Monkey.D.Luffy (Nike collaboration)", "rarity": "PR", "kind": "card", "lang": "EN",
     "q": "nike one piece luffy P-099 english", "must": ["nike"], "say_lang": True, "until": {"en": "P-099", "words": "nike"}},
    {"id": "x-luffy-ja", "set": "x-new", "num": "P-099", "name": "Monkey.D.Luffy (Nike collaboration) (Japanese)", "rarity": "PR", "kind": "card",
     "lang": "JP", "q": "nike one piece luffy P-099", "ebay_lang": "ja", "must": ["nike"], "until": {"jp_src": "P-099", "words": "nike|ナイキ"}},
]
EXTRA = {"sets": REAL["sets"], "cards": REAL["cards"] + MORE}
# market_catalog.json rows: [id, set, number, name, rarity, kind, market, low, history]
TCG = [["597046", "1", "OP09-102", "Professor Clover", "R", "card", 0.13, 0.05, []],
       ["714352", "2", "P-099", "Monkey.D.Luffy (4th Anniversary Treasure Campaign Pack)", "PR", "card", 3.22, 2.0, []],
       ["675737", "2", "P-099", "Monkey.D.Luffy (Event Pack Vol. 8)", "PR", "card", 6.19, 5.0, []]]
# jp_catalog.json rows: [id, set, number, name, rarity, Japanese name, English product, match, version, source, Bandai's wording]
JP = [["OP09-102", "jp1", "OP09-102", "Professor Clover", "R", "クローバー博士", "597046", 0, ""],
      ["P-099", "jp2", "P-099", "Monkey.D.Luffy", "P", "モンキー・D・ルフィ", "", 0, "", "Meetup event Jul 2025 prize", "交流会 2025年7月開催記念品"]]


def card(cid):
    return next(x for x in EXTRA["cards"] if x["id"] == cid)


def catalogue(rows=TCG, jp=JP):
    return {"sets": [], "cards": [list(r) for r in rows] + mc.extra_rows(EXTRA, rows, jp)}


class TheList(unittest.TestCase):
    def test_every_card_is_complete(self):
        sets = {s["id"] for s in REAL["sets"]}
        ids = [x["id"] for x in REAL["cards"]]
        self.assertEqual(len(ids), len(set(ids)))
        for x in REAL["cards"]:
            self.assertTrue(x["id"].startswith("x-") and x["set"] in sets and x.get("q") and x.get("lang") in ("EN", "JP"), x["id"])
            self.assertEqual(x["lang"] == "JP", x.get("ebay_lang") == "ja", x["id"])
            if x.get("num"):
                self.assertTrue(x.get("until"), x["id"])                       # a numbered card will reach the official lists one day
                self.assertEqual(x["lang"] == "JP", "(japanese)" in x["name"].lower(), x["id"])

    def test_the_english_p163_is_there(self):
        x = next(c for c in REAL["cards"] if c["id"] == "x-p163-en")
        self.assertEqual((x["num"], x["lang"], x["until"]), ("P-163", "EN", {"en": "P-163"}))
        self.assertTrue(x["img"].startswith("https://en.onepiece-cardgame.com/"))
        self.assertFalse([c["id"] for c in REAL["cards"] if c.get("lang") == "JP" and c.get("num")])   # Japanese numbered cards live in jp_extra_cards.json


class Rows(unittest.TestCase):
    def test_number_field_stays_empty_and_the_number_rides_at_the_end(self):
        rows = {r[0]: r for r in mc.extra_rows(EXTRA, TCG, JP)}
        for r in rows.values():
            self.assertEqual(len(r), 12)
            self.assertEqual(r[2], "")                       # by-number jobs (targets, deck prices, supply…) never see them
            self.assertEqual(r[10], "")                      # nothing official yet
        self.assertEqual(rows["x-p163-ja"][9:], ["JP", "", "P-163"])
        self.assertEqual(rows["x-nike-gomu-en"][9:], ["EN", "", ""])

    def test_main_writes_them_and_retires_against_the_days_prices(self):
        item = {"g": "1", "num": "P-163", "n": "Dracule Mihawk (Pirates Party 2027 Vol. 1)", "r": "PR", "t": "card", "m": 9.0, "l": 8.0, "h": []}
        with tempfile.TemporaryDirectory() as d:
            src, out = os.path.join(d, "p.json"), os.path.join(d, "c.json")
            for items, want in (({}, ""), ({"730000": item}, "t:730000")):
                with open(src, "w") as f:
                    json.dump({"day": 740000, "groups": {}, "items": items}, f)
                mc.main(src, out)                            # no jp_catalog.json beside the output: read as an empty list
                with open(out, encoding="utf-8") as f:
                    got = {r[0]: r for r in json.load(f)["cards"]}
                self.assertEqual(got["x-p163-en"][9:], ["EN", want, "P-163"])


class Retiring(unittest.TestCase):
    def test_nothing_official_yet(self):
        for x in EXTRA["cards"]:
            self.assertEqual(mc.retire(x, TCG, JP), "", x["id"])

    def test_english_card_on_tcgplayer(self):
        rows = TCG + [["730001", "2", "P-163", "Dracule Mihawk (Pirates Party 2027 Vol. 1) (Winner)", "PR", "card", 90.0, 80.0, []],
                      ["730000", "2", "P-163", "Dracule Mihawk (Pirates Party 2027 Vol. 1)", "PR", "card", 9.0, 8.0, []],
                      ["730002", "2", "P-163", "Pirates Party 2027 Vol. 1 Pack", "", "sealed", 5.0, 4.0, []]]
        self.assertEqual(mc.retire(card("x-p163-en"), rows, JP), "t:730000")        # the plain one, not the Winner stamp or a pack
        self.assertEqual(mc.retire(card("x-p163-ja"), rows, JP), "")                # the Japanese card waits for Bandai's list

    def test_words_have_to_be_there(self):
        self.assertEqual(mc.retire(card("x-luffy-en"), TCG, JP), "")                # P-099 has other English printings
        rows = TCG + [["731000", "2", "P-099", "Monkey.D.Luffy (NIKE Collaboration Tournament)", "PR", "card", 40.0, 30.0, []]]
        self.assertEqual(mc.retire(card("x-luffy-en"), rows, JP), "t:731000")

    def test_japanese_card_by_id(self):
        jp = JP + [["P-158", "jp2", "P-158", "Minotaur", "P", "ミノタウロス", "", 0, "", "Promotion Pack Vol. 10", "プロモーションパックVol.10"]]
        self.assertEqual(mc.retire(card("x-p158-ja"), TCG, jp), "j:P-158")

    def test_japanese_version_by_its_source(self):
        x = card("x-pp10-op09-102-ja")
        self.assertEqual(mc.retire(x, TCG, JP), "")                                 # the plain card isn't it
        jp = JP + [["OP09-102_p1", "jp2", "OP09-102", "Professor Clover", "R", "クローバー博士", "", 0, "Promo", "Standard Battle Pack Vol. 19", "スタンダードバトルパックVol.19"],
                   ["OP09-102_p2", "jp2", "OP09-102", "Professor Clover", "R", "クローバー博士", "", 0, "Promo", "Promotion Pack Vol. 10", "プロモーションパックVol.10"]]
        self.assertEqual(mc.retire(x, TCG, jp), "j:OP09-102_p2")                    # whatever id Bandai gives it
        nike = JP + [["P-099_p1", "jp2", "P-099", "Monkey.D.Luffy", "P", "モンキー・D・ルフィ", "", 0, "Promo", "プレミアムカードコレクション ナイキ", "プレミアムカードコレクション ナイキ"]]
        self.assertEqual(mc.retire(card("x-luffy-ja"), TCG, nike), "j:P-099_p1")        # untranslated wording still matches


class SoldCheck(unittest.TestCase):
    def setUp(self):
        self.cat = catalogue()
        jpc = ec.jp_cards({"cards": JP}, self.cat)
        self.tg = ec.targets(self.cat, jpc)                       # the real file's cards, as the job builds them
        self.tg.update(ec.extra_targets(self.cat, EXTRA))         # + this file's own

    def why(self, title, key, graded=False):
        return ec.sale_why(title, 10.0, ec.target_of(key, self.tg), graded)

    def test_every_new_card_has_its_own_check(self):
        for x in EXTRA["cards"]:
            t = ec.target_of("t:" + x["id"], self.tg)
            self.assertTrue(t and t.get("extra"), x["id"])
            if x.get("num"):
                self.assertEqual(t["extra"]["num"], x["num"])
        self.assertTrue(ec.target_of("t:x-p163-ja", self.tg)["extra"]["say"])
        self.assertFalse(ec.target_of("t:x-p163-en", self.tg)["extra"]["say"])

    def test_by_number_targets_are_untouched(self):
        with_, without = self.tg, ec.targets({"sets": [], "cards": [list(r) for r in TCG]}, ec.jp_cards({"cards": JP}, {"sets": [], "cards": TCG}))
        for k in ("t:597046", "t:714352", "t:675737"):
            self.assertEqual(with_[k]["others"], without[k]["others"], k)           # no new sibling printings for the real cards

    def test_p163_english(self):
        k = "t:x-p163-en"
        self.assertIsNone(self.why("One Piece Card Game Dracule Mihawk P-163 Leader Promo Pirates Party 2027", k))
        self.assertIsNone(self.why("Dracule Mihawk P-163 Promo ENG NM One Piece TCG", k))
        self.assertEqual(self.why("Dracule Mihawk P-163 Promo Japanese One Piece Card", k), "language")
        self.assertEqual(self.why("Dracule Mihawk OP14-020 Leader Alt Art", k), "number")
        self.assertEqual(self.why("Mr.Prince P-162 + Dracule Mihawk P-163 Pirates Party promos", k), "number")
        self.assertEqual(self.why("Dracule Mihawk P-163 Promo x4 playset", k), "junk")
        self.assertEqual(self.why("PSA 10 Dracule Mihawk P-163 Promo", k), "flag")

    def test_p163_japanese_has_to_say_so(self):
        k = "t:x-p163-ja"
        self.assertIsNone(self.why("ONE PIECE Card Game Dracule Mihawk P-163 Promo Japanese", k))
        self.assertIsNone(self.why("ワンピースカード ジュラキュール・ミホーク P-163 プロモ", k))
        self.assertEqual(self.why("Dracule Mihawk P-163 Leader Promo One Piece Card", k), "language")     # no language: reads as English
        self.assertEqual(self.why("Dracule Mihawk P-163 Promo English", k), "language")

    def test_promotion_pack_version_needs_its_words(self):
        k = "t:x-pp10-op09-102-ja"
        self.assertIsNone(self.why("Professor Clover OP09-102 Promotion Pack Vol.10 Japanese One Piece", k))
        self.assertIsNone(self.why("One Piece Card Japanese OP09-102 Clover Promo Pack Vol 10", k))
        self.assertEqual(self.why("Professor Clover OP09-102 R Japanese One Piece Card", k), "version")    # the plain card
        self.assertEqual(self.why("Professor Clover OP09-102 Promo Japanese", k), "version")               # which promo isn't said
        self.assertEqual(self.why("Professor Clover OP09-102 Promotion Pack Vol.10", k), "language")
        self.assertEqual(self.why("Otama OP16-081 Promotion Pack Vol.10 Japanese", k), "number")

    def test_a_collaboration_card_each_language_is_its_own_card(self):
        ja, en = "t:x-luffy-ja", "t:x-luffy-en"
        t1 = "Nike x ONE PIECE Card Game Monkey D. Luffy P-099 Promo Japanese"
        t2 = "Nike One Piece Monkey.D.Luffy P-099 Promo English"
        self.assertIsNone(self.why(t1, ja))
        self.assertIsNone(self.why(t2, en))
        self.assertEqual(self.why(t1, en), "language")
        self.assertEqual(self.why(t2, ja), "language")
        self.assertEqual(self.why("Nike One Piece Monkey D. Luffy P-099 Promo Card", en), "language")      # Japanese copies are the common ones
        self.assertEqual(self.why("Monkey D. Luffy P-099 Event Pack Vol. 8 English", en), "version")        # another P-099
        self.assertIn(self.why("Nike One Piece 34 card set 30 DON + 4 Luffy P-099 Japanese", ja), ("junk", "flag"))   # the whole set isn't one card

    def test_nike_cards_as_before(self):
        self.assertIsNone(self.why("Nike ONE PIECE TCG Gomu Gomu DON!! Card Japanese Promo Unopened Tokyo 2026 rare", "t:x-nike-gomu-ja"))
        self.assertEqual(self.why("One Piece X Nike Air Max Plus Ope Ope DON!! Promo Card", "t:x-nike-ope-en"), "language")
        self.assertFalse(ec.target_of("t:x-nike-luffy-ja", self.tg)["extra"].get("num"))        # no number on it: its own name check
        self.assertIsNone(self.why("Nike x ONE PIECE Monkey D Luffy Card Japanese Promo", "t:x-nike-luffy-ja"))
        self.assertEqual(self.why("Nike ONE PIECE Gomu Gomu DON!! Card Luffy Japanese", "t:x-nike-luffy-ja"), "version")

    def test_a_retired_card_is_not_looked_up(self):
        rows = TCG + [["730000", "2", "P-163", "Dracule Mihawk (Pirates Party 2027 Vol. 1)", "PR", "card", 9.0, 8.0, []]]
        cat = catalogue(rows)
        self.assertEqual(ec.extra_retired(cat), {"x-p163-en"})
        tg = ec.targets(cat, {})
        self.assertIsNone(ec.target_of("t:x-p163-en", tg))
        self.assertTrue(ec.extra_targets(cat, EXTRA).get("t:x-p163-ja"))
        self.assertEqual(tg["t:730000"]["others"], [])                              # and it is no sibling of the official card


if __name__ == "__main__":
    unittest.main()
