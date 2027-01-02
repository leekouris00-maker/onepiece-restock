"""Tests for jp_catalog.py (Japanese cards) and the Japanese part of ebay_comps.py. No network.

Run:  python -m unittest discover -s tests
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_comps as ec  # noqa: E402
import jp_catalog as jc  # noqa: E402

CATALOG = {
    "sets": [
        {"id": "1", "code": "OP18", "name": "The Dominance of God", "date": "2026-11-07", "kind": "booster"},
        {"id": "2", "code": "OP18 RE", "name": "The Dominance of God Release Event Cards", "date": "2026-11-07", "kind": "event"},
        {"id": "3", "code": "OP14-EB04", "name": "The Azure Sea's Seven", "date": "2026-01-16", "kind": "booster"},
        {"id": "4", "code": "OP-PR", "name": "One Piece Promotion Cards", "date": "", "kind": "promo"},
        {"id": "5", "code": "OP13", "name": "Carrying On His Will", "date": "2025-11-07", "kind": "booster"},
    ],
    "cards": [
        ["100", "1", "OP18-119", "Saint Shamrock", "SEC", "card", 36.5, 30, []],
        ["101", "1", "OP18-119", "Saint Shamrock (Alternate Art)", "SEC", "card", 66.0, 60, []],
        ["102", "1", "OP18-119", "Saint Shamrock (Alternate Art) (Gold)", "SEC", "card", 471.2, 400, []],
        ["103", "2", "OP18-119", "Saint Shamrock (Release Event)", "SEC", "card", 50.0, 40, []],
        ["200", "3", "OP14-041", "Boa Hancock - OP14-041", "L", "card", 0.27, 0.1, []],
        ["201", "3", "OP14-041", "Boa Hancock - OP14-041 (Alternate Art)", "L", "card", 64.25, 50, []],
        ["300", "4", "P-001", "Monkey.D.Luffy (Promotion Pack 2022)", "P", "card", 13.35, 10, []],
        ["301", "4", "P-001", "Monkey.D.Luffy (Gift Collection 2023)", "P", "card", 58.6, 50, []],
        ["400", "5", "OP13-120", "Sabo (120)", "SEC", "card", 1.48, 1, []],
        ["401", "5", "OP13-120", "Sabo (120) (Parallel)", "SEC", "card", 9.05, 8, []],
        ["402", "5", "OP13-120", "Sabo (120) (Wanted Poster)", "SEC", "card", 93.1, 80, []],
        ["403", "5", "OP13-120", "Sabo (120) (Super Alternate Art)", "SEC", "card", 744.8, 700, []],
    ],
}
PACKS = {"550118": {"raw_title": "ブースターパック 神の支配【OP-18】"}, "550114": {"raw_title": "ブースターパック 蒼海の七傑【OP-14】"},
         "550113": {"raw_title": "ブースターパック 受け継がれる意志【OP-13】"}, "550901": {"raw_title": "プロモーションカード"},
         "550204": {"raw_title": "エクストラブースター EGGHEAD CRISIS【EB-04】"}}


def jp(cid, pack, name="名前", rarity="SecretRare"):
    return {"card_id": cid, "pack_id": pack, "name": name, "rarity": rarity}


CARDS = {c["card_id"]: c for c in [
    jp("OP18-119", "550118", "シャムロック聖"), jp("OP18-119_p1", "550118", "シャムロック聖"), jp("OP18-119_p2", "550118", "シャムロック聖"),
    jp("OP14-041", "550114", "ボア・ハンコック", "Leader"), jp("OP14-041_p1", "550114", "ボア・ハンコック", "Leader"),
    jp("P-001", "550901", "モンキー・D・ルフィ", "Promo"), jp("P-001_p2", "550901", "モンキー・D・ルフィ", "Promo"),
    jp("OP13-120", "550113", "サボ"), jp("OP13-120_p1", "550113", "サボ"), jp("OP13-120_p2", "550113", "サボ"), jp("OP13-120_p3", "550113", "サボ"),
    jp("EB04-001", "550204", "誰か", "Leader"),
]}


class JpCatalogTest(unittest.TestCase):
    def setUp(self):
        self.sets, rows = jc.build(CARDS, PACKS, CATALOG)
        self.rows = {r[0]: r for r in rows}

    def test_sets_get_english_names_and_kinds(self):
        by = {s["id"]: s for s in self.sets}
        self.assertEqual(by["jp550118"]["code"], "OP18")
        self.assertEqual(by["jp550118"]["name"], "The Dominance of God (Japanese)")
        self.assertEqual(by["jp550118"]["kind"], "booster")
        self.assertEqual(by["jp550114"]["name"], "The Azure Sea's Seven (Japanese)")    # OP14-EB04 counts as OP14
        self.assertEqual(by["jp550901"]["kind"], "promo")
        self.assertEqual(by["jp550204"]["name"], "Extra Booster: Egghead Crisis (Japanese)")
        self.assertEqual(by["jp550204"]["kind"], "extra")

    def test_regular_print_matches_english_regular(self):
        r = self.rows["OP18-119"]
        self.assertEqual(r[2:6], ["OP18-119", "Saint Shamrock", "SEC", "シャムロック聖"])
        self.assertEqual((r[6], r[7], r[8]), ("100", 0, ""))
        self.assertEqual(self.rows["OP14-041"][3], "Boa Hancock")          # " - OP14-041" left out of the name
        self.assertEqual(self.rows["OP14-041"][6], "200")

    def test_one_parallel_each_side_matches(self):
        self.assertEqual(self.rows["OP14-041_p1"][6:], ["201", 1, "Parallel"])

    def test_two_parallels_matched_in_price_order_as_a_guess(self):
        self.assertEqual(self.rows["OP18-119_p1"][6:], ["101", 2, "Parallel 1"])   # release event version not counted
        self.assertEqual(self.rows["OP18-119_p2"][6:], ["102", 2, "Parallel 2"])

    def test_more_parallels_not_matched(self):
        for cid in ("OP13-120_p1", "OP13-120_p2", "OP13-120_p3"):
            self.assertEqual(self.rows[cid][6], "")

    def test_promos_need_a_single_english_version(self):
        self.assertEqual(self.rows["P-001"][6], "")
        self.assertEqual(self.rows["P-001_p2"][8], "Promo")
        self.assertEqual(self.rows["P-001"][3], "Monkey.D.Luffy")

    def test_no_english_card_keeps_japanese_name(self):
        self.assertEqual(self.rows["EB04-001"][3], "誰か")
        self.assertEqual(self.rows["EB04-001"][6], "")

    def test_code_and_names(self):
        self.assertEqual(jc.code_of("スタートデッキ 麦わらの一味【ST-01】"), "ST-01")
        self.assertEqual(jc.code_of("プレミアムブースター ONE PIECE CARD THE BEST【PRB-01】"), "PRB-01")
        self.assertEqual(jc.en_name("Nami (OP01-016) (SP)"), "Nami")
        self.assertTrue(jc.is_regular("Sabo (120)"))
        self.assertFalse(jc.is_regular("Sabo (120) (Parallel)"))


class JpCompsTest(unittest.TestCase):
    def setUp(self):
        _, rows = jc.build(CARDS, PACKS, CATALOG)
        self.jpc = ec.jp_cards({"cards": rows}, CATALOG)

    def test_queries_search_japanese(self):
        self.assertEqual(self.jpc["j:OP18-119_p1"], ("OP18-119", "Saint Shamrock", "Parallel 1", 66.0, "Saint Shamrock (Alternate Art)"))
        self.assertEqual(ec.jp_query("OP18-119", "Saint Shamrock", "Parallel 1"), "one piece OP18-119 Saint Shamrock japanese parallel")
        self.assertEqual(ec.jp_query("P-001", "Monkey.D.Luffy", "Promo"), "one piece P-001 Monkey.D.Luffy japanese")

    def test_owned_japanese_cards_are_looked_up(self):
        owned = [{"card": "j:OP13-120_p2", "qty": 2, "lang": "JP"}]
        w = ec.auto_watch(owned, CATALOG, set(), self.jpc)
        self.assertEqual([x["id"] for x in w], ["j:OP13-120_p2"])
        self.assertEqual(w[0]["lang"], "ja")
        self.assertEqual(w[0]["value"], 10)          # no English guide: counted as US$5 each

    def test_sweep_orders_valuable_first_and_skips_owned(self):
        sw = ec.jp_sweep(self.jpc, {"j:OP18-119"})
        ids = {x["id"] for x in sw}
        self.assertNotIn("j:OP18-119", ids)
        by = {x["id"]: x for x in sw}
        self.assertEqual(by["j:OP18-119_p2"]["tier"], ec.JP_TIER)   # US$471 guide: its own tier, after the English sweep since 1 Jan 2027
        self.assertEqual(by["j:OP18-119_p2"]["refresh"], ec.JP_VALUABLE_DAYS)
        self.assertNotIn("j:OP14-041", ids)                          # 27 cents: bulk, not swept (9 Dec 2026)
        self.assertEqual(by["j:OP13-120_p1"]["tier"], ec.JP_TIER)   # parallel without a guide price
        self.assertTrue(all(x["sweep"] and x["lang"] == "ja" for x in sw))


class JpVersionWordsTest(unittest.TestCase):
    """13 Dec 2026: the Japanese Manga Shanks showed US$40 and the Gold SP Shanks US$10 - plain parallel sales.
    A Japanese card matched to an English printing now searches and checks sales with that printing's words."""

    def test_words_from_english_printing(self):
        self.assertEqual(ec.jp_words("Shanks (Parallel) (Manga) (Alternate Art)"), "manga")
        self.assertEqual(ec.jp_words("Shanks - OP09-004 (SP) (Gold)"), "sp gold")
        self.assertEqual(ec.jp_words("Shanks - OP09-004 (SP) (Silver)"), "sp silver")
        self.assertEqual(ec.jp_words("Rocks.D.Xebec (118) (Super Alternate Art)"), "super")
        self.assertEqual(ec.jp_words("Nami (Parallel)"), "parallel")
        self.assertEqual(ec.jp_words("Karoo (001)"), "")
        self.assertEqual(ec.jp_words("Silvers Rayleigh (SP)"), "sp")              # "Silvers" isn't a silver SP
        self.assertEqual(ec.jp_words("Saint Gunko (065) (Holy Knights of God Super-Alt Art)"), "super")
        self.assertEqual(ec.jp_query("OP01-120", "Shanks", "Parallel 2", "Shanks (Parallel) (Manga) (Alternate Art)"),
                         "one piece OP01-120 Shanks japanese manga")

    def test_sales_must_be_that_version(self):
        jpc = {"j:A_p1": ("OP01-120", "Shanks", "Parallel 1", 70.7, "Shanks (Parallel)"),
               "j:A_p2": ("OP01-120", "Shanks", "Parallel 2", 3998.74, "Shanks (Parallel) (Manga) (Alternate Art)"),
               "j:B_p5": ("OP09-004", "Shanks", "Parallel 1", 947.5, "Shanks - OP09-004 (SP) (Silver)"),
               "j:B_p6": ("OP09-004", "Shanks", "Parallel 2", 1146.95, "Shanks - OP09-004 (SP) (Gold)")}
        tg = ec.targets({"cards": []}, jpc)
        self.assertEqual(tg["j:A_p2"]["jv"], ec.JP_VERSION_CHECK)
        self.assertTrue(ec.sale_ok("Shanks OP01-120 SEC Manga Japanese Romance Dawn", 420, tg["j:A_p2"]))
        self.assertFalse(ec.sale_ok("Shanks OP01-120 Parallel SEC Japanese", 40, tg["j:A_p2"]))
        self.assertTrue(ec.sale_ok("Shanks OP01-120 Parallel SEC Japanese", 40, tg["j:A_p1"]))
        self.assertFalse(ec.sale_ok("Shanks OP01-120 SEC Manga Japanese", 420, tg["j:A_p1"]))
        self.assertTrue(ec.sale_ok("OP09-004 Shanks SP Gold Japanese", 300, tg["j:B_p6"]))
        self.assertFalse(ec.sale_ok("OP09-004 Shanks SP Silver Japanese", 250, tg["j:B_p6"]))
        self.assertTrue(ec.sale_ok("OP09-004 Shanks SP Silver Japanese", 250, tg["j:B_p5"]))
        self.assertFalse(ec.sale_ok("OP09-004 Shanks SP Gold Japanese English", 300, tg["j:B_p6"]))


if __name__ == "__main__":
    unittest.main()
