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
    return {"items": {key: {"count": n, "median": median, "newest": newest, "v": 2}}}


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

    def test_no_sales_no_pick(self):
        # 12 Dec 2026: "Best right now" can't be valued on TCGplayer or asking prices alone any more
        self.assertIn("needs 3+ eBay sales", why_not(en(), 2, comps=None)[1])
        self.assertIn("needs 3+ eBay sales", why_not(ja(), 2, comps=None)[1])
        self.assertIsNotNone(why_not(en(), 2, comps=sold(n=3, newest=time.strftime("%Y-%m-%d", time.localtime(NOW - 80 * 86400))))[0])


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
        self.assertIsNotNone(why_not(en(found=NOW - 13 * 3600), 2)[0])                     # up to 7 days (27 Dec 2026, was 3)
        self.assertIsNotNone(why_not(en(found=NOW - 160 * 3600), 2)[0])
        self.assertIn("168 hours", why_not(en(found=NOW - 169 * 3600), 2)[1])
        self.assertGreater(tp.freshness(71), tp.freshness(73))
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
        comps = {"items": {"t:1": {"count": 40, "median": 100.0, "newest": DAY, "v": 2}, "t:3": {"count": 5, "median": 40.0, "newest": DAY, "v": 2}}}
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
        score, facts = why_not(ja(title="One Piece Nami OP01-016 Japanese", total=120.0, ref=250.0, p25=220.0), 1, comps)
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["base"], "sold")


class Demand(unittest.TestCase):
    def test_listed_a_lot_but_not_selling_is_out(self):
        supply = {"t:1": [[1, 14, 80.0, None]]}
        dead = {"items": {"t:1": {"count": 0, "none": True}}}
        r = tp.assess(en(), 2, tp.catalog_rows(CAT), dead, 1.5, NOW, supply)
        self.assertEqual(r[1], "lots listed but nothing selling")
        self.assertIn("needs 3+", tp.assess(en(), 2, tp.catalog_rows(CAT), dead, 1.5, NOW, {"t:1": [[1, 4, 80.0]]})[1])   # few listings: just unvalued
        self.assertIsNotNone(tp.assess(en(), 1, tp.catalog_rows(CAT), SOLD, 1.5, NOW, supply)[0])                    # it sells


class HasValue(unittest.TestCase):
    def test_falling_price_is_out(self):
        x = en(title="One Piece Monkey.D.Luffy OP05-119 Alt Art", card="t:2", name="Monkey.D.Luffy (119) (Alternate Art)", ref=90.0, total=55.0)
        self.assertEqual(why_not(x, 2)[1], "price falling")

    def test_worth_enough(self):
        self.assertEqual(why_not(en(ref=50.0, total=30.0), 1, sold(median=33.0))[1], "card not worth enough")


class Japanese(unittest.TestCase):
    def test_asking_prices_only_cap_the_value(self):
        self.assertIn("needs 5+ eBay sales", why_not(ja(), 1)[1])                        # asking prices can't make a pick
        x = ja(title="One Piece Nami OP01-016 Japanese")
        score, facts = why_not(x, 2, sold("j:OP01-016", median=200.0))                     # sells for A$300, others ask A$170+
        self.assertIsNotNone(score, facts)
        self.assertEqual((facts["worth"], facts["worth_from"]), (170.0, "ja_listings"))     # the lower of the two
        score, facts = why_not(x, 2, sold("j:OP01-016", median=100.0))                     # sells for A$150: sales win
        self.assertEqual((facts["worth"], facts["worth_from"]), (150.0, "sold"))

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

    def test_a_pick_that_stops_passing_is_dropped(self):
        a = en("a")
        first = tp.choose([a], CAT, SOLD, None, NOW - 3600)
        worse = dict(a, seller=["95.0", 3])                      # now fails a check
        self.assertIsNone(tp.choose([worse], CAT, SOLD, first, NOW))   # 12 Dec 2026: no stale stand-in
        self.assertIsNone(tp.choose([], CAT, SOLD, first, NOW))  # listing gone: no pick

    def test_gone_listings_are_skipped(self):
        self.assertIsNone(tp.choose([en(gone=NOW)], CAT, SOLD, None, NOW))


