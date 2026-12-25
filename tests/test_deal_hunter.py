"""Deal Hunter (upgrade 7): shared checks, personal matching, ranking, coverage, search plan, notification rules.
Everything here is offline: a small made-up catalogue and feed, no database, no eBay, nothing sent."""
import copy
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import deal_hunter as H  # noqa: E402

NOW = 1_800_000_000.0
EN = {"sets": [{"id": "100", "code": "OP05", "kind": "booster"}, {"id": "900", "code": "PR", "kind": "promo"}],
      "cards": [["1", "100", "OP05-069", "Trafalgar Law", "SR", "card", 5, 4, []],
                ["2", "100", "OP05-069", "Trafalgar Law (Alternate Art)", "SR", "card", 80, 70, []],
                ["3", "100", "OP05-060", "Monkey.D.Luffy", "L", "card", 3, 2, []],
                ["4", "100", "OP05-070", "Dragon Claw", "C", "card", 1, 1, []],
                ["5", "100", "OP05-071", "Law & Bepo", "R", "card", 2, 1, []],
                ["6", "900", "OP05-069", "Trafalgar Law (Judge Pack Vol. 5)", "PR", "card", 60, 50, []],
                ["7", "100", "", "DON!! Card (Gold)", "DON!!", "don", 9, 8, []],
                ["8", "100", "", "Booster Box", "", "sealed", 200, 190, []]]}
JP = {"sets": [{"id": "jp5", "code": "OP05", "kind": "booster"}],
      "cards": [["OP05-069", "jp5", "OP05-069", "Trafalgar Law", "SR", "トラファルガー・ロー", "1", 0, ""],
                ["OP05-069_p1", "jp5", "OP05-069", "Trafalgar Law", "SR", "トラファルガー・ロー", "2", 0, "Parallel"],
                ["OP05-119_p1", "jp5", "OP05-119", "Monkey.D.Luffy", "SEC", "モンキー・D・ルフィ", "", 0, "Parallel 1"],
                ["OP05-119_p2", "jp5", "OP05-119", "Monkey.D.Luffy", "SEC", "モンキー・D・ルフィ", "", 0, "Parallel 1"],
                ["ST06-006_p1", "jp5", "ST06-006", "Tashigi", "SP", "たしぎ", "", 0, "Parallel"]]}
CAT = H.Catalogue(EN, JP)
CFG = copy.deepcopy(H.DEFAULTS)


def entry(estimate_usd=100.0, n=6, score=70, band="moderate", liq="active", warn=()):
    return {"ok": True, "w": {"90": {"estimate": estimate_usd, "low": estimate_usd * .9, "high": estimate_usd * 1.1, "n": n}},
            "conf": {"score": score, "band": band}, "liq": {"code": liq}, "last": "2026-12-10", "warn": [[w, w] for w in warn],
            "sc": {"conservative": estimate_usd * .9, "typical": estimate_usd, "optimistic": estimate_usd * 1.1}}


INTEL = {"t:2": (entry(100.0), 1.5), "j:OP05-069_p1": (entry(40.0, n=3, score=45, band="limited", liq="slow"), 1.5)}


def listing(item="111111111111", **kw):
    x = {"id": f"v1|{item}|0", "url": f"https://www.ebay.com.au/itm/{item}", "title": "Trafalgar Law OP05-069 Alt Art English NM",
         "image": "https://i.ebayimg.com/x.jpg", "price": 100.0, "post": 10.0, "gst": 0.0, "total": 110.0, "post_guess": False,
         "where": "Australia", "offers": False, "seller": ["99.8", 1500], "seller_id": "goodshop", "listed": NOW - 3600,
         "lang": "en", "lang_by": "title", "num": "OP05-069", "card": "t:2", "vtags": ["aa"], "seen": NOW - 600,
         "pcheck": {"v": "match", "name": "Trafalgar Law (Alternate Art)"}, "tr": {"g": "A"}}
    x.update(kw)
    return x


def ja(item="222222222222", **kw):
    base = dict(title="Trafalgar Law OP05-069 SR Parallel Japanese", lang="ja", lang_by="ebay", card=None, vtags=["aa"],
                pcheck={"v": "match", "name": "Trafalgar Law (Parallel)"}, price=30.0, post=5.0, gst=3.5, total=38.5, where="Japan")
    base.update(kw)
    return listing(item, **base)


def prof(**raw):
    return H.clean_profile(raw, CAT)[0]


def go(items, profile, ctx=None, intel=INTEL, cfg=CFG, now=NOW):
    rows = H.shared_pass({"items": items}, CAT, intel, now, cfg)
    return H.hunt(rows, profile, ctx or {}, CAT, now, cfg, {})


