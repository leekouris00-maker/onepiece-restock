"""Tests for top_pick.py (Our top pick, for OneMate Pro) and its use in ebay_value.py. No network.

Run:  python -m unittest tests.test_top_pick
"""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import top_pick as tp  # noqa: E402
import ebay_value as ev  # noqa: E402

NOW = 1_800_000_000
# fx 1.5: Shanks SP US$100 = A$150, steady; Luffy US$60 = A$90, falling fast; Zoro US$40 = A$60
CAT = {"meta": {"fx": 1.5}, "cards": [
    ["1", "s", "OP09-004", "Shanks (SP)", "SR", "card", 100.0, 90, [[30, 98.0], [7, 99.0], [1, 100.0]]],
    ["2", "s", "OP05-119", "Monkey.D.Luffy (119) (Alternate Art)", "SEC", "card", 60.0, 50, [[30, 100.0], [7, 70.0]]],
    ["3", "s", "OP06-118", "Roronoa Zoro (Alternate Art)", "SEC", "card", 40.0, 35, [[28, 39.0], [7, 40.0]]],
]}


def en(iid="a", title="One Piece Shanks OP09-004 SP English NM", total=90.0, ref=150.0, card="t:1", name="Shanks (SP)", **kw):
    x = dict(id=iid, title=title, url="u", total=total, price=total, post=0, gst=0, lang="en", lang_by="ebay",
             num="OP09-004", card=card, ref=ref, ref_kind="tcgplayer", ref_name=name, pct=round((ref - total) / ref * 100, 1),
             seller=["100.0", 500], warn=False, post_guess=False, found=NOW - 600)
    x.update(kw)
    return x


def ja(iid="j", total=100.0, ref=200.0, n=8, p25=170.0, **kw):
    x = dict(id=iid, title="One Piece Nami OP01-016 SP Japanese", url="u", total=total, lang="ja", lang_by="ebay",
             num="OP01-016", card=None, ref=ref, ref_kind="listings", ref_n=n, ref_p25=p25, ref_name=None,
             pct=round((ref - total) / ref * 100, 1), seller=["100.0", 300], warn=False, post_guess=False, found=NOW)
    x.update(kw)
    return x


DAY = time.strftime("%Y-%m-%d", time.localtime(NOW - 86400))


def sold(key="t:1", median=100.0, n=9, newest=DAY):
    """eBay sold prices in US$ (fx 1.5): Shanks sells for A$150 by default."""
    return {"items": {key: {"count": n, "median": median, "newest": newest}}}


SOLD = sold()


def why_not(x, tier=1, comps=SOLD):
    return tp.assess(x, tier, tp.catalog_rows(CAT), comps, 1.5, NOW)