class CheckedBeforeShown(unittest.TestCase):
    """12 Dec 2026: the close look before a pick is shown, and Lee's approval."""
    def setUp(self):
        import pick_photo
        self.pp = pick_photo
        self._get, self._search, self._photo = ev.get_item, ev.search, pick_photo.check
        ev.search = lambda *a, **k: []                                   # no other copies to compare
        pick_photo.check = lambda *a, **k: {"verdict": "match"}
        ev.get_item = self.at(None)

    def tearDown(self):
        ev.get_item, ev.search, self.pp.check = self._get, self._search, self._photo

    def at(self, price, seller="shop1"):
        def get(cid, secret, iid, now):
            if price == "gone":
                return {"_gone": True}
            p = price if price is not None else next(x["total"] for x in self.items if x["id"] == iid)
            return {"price": {"value": str(p), "currency": "AUD"}, "seller": {"username": seller},
                    "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}], "itemLocation": {"country": "AU"}}
        return get

    def run_pick(self, items, reviews=None, checks=None):
        self.items = items
        out = {"items": items}
        pick, pending, calls = ev.pick_now("id", "s", out, CAT, SOLD, None, NOW, log=lambda *_: None, checks=checks, reviews=reviews, cache={})
        return pick, pending, out

    def test_sold_pick_moves_to_the_next(self):
        items = [en("a", total=80.0), en("b", total=95.0)]
        ev.get_item = lambda cid, secret, iid, now: {"_gone": True} if iid == "a" else self.at(None)(cid, secret, iid, now)
        pick, _, out = self.run_pick(items)
        self.assertEqual(pick["id"], "b")
        self.assertEqual([x["id"] for x in out["items"]], ["b"])     # the sold one is off the list too

    def test_price_went_up_too_far(self):
        ev.get_item = self.at(125)                       # sells for A$150: only 17% under now
        self.assertIsNone(self.run_pick([en("a", total=80.0)])[0])

    def test_price_went_up_but_still_a_deal(self):
        ev.get_item = self.at(115)                       # 23% under: still "Best right now", at the new price
        pick = self.run_pick([en("a", total=80.0)])[0]
        self.assertEqual((pick["id"], pick["total"], pick["tier"]), ("a", 115.0, 2))

    def test_alone_at_the_bottom(self):
        good = {"itemId": "o1", "title": "One Piece Shanks OP09-004 SP English", "price": {"value": "150", "currency": "AUD"},
                "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}], "itemLocation": {"country": "AU"},
                "seller": {"feedbackPercentage": "100.0", "feedbackScore": 900, "username": "big"}}
        ev.search = lambda *a, **k: [good]
        self.assertIsNone(self.run_pick([en("a", total=85.0)])[0])          # under 60% of A$150
        pick = self.run_pick([en("a", total=95.0)])[0]                      # 63%: fine
        self.assertIn("Next cheapest from an established seller: A$150", pick["why"])

    def copy(self, iid, total, title="One Piece Shanks OP09-004 SP English", pct="100.0", n=900):
        return {"itemId": iid, "title": title, "price": {"value": str(total), "currency": "AUD"},
                "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}], "itemLocation": {"country": "AU"},
                "seller": {"feedbackPercentage": pct, "feedbackScore": n, "username": "big" + iid}}

    def test_an_established_seller_has_it_for_much_less(self):
        """15 Dec 2026: a pick waited for Lee at A$94 saying "Next cheapest from an established seller: A$24"."""
        ev.search = lambda *a, **k: [self.copy("o1", 60)]
        self.assertIsNone(self.run_pick([en("a", total=95.0)])[0])          # A$60 is under 80% of A$95
        ev.search = lambda *a, **k: [self.copy("o1", 60, pct="97.0")]        # not an established seller: doesn't count
        self.assertEqual(self.run_pick([en("a", total=95.0)])[0]["id"], "a")
        ev.search = lambda *a, **k: [self.copy("o1", 60, title="One Piece Shanks OP09-004 English")]   # another version
        self.assertEqual(self.run_pick([en("a", total=95.0)])[0]["id"], "a")

    def test_the_going_price_is_not_a_deal(self):
        ev.search = lambda *a, **k: [self.copy("o1", 97), self.copy("o2", 104)]   # two more within 15%
        self.assertIsNone(self.run_pick([en("a", total=95.0)])[0])
        ev.search = lambda *a, **k: [self.copy("o1", 97), self.copy("o2", 140)]   # one near copy is fine
        pick = self.run_pick([en("a", total=95.0)])[0]
        self.assertIn("Next cheapest from an established seller: A$97", pick["why"])

    def test_the_feed_already_shows_the_going_price(self):
        """No eBay call: the other listings in the feed are enough (six Nami EB05-055 parallels at A$35-38 beside a A$61 "pick")."""
        calls = []
        ev.get_item = lambda *a, **k: calls.append(1) or self.at(None)(*a, **k)
        cheap = [en(i, total=t, ref=60.0) for i, t in (("c1", 55.0), ("c2", 56.0), ("c3", 57.0))]   # too close to their value to be picks
        pick, _, _ = self.run_pick([en("a", total=95.0)] + cheap)
        self.assertIsNone(pick)
        self.assertEqual(calls, [])
        self.assertEqual(ev.feed_copies(en("a"), [en("b", photo={"verdict": "other"}), en("c", post_guess=True), en("d", lang="ja")]), [])

    def test_photo_of_another_version(self):
        self.pp.check = lambda *a, **k: {"verdict": "other", "best_name": "Shanks"}
        self.assertIsNone(self.run_pick([en("a")])[0])

    def test_photo_that_fits_a_far_cheaper_printing_as_well(self):
        # 30 Dec 2026: Luffy ST37-001, the regular sold as the alt art; the two share one drawing
        cat = {"meta": {"fx": 1.5}, "cards": [["1", "s", "ST37-001", "Monkey.D.Luffy (001)", "L", "card", 0.84, 0, []],
                                              ["2", "s", "ST37-001", "Monkey.D.Luffy (001) (Alternate Art)", "L", "card", 26.72, 0, []]]}
        look = ev.art_look
        self.addCleanup(setattr, ev, "art_look", look)
        ev.art_look = lambda x, c, j, k, f, ph, **kw: ph
        def close(scores, near=None):
            self.items = [en("a", total=32.54, num="ST37-001", card="t:2", ref=40.08)]
            self.pp.check = lambda *a, **k: dict({"verdict": "match", "best": "t:2", "scores": scores}, **({} if near is None else {"near": near}))
            return ev.verify("id", "s", self.items[0], cat, {}, SOLD, None, None, NOW, None, log=lambda *_: None)[0]
        self.assertEqual(close({"t:1": 335, "t:2": 318}), "photo can't tell it from Monkey.D.Luffy (001), worth far less")
        self.assertEqual(close({"t:1": 60, "t:2": 318}), "ok")
        self.assertEqual(close({"t:1": 335, "t:2": 318}, near=[]), "ok")             # the scanner's matcher told them apart
        import deal_funnel
        self.assertEqual(deal_funnel.reason_of("photo can't tell it from X, worth far less"), "artwork")

    def test_seller_behind_the_cheap_sales(self):
        x = en("a", total=95.0)
        cheap = [[DAY, 50.0, "shop1"], [DAY, 52.0, "shop1"]] + [[DAY, 100.0, "x"]] * 5
        self.assertIsNone(self.run_pick([x], checks={tp.check_key(x): {"at": NOW, "sales": cheap}})[0])

    def test_approval(self):
        a, b = en("a", total=80.0), en("b", total=95.0)
        none = {"approved": set(), "rejected": set(), "banned": set()}
        pick, pending, _ = self.run_pick([dict(a), dict(b)], none)
        self.assertIsNone(pick)                                   # nothing approved yet: nothing shows
        self.assertEqual(pending["id"], "a")                      # the best one waits for Lee
        pick, pending, _ = self.run_pick([dict(a), dict(b)], dict(none, approved={"b"}))
        self.assertEqual((pick["id"], pending["id"]), ("b", "a"))   # b is live; a (better) waits
        pick, pending, _ = self.run_pick([dict(a), dict(b)], dict(none, approved={"a"}))
        self.assertEqual((pick["id"], pending["id"]), ("a", "b"))   # 14 Dec 2026: b still comes to Lee to post or skip
        ban = dict(none, rejected={"x"}, banned={"shop1"}, approved={"a", "b"})
        self.assertEqual(self.run_pick([dict(a), dict(b)], ban)[:2], (None, None))   # their seller was banned

    def test_review_queue(self):
        """14 Dec 2026: every passing listing Lee hasn't reviewed waits (best first, up to 3); Skip bans nobody."""
        # sellers just under "established" (99%), so the copies don't count as each other's going price (15 Dec 2026)
        items = [en(i, total=t, seller=["98.7", 500]) for i, t in (("a", 80.0), ("b", 85.0), ("c", 90.0), ("d", 95.0))]
        none = {"approved": set(), "rejected": set(), "banned": set()}
        self.items = items
        out, q = {"items": [dict(x) for x in items]}, []
        pick, pending, _ = ev.pick_now("id", "s", out, CAT, SOLD, None, NOW, log=lambda *_: None, reviews=none, cache={}, queue=q)
        self.assertIsNone(pick)
        self.assertEqual([x["id"] for x in q], ["a", "b", "c"])
        self.assertEqual(pending["id"], "a")
        skip = dict(none, rejected={"a"})                          # skipped: no seller recorded, so no ban
        out, q = {"items": [dict(x) for x in items]}, []
        ev.pick_now("id", "s", out, CAT, SOLD, None, NOW, log=lambda *_: None, reviews=skip, cache={}, queue=q)
        self.assertEqual([x["id"] for x in q], ["b", "c", "d"])

    def test_no_approval_step_still_picks_the_best(self):
        q = []
        self.items = [en("a", total=80.0), en("b", total=95.0)]
        pick, pending, _ = ev.pick_now("id", "s", {"items": self.items}, CAT, SOLD, None, NOW, log=lambda *_: None, cache={}, queue=q)
        self.assertEqual((pick["id"], pending, q), ("a", None, []))

    def test_review_message(self):
        one = ev.review_message([dict(num="OP09-004", pct=40, title="Shanks", total=90.0)])
        self.assertIn("Top pick to review: OP09-004", one["title"])
        two = ev.review_message([dict(num="OP09-004", pct=40, title="Shanks", total=90.0),
                                 dict(kind="suggest", num="OP01-120", name="Shanks (Manga)", total=100.0, worth=120.0)])
        self.assertEqual(two["title"], "2 picks to review")
        self.assertIn("OP01-120 suggested", two["body"])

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
        return tp.assess(x, tier, tp.catalog_rows(self.CAT2), comps, 1.5, NOW)

    def test_expensive_version_without_sales_is_out(self):
        for tier in (1, 2):
            self.assertIn("eBay sales", self.assess(self.x(), tier)[1])
        self.assertEqual(tp.ranked([self.x()], self.CAT2, None, NOW), [])

    def test_confirmed_by_ebay_sales_passes(self):
        comps = {"items": {"t:10": {"count": 8, "median": 1000.0, "newest": time.strftime("%Y-%m-%d", time.localtime(NOW - 86400)), "v": 2}}}
        score, facts = self.assess(self.x(), 1, comps)
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["sold_n"], 8)

    def test_cheapest_version_is_not_held_back(self):
        x = en(title="Boa Hancock OP01-078 Parallel", total=60.0, ref=115.5, card="t:11", name="Boa Hancock (Parallel)", num="OP01-078")
        self.assertIn("eBay sales", self.assess(x, 2)[1])          # every pick needs sales now

    def test_top_pick_always_needs_sales(self):
        cat = {"meta": {"fx": 1.5}, "cards": [["20", "s", "OP05-119", "Monkey.D.Luffy (SP)", "SEC", "card", 600.0, 0, [[30, 590.0], [7, 600.0]]]]}
        x = en(title="One Piece Luffy OP05-119 SP English", total=600.0, ref=900.0, card="t:20", name="Monkey.D.Luffy (SP)", num="OP05-119")
        r = tp.assess(x, 1, tp.catalog_rows(cat), None, 1.5, NOW)
        self.assertIn("needs 5+ eBay sales", r[1])


