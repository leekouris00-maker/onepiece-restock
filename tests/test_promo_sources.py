"""Tests for promo_sources.py (where each Japanese promo came from) and its use in jp_catalog.py. No network.

Run:  python -m unittest tests.test_promo_sources
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import jp_catalog as jc  # noqa: E402
import promo_sources as ps  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")

# Cut down from Bandai's real page (13 Dec 2026): the layout of one card.
CARD = """<dl class="modalCol" id="{id}">
  <dt><button class="scrollBtn">ボタン</button><div class="infoCol"><span>OP10-042</span> | <span>L</span> | <span>LEADER</span></div>
  <div class="cardName">ウソップ</div></dt>
  <dd><div class="frontCol"><img class="lazy" src="/images/cardlist/dummy.gif" data-src="../images/cardlist/card/{id}.png?261124" alt="ウソップ"></div>
  <div class="rightCol"><div class="backCol"><div class="cost"><h3>ライフ</h3>4</div>
  <div class="text"><h3>テキスト</h3>【起動メイン】…</div>
  <button class="viewChangeBtn cardViewBtn" type="button">カード表示に切り替える</button></div>
    <div class="getInfo"><h3>入手情報</h3>{src}                                    <div class="getInfoBtnCol">
        <a href="./?search=true&amp;series=550801" class="getInfoBtn">カードリスト</a>
                          </div>
    </div>                              </div>
  </dd>