class RealDeal(unittest.TestCase):
    def test_clean_listing_passes_the_strict_checks(self):
        score, facts = why_not(en())
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["base"], "sold")
        self.assertAlmostEqual(facts["gain"], 150 * 0.865 - 0.30 - 10.50 - 90, places=2)   # conservative resale
        self.assertFalse(facts["resale"])                                                    # A$28.95: under A$30, so no profit claim

    def test_title_red_flags(self):
        for t in ("Bandai One Piece DIY Shanks OP09-004 SP", "Shanks OP09-004 SP PSA10", "Shanks OP09-004 SP with damage",
                  "Shanks OP09-004 SP LP", "Shanks OP09-004 4 piece set", "Shanks OP09-004 proxy", "Shanks OP09-004 x3",
                  "Shanks OP09-004 SP custom", "Shanks OP09-004 BGS 9.5", "Shanks OP09-004 SP TGS 10", "Shanks OP09-004 SP whitening",
                  "Shanks OP09-004 SP in acrylic frame", "Shanks OP09-004 SP extended art", "Shanks OP09-004 SP ARS 10"):
            self.assertIsNone(why_not(en(title=t))[0], t)
        self.assertIsNone(tp.red_flag("One Piece Shanks OP09-004 SP English NM"))

    def test_too_cheap_is_suspicious(self):
        self.assertEqual(why_not(en(total=60.0))[1], "too cheap to trust")       # 60% under recent sales (over 55%)
        self.assertEqual(why_not(en(warn=True))[1], "too cheap to trust")

    def test_wrong_name_for_the_number(self):
        x = en(title="Bandai One Piece Trafalgar Law EB02-061 SEC Alt Art", card="t:2", name="Monkey.D.Luffy (061) (Alternate Art)", ref=90, total=50)
        self.assertEqual(why_not(x, 2)[1], "card name doesn't match the number")
        self.assertTrue(tp.name_ok("One Piece Portgas D. Ace OP02-013", "Portgas.D.Ace (SP)"))

    def test_seller_language_postage(self):
        self.assertEqual(why_not(en(seller=["98.5", 400]))[1], "seller feedback")
        self.assertEqual(why_not(en(seller=["99.5", 80]))[1], "seller feedback")              # top pick: 100+ feedback
        self.assertEqual(why_not(en(seller=["99.2", 400], where="Japan"))[1], "seller feedback")  # Japan: 99.5%+
        self.assertIsNotNone(why_not(en(seller=["99.6", 400], where="Japan"))[0])
        self.assertEqual(why_not(en(lang_by="guess"), 2)[1], "language not confirmed")
        self.assertEqual(why_not(en(lang_by="title"))[1], "language not confirmed")       # strict needs the listing field
        self.assertIsNotNone(why_not(en(lang_by="title"), 2)[0])
        self.assertEqual(why_not(en(post_guess=True))[1], "postage not shown")

    def test_sold_prices_set_the_value(self):
        comps = sold(median=70.0)                                                           # sells for A$105
        self.assertEqual(why_not(en(total=95.0), comps=comps)[1], "not far enough under recent eBay sales")
        score, facts = why_not(en(total=70.0), comps=comps)
        self.assertEqual((facts["sold"], facts["worth"]), (105.0, 105.0))                  # valued at recent sales, not TCGplayer
        self.assertEqual(why_not(en(total=100.0, ref=95.0), comps=sold(median=140.0))[1], "not under TCGplayer market")  # sales say cheap, TCGplayer doesn't
        old = sold(median=30.0, newest="2026-01-01")                                       # stale: no sales
        self.assertIn("needs 5+ eBay sales", why_not(en(), comps=old)[1])
        self.assertIn("needs 5+ eBay sales", why_not(en(), comps=sold(n=4))[1])

    def test_no_sales_can_still_be_best_right_now(self):
        score, facts = why_not(en(), 2, comps=None)
        self.assertIsNotNone(score)
        self.assertEqual(facts["base"], "tcgplayer")
        self.assertFalse(facts["resale"])                                                   # never claims a profit without sales