def check(x, sales, q="q"):
    """A live sold check from raw CompsAPI-style sales: [(title, US$, days ago, graded?)]."""
    raw = [{"title": t, "price": usd, "last_sold": time.strftime("%Y-%m-%d", time.localtime(NOW - d * 86400)),
            "card": {"graded": g}} for t, usd, d, g in sales]
    return {tp.check_key(x): tp.sold_stats(raw, x, q, NOW)}


class SoldChecks(unittest.TestCase):
    """12 Dec 2026: every pick is valued on sales of the exact printing, checked live for the best candidates."""
    def test_only_same_number_version_printing_language_raw(self):
        x = ja("st", title="Boa Hancock ST17-004 SR Japanese", num="ST17-004", total=20.0, ref=40.0, p25=35.0)
        c = check(x, [("Boa Hancock ST17-004 SR Japanese", 20.0, 3, False),
                      ("Boa Hancock ST17-004 SR Japanese NM", 22.0, 5, False),
                      ("Boa Hancock ST17-004 Storage Box Promo Japanese", 200.0, 2, False),   # another printing
                      ("Boa Hancock ST17-004 SR Parallel Japanese", 90.0, 2, False),          # another version
                      ("Boa Hancock ST17-004 SR English", 15.0, 2, False),                    # another language
                      ("Boa Hancock ST17-004 SR Japanese", 25.0, 2, True),                    # graded
                      ("Boa Hancock ST17-004 SR Japanese lot x3", 30.0, 2, False),            # lot
                      ("Boa Hancock ST17-005 SR Japanese", 99.0, 2, False),                   # another number
                      ("Boa Hancock ST17-004 SR Japanese", 21.0, 120, False)])                # too old
        self.assertEqual(sorted(s[1] for s in next(iter(c.values()))["sales"]), [20.0, 22.0])

    def test_fresh_offers_and_duplicate_ids_never_inflate_counts(self):
        x = ja("l", title="Boa Hancock ST17-004 SR Japanese", num="ST17-004", total=12, ref=25)
        sale = dict(title=x["title"], price=20, sold=time.strftime("%Y-%m-%d", time.gmtime(NOW)), item_id="100000000001")
        raw = [sale, sale, dict(sale, item_id="100000000002", best_offer=True)]
        self.assertEqual(len(tp.sold_stats(raw, x, "q", NOW)["sales"]), 1)

    # 25 Dec 2026: one accepted offer used to throw away every ordinary sale of the card
    def swept(self, offers=1, plain=3, **extra):
        day = time.strftime("%Y-%m-%d", time.gmtime(NOW - 86400))
        rows = [{"url": f"https://www.ebay.com/itm/20000000000{i}", "price": p, "sold": day, "offer": i >= plain, "grade": "Raw"}
                for i, p in enumerate([100.0, 102.0, 98.0, 101.0, 99.0][:plain] + [500.0] * offers)]
        return {"items": {"t:3": {"count": len(rows), "median": 250.0, "p25": 98.0, "p75": 500.0, "newest": day, "v": 3, "sales": rows, **extra}}}

    def test_an_offer_is_left_out_and_never_moves_the_value(self):
        got = tp.sold_for(en(card="t:3"), 2, self.swept(), None, 1.5, NOW)
        self.assertEqual((got["median"], got["n"]), (150.0, 3))

    def test_too_few_ordinary_sales_left_is_still_no_value(self):
        self.assertIsNone(tp.sold_for(en(card="t:3"), 2, self.swept(offers=9, plain=2), None, 1.5, NOW))

    def test_the_full_set_of_ordinary_sales_is_used_when_saved(self):
        firm = {"firm": {"n": 40, "median": 110.0, "p25": 100.0, "p75": 120.0, "newest": "x"}}
        got = tp.sold_for(en(card="t:3"), 2, self.swept(**firm), None, 1.5, NOW)
        self.assertEqual((got["median"], got["n"]), (165.0, 40))

    def test_sales_far_below_the_card_are_left_out(self):
        # Japanese OP05-119 parallel: other copies ask A$150+, "sales" at US$7-13 are reprints/proxies
        x = ja("l", title="Monkey D. Luffy OP05-119 SEC Parallel Japanese", num="OP05-119", total=180.0, ref=300.0, p25=200.0)
        c = check(x, [("Luffy OP05-119 SEC Parallel Japanese", usd, d, False)
                      for usd, d in ((7.86, 1), (12.0, 3), (13.0, 6), (152.5, 8), (6.93, 9), (160.0, 10), (149.0, 12))])
        self.assertEqual(sorted(s[1] for s in next(iter(c.values()))["sales"]), [149.0, 152.5, 160.0])

    def test_check_values_the_pick(self):
        x = en(total=95.0)
        c = check(x, [("One Piece Shanks OP09-004 SP", usd, d, False) for usd, d in ((100, 1), (98, 3), (105, 6), (101, 9), (99, 20))])
        score, facts = why_not(x, 1, comps=None) if False else tp.assess(x, 1, tp.catalog_rows(CAT), None, 1.5, NOW, None, c)
        self.assertIsNotNone(score, facts)
        self.assertEqual((facts["sold"], facts["sold_n"], facts["sold_src"]), (150.0, 5, "check"))
        # the live check (exact printing) wins over a mixed sweep price
        sweep = sold(median=300.0)
        self.assertEqual(tp.assess(x, 1, tp.catalog_rows(CAT), sweep, 1.5, NOW, None, c)[1]["sold"], 150.0)

    def test_spread_out_sales_mean_mixed_versions(self):
        x = en(total=95.0)
        c = check(x, [("One Piece Shanks OP09-004 SP", usd, 2, False) for usd in (68, 70, 72, 100, 220, 230, 240, 250)])
        self.assertIn("spread out", tp.assess(x, 2, tp.catalog_rows(CAT), None, 1.5, NOW, None, c)[1])

    def test_top_pick_must_beat_most_recent_sales(self):
        x = en(total=100.0)
        c = check(x, [("One Piece Shanks OP09-004 SP", usd, 2, False) for usd in (60, 62, 140, 141, 142, 143)])
        r = tp.assess(x, 1, tp.catalog_rows(CAT), None, 1.5, NOW, None, c)
        self.assertEqual(r[1], "not under the cheaper recent sales")

    def test_candidates_for_a_check(self):
        fresh, waiting, old = en("f", total=95.0), en("w", total=40.0, ref=60.0, title="One Piece Roronoa Zoro OP06-118 Alt Art", card="t:3",
                                                    name="Roronoa Zoro (Alternate Art)", num="OP06-118"), en("o", found=NOW - 20 * 3600)
        done = check(fresh, [])
        todo = tp.needs_check([fresh, waiting, old], CAT, None, done, NOW)
        self.assertEqual([x["id"] for x in todo], ["w"])          # f was just checked; o is too old to be a pick
        self.assertEqual(tp.check_query(waiting), "one piece OP06-118 Roronoa Zoro alt art")
        self.assertIn("japanese", tp.check_query(ja(), {"OP01-016": "Nami"}))
        self.assertIn("Nami", tp.check_query(ja(), {"OP01-016": "Nami"}))

    def test_lots_listed_and_no_sales(self):
        x = ja(n=14)
        self.assertEqual(tp.assess(x, 2, {}, None, 1.5, NOW, None, check(x, []))[1], "lots listed but nothing selling")