class SharedChecks(unittest.TestCase):
    def reason(self, x):
        return H.eligible(x, CAT, NOW, CFG)[1]

    def test_a_clean_listing_resolves_to_its_exact_printing(self):
        p, why = H.eligible(listing(), CAT, NOW, CFG)
        self.assertIsNone(why)
        self.assertEqual(p["key"], "t:2")
        self.assertEqual(H.eligible(ja(), CAT, NOW, CFG)[0]["key"], "j:OP05-069_p1")

    def test_missing_or_inconsistent_delivered_cost(self):
        self.assertEqual(self.reason(listing(post_guess=True)), "cost")
        self.assertEqual(self.reason(listing(total=105.0)), "cost")
        self.assertEqual(self.reason(listing(post=None)), "cost")

    def test_expired_stale_and_odd_links(self):
        self.assertEqual(self.reason(listing(gone=NOW)), "gone")
        self.assertEqual(self.reason(listing(seen=NOW - 7 * 3600)), "stale")
        self.assertEqual(self.reason(listing(url="https://evil.example/itm/111111111111")), "item")
        self.assertEqual(self.reason(listing(id="v1|999999999999|0")), "item")

    def test_failed_image_matching_and_guessed_language(self):
        self.assertEqual(self.reason(listing(pcheck={"v": "unsure", "name": "x"})), "photo")
        self.assertEqual(self.reason(listing(pcheck=None)), "photo")
        self.assertEqual(self.reason(listing(lang_by="guess")), "language")
        self.assertEqual(self.reason(listing(lang_by="seller")), "language")

    def test_photo_name_must_be_the_card_the_feed_named(self):
        self.assertEqual(self.reason(listing(pcheck={"v": "match", "name": "Trafalgar Law"})), "printing")
        self.assertEqual(self.reason(listing(card=None)), "printing")
        self.assertEqual(self.reason(listing(card="t:3")), "printing")           # another number's card

    def test_two_japanese_printings_with_one_label_prove_nothing(self):
        x = ja(num="OP05-119", title="Monkey D Luffy OP05-119 SEC Parallel Japanese", pcheck={"v": "match", "name": "Monkey.D.Luffy (Parallel 1)"})
        self.assertEqual(self.reason(x), "printing")

    def test_title_and_printing_must_agree_on_the_version(self):
        self.assertEqual(self.reason(listing(vtags=["aa", "manga"], title="Trafalgar Law OP05-069 Manga Alt Art English")), "conflict")
        self.assertEqual(self.reason(listing(vtags=["promo"], card="t:1", pcheck={"v": "match", "name": "Trafalgar Law"})), "conflict")

    def test_a_japanese_sp_is_not_a_conflict(self):
        x = ja(num="ST06-006", title="Tashigi ST06-006 SP Parallel Japanese", vtags=["sp"], pcheck={"v": "match", "name": "Tashigi (Parallel)"})
        self.assertIsNone(self.reason(x))

    def test_the_photo_checks_own_record_must_agree(self):
        x = listing()
        ok = {x["id"]: {"v": "match", "best": "t:2", "img": x["image"]}}
        self.assertIsNone(H.eligible(x, CAT, NOW, CFG, ok)[1])
        for rec in (dict(ok[x["id"]], x="t:1"), {"v": "match", "best": "t:1", "img": x["image"]}, {"v": "match", "best": "t:2", "img": "https://i.ebayimg.com/other.jpg"},
                    {"v": "unsure", "best": "t:2", "img": x["image"]}):
            self.assertEqual(H.eligible(x, CAT, NOW, CFG, {x["id"]: rec})[1], "printing", rec)

    def test_far_below_every_sale_is_suspect_not_a_bargain(self):
        self.assertEqual(self.reason(listing(tr={"g": "C", "w": ["cheap"]})), "suspect")

    def test_duplicate_listings_are_counted_once(self):
        rows = H.shared_pass({"items": [listing(), listing()]}, CAT, INTEL, NOW, CFG)
        self.assertEqual(len(rows), 1)

    def test_don_and_sealed_are_not_printings_the_hunter_claims(self):
        self.assertNotIn("t:7", CAT.p)
        self.assertNotIn("t:8", CAT.p)


