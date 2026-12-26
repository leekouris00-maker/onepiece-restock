"""Tests for "Solid value" (15 Dec 2026): the list under Our top pick, live without the owner's Post. No network.

Run:  python -m unittest tests.test_solid_value
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import top_pick as tp  # noqa: E402
import ebay_value as ev  # noqa: E402
from tests.test_top_pick import CAT, NOW, SOLD, en, sold  # noqa: E402

ROWS = tp.catalog_rows(CAT)
MATCH = {"v": "match", "name": "Shanks (SP)"}


def judge(x, others=(), comps=SOLD, **kw):
    return tp.solid(x, ROWS, comps, 1.5, NOW, others, **kw)


class Formula(unittest.TestCase):
    def test_ten_percent_under_sales_is_solid(self):
        # Shanks sells for A$150 (9 sales); A$130 delivered is 13.3% under: not a top pick, but solid value
        x = en(total=130.0, pcheck=MATCH)
        self.assertIsNone(tp.assess(x, 2, ROWS, SOLD, 1.5, NOW)[0])
        score, f = judge(x)
        self.assertIsNotNone(score, f)
        self.assertEqual((f["worth"], f["pct_under"], f["worth_from"]), (150.0, 13.3, "sold"))
        self.assertAlmostEqual(score, 13.3 * f["trust"], places=1)

    def test_age_is_a_weight_not_a_limit(self):
        fresh, old = en(total=110.0, pcheck=MATCH), en(total=110.0, pcheck=MATCH, found=NOW - 11 * 86400)
        self.assertIn("168 hours", tp.assess(old, 2, ROWS, SOLD, 1.5, NOW)[1])
        a, b = judge(fresh), judge(old)
        self.assertIsNotNone(b[0], b[1])
        self.assertGreater(a[0], b[0])
        self.assertEqual((a[1]["parts"]["age"], b[1]["parts"]["age"]), (1.0, 0.75))
        self.assertTrue(any("days ago and still for sale" in l for l in tp.why_solid(old, b[1])))

    def test_going_price_lowers_the_value(self):
        # Yamato OP16-098 SP: sales said A$200, a dozen established sellers asked ~A$160. A$152 is 5% under, not 24%.
        x = en(total=110.0, pcheck=MATCH)
        self.assertEqual(judge(x, [118.0, 120.0, 125.0])[1], "not far enough under what it's worth")
        score, f = judge(x, [128.0, 130.0, 135.0])
        self.assertEqual((f["worth"], f["worth_from"], f["pct_under"]), (130.0, "going", 15.4))
        self.assertIn("what other established sellers ask", tp.why_solid(x, f)[0])
        self.assertEqual(judge(x, [200.0])[1]["worth"], 150.0)          # one dearer copy says nothing
        self.assertEqual(judge(x, [90.0])[1], "priced at or above what it's worth")

    def test_needs_sales_of_the_exact_card(self):
        self.assertIn("needs 3+ eBay sales", judge(en(total=110.0), comps=None)[1])

    def test_too_cheap_to_trust(self):
        self.assertEqual(judge(en(total=60.0))[1], "too cheap to trust")                 # 60% under
        # Sanji & Pudding EB02-035: A$9 card + A$20 postage and GST. Delivered it's 20% under A$37; the card alone is 75% under.
        x = en(total=120.0, price=40.0, post=70.0, gst=10.0)
        self.assertIn("the card alone is 73% under", judge(x)[1])

    def test_small_saving_and_cheap_cards_are_out(self):
        cheap = sold(median=40.0)                                                       # sells for A$60
        self.assertEqual(judge(en(total=53.0, ref=90.0), comps=cheap)[1], "saving too small")   # 11.7% under, A$7
        self.assertEqual(judge(en(total=16.0, ref=40.0), comps=sold(median=13.0))[1], "card not worth enough")

    def test_trust_holds_back_a_thin_case(self):
        # Nami OP14-031: 16% under, but few sales, a seller on 60 ratings, photo not matched, language from the title
        x = en(total=126.0, seller=["100.0", 60], lang_by="title", found=NOW - 10 * 86400)
        score, why = judge(x, comps=sold(n=4))
        self.assertIsNone(score)
        self.assertIn("not enough to go on", why)
        self.assertEqual(judge(en(total=126.0, seller=["100.0", 40]))[1], "seller feedback")
        self.assertIsNotNone(judge(en(total=126.0, seller=["99.0", 60], pcheck=MATCH))[0])   # 50+ ratings is enough here

    def test_title_and_photo_rules_still_apply(self):
        self.assertIn("title says", judge(en(title="One Piece Shanks OP09-004 SP English PSA 10", total=120.0))[1])
        self.assertEqual(judge(en(total=120.0, photo={"verdict": "other"}))[1], "photo shows another version")
        self.assertEqual(judge(en(total=120.0, post_guess=True))[1], "postage not shown")
        self.assertEqual(judge(en(total=120.0, lang_by="guess"))[1], "language not confirmed")

    def test_candidates_for_a_sold_check_at_any_age(self):
        old = en(total=120.0, found=NOW - 20 * 86400)                                   # 20% under TCGplayer, no sales yet
        self.assertEqual(tp.needs_check([old], CAT, None, {}, NOW), [])                 # the top pick's list skips it (age)
        self.assertEqual(tp.needs_check_solid([old], CAT, None, {}, NOW, lambda x: []), [old])
        self.assertEqual(tp.needs_check_solid([old], CAT, SOLD, {}, NOW, lambda x: []), [])    # already has sales


class SoldCheckQueue(unittest.TestCase):
    def test_likeliest_first_not_cheapest_looking(self):
        far = en("far", title="One Piece Shanks OP09-004 SP English", total=75.0, seller=["98.6", 60], lang_by="title")     # 50% under
        good = en("good", title="One Piece Roronoa Zoro OP06-118 Alt Art English", total=45.0, ref=60.0, card="t:3", num="OP06-118",
                  name="Roronoa Zoro (Alternate Art)", pcheck={"v": "match", "name": "Roronoa Zoro (Alternate Art)"})        # 25% under
        self.assertEqual([x["id"] for x in tp.needs_check_solid([far, good], CAT, None, {}, NOW, lambda x: [])], ["good", "far"])

    def test_a_check_lasts_a_week_for_solid_value_three_days_for_the_top_pick(self):
        x = en(total=120.0, pcheck=MATCH)
        day = lambda d: __import__("time").strftime("%Y-%m-%d", __import__("time").gmtime(NOW - d * 86400))
        c = {tp.check_key(x): {"at": NOW - 5 * 86400, "q": "q", "raw": 9, "sales": [[day(6), 100.0]] * 6}}
        self.assertIsNotNone(judge(x, comps=None, checks=c)[0])                          # five days old: still good here
        self.assertIsNone(tp.sold_for(x, 2, None, c, 1.5, NOW))                          # the top pick wants a fresh one
        self.assertEqual(tp.needs_check_solid([x], CAT, None, c, NOW, lambda x: []), [])
        c[tp.check_key(x)]["at"] = NOW - 8 * 86400
        self.assertIn("needs 3+ eBay sales", judge(x, comps=None, checks=c)[1])
        self.assertEqual(tp.needs_check_solid([x], CAT, None, c, NOW, lambda x: []), [x])


class TheList(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.real = ev.verify

        def fake(cid, secret, x, cat, jpc, comps, checks, reviews, now, names, log=print):
            self.calls.append(x["id"])
            if reviews and str(x.get("seller_id") or "").lower() in reviews["banned"]:
                return "seller banned (a pick of theirs was rejected)", [], 1
            return x.get("_verdict", "ok"), ["Photo matches the official picture of this version"], 2
        ev.verify = fake
        self.names = ev.jp_names
        ev.jp_names = lambda *a: {}

    def tearDown(self):
        ev.verify, ev.jp_names = self.real, self.names

    def run_it(self, items, prev=None, reviews=None, cache=None, skip=()):
        out = {"items": items}
        got, calls = ev.solid_now("i", "s", out, CAT, SOLD, prev, NOW, log=lambda *a: None, reviews=reviews,
                                  cache=cache if cache is not None else {}, skip=skip)
        return got, calls, out

    def test_goes_live_without_approval_one_per_card(self):
        a = en("a", total=120.0, seller_id="s1", pcheck=MATCH)
        b = en("b", total=125.0, seller_id="s2", pcheck=MATCH)                           # the same card, dearer
        reviews = {"approved": set(), "rejected": set(), "banned": set()}                # approval is on; nothing posted
        got, calls, _ = self.run_it([b, a], reviews=reviews)
        self.assertEqual([p["id"] for p in got], ["a"])
        self.assertEqual((got[0]["tier"], got[0]["label"], got[0]["pct"]), (3, "Solid value", 20.0))
        self.assertIn("Photo matches the official picture of this version", got[0]["why"])
        self.assertEqual(calls, 2)

    def test_skipped_listing_banned_seller_and_the_pick_stay_out(self):
        a, b, c = (en(i, total=t, seller_id=s, pcheck=MATCH) for i, s, t in (("a", "s1", 105.0), ("b", "bad", 108.0), ("c", "s3", 110.0)))
        a["seller"] = b["seller"] = ["98.6", 60]                                         # not "established": no going price from them
        reviews = {"approved": set(), "rejected": {"a"}, "banned": {"bad"}}
        self.assertEqual([p["id"] for p in self.run_it([a, b, c], reviews=reviews)[0]], ["c"])
        self.assertEqual(self.run_it([a, b, c], skip={"a", "b", "c"})[0], [])

    def test_sold_or_failed_listings_are_not_shown(self):
        gone, bad = en("g", total=118.0, _verdict="gone", pcheck=MATCH), en("x", total=119.0, _verdict="photo looks like Shanks", pcheck=MATCH)
        good = en("k", title="One Piece Roronoa Zoro OP06-118 Alt Art English", total=50.0, ref=60.0, card="t:3", num="OP06-118",
                  name="Roronoa Zoro (Alternate Art)", pcheck=MATCH)
        comps = {"items": dict(SOLD["items"], **sold("t:3", median=40.0)["items"])}
        out = {"items": [gone, bad, good]}
        got, _ = ev.solid_now("i", "s", out, CAT, comps, None, NOW, log=lambda *a: None, cache={})
        self.assertEqual([p["id"] for p in got], ["k"])
        self.assertNotIn("g", [x["id"] for x in out["items"]])                           # a sold listing leaves the feed

    def test_looks_are_limited_and_reused(self):
        cards = [["%d" % (10 + i), "s", "OP20-%03d" % i, "Card %d (SP)" % i, "SR", "card", 100.0, 90, [[30, 100.0], [7, 100.0]]] for i in range(8)]
        cat = {"meta": {"fx": 1.5}, "cards": cards}
        comps = {"items": {"t:%d" % (10 + i): sold()["items"]["t:1"] for i in range(8)}}
        items = [en("i%d" % i, title="One Piece Card %d OP20-%03d SP English" % (i, i), total=110.0 + i, card="t:%d" % (10 + i),
                    num="OP20-%03d" % i, name="Card %d (SP)" % i, pcheck=MATCH) for i in range(8)]
        cache = {}
        got, _ = ev.solid_now("i", "s", {"items": items}, cat, comps, None, NOW, log=lambda *a: None, cache=cache)
        self.assertEqual((len(got), len(self.calls)), (ev.SOLID_LOOKS, ev.SOLID_LOOKS))  # 4 new looks a run
        got2, _ = ev.solid_now("i", "s", {"items": items}, cat, comps, got, NOW + 1800, log=lambda *a: None, cache=cache)
        self.assertEqual(len(got2), ev.SOLID_MAX)                                        # the next run adds more, up to 6
        self.assertEqual(len(self.calls), ev.SOLID_MAX)                                  # the first four weren't looked at again
        self.assertEqual(got2[0]["picked"], got[0]["picked"])
        self.calls.clear()
        ev.solid_now("i", "s", {"items": items}, cat, comps, got2, NOW + 3 * 3600, log=lambda *a: None, cache=cache)
        self.assertEqual(len(self.calls), ev.SOLID_MAX)                                  # showing ones are re-checked every 2 h


class Grades(unittest.TestCase):
    def x(self, **kw):
        d = dict(id="a", num="OP09-004", lang="en", title="One Piece Shanks OP09-004 SP English", total=80.0, seller=["100.0", 500],
                 seller_id="me", lang_by="ebay", post_guess=False, pcheck=MATCH)
        d.update(kw)
        return d

    def test_far_too_cheap_is_not_checked(self):
        t = ev.trust_one(self.x(total=29.38), [], {"median": 146.83, "n": 10})          # "A checked, 80% under"
        self.assertEqual((t["g"], t["w"]), ("C", ["cheap"]))
        mixed = ev.trust_one(self.x(), [], {"median": 100.0, "n": 10, "p25": 30.0, "p75": 120.0})
        self.assertEqual((mixed["g"], mixed["w"]), ("C", ["cheap"]))
        self.assertEqual(ev.trust_one(self.x(), [], {"median": 100.0, "n": 10, "p25": 90.0, "p75": 110.0})["g"], "A")


class AustralianSearch(unittest.TestCase):
    def test_queries_rotate(self):
        cat = {"sets": [{"code": "OP18"}, {"code": "EB05"}, {"code": "ST30"}]}
        a, b = ev.au_queries(cat, 0), ev.au_queries(cat, 1)
        self.assertEqual((len(a), len(b)), (ev.AU_PER_RUN, ev.AU_PER_RUN))
        self.assertFalse(set(a) & set(b))
        every = {q for s in range(24) for q in ev.au_queries(cat, s)}
        self.assertIn("one piece OP18", every)
        self.assertNotIn("one piece ST30", every)

    def test_filter_is_australia_only(self):
        import deal_finder as df
        import ebay_watch as ew
        seen, real = [], ew._call
        ew._call = lambda req: seen.append(req.full_url) or {"itemSummaries": []}
        try:
            df._search_newest("tok", "one piece", 5, local=True)
            df._search_newest("tok", "one piece", 5)
        finally:
            ew._call = real
        self.assertIn("itemLocationCountry%3AAU", seen[0])
        self.assertNotIn("itemLocationCountry", seen[1])


if __name__ == "__main__":
    unittest.main()
