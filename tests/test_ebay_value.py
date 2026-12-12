"""Tests for ebay_value.py (eBay good value, English + Japanese). No network: eBay is faked.

Run:  python -m unittest tests.test_ebay_value
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_value as ev  # noqa: E402

NOW = 1_800_000_000
CAT = {"meta": {"fx": 1.5}, "sets": [{"code": "OP09"}],
       "cards": [["1", "s", "OP09-004", "Shanks (SP)", "SR", "card", 100.0, 90, []],
                 ["2", "s", "OP09-004", "Shanks", "SR", "card", 2.0, 1, []],
                 ["3", "s", "OP09-119", "Monkey.D.Luffy (119) (Alternate Art)", "SEC", "card", 40.0, 30, []]]}


def item(iid, title, price, country="AU", post=0.0, fb=("99.5", 500)):
    return {"itemId": iid, "title": title, "price": {"value": str(price), "currency": "AUD"},
            "shippingOptions": [{"shippingCost": {"value": str(post), "currency": "AUD"}}],
            "itemLocation": {"country": country}, "buyingOptions": ["FIXED_PRICE"],
            "seller": {"feedbackPercentage": fb[0], "feedbackScore": fb[1]}, "itemWebUrl": "https://ebay/" + iid}


class Lang(unittest.TestCase):
    def test_title_words(self):
        self.assertEqual(ev.language("One Piece OP09-004 Shanks SP Japanese", "AU"), ("ja", "title"))
        self.assertEqual(ev.language("One Piece OP09-004 Shanks SP English", "JP"), ("en", "title"))
        self.assertEqual(ev.language("ワンピース シャンクス OP09-004", "AU")[0], "ja")
        self.assertIsNone(ev.language("One Piece OP09-004 Chinese", "AU")[0])
        self.assertIsNone(ev.language("One Piece OP09-004 Japanese English", "AU")[0])

    def test_seller_country_and_guess(self):
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "JP"), ("ja", "seller"))
        self.assertIsNone(ev.language("One Piece OP09-004 Shanks", "HK")[0])
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "US"), ("en", "guess"))

    def test_field_wins_and_disagreement(self):
        asp = [{"name": "Language", "value": "Japanese"}]
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "US", asp), ("ja", "ebay"))
        self.assertIsNone(ev.language("One Piece OP09-004 Shanks English", "US", asp)[0])

    def test_anniversary_set_is_english(self):
        self.assertEqual(ev.language("One Piece Japanese 1st Anniversary Set OP01-001", "AU")[0], "en")

    def test_jump_promo_is_japanese(self):
        self.assertEqual(ev.language("One Piece P-033 Luffy Weekly Shonen Jump promo", "AU")[0], "ja")


class Run(unittest.TestCase):
    def setUp(self):
        self.searches = {}
        self.items = {}
        ev.search = lambda cid, s, q, now, min_price=5: self.searches.get(q, self.searches.get("*", []))
        ev.get_item = lambda cid, s, iid, now: self.items.get(iid, {})

    def test_english_good_value_against_tcgplayer(self):
        # Shanks SP market 100 USD = A$150; listed A$90 delivered = 40% under
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 85, post=5),
                              item("e2", "One Piece OP09-004 Shanks", 1, post=1)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        ids = [x["id"] for x in out["items"]]
        self.assertEqual(ids, ["e1"])
        x = out["items"][0]
        self.assertEqual((x["lang"], x["card"], x["ref"], x["pct"]), ("en", "t:1", 150.0, 40.0))

    def test_too_good_is_left_out(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 20)]   # 13% of A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_graded_lots_and_low_feedback_left_out(self):
        self.searches["*"] = [item("g", "PSA 10 One Piece OP09-004 Shanks SP", 80), item("l", "One Piece lot OP09-004 Shanks SP", 80),
                              item("f", "One Piece OP09-004 Shanks SP", 80, fb=("90.0", 500))]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_japanese_valued_against_other_japanese_listings(self):
        others = [item(f"o{i}", "One Piece OP09-004 Shanks SP Japanese", p) for i, p in enumerate([60, 65, 70, 75])]
        self.searches["*"] = []
        for q in ev.JA_SEARCHES:
            self.searches[q] = others + [item("j1", "One Piece OP09-004 Shanks SP Japanese", 35)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["j1"])
        x = out["items"][0]
        self.assertEqual((x["lang"], x["ref_kind"], x["ref_n"], x["ref"]), ("ja", "listings", 4, 67.5))
        self.assertIsNone(x["card"])                       # never an English price

    def test_japanese_needs_four_others(self):
        others = [item(f"o{i}", "One Piece OP09-004 Shanks SP Japanese", p) for i, p in enumerate([60, 65])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks SP Japanese", 35)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x for x in out["items"] if x["lang"] == "ja"], [])

    def test_english_20_percent_under_tcgplayer_gets_in(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 118)]          # 21% under A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["e1"])

    def test_japanese_with_few_copies_gets_in_on_its_sales(self):
        # only 2 other copies listed, but the exact printing sells for A$150 (US$100): A$100 is 33% under
        day = __import__("time").strftime("%Y-%m-%d", __import__("time").localtime(NOW - 86400))
        comps = {"items": {"j:OP09-004": {"count": 12, "median": 100.0, "newest": day, "v": 2}}}
        others = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([140, 150])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks Japanese", 100)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        got = [x for x in out["items"] if x["lang"] == "ja"]
        self.assertEqual([x["id"] for x in got], ["j1"])
        x = got[0]
        self.assertEqual((x["ref_kind"], x["ref"], x["pct"], x["ask_med"]), ("sold", 150.0, 33.3, 125.0))   # ask_med: the card's shared asking reference
        # no sales for the printing: still left out, as before
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps={})
        self.assertEqual([x for x in out["items"] if x["lang"] == "ja"], [])

    def test_sales_dont_beat_the_going_price(self):
        # the printing "sold" for A$150, but other copies are listed at about the same price as this one
        day = __import__("time").strftime("%Y-%m-%d", __import__("time").localtime(NOW - 86400))
        comps = {"items": {"j:OP09-004": {"count": 12, "median": 100.0, "newest": day, "v": 2}}}
        others = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([98, 110, 150])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks Japanese", 100)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        self.assertNotIn("j1", [x["id"] for x in out["items"] if x.get("ref_kind") == "sold"])
        # far too cheap for its sales: never let in that way
        self.searches["*"] = [item("j2", "One Piece OP09-004 Shanks Japanese", 60)]           # 60% under A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        self.assertEqual([x for x in out["items"] if x.get("ref_kind") == "sold"], [])

    def test_kept_sales_listings_judged_again(self):
        # from an earlier run, in on its sales; now 2 copies of the same version are listed at about its price
        old = {"items": [{"id": "k1", "lang": "ja", "num": "OP09-004", "vtags": [], "total": 50.0, "ref": 150.0, "ref_kind": "sold",
                          "pct": 33.3, "found": NOW - 600, "seen": NOW - 600, "title": "One Piece OP09-004 Shanks Japanese"}]}
        self.searches["*"] = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([48, 55])]
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertNotIn("k1", [x["id"] for x in out["items"]])
        self.searches["*"] = []                                                   # nothing near its price: it stays
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertIn("k1", [x["id"] for x in out["items"]])

    def test_language_field_drops_mismatch(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 85, post=5)]
        self.items["e1"] = {"localizedAspects": [{"name": "Card Language", "value": "Japanese"}]}
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_gone_listings_drop_off(self):
        old = {"items": [{"id": "x", "lang": "en", "found": NOW - 7200, "seen": NOW - 7200, "total": 50}]}
        self.items["x"] = {"_gone": True}
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_old_listings_kept_while_live(self):
        old = {"items": [{"id": "x", "lang": "en", "found": NOW - 7200, "seen": NOW - 7200, "total": 50}]}
        self.items["x"] = {"price": {"value": "50", "currency": "AUD"}, "estimatedAvailabilities": [{"estimatedAvailabilityStatus": "IN_STOCK"}]}
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["x"])
        self.assertEqual(out["counts"], {"en": 1, "ja": 0})


if __name__ == "__main__":
    unittest.main()