class Characters(unittest.TestCase):
    def test_aliases_punctuation_and_japanese_names(self):
        for text in ("Law", "trafalgar law", "Trafalgar D. Water Law", "ロー", "トラファルガー・ロー"):
            self.assertEqual(CAT.character(text), "trafalgar law", text)
        for text in ("Luffy", "Monkey D. Luffy", "monkey.d.luffy", "MONKEY-D-LUFFY"):
            self.assertEqual(CAT.character(text), "monkey d luffy", text)
        self.assertIsNone(CAT.character("Nobody At All"))

    def test_a_similar_word_is_not_the_character(self):
        r = go([listing(num="OP05-070", card="t:4", vtags=[], title="Dragon Claw OP05-070 English", pcheck={"v": "match", "name": "Dragon Claw"})],
               prof(targets={"characters": ["Law"]}))
        self.assertEqual(r["coverage"]["basic"], 0)

    def test_multi_character_cards_only_on_request(self):
        x = listing(num="OP05-071", card="t:5", vtags=[], title="Law & Bepo OP05-071 English", pcheck={"v": "match", "name": "Law & Bepo"})
        self.assertEqual(len(go([x], prof(targets={"characters": ["Law"]}))["recs"]), 0)
        r = go([x], prof(targets={"characters": ["Law"]}, include_multi=True))["recs"]
        self.assertEqual(len(r), 1)
        self.assertIn("multi-character", r[0]["why_personal"][0])

    def test_unknown_character_is_reported_not_guessed(self):
        _, bad = H.clean_profile({"targets": {"characters": ["Zzz"]}}, CAT)
        self.assertTrue(any("Zzz" in b for b in bad))