class WrongVersion(unittest.TestCase):
    def test_valued_as_a_pricier_version_than_the_title_says(self):
        x = en(title="Bandai One Piece OP09-004 Shanks SP Special Foil English", name="Shanks (SP) (Silver)")
        self.assertIn("silver", why_not(x, 2)[1])
        self.assertIsNone(tp.chase_flag("Shanks OP09-004 Special Foil", "Shanks (SP)"))

    def test_printings_share_a_number(self):
        self.assertEqual(tp.printing_tags("Boa Hancock ST17-004 SR Storage Box Set Promo"), {"storage_box"})
        self.assertEqual(tp.printing_tags("Luffy ST13-003 7-Eleven Campaign"), {"seven_eleven"})
        self.assertEqual(tp.printing_tags("Luffy PRB01-001 The Best", "PRB01-001"), set())
        self.assertEqual(tp.printing_tags("Shanks OP01-120 SEC Japanese NM"), set())
        # 15 Dec 2026: a bare "promo" is a printing of its own; a promo number (P-...) already says so
        self.assertEqual(tp.printing_tags("Stussy OP17-054 R Extra Grand Battle 2026 October Promo Japanese", "OP17-054"), {"event"})
        self.assertEqual(tp.printing_tags("Stussy OP17-054 R Promo Japanese", "OP17-054"), {"promo"})
        self.assertEqual(tp.printing_tags("Luffy P-001 Promo Japanese", "P-001"), set())
        self.assertEqual(tp.printing_tags("Luffy ST21-014 Magazine Promo Card", "ST21-014"), {"magazine"})
        self.assertIsNone(tp.ja_key(dict(title="Boa Hancock ST17-004 Storage Box Promo Japanese", num="ST17-004")))
        self.assertIsNone(tp.ja_key(dict(title="Luffy OP05-119 Parallel Japanese", num="OP05-119"),
                                    {"items": {"j:OP05-119_p2": {}}}))      # two parallels: can't tell which

    def test_more_red_flags(self):
        for t in ("Loki OP17-119 SEC Parallel Japan Used", "Luffy ST29-001 Magazine Vol.21 Promo Japanese PRESALE",
                  "ONE PIECE Magazine Vol.21 + Luffy ST29-001 Promo Card Japan", "Luffy ST21-014 Weekly Shonen Jump 2025 Promo",
                  "Nami OP01-016 Japanese pre-order", "Zoro OP01-025 light wear Japanese"):
            self.assertIsNotNone(tp.red_flag(t), t)
        self.assertIsNone(tp.red_flag("ONE PIECE Card Luffy ST29-001 Magazine Vol.21 Promo Card Only Japanese"))
        self.assertIsNone(tp.red_flag("Sanji OP01-005 Unused Japanese NM"))