class Tightened(unittest.TestCase):
    """12 Dec 2026 spec: exact versions, sold comps, conservative resale, freshness, deal score."""
    def test_chase_versions_are_a_different_card(self):
        luffy = dict(title="One Piece Luffy OP05-119 SEC Parallel English", card="t:2", name="Monkey.D.Luffy (119) (Alternate Art)", num="OP05-119")
        for w in ("Manga", "Wanted", "Gold", "Silver", "Anniversary", "Serial", "Flagship", "Championship", "SP"):
            x = en(**dict(luffy, title=f"One Piece Luffy OP05-119 SEC {w} Parallel English"))
            self.assertIn("different version", why_not(x, 2)[1] or "", w)
        self.assertIsNone(tp.chase_flag("Shanks OP09-004 SP English", "Shanks (SP)"))           # the SP itself is fine
        self.assertIsNone(tp.chase_flag("Shanks OP09-004 Special Card", "Shanks (SP)"))

    def test_reprints_kept_apart(self):
        self.assertIn("reprint", why_not(en(title="One Piece Shanks OP09-004 SP PRB-01 The Best English"))[1])
        self.assertIn("reprint", why_not(en(title="One Piece Shanks OP09-004 SP PRB01"))[1])
        x = en(name="Shanks (SP) (PRB-01)")
        self.assertIn("PRB reprint", why_not(x)[1])
        self.assertIsNone(tp.reprint_flag("Luffy PRB01-001 The Best", "Monkey.D.Luffy", "PRB01-001"))

    def test_freshness(self):
        self.assertEqual(tp.freshness(0.5), 1.5)
        self.assertEqual(tp.freshness(2), 1.0)
        self.assertEqual(tp.freshness(4), 0.4)
        self.assertIn("6 hours", why_not(en(found=NOW - 7 * 3600))[1])                     # too old for the top pick
        self.assertIsNotNone(why_not(en(found=NOW - 7 * 3600), 2)[0])                      # still "Best right now"
        new, older = why_not(en(listed=NOW - 600)), why_not(en(listed=NOW - 4 * 3600))
        self.assertGreater(new[0], older[0])

    def test_resale_badge_needs_30_and_20_percent(self):
        _, f = why_not(en(total=80.0))                                                      # 150*.865-.3-10.5-80 = 38.95, 49%
        self.assertTrue(f["resale"])
        _, f = why_not(en(total=105.0))                                                     # 13.95: just a saving
        self.assertFalse(f["resale"])
        x = en(total=105.0)
        p = tp.make(1, 1.0, x, f, NOW)
        self.assertTrue(any("for your collection" in w for w in p["why"]))
        self.assertFalse(any("profit" in w for w in p["why"]))

    def test_liquid_cards_rank_first(self):
        comps = {"items": {"t:1": {"count": 40, "median": 100.0, "newest": DAY}, "t:3": {"count": 5, "median": 40.0, "newest": DAY}}}
        a = en("liquid", total=100.0)                                                       # 33% under, 40 sales
        b = en("thin", total=36.0, ref=60.0, title="One Piece Roronoa Zoro OP06-118 Alt Art", card="t:3",
               name="Roronoa Zoro (Alternate Art)", num="OP06-118")                         # 40% under, 5 sales
        best = tp.ranked([b, a], CAT, comps, NOW)
        self.assertEqual(best[0][2]["id"], "liquid")

    def test_japanese_sold_prices_by_version(self):
        self.assertEqual(tp.ja_key(dict(num="op05-119", vtags=[])), "j:OP05-119")
        self.assertEqual(tp.ja_key(dict(num="OP05-119", vtags=["aa"])), "j:OP05-119_p1")
        self.assertIsNone(tp.ja_key(dict(num="OP05-119", vtags=["manga"])))
        comps = sold("j:OP01-016", median=120.0)                                             # sells for A$180
        score, facts = why_not(ja(vtags=[]), 1, comps)
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["base"], "sold")


class Demand(unittest.TestCase):
    def test_listed_a_lot_but_not_selling_is_out(self):
        supply = {"t:1": [[1, 14, 80.0, None]]}
        dead = {"items": {"t:1": {"count": 0, "none": True}}}
        r = tp.assess(en(), 2, tp.catalog_rows(CAT), dead, 1.5, NOW, None, supply)
        self.assertEqual(r[1], "lots listed but nothing selling")
        self.assertIsNotNone(tp.assess(en(), 2, tp.catalog_rows(CAT), dead, 1.5, NOW, None, {"t:1": [[1, 4, 80.0]]})[0])   # few listings
        self.assertIsNotNone(tp.assess(en(), 1, tp.catalog_rows(CAT), SOLD, 1.5, NOW, None, supply)[0])                    # it sells


class HasValue(unittest.TestCase):
    def test_falling_price_is_out(self):
        x = en(title="One Piece Monkey.D.Luffy OP05-119 Alt Art", card="t:2", name="Monkey.D.Luffy (119) (Alternate Art)", ref=90.0, total=55.0)
        self.assertEqual(why_not(x, 2)[1], "price falling")

    def test_worth_enough(self):
        self.assertEqual(why_not(en(ref=50.0, total=30.0), 1, sold(median=33.0))[1], "card not worth enough")