</dl>"""


def page(cards):
    return "<html><body><div class='resultCol'>" + "".join(CARD.format(id=i, src=s) for i, s in cards) + "</div></body></html>"


class Parse(unittest.TestCase):
    def test_reads_each_card(self):
        got = ps.parse(page([("OP10-042_p2", "ONE PIECEカードゲーム オフィシャルプレイマット リミテッドエディション vol.3"),
                             ("OP10-042_p3", "ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1")]))
        self.assertEqual(got, {"OP10-042_p2": ["ONE PIECEカードゲーム オフィシャルプレイマット リミテッドエディション vol.3"],
                               "OP10-042_p3": ["ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1"]})

    def test_entities_zero_width_and_two_lines(self):
        got = ps.parse(page([("P-152", "最強ジャンプ5月号​ 応募者全員大サービス（2026年4月3日売）"),
                             ("P-999", "A &amp; B<br>C<br/>A &amp; B")]))
        self.assertEqual(got["P-152"], ["最強ジャンプ5月号 応募者全員大サービス（2026年4月3日売）"])
        self.assertEqual(got["P-999"], ["A & B", "C"])

    def test_card_without_source_skipped(self):
        self.assertEqual(ps.parse('<dl class="modalCol" id="X"><dt></dt><dd>nothing</dd></dl>'), {})


class English(unittest.TestCase):
    CASES = {
        "ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1": "BASE SHOP Limited Card Collection Vol. 1",
        "フラッグシップバトル2024 4月ベスト8記念品": "Flagship Battle Apr 2024 Top 8 prize",
        "スタンダードバトル 2025年9月~11月優勝記念品": "Standard Battle Sep-Nov 2025 winner prize",
        "週刊少年ジャンプ19号応募者全員サービス（2025年4月7日売）": "Weekly Shonen Jump issue 19 mail-in offer (on sale 7 Apr 2025)",
        "Vジャンプ10月特大号付録（2024年8月21日売）": "V Jump Oct special issue (bonus card) (on sale 21 Aug 2024)",
        "プロモーションカードセット2026": "Promotion Card Set 2026",
        "プロモーションパックEX vol.5": "Promotion Pack EX Vol. 5",
        "プレミアムカードコレクション ‐ONE PIECE FILM RED ‐": "Premium Card Collection -ONE PIECE FILM RED-",
        "プレミアムカードコレクション - ベストセレクションvol.1 -": "Premium Card Collection -Best Selection Vol. 1-",
        "チャンピオンシップ25-26Season 2 エリア決勝大会権利獲得記念品": "Championship 25-26 Season 2 Area Final qualifier prize",
        "交流会 2024年5月開催記念品": "Meetup event May 2024 prize",
        "チャンピオンシップセット2023（エース・サボ・ルフィ）": "Championship Set 2023 (Ace, Sabo, Luffy)",
        "ONE PIECE カードゲーム 3rd ANNIVERSARY SET": "3rd ANNIVERSARY SET",
    }

    def test_known_wording(self):
        for ja, en in self.CASES.items():
            self.assertEqual(ps.english(ja), en, ja)

    def test_every_saved_wording_is_english(self):
        cache = ps.load_cache(os.path.join(ROOT, "jp_promo_sources.json"))
        words = {j for s in cache["series"].values() for v in s.values() for j in v}
        self.assertGreater(len(words), 200)
        left = [j for j in words if ps.JP.search(ps.english(j))]
        self.assertEqual(left, [])

    def test_new_wording_never_breaks(self):
        self.assertEqual(ps.english("フラッグシップバトル2028 4月優勝記念品"), "Flagship Battle Apr 2028 winner prize")
        self.assertTrue(ps.english("まったく新しい特典"))          # unknown: stays (partly) Japanese, no error
        self.assertEqual(ps.label(["プロモーションパックVol.9", "プロモーションパックVol.9"]), "Promotion Pack Vol. 9")


class Refresh(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), "cache.json")
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump({"series": {"550901": {"P-001": ["old"]}, "550801": {"OP05-098_p4": ["saved"]}}}, f)

    def test_bandai_down_keeps_saved(self):
        def down(s):
            raise OSError("403")
        src, notes = ps.refresh(self.path, down)
        self.assertEqual(src, {"P-001": ["old"], "OP05-098_p4": ["saved"]})
        self.assertEqual(len(notes), 2)

    def test_short_page_keeps_saved(self):
        src, notes = ps.refresh(self.path, lambda s: page([("P-001", "new")]))
        self.assertEqual(src["P-001"], ["old"])
        self.assertIn("only 1 cards", notes[0])

    def test_good_page_replaces_and_saves(self):
        many = {"550901": [(f"P-{i:03d}", "プロモーションパックVol.9") for i in range(320)],
                "550801": [(f"OP01-{i:03d}_p9", "2nd ANNIVERSARY SET") for i in range(130)]}
        src, notes = ps.refresh(self.path, lambda s: page(many[s]))
        self.assertEqual(notes, [])
        self.assertEqual(src["P-001"], ["プロモーションパックVol.9"])
        self.assertNotIn("OP05-098_p4", src)
        with open(self.path, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(len(saved["series"]["550901"]), 320)
        self.assertIn("updated", saved)


class Catalog(unittest.TestCase):
    def test_rows_get_source_columns(self):
        cards = {"OP10-042_p3": {"pack_id": "550801", "name": "ウソップ", "rarity": "Leader"},
                 "P-001": {"pack_id": "550901", "name": "モンキー・D・ルフィ", "rarity": "Promo"},
                 "OP10-042": {"pack_id": "550110", "name": "ウソップ", "rarity": "Leader"}}
        packs = {"550801": {"raw_title": "限定商品収録カード"}, "550901": {"raw_title": "プロモーションカード"},
                 "550110": {"raw_title": "ブースターパック 王族の血統【OP-10】"}}
        src = {"OP10-042_p3": ["ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1"],
               "P-001": ["ONE PIECEカードゲーム プロモーションパック2022"]}
        _, rows = jc.build(cards, packs, {"sets": [], "cards": []}, src)
        by = {r[0]: r for r in rows}
        self.assertEqual(by["OP10-042_p3"][9:], ["BASE SHOP Limited Card Collection Vol. 1",
                                                  "ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1"])
        self.assertEqual(by["P-001"][9], "Promotion Pack 2022")
        self.assertEqual(len(by["OP10-042"]), 9)          # not a promo: row unchanged

    def test_saved_list_matches_bandai_ids(self):
        cache = ps.load_cache(os.path.join(ROOT, "jp_promo_sources.json"))
        self.assertGreaterEqual(len(cache["series"]["550901"]), 480)
        self.assertGreaterEqual(len(cache["series"]["550801"]), 200)
        self.assertIn("ONE PIECEカードゲーム BASE SHOPリミテッドカードコレクションvol.1", cache["series"]["550801"]["OP05-098_p4"])


if __name__ == "__main__":
    unittest.main()