class LiveChecksInTheJob(unittest.TestCase):
    def test_sold_checks_capped_and_saved(self):
        items = [en(str(i), total=95.0 + i, title=f"Shanks OP09-004 SP copy{i}") for i in range(6)]
        asked = []

        def call(path, key, **p):
            asked.append(dict(p, path=path))
            return {"items": [{"title": "One Piece Shanks OP09-004 SP", "price": 100, "last_sold": DAY}] * 5}
        out = {"items": items}
        got, n = ev.sold_checks("k", out, CAT, None, {}, NOW, log=lambda *_: None, call=call)
        self.assertEqual(n, 1)                                    # all six are the same card + version: one search
        self.assertEqual((asked[0]["graded"], asked[0]["path"], asked[0]["size"]), ("false", "sold", 200))
        self.assertNotIn("lang", asked[0])
        p = tp.choose(items, CAT, None, None, NOW, checks=got["checks"])
        self.assertEqual((p["tier"], p["sold_n"]), (1, 5))
        # nothing new to check: no calls; another day resets the count
        self.assertEqual(ev.sold_checks("k", out, CAT, None, got, NOW + 60, log=lambda *_: None, call=call)[1], 0)
        ja_items = [ja(str(i), title=f"Nami OP0{i}-016 SP Japanese", num=f"OP0{i}-016") for i in range(1, 9)]
        got2, n = ev.sold_checks("k", {"items": ja_items}, CAT, None, {"used": [time.strftime("%Y-%m-%d", time.gmtime(NOW)), ev.CHECKS_PER_DAY - 2]},
                                 NOW, log=lambda *_: None, call=call)
        self.assertEqual((n, got2["used"][1]), (2, ev.CHECKS_PER_DAY))   # the daily cap
        self.assertEqual(asked[-1]["lang"], "ja")
        self.assertEqual(ev.sold_checks("", {"items": ja_items}, CAT, None, {}, NOW, call=call)[1], 0)   # no key: no calls

    def test_a_plain_japanese_card_gets_no_live_check_and_uses_none(self):
        # 16 Dec 2026: titles that leave the version out pool dearer printings' sales (plain Nami EB05-055 at US$71)
        plain = [ja(str(i), title=f"Nami OP0{i}-016 SR Japanese", num=f"OP0{i}-016") for i in range(1, 5)]
        asked = []
        got, n = ev.sold_checks("k", {"items": plain}, CAT, None, {}, NOW, log=lambda *_: None, call=lambda *a, **p: asked.append(p) or {"items": []})
        self.assertEqual((n, asked), (0, []))
        x = plain[0]
        self.assertTrue(tp.plain_ja(x))
        self.assertFalse(tp.plain_ja(ja()))                       # "SP" in the title: a version, checked as before
        self.assertFalse(tp.plain_ja(en("e", title="Shanks OP09-004")))
        old = {tp.check_key(x): {"q": "q", "at": NOW, "sales": [[DAY, 70.0]] * 9}}        # a check saved before this rule
        self.assertIsNone(tp.sold_for(x, 2, None, old, 1.5, NOW, tp.KEEP_CHECK_DAYS))
        sweep = {"items": {"j:OP01-016": {"v": 3, "median": 20.0, "count": 6, "newest": DAY}}}
        self.assertEqual(tp.sold_for(x, 2, sweep, old, 1.5, NOW, tp.KEEP_CHECK_DAYS)["median"], 30.0)   # the exact card's sweep still counts