class Matching(unittest.TestCase):
    def test_deal_carries_separate_financial_and_personal_reasons(self):
        r = go([listing()], prof(targets={"printings": ["t:2"]}, budget={"max": 150}))["recs"][0]
        self.assertEqual(r["kind"], "deal")
        self.assertEqual(r["money"]["value"], 150.0)              # US$100 x 1.5
        self.assertEqual(r["money"]["save"], 40.0)
        self.assertAlmostEqual(r["money"]["pct"], 26.7)
        self.assertEqual(r["money"]["budget_left"], 40.0)
        self.assertTrue(any("below the market estimate" in s for s in r["why_financial"]))
        self.assertFalse(any("budget" in s for s in r["why_financial"]))                     # headroom is never a market saving
        self.assertTrue(any("your budget, not a market saving" in s for s in r["why_personal"]))

    def test_different_budgets_same_listing(self):
        self.assertEqual(len(go([listing()], prof(targets={"printings": ["t:2"]}, budget={"max": 150}))["recs"]), 1)
        r = go([listing()], prof(targets={"printings": ["t:2"]}, budget={"max": 100}))
        self.assertEqual((len(r["recs"]), r["coverage"]["stops"]), (0, {"over_budget": 1}))
        self.assertEqual(go([listing()], prof(budget={"min": 200}))["coverage"]["stops"], {"under_minimum": 1})

    def test_regular_and_alternate_art_are_different_cards(self):
        want_regular = prof(targets={"printings": ["t:1"]})
        self.assertEqual(go([listing()], want_regular)["coverage"]["stops"], {"other_printing": 1})
        owns_regular = {"owned": {"t:1": 4}}
        self.assertEqual(len(go([listing()], prof(targets={"numbers": ["OP05-069"]}), owns_regular)["recs"]), 1)

    def test_owning_the_japanese_card_does_not_hide_the_english_one(self):
        ctx = {"owned": {"j:OP05-069_p1": 1}}
        r = go([listing(), ja()], prof(targets={"numbers": ["OP05-069"]}), ctx)
        self.assertEqual([x["printing_key"] for x in r["recs"]], ["t:2"])
        self.assertEqual(r["coverage"]["stops"], {"owned": 1})

    def test_duplicates_and_playsets(self):
        ctx = {"owned": {"t:2": 2}}
        self.assertEqual(len(go([listing()], prof(), ctx)["recs"]), 0)
        self.assertEqual(len(go([listing()], prof(owned="include"), ctx)["recs"]), 1)
        self.assertEqual(len(go([listing()], prof(copies=4), ctx)["recs"]), 1)

    def test_missing_cards_from_a_chosen_set(self):
        p = prof(targets={"missing_sets": ["100"]})
        r = go([listing()], p)["recs"][0]
        self.assertTrue(any("Missing from your OP05 collection" in s for s in r["why_personal"]))
        self.assertEqual(r["parts"]["completion"], 1.0)
        got = go([listing()], p, {"owned": {"t:2": 1}})           # the regular printing is still missing; this one is owned
        self.assertEqual((got["recs"], got["coverage"]["stops"]), ([], {"other_printing": 1}))

    def test_watchlist_is_by_exact_printing(self):
        p = prof(targets={"watchlist": True})
        self.assertEqual(len(go([listing()], p, {"watch": {"t:2"}})["recs"]), 1)
        self.assertEqual(len(go([listing()], p, {"watch": {"t:1"}})["recs"]), 0)

    def test_language_preference(self):
        self.assertEqual([r["card"]["lang"] for r in go([listing(), ja()], prof(lang="ja"))["recs"]], ["ja"])
        self.assertEqual(len(go([listing(), ja()], prof())["recs"]), 2)

    def test_promo_versus_regular_and_variant_filters(self):
        promo = listing("333333333333", card="t:6", vtags=["judge"], title="Trafalgar Law OP05-069 Judge Pack Vol 5 English",
                        pcheck={"v": "match", "name": "Trafalgar Law (Judge Pack Vol. 5)"})
        self.assertEqual([r["printing_key"] for r in go([listing(), promo], prof(variants=["promo"]))["recs"]], ["t:6"])
        self.assertEqual([r["printing_key"] for r in go([listing(), promo], prof(variants=["aa"]))["recs"]], ["t:2"])
        self.assertEqual(len(go([listing(), promo], prof(variants=["regular"]))["recs"]), 0)
        self.assertEqual(len(go([listing()], prof(rarities=["SEC"]))["recs"]), 0)
        self.assertEqual(len(go([listing()], prof(leaders_only=True))["recs"]), 0)

    def test_seller_and_listing_preferences(self):
        for raw, code in (({"seller": {"exclude": ["GoodShop"]}}, "seller"), ({"seller": {"min_pct": 99.9}}, "seller"),
                          ({"seller": {"min_count": 5000}}, "seller"), ({"listing": {"free_post": True}}, "listing"),
                          ({"listing": {"max_post": 5}}, "listing"), ({"listing": {"best_offer": "only"}}, "listing"),
                          ({"listing": {"max_age_h": 0.5}}, "listing")):
            self.assertEqual(go([listing()], prof(**raw))["coverage"]["stops"], {code: 1}, raw)
        self.assertEqual(go([listing(where="USA", gst=11.0, total=121.0)], prof(seller={"au_only": True}))["coverage"]["stops"], {"seller": 1})
        self.assertEqual(go([listing()], prof(), {"hidden_sellers": {"goodshop"}})["coverage"]["stops"], {"seller": 1})

    def test_unknown_condition_fails_a_near_mint_request(self):
        self.assertEqual(len(go([listing()], prof(condition={"nm_stated": True}))["recs"]), 1)
        x = listing(title="Trafalgar Law OP05-069 Alt Art English")
        self.assertEqual(go([x], prof(condition={"nm_stated": True}))["coverage"]["stops"], {"condition": 1})

    def test_feedback_hides_a_listing_for_that_person_only(self):
        self.assertEqual(go([listing()], prof(), {"hidden": {"v1|111111111111|0"}})["coverage"]["stops"], {"dismissed": 1})
        self.assertEqual(len(go([listing()], prof(), {"hidden": {"v1|other|0"}})["recs"]), 1)

    def test_a_listing_saved_as_another_printing_is_withheld(self):
        self.assertEqual(go([listing()], prof(), {"known": {"v1|111111111111|0": "t:1"}})["coverage"]["stops"], {"changed": 1})
        self.assertEqual(len(go([listing()], prof(), {"known": {"v1|111111111111|0": "t:2"}})["recs"]), 1)

    def test_unavailable_filters_are_refused_out_loud(self):
        _, bad = H.clean_profile({"graded": True, "auctions": True, "don": True}, CAT)
        self.assertEqual(len(bad), 3)