class Japanese(unittest.TestCase):
    def test_tight_prices_pass_as_best_right_now(self):
        self.assertIn("needs 5+ eBay sales", why_not(ja(), 1)[1])                        # asking prices can't make a top pick
        score, facts = why_not(ja(), 2)
        self.assertIsNotNone(score)
        self.assertEqual(facts["worth"], 170.0)                 # the cheaper quarter, not the median
        self.assertFalse(facts["resale"])

    def test_spread_out_prices_mean_mixed_versions(self):
        self.assertEqual(why_not(ja(p25=60.0), 2)[1], "Japanese prices too spread out")
        self.assertEqual(why_not(ja(p25=None), 2)[1], "Japanese prices too spread out")   # older data without the spread

    def test_must_beat_the_cheaper_copies(self):
        self.assertEqual(why_not(ja(total=135.0, p25=130.0), 2)[1], "not under the cheaper Japanese copies")
        self.assertEqual(why_not(ja(n=3), 2)[1], "too few Japanese copies to compare")


class AlwaysAPick(unittest.TestCase):
    def test_strict_first_then_looser(self):
        loose = en("loose", lang_by="title", total=95.0)
        strict = en("strict", total=100.0)
        p = tp.choose([loose, strict], CAT, SOLD, None, NOW)
        self.assertEqual((p["id"], p["tier"], p["label"]), ("strict", 1, "Top pick"))
        p = tp.choose([loose], CAT, SOLD, None, NOW)
        self.assertEqual((p["id"], p["tier"], p["label"]), ("loose", 2, "Best right now"))
        self.assertTrue(p["why"])

    def test_pick_stays_until_something_clearly_better(self):
        a, b = en("a", total=95.0), en("b", total=92.0)
        first = tp.choose([a], CAT, SOLD, None, NOW - 1800)
        p = tp.choose([a, b], CAT, SOLD, first, NOW)
        self.assertEqual(p["id"], "a")                           # b is only a bit better
        self.assertEqual(p["picked"], first["picked"])
        c = en("c", total=75.0, listed=NOW - 300)
        self.assertEqual(tp.choose([a, c], CAT, SOLD, first, NOW)["id"], "c")

    def test_last_pick_stands_in_for_up_to_6_hours(self):
        a = en("a")
        first = tp.choose([a], CAT, SOLD, None, NOW - 3600)
        worse = dict(a, seller=["95.0", 3])                      # now fails every check
        p = tp.choose([worse], CAT, SOLD, first, NOW)
        self.assertEqual(p["id"], "a")
        self.assertTrue(p["stale"])
        self.assertIsNone(tp.choose([], CAT, SOLD, first, NOW))  # listing gone: no pick
        self.assertIsNone(tp.choose([worse], CAT, SOLD, first, NOW + 6 * 3600))   # unsold after 6 hours: dropped

    def test_gone_listings_are_skipped(self):
        self.assertIsNone(tp.choose([en(gone=NOW)], CAT, SOLD, None, NOW))


