"""Tests for the deals board (15 Dec 2026): one ranked list of up to 10 listings: the top pick, the solid value
listings, then more that pass the same rules with lower numbers. No network.

Run:  python -m unittest tests.test_board
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import top_pick as tp  # noqa: E402
import ebay_value as ev  # noqa: E402
from tests.test_top_pick import CAT, NOW, SOLD, en  # noqa: E402

MATCH = {"v": "match", "name": "Shanks (SP)"}


def many(n, total=lambda i: 135.0 + i / 2):
    """n different cards that each sell for A$150, and one listing of each."""
    from tests.test_top_pick import sold
    cards = [["%d" % (10 + i), "s", "OP20-%03d" % i, "Card %d (SP)" % i, "SR", "card", 100.0, 90, [[30, 100.0], [7, 100.0]]] for i in range(n)]
    cat = {"meta": {"fx": 1.5}, "cards": cards}
    comps = {"items": {"t:%d" % (10 + i): sold()["items"]["t:1"] for i in range(n)}}
    items = [en("i%d" % i, title="One Piece Card %d OP20-%03d SP English" % (i, i), total=total(i), card="t:%d" % (10 + i),
                num="OP20-%03d" % i, name="Card %d (SP)" % i, pcheck=MATCH) for i in range(n)]
    return cat, comps, items


class Board(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.real, self.names = ev.verify, ev.jp_names

        def fake(cid, secret, x, cat, jpc, comps, checks, reviews, now, names, log=print):
            self.calls.append(x["id"])
            return x.get("_verdict", "ok"), ["Photo matches the official picture of this version"], 2
        ev.verify = fake
        ev.jp_names = lambda *a: {}

    def tearDown(self):
        ev.verify, ev.jp_names = self.real, self.names

    def board(self, out, cat=CAT, comps=SOLD, prev=None, reviews=None, cache=None):
        return ev.board_now("i", "s", out, cat, comps, prev, NOW, log=lambda *a: None, reviews=reviews,
                            cache=cache if cache is not None else {})

    def test_a_listing_under_the_solid_numbers_fills_the_board(self):
        # Shanks sells for A$150. A$139 delivered is 7.3% under: not solid value (10%+), but it is on the board
        x = en("a", total=139.0, pcheck=MATCH)
        self.assertEqual(ev.solid_now("i", "s", {"items": [x]}, CAT, SOLD, None, NOW, log=lambda *a: None, cache={})[0], [])
        x["tr"] = {"g": "B"}
        got, calls = self.board({"items": [x], "pick": None, "solid": []})
        self.assertEqual([(p["id"], p["kind"], p["label"], p["tier"], p["pct"]) for p in got], [("a", "fair", "Fair price", 4, 7.3)])
        self.assertEqual(calls, 2)                                                       # it got the close look
        self.assertIn("Photo matches the official picture of this version", got[0]["why"])

    def test_a_caution_listing_never_fills_the_board(self):
        x = en("a", total=139.0, pcheck=MATCH, tr={"g": "C", "w": ["going"]})
        self.assertEqual(self.board({"items": [x], "pick": None, "solid": []}), ([], 0))

    def test_grade_a_is_checked(self):
        x = en("a", total=139.0, pcheck=MATCH, tr={"g": "A"})
        self.assertEqual(self.board({"items": [x], "pick": None, "solid": []})[0][0]["kind"], "checked")

    def test_pick_then_solid_then_fill_one_row_per_card(self):
        cat, comps, items = many(4)
        pick = dict(items[0], tier=1, pct=30.0)
        solid = [dict(items[1], tier=3, pct=20.0)]
        dupe = dict(items[1], id="dupe", total=141.0)                                    # another copy of the solid card
        got, _ = self.board({"items": items + [dupe], "pick": pick, "solid": solid}, cat, comps)
        self.assertEqual([(p["id"], p["kind"]) for p in got], [("i0", "top"), ("i1", "solid"), ("i2", "fair"), ("i3", "fair")])
        self.assertNotIn("i0", self.calls)                                               # the pick and solid rows aren't looked at twice
        self.assertNotIn("i1", self.calls)

    def test_too_thin_or_not_under_stays_off(self):
        over = en("o", total=149.0, pcheck=MATCH)                                        # 0.7% under
        small = en("s", total=147.0, pcheck=MATCH)                                       # A$3 saved
        self.assertEqual(self.board({"items": [over], "pick": None, "solid": []})[0], [])
        self.assertEqual(self.board({"items": [small], "pick": None, "solid": []})[0], [])
        self.assertIn("needs 3+ eBay sales", tp.solid(en(total=139.0), tp.catalog_rows(CAT), None, 1.5, NOW, rules=ev.BOARD)[1])

    def test_failed_look_removed_listing_and_banned_seller_stay_off(self):
        cat, comps, items = many(4)
        items[0]["_verdict"] = "photo looks like another version"
        items[1]["seller_id"] = "bad"
        reviews = {"approved": set(), "rejected": {"i2"}, "banned": {"bad"}}
        got, _ = self.board({"items": items, "pick": None, "solid": []}, cat, comps, reviews=reviews)
        self.assertEqual([p["id"] for p in got], ["i3"])

    def test_ten_rows_at_most_and_four_new_looks_a_run(self):
        cat, comps, items = many(14)
        cache = {}
        got, _ = self.board({"items": items, "pick": None, "solid": []}, cat, comps, cache=cache)
        self.assertEqual((len(got), len(self.calls)), (ev.BOARD_LOOKS, ev.BOARD_LOOKS))
        for _ in range(4):
            got, _ = self.board({"items": items, "pick": None, "solid": []}, cat, comps, prev=got, cache=cache)
        self.assertEqual(len(got), ev.BOARD_MAX)
        self.assertEqual([p["id"] for p in got][:3], ["i0", "i1", "i2"])                 # best (most under) first
        solid = [dict(items[13], tier=3, pct=20.0)]
        got, _ = self.board({"items": items, "pick": None, "solid": solid}, cat, comps, prev=got, cache=cache)
        self.assertEqual((len(got), got[0]["kind"]), (ev.BOARD_MAX, "solid"))


class PhotoOfAJapaneseSpecial(unittest.TestCase):
    """16 Dec 2026: the close look called a clear photo match "another version" for every Japanese SP, promo or
    second-parallel listing (no single valued-as picture), so the best Japanese listings never got through."""
    JPC = {"j:OP01-016": ["OP01-016", "Nami", ""], "j:OP01-016_p1": ["OP01-016", "Nami", "Parallel"], "j:OP01-016_p2": ["OP01-016", "Nami", "Promo"]}

    def setUp(self):
        import pick_photo
        self.pp = pick_photo
        self._get, self._search, self._photo, self._names = ev.get_item, ev.search, pick_photo.check, ev.jp_names
        ev.search = lambda *a, **k: []
        ev.get_item = lambda cid, secret, iid, now: {"price": {"value": "100", "currency": "AUD"}, "seller": {"username": "shop1"},
                                                     "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}], "itemLocation": {"country": "AU"}}

    def tearDown(self):
        ev.get_item, ev.search, self.pp.check, ev.jp_names = self._get, self._search, self._photo, self._names

    def look(self, title, scores):
        from tests.test_top_pick import ja
        best = max(scores, key=scores.get)
        # what pick_photo.check gives back with no valued-as picture: any clear match is "other"
        self.pp.check = lambda *a, **k: {"verdict": "other", "scores": scores, "target": None, "best": best, "best_name": "x"}
        x = ja(title=title)
        verdict, notes, _ = ev.verify("i", "s", x, CAT, self.JPC, None, None, None, NOW, {}, log=lambda *a: None)
        return verdict, notes, x

    def test_an_sp_that_matches_a_parallel_picture_passes(self):
        verdict, notes, x = self.look("One Piece Nami OP01-016 SP Japanese", {"j:OP01-016": 6, "j:OP01-016_p1": 7, "j:OP01-016_p2": 625})
        self.assertEqual(verdict, "ok")
        self.assertIn("Photo matches the official picture of this version", notes)
        self.assertEqual((x["photo"]["verdict"], x["photo"]["best_name"]), ("match", "Nami (Promo)"))

    def test_a_promo_printing_matches_any_official_art_of_it(self):
        self.assertEqual(self.look("Nami OP01-016 Japanese Flagship Battle promo", {"j:OP01-016": 5, "j:OP01-016_p2": 300})[0], "ok")

    def test_an_sp_title_with_the_plain_card_in_the_photo_is_still_out(self):
        verdict, _, _ = self.look("One Piece Nami OP01-016 SP Japanese", {"j:OP01-016": 400, "j:OP01-016_p1": 7, "j:OP01-016_p2": 9})
        self.assertEqual(verdict, "photo looks like Nami")

    def test_no_clear_match_says_check_it_yourself(self):
        verdict, notes, _ = self.look("One Piece Nami OP01-016 SP Japanese", {"j:OP01-016": 6, "j:OP01-016_p1": 7, "j:OP01-016_p2": 12})
        self.assertEqual(verdict, "ok")
        self.assertIn("Photo not matched to the official picture: check it yourself", notes)


if __name__ == "__main__":
    unittest.main()