class Evidence(unittest.TestCase):
    def test_no_value_means_a_match_never_a_deal(self):
        r = go([listing()], prof(), intel={})
        self.assertEqual((r["recs"][0]["kind"], r["coverage"]["withheld"], r["coverage"]["deals"]), ("match", 1, 0))
        self.assertNotIn("save", r["recs"][0]["money"])
        self.assertEqual(r["recs"][0]["parts"]["financial"], 0.0)
        self.assertEqual(H.top_picks(r["recs"]), [])

    def test_a_deal_threshold_cannot_be_met_without_a_value(self):
        r = go([listing()], prof(deal={"min_pct": 5}), intel={})
        self.assertEqual((len(r["recs"]), r["coverage"]["withheld"]), (0, 1))

    def test_too_few_sales_is_no_value(self):
        for n in (1, 2):
            cached = {"ok": True, "w": {"90": {"n": n, "estimate": 100}}}
            self.assertIsNone(H.appraise({"total": 50}, {"key": "t:2"}, {"t:2": (cached, 1.5)}))
        thin = {"t:2": ({"ok": False, "w": {"90": None}}, 1.5)}
        self.assertEqual(go([listing()], prof(), intel=thin)["recs"][0]["kind"], "match")

    def test_confidence_and_sales_thresholds_withhold(self):
        r = go([listing()], prof(deal={"min_conf": "high"}))
        self.assertEqual((len(r["recs"]), r["coverage"]["withheld"], r["coverage"]["stops"]), (0, 1, {"confidence": 1}))
        self.assertEqual(go([listing()], prof(deal={"min_sales": 10}))["coverage"]["stops"], {"confidence": 1})
        self.assertEqual(len(go([listing()], prof(deal={"min_conf": "moderate", "min_sales": 6}))["recs"]), 1)

    def test_discount_saving_and_profit_thresholds(self):
        self.assertEqual(go([listing()], prof(deal={"min_pct": 30}))["coverage"]["stops"], {"discount": 1})
        self.assertEqual(go([listing()], prof(deal={"min_save": 50}))["coverage"]["stops"], {"saving": 1})
        self.assertEqual(len(go([listing()], prof(deal={"min_pct": 25, "min_save": 40}))["recs"]), 1)
        fees = {"fee_pct": 13.4, "fee_fixed": 0.3, "postage": 10.55, "packaging": 1.0}
        r = go([listing()], prof(deal={"min_profit": 5}, resale=fees))["recs"][0]
        self.assertAlmostEqual(r["money"]["resale"]["profit"], 150 - 20.1 - 0.3 - 11.55 - 110, places=2)
        self.assertEqual(go([listing()], prof(deal={"min_profit": 20}, resale=fees))["coverage"]["stops"], {"profit": 1})

    def test_near_market_is_a_match_not_a_deal(self):
        r = go([listing(price=135.0, total=145.0)], prof())["recs"][0]          # 3% under A$150
        self.assertEqual(r["kind"], "match")
        self.assertIn("At or near the market estimate", r["why_financial"][0])

    def test_accuracy_warnings_travel_with_the_deal(self):
        intel = {"t:2": (entry(100.0, warn=("few", "inconsistent", "dip")), 1.5)}
        why = go([listing()], prof(), intel=intel)["recs"][0]["why_financial"]
        self.assertIn("Only a few sales back this value.", why)
        self.assertIn("Recent sale prices are inconsistent.", why)

    def test_cheapest_is_only_claimed_among_verified_deals_seen(self):
        r = go([listing(), listing("444444444444", price=90.0, total=100.0)], prof(owned="include"))["recs"]
        self.assertEqual({x["listing_id"]: x["cheapest_seen"] for x in r}, {"v1|111111111111|0": False, "v1|444444444444|0": True})
        self.assertFalse(go([listing()], prof(), intel={})["recs"][0]["cheapest_seen"])


class Ranking(unittest.TestCase):
    def test_score_is_bounded_and_uses_every_weight_once(self):
        ones = {k: 1.0 for k in CFG["weights"]}
        self.assertEqual(H.score(ones, CFG["weights"]), 100.0)
        self.assertEqual(H.score({k: 0.0 for k in ones}, CFG["weights"]), 0.0)
        self.assertEqual(H.score(dict(ones, financial=5.0), CFG["weights"]), 100.0)

    def test_weights_are_configurable(self):
        cfg = copy.deepcopy(CFG)
        a = go([listing()], prof(targets={"printings": ["t:2"]}), cfg=cfg)["recs"][0]["score"]
        cfg["weights"] = dict(cfg["weights"], financial=0)
        b = go([listing()], prof(targets={"printings": ["t:2"]}), cfg=cfg)["recs"][0]["score"]
        self.assertNotEqual(a, b)

    def test_relevance_never_rescues_an_unverified_listing(self):
        watched = {"watch": {"t:2"}}
        r = go([listing(pcheck={"v": "unsure", "name": "Trafalgar Law (Alternate Art)"})], prof(targets={"watchlist": True}), watched)
        self.assertEqual((r["recs"], r["coverage"]["stops"]), ([], {"check:photo": 1}))

    def test_deals_rank_above_matches_and_top_picks_are_never_padded(self):
        items = [listing(), ja(), listing("555555555555", num="OP05-060", card="t:3", vtags=[], title="Monkey D Luffy OP05-060 English",
                                  pcheck={"v": "match", "name": "Monkey.D.Luffy"}, price=1.0, post=1.0, total=2.0)]
        recs = go(items, prof())["recs"]
        self.assertEqual([r["kind"] for r in recs], ["deal", "deal", "match"])
        self.assertEqual(len(H.top_picks(recs, 5)), 2)

    def test_percentage_dollars_and_profit_are_not_all_counted(self):
        r = go([listing()], prof())["recs"][0]
        self.assertAlmostEqual(r["parts"]["financial"], 26.7 / 40, places=2)        # the % alone
        self.assertEqual(set(r["parts"]), set(CFG["weights"]))