class CheckedBeforeShown(unittest.TestCase):
    def setUp(self):
        self._get, self._search = ev.get_item, ev.search

    def tearDown(self):
        ev.get_item, ev.search = self._get, self._search

    def test_sold_pick_moves_to_the_next(self):
        a, b = en("a", total=80.0), en("b", total=95.0)
        out = {"items": [a, b]}
        looked = []

        def fake(cid, secret, iid, now):
            looked.append(iid)
            return {"_gone": True} if iid == "a" else {"price": {"value": "95", "currency": "AUD"},
                                                       "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}],
                                                       "itemLocation": {"country": "AU"}}
        ev.get_item = fake
        p, calls = ev.pick_now("id", "s", out, CAT, SOLD, None, NOW, log=lambda *_: None)
        self.assertEqual(p["id"], "b")
        self.assertEqual(looked, ["a", "b"])
        self.assertEqual([x["id"] for x in out["items"]], ["b"])     # the sold one is off the list too

    def test_price_went_up(self):
        out = {"items": [en("a", total=80.0)]}
        ev.get_item = lambda *a: {"price": {"value": "120", "currency": "AUD"},
                                  "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}], "itemLocation": {"country": "AU"}}
        p, _ = ev.pick_now("id", "s", out, CAT, SOLD, None, NOW, log=lambda *_: None)
        self.assertIsNone(p)

    def test_feed_drops_proxies_and_wrong_names(self):
        self.assertTrue(ev.junk("Bandai One Piece DIY Enel OP05-100 SP"))
        self.assertTrue(ev.junk("One Piece Card Boa Hancock ST03-013 PSA10"))
        self.assertTrue(ev.junk("Nico Robin EB05-016 SR SP Parallel Japanese With Damage"))
        self.assertFalse(ev.junk("One Piece Shanks OP09-004 SP English NM"))

    def test_old_junk_is_dropped_on_the_next_run(self):
        old = {"items": [en("diy", title="Bandai One Piece DIY Shanks OP09-004 SP", found=NOW, seen=NOW),
                         en("law", title="Trafalgar Law EB02-061", ref_name="Monkey.D.Luffy (061)", found=NOW, seen=NOW),
                         en("ok", found=NOW, seen=NOW)]}
        ev.search = lambda *a, **k: []
        out, _ = ev.run("id", "s", CAT, old, NOW + 60, log=lambda *_: None)
        self.assertEqual([x["id"] for x in out["items"]], ["ok"])


class Versions(unittest.TestCase):
    """8 Dec 2026: a number with very different versions needs eBay sales of the matched one."""
    CAT2 = {"meta": {"fx": 1.5}, "cards": [
        ["10", "s4", "OP01-078", "Boa Hancock (SP)", "SR", "card", 1094.0, 0, [[30, 1050.0], [7, 1090.0]]],
        ["11", "s1", "OP01-078", "Boa Hancock (Parallel)", "SR", "card", 77.0, 0, [[30, 75.0], [7, 77.0]]],
        ["12", "s1", "OP01-078", "Boa Hancock", "SR", "card", 1.0, 0, [[30, 1.0], [7, 1.0]]],
    ]}

    def x(self, **kw):
        return en(title="Bandai One Piece Card Game Boa Hancock OP01-078 SP", total=752.0, ref=1641.0, card="t:10",
                  name="Boa Hancock (SP)", num="OP01-078", **kw)

    def assess(self, x, tier, comps=None):
        return tp.assess(x, tier, tp.catalog_rows(self.CAT2), comps, 1.5, NOW, tp.versions_by_number(self.CAT2))

    def test_expensive_version_without_sales_is_out(self):
        for tier in (1, 2):
            self.assertIn("several versions", self.assess(self.x(), tier)[1])
        self.assertEqual(tp.ranked([self.x()], self.CAT2, None, NOW), [])

    def test_confirmed_by_ebay_sales_passes(self):
        comps = {"items": {"t:10": {"count": 8, "median": 1000.0, "newest": time.strftime("%Y-%m-%d", time.localtime(NOW - 86400))}}}
        score, facts = self.assess(self.x(), 1, comps)
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["sold_n"], 8)

    def test_cheapest_version_is_not_held_back(self):
        x = en(title="Boa Hancock OP01-078 Parallel", total=60.0, ref=115.5, card="t:11", name="Boa Hancock (Parallel)", num="OP01-078")
        # parallel (US$77) is 77x the US$1 regular: ambiguous too, so it needs sales
        self.assertIn("several versions", self.assess(x, 2)[1])

    def test_top_pick_always_needs_sales(self):
        cat = {"meta": {"fx": 1.5}, "cards": [["20", "s", "OP05-119", "Monkey.D.Luffy (SP)", "SEC", "card", 600.0, 0, [[30, 590.0], [7, 600.0]]]]}
        x = en(title="One Piece Luffy OP05-119 SP English", total=600.0, ref=900.0, card="t:20", name="Monkey.D.Luffy (SP)", num="OP05-119")
        r = tp.assess(x, 1, tp.catalog_rows(cat), None, 1.5, NOW, tp.versions_by_number(cat))
        self.assertIn("needs 5+ eBay sales", r[1])
        self.assertIsNotNone(tp.assess(x, 2, tp.catalog_rows(cat), None, 1.5, NOW, tp.versions_by_number(cat))[0])


if __name__ == "__main__":
    unittest.main()