class PostageHidesTooCheap(unittest.TestCase):
    def test_card_price_before_postage(self):
        # sells for A$150; A$60 card + A$40 postage/GST = A$100 delivered (33% under) but the card alone is 60% under
        x = en(total=100.0, price=60.0, post=34.0, gst=6.0)
        self.assertIn("card alone is 60% under", why_not(x, 2)[1])
        self.assertIsNotNone(why_not(en(total=100.0, price=90.0, post=10.0), 2)[0])     # a normal postage split


class SoldFirst(unittest.TestCase):
    def test_sweep_prices_before_the_exact_printing_check_dont_count(self):
        old = {"items": {"t:1": {"count": 9, "median": 100.0, "newest": DAY}}}
        self.assertIn("needs 5+", why_not(en(), 1, old)[1])

    def test_targets_from_sweep_and_checks(self):
        newest = time.strftime("%Y-%m-%d", time.localtime(NOW - 86400))
        comps = {"items": {
            "t:1": {"count": 30, "median": 100.0, "newest": newest, "v": 2},          # solid: A$150
            "t:2": {"count": 30, "median": 100.0, "newest": newest},                  # before the exact-printing check
            "t:3": {"count": 3, "median": 100.0, "newest": newest, "v": 2},           # too few sales
            "t:4": {"count": 30, "median": 10.0, "newest": newest, "v": 2},           # not worth enough
            "t:1|PSA 10": {"count": 30, "median": 900.0, "newest": newest, "v": 2},   # a slab
        }}
        tg = {k: {"num": "OP09-004", "ref": "Shanks (SP)", "lang": "en", "tags": {"sp"}} for k in ("t:1", "t:2", "t:3", "t:4")}
        chk = check(ja(), [("One Piece Nami OP01-016 SP Japanese", 80.0, d, False) for d in (1, 2, 3, 4, 5, 6)], q="one piece OP01-016 Nami japanese SP")
        t = ev.sold_targets(comps, CAT, tg, NOW, chk)
        self.assertEqual([k for k, _ in t], ["t:1", next(iter(chk))])     # most sales first: 30, then the check's 6
        self.assertEqual(dict(t)["t:1"], "one piece OP09-004 Shanks SP")
        self.assertEqual(len(ev.sold_queries(t, 7)), 2)
        self.assertEqual(ev.sold_queries([], 7), [])

    def test_best_right_now_at_20_percent(self):
        x = en(total=115.0)                                       # sells for A$150: 23% under
        c = check(x, [("One Piece Shanks OP09-004 SP", usd, d, False) for usd, d in ((100, 1), (98, 3), (105, 6), (101, 9), (99, 20))])
        rows = tp.catalog_rows(CAT)
        self.assertIsNotNone(tp.assess(x, 2, rows, None, 1.5, NOW, None, c)[0])
        self.assertIn("not far enough", tp.assess(x, 1, rows, None, 1.5, NOW, None, c)[1])