class Coverage(unittest.TestCase):
    def test_counts_follow_one_path(self):
        items = [listing(), listing("666666666666", post_guess=True), ja(), listing("777777777777", price=300.0, total=310.0)]
        c = go(items, prof(lang="en", budget={"max": 150}))["coverage"]
        self.assertEqual((c["checked"], c["basic"], c["verified"], c["prefs"], c["budget"], c["deals"]), (4, 3, 2, 2, 1, 1))
        self.assertEqual(c["stops"], {"check:cost": 1, "over_budget": 1})

    def test_explanations(self):
        self.assertIn("all were above your budget", H.explain(go([listing()], prof(budget={"max": 50}))["coverage"]))
        self.assertIn("none had enough confirmed sales", H.explain(go([listing()], prof(deal={"min_pct": 5}), intel={})["coverage"]))
        self.assertIn("None were for cards in this hunt", H.explain(go([listing()], prof(targets={"numbers": ["OP01-001"]}))["coverage"]))
        self.assertIn("none could be confirmed", H.explain(go([listing(lang_by="guess")], prof())["coverage"]))
        self.assertIn("1 passed every check", H.explain(go([listing()], prof())["coverage"]))

    def test_a_failed_search_is_not_an_empty_result(self):
        self.assertIn("did not finish", H.explain({}, ok=False))
        self.assertIn("not been searched yet", H.explain({}, ran=False))
        self.assertNotIn("No matching", H.explain({}, ok=False))


class SearchPlan(unittest.TestCase):
    def test_overlapping_profiles_share_units(self):
        a = H.search_units(prof(targets={"numbers": ["OP05-069"]}, lang="en"), {}, CAT)
        b = H.search_units(prof(targets={"characters": ["Law"]}, lang="en"), {}, CAT)
        self.assertEqual(a, {("num", "OP05-069", "en")})
        self.assertEqual(a & b, a)
        self.assertEqual(H.search_units(prof(lang="ja"), {}, CAT), {("broad", "", "ja")})
        self.assertEqual(H.search_units(prof(enabled=False), {}, CAT), set())

    def test_budget_exhaustion_and_fair_share(self):
        demand = {("num", f"OP05-{i:03d}", "en"): {"users": 50} for i in range(20)}
        lonely = ("num", "OP01-001", "ja")
        demand[lonely] = {"users": 1}
        state = {u: {"last_ok": NOW - 7 * 3600, "runs": 5, "hits": 5} for u in demand}
        state[lonely] = {"last_ok": NOW - 90 * 3600, "runs": 5, "hits": 0}
        plan = H.plan_searches(demand, state, 5, NOW, CFG)
        self.assertEqual(len(plan), 5)
        self.assertIn(lonely, [p["unit"] for p in plan])                    # one collector's card still gets searched
        self.assertEqual(H.plan_searches(demand, state, 0, NOW, CFG), [])

    def test_fresh_results_are_reused_not_searched_again(self):
        unit = ("num", "OP05-069", "en")
        self.assertEqual(H.plan_searches({unit: {"users": 9}}, {unit: {"last_ok": NOW - 3600}}, 10, NOW, CFG), [])
        self.assertEqual(len(H.plan_searches({unit: {"users": 9}}, {}, 10, NOW, CFG)), 1)

    def test_backoff_and_retry_limit(self):
        unit, state = ("num", "OP05-069", "en"), {}
        H.search_done(state, unit, NOW, ok=False)
        self.assertEqual(H.plan_searches({unit: {"users": 1}}, state, 5, NOW + 1800, CFG), [])          # 1 h after 1 failure
        self.assertEqual(len(H.plan_searches({unit: {"users": 1}}, state, 5, NOW + 3700, CFG)), 1)
        for i in range(4):
            H.search_done(state, unit, NOW + i, ok=False)
        self.assertEqual(H.plan_searches({unit: {"users": 1}}, state, 5, NOW + 10 ** 7, CFG), [])        # gave up
        H.search_done(state, unit, NOW + 10 ** 7, ok=True, listings=3, hits=1)
        self.assertEqual(state[unit]["fails"], 0)

    def test_concurrent_plans_from_the_same_state_agree(self):
        demand = {("num", f"OP05-{i:03d}", "en"): {"users": i + 1} for i in range(8)}
        self.assertEqual(H.plan_searches(demand, {}, 4, NOW, CFG), H.plan_searches(dict(reversed(list(demand.items()))), {}, 4, NOW, CFG))


class Notifications(unittest.TestCase):
    def rec(self, **kw):
        r = go([listing(**kw)], prof())["recs"][0]
        return r

    def test_new_then_silent_then_only_a_real_price_drop(self):
        r = self.rec()
        self.assertEqual(H.notify_decision(r, {}, [], NOW)[0], "new")
        sent = [{"listing_id": r["listing_id"], "printing_key": "t:2", "event": "new", "price": 110.0, "at": NOW - 7200}]
        self.assertIsNone(H.notify_decision(r, {}, sent, NOW)[0])
        self.assertIsNone(H.notify_decision(self.rec(price=95.0, total=105.0), {}, sent, NOW)[0])           # 4.5% lower
        self.assertEqual(H.notify_decision(self.rec(price=85.0, total=95.0), {}, sent, NOW)[0], "price_drop")

    def test_quiet_hours_follow_the_persons_timezone(self):
        r, quiet = self.rec(), {"quiet": [22, 7]}
        utc_noon = 1_800_014_400.0 - (1_800_014_400.0 % 86400) + 12 * 3600
        r["listing"]["seen"] = utc_noon
        self.assertEqual(H.notify_decision(r, quiet, [], utc_noon, tz_offset_h=0)[0], "new")
        self.assertEqual(H.notify_decision(r, quiet, [], utc_noon, tz_offset_h=11)[1], "quiet hours")      # 11pm in Melbourne
        self.assertEqual(H.notify_decision(r, quiet, [], utc_noon, tz_offset_h=-5)[0], "new")

    def test_daily_cap_pause_thresholds_and_stale(self):
        r = self.rec()
        many = [{"listing_id": str(i), "printing_key": "x", "event": "new", "price": 1, "at": NOW - 60} for i in range(5)]
        self.assertEqual(H.notify_decision(r, {}, many, NOW)[1], "daily limit")
        self.assertEqual(H.notify_decision(r, {"paused": True}, [], NOW)[1], "paused")
        self.assertIsNone(H.notify_decision(r, {"min_save": 100}, [], NOW)[0])
        self.assertEqual(H.notify_decision(r, {}, [], NOW + 4 * 3600)[1], "stale")

    def test_a_match_without_a_value_is_never_announced(self):
        r = go([listing()], prof(), intel={})["recs"][0]
        self.assertIsNone(H.notify_decision(r, {}, [], NOW)[0])