class ThinJapaneseMarket(unittest.TestCase):
    """13 Dec 2026: eBay sales of the exact printing value a Japanese card even when few copies are listed,
    or the asking prices are spread over several versions. Without those sales the old reasons stand."""
    NAMI = "One Piece Nami OP01-016 Japanese"
    SALES = sold("j:OP01-016", median=100.0)                         # sells for A$150

    def test_few_copies_valued_on_sales(self):
        score, facts = why_not(ja(title=self.NAMI, total=110.0, n=1, p25=130.0), 2, self.SALES)
        self.assertIsNotNone(score, facts)
        self.assertEqual((facts["worth"], facts["worth_from"]), (150.0, "sold"))

    def test_few_copies_listed_cheaper_still_out(self):
        self.assertEqual(why_not(ja(title=self.NAMI, total=110.0, n=2, p25=100.0), 2, self.SALES)[1],
                         "not under the cheaper Japanese copies")

    def test_spread_out_asking_prices_valued_on_sales(self):
        score, facts = why_not(ja(title=self.NAMI, total=110.0, p25=60.0), 2, self.SALES)
        self.assertIsNotNone(score, facts)
        self.assertEqual(facts["worth_from"], "sold")

    def test_no_sales_old_reasons(self):
        self.assertEqual(why_not(ja(title=self.NAMI, n=1), 2, {})[1], "too few Japanese copies to compare")
        self.assertEqual(why_not(ja(title=self.NAMI, p25=60.0), 2, {})[1], "Japanese prices too spread out")

    def test_let_in_on_sales_uses_the_asking_median_only_as_a_cap(self):
        # in the feed on its sales (ref = sold median A$150), 6 tight copies asking A$130: capped at the asking prices
        x = ja(title=self.NAMI, total=85.0, ref=150.0, ref_kind="sold", ask_med=130.0, n=6, p25=120.0)
        score, facts = why_not(x, 2, self.SALES)
        self.assertIsNotNone(score, facts)
        self.assertEqual((facts["worth"], facts["worth_from"]), (110.5, "ja_listings"))     # 85% of A$130

    def test_still_needs_20_percent_under_sales(self):
        self.assertIn("not far enough", why_not(ja(title=self.NAMI, total=130.0, n=0, p25=None), 2, self.SALES)[1])


class CompsBudget(unittest.TestCase):
    def test_quota_and_auto_budget(self):
        import datetime as dt
        import ebay_comps as ec
        self.assertEqual(ec.remaining({"monthly_quota": 5000, "monthly_used": 49}), 4951)
        # 13 Dec 2026: the cap went 160 -> 250, so the month's quota spread over the days left decides it here
        self.assertEqual(ec.auto_budget(4951, dt.datetime(2026, 12, 12, tzinfo=dt.timezone.utc)),
                         min(ec.AUTO_DAILY_MAX, (4951 - 5 - ec.PICK_RESERVE * 20) // 20))
        self.assertEqual(ec.auto_budget(100000, dt.datetime(2026, 12, 12, tzinfo=dt.timezone.utc)), ec.AUTO_DAILY_MAX)
        self.assertEqual(ec.auto_budget(1000, dt.datetime(2026, 12, 22, tzinfo=dt.timezone.utc)), (1000 - 5 - ec.PICK_RESERVE * 10) // 10)
        self.assertEqual(ec.auto_budget(None, dt.datetime(2026, 12, 12, tzinfo=dt.timezone.utc)), 3)


if __name__ == "__main__":
    unittest.main()