class Job(unittest.TestCase):
    """run() against a faked database: who gets rows, how many, and whose id is on them."""
    A, B, C = "aaaaaaaa-0000-0000-0000-000000000001", "bbbbbbbb-0000-0000-0000-000000000002", "cccccccc-0000-0000-0000-000000000003"

    def run_job(self, pro_live=True, members=(), testers=(), hunt_live=False, write=True):
        calls = []
        f = {"targets": {"numbers": ["OP05-069"]}, "owned": "include"}
        tables = {
            "hunting_profiles": [{"id": "p-a1", "user_id": self.A, "name": "a1", "enabled": True, "filters": f},
                                 {"id": "p-a2", "user_id": self.A, "name": "a2", "enabled": True, "filters": f},
                                 {"id": "p-b1", "user_id": self.B, "name": "b1", "enabled": True, "filters": f},
                                 {"id": "p-c1", "user_id": self.C, "name": "c1", "enabled": True, "filters": f}],
            "testers": [{"user_id": u} for u in testers], "owners": [],
            "app_settings": [{"value": hunt_live}], "watchlist": [], "hunt_feedback": [],
            "owned": [{"user_id": self.B, "card": "t:2", "qty": 1, "status": "owned"}],
        }

        def sb(method, path, body=None, prefer=None):
            calls.append((method, path, body))
            return tables.get(path.split("?")[0], []) if method == "GET" else None
        feed = {"updated": NOW, "items": [listing(), listing("444444444444", price=90.0, total=100.0)]}
        fake = mock.Mock(sb=sb, pro_state=lambda: (pro_live, set(members)))
        real_open = open

        def fake_open(path, *a, **k):
            if str(path).endswith("ebay_value.json"):
                import io
                return io.StringIO(json.dumps(feed))
            return real_open(path, *a, **k)
        with mock.patch.dict(sys.modules, {"push_alerts": fake}), mock.patch("builtins.open", fake_open), \
                mock.patch.object(H, "load_catalogue", lambda root=H.HERE: CAT), mock.patch.object(H, "load_intel", lambda root=H.HERE: INTEL), \
                mock.patch.object(H.dt, "datetime", wraps=H.dt.datetime) as d:
            d.now.return_value = H.dt.datetime.fromtimestamp(NOW, H.dt.timezone.utc)
            H.run(write=write, out=lambda *_: None)
        return calls

    def rows(self, calls):
        return [r for m, p, b in calls if m == "POST" and p.startswith("hunt_recommendations") for r in b]

    def test_only_testers_while_the_feature_is_being_tested(self):
        self.assertEqual({r["user_id"] for r in self.rows(self.run_job(testers=[self.A]))}, {self.A})
        self.assertEqual(self.rows(self.run_job()), [])
        self.assertEqual({r["user_id"] for r in self.rows(self.run_job(hunt_live=True))}, {self.A, self.B, self.C})

    def test_free_gets_one_profile_and_a_preview_pro_gets_everything(self):
        rows = self.rows(self.run_job(testers=[self.A, self.B], members=[self.B]))
        a = [r for r in rows if r["user_id"] == self.A]
        b = [r for r in rows if r["user_id"] == self.B]
        self.assertEqual(({r["profile_id"] for r in a}, len(a)), ({"p-a1"}, 1))
        self.assertEqual(len(b), 2)

    def test_every_row_carries_its_own_users_id_and_profile(self):
        calls = self.run_job(hunt_live=True, members=[self.A, self.B, self.C])
        owner_of = {"p-a1": self.A, "p-a2": self.A, "p-b1": self.B, "p-c1": self.C}
        for r in self.rows(calls):
            self.assertEqual(r["user_id"], owner_of[r["profile_id"]])
            self.assertEqual(r["snapshot"]["listing_id"], r["listing_id"])

    def test_a_dry_run_writes_nothing(self):
        self.assertFalse([c for c in self.run_job(hunt_live=True, write=False) if c[0] != "GET"])

    def test_an_old_feed_is_reported_as_not_updated(self):
        calls = []
        tables = {"hunting_profiles": [{"id": "p-a1", "user_id": self.A, "name": "a", "enabled": True, "filters": {}}],
                  "testers": [{"user_id": self.A}], "app_settings": []}

        def sb(method, path, body=None, prefer=None):
            calls.append((method, path, body))
            return tables.get(path.split("?")[0], []) if method == "GET" else None
        with open(os.path.join(H.HERE, "ebay_value.json"), encoding="utf-8") as fh:
            updated = json.load(fh)["updated"]
        with mock.patch.dict(sys.modules, {"push_alerts": mock.Mock(sb=sb, pro_state=lambda: (False, set()))}), \
                mock.patch.object(H.dt, "datetime", wraps=H.dt.datetime) as d:
            d.now.return_value = H.dt.datetime.fromtimestamp(updated + 4 * 3600, H.dt.timezone.utc)      # the saved feed, 4 hours on
            H.run(write=True, out=lambda *_: None)
        cov = [b[0] for m, p, b in calls if m == "POST" and p.startswith("hunt_coverage")]
        self.assertEqual(len(cov), 1)
        self.assertFalse(cov[0]["ok"])
        self.assertIn("did not finish", cov[0]["counts"]["note"])
        self.assertFalse([c for c in calls if c[1].startswith("hunt_recommendations")])


class Replay(unittest.TestCase):
    def test_replay_runs_on_the_saved_feed_and_empty_is_allowed(self):
        lines = []
        res = H.replay(out=lines.append)
        self.assertEqual(len(res), len(H.synthetic_users(H.load_catalogue())))
        for name, cov, picks in res:
            self.assertLessEqual(picks, H.DEFAULTS["top_picks"])
            self.assertGreaterEqual(cov["checked"], cov["basic"])
            self.assertGreaterEqual(cov["basic"], cov["verified"])
            self.assertGreaterEqual(cov["verified"], cov["prefs"])
            self.assertGreaterEqual(cov["prefs"], cov["budget"])
            self.assertGreaterEqual(cov["budget"], cov["deals"] + cov["matches"])
        self.assertEqual(res[-1][1]["basic"], 0)              # nobody sells OP01-999: an empty result, and that is fine


if __name__ == "__main__":
    unittest.main()
