"""Deal Hunter searches (hunt_search.py): what an eBay search for a hunted card turns into, the photo step, the
budget, and that a fairly priced English listing now reaches the person hunting it. No network: eBay, the photo
matcher and the database are faked."""
import io
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import deal_hunter as H  # noqa: E402
import ebay_watch as ew  # noqa: E402
import hunt_search as S  # noqa: E402

NOW = 1_800_000_000.0
CAT = {"meta": {"fx": 1.5}, "sets": [{"id": "100", "code": "OP05", "kind": "booster"}],
       "cards": [["1", "100", "OP05-069", "Trafalgar Law", "SR", "card", 4, 3, []],
                 ["2", "100", "OP05-069", "Trafalgar Law (Alternate Art)", "SR", "card", 100, 90, []],
                 ["3", "100", "OP05-060", "Monkey.D.Luffy", "L", "card", 3, 2, []]]}
JP = {"sets": [{"id": "jp5", "code": "OP05", "kind": "booster"}],
      "cards": [["OP05-069", "jp5", "OP05-069", "Trafalgar Law", "SR", "トラファルガー・ロー", "1", 0, ""],
                ["OP05-069_p1", "jp5", "OP05-069", "Trafalgar Law", "SR", "トラファルガー・ロー", "2", 0, "Parallel"]]}
HCAT = H.Catalogue(CAT, JP)
IDX = S.ev.catalog_index(CAT)
EN, JA = ("num", "OP05-069", "en"), ("num", "OP05-069", "ja")


def iid(n):
    return f"v1|{n if n > 10 ** 8 else 100000000000 + n}|0"


def item(n, title, price=120.0, country="AU", post=10.0, fb=("99.8", 1500), **more):
    n = n if n > 10 ** 8 else 100000000000 + n            # eBay item ids are 9 to 15 digits
    return dict({"itemId": f"v1|{n}|0", "legacyItemId": str(n), "title": title, "price": {"value": str(price), "currency": "AUD"},
                 "shippingOptions": [{"shippingCost": {"value": str(post), "currency": "AUD"}}], "itemLocation": {"country": country},
                 "buyingOptions": ["FIXED_PRICE"], "seller": {"feedbackPercentage": fb[0], "feedbackScore": fb[1], "username": "goodshop"},
                 "itemWebUrl": f"https://www.ebay.com.au/itm/{n}?hash=abc", "image": {"imageUrl": f"https://i.ebayimg.com/{n}.jpg"},
                 "itemCreationDate": "2027-01-15T00:00:00.000Z"}, **more)


AA = "One Piece Trafalgar Law OP05-069 Alternate Art English NM"


def photo(v="match", best=None):
    def one(x, refs):
        key = best or x.get("card") or "j:OP05-069_p1"
        name = HCAT.p[key]["name"] if key in HCAT.p else None
        return {"img": x["image"], "v": v, "best": key, "name": name, "target": name, "s": 400, "why": None}
    return one


class Rows(unittest.TestCase):
    def test_a_plain_english_listing_at_any_price_is_kept_with_its_exact_printing(self):
        rows, why = S.rows_for(EN, [item(111111111111, AA, price=140.0)], IDX, NOW)
        self.assertEqual(why, {})
        r = rows[0]
        self.assertEqual((r["card"], r["lang"], r["lang_by"], r["num"], r["src"], r["vtags"]), ("t:2", "en", "title", "OP05-069", "hunt", ["aa"]))
        self.assertEqual((r["price"], r["post"], r["gst"], r["total"], r["post_guess"]), (140.0, 10.0, 0.0, 150.0, False))
        self.assertEqual((r["id"], r["url"]), ("v1|111111111111|0", "https://www.ebay.com.au/itm/111111111111"))

    def test_overseas_listings_carry_gst(self):
        r = S.rows_for(EN, [item(1, AA, price=100.0, country="US", post=20.0)], IDX, NOW)[0][0]
        self.assertEqual((r["gst"], r["total"], r["where"]), (12.0, 132.0, "USA"))

    def test_what_is_left_out_and_why(self):
        items = [item(1, "One Piece Trafalgar Law OP05-070 Alt Art English"),                  # another number
                 item(2, "One Piece OP05-069 OP05-060 English lot"),                           # a lot
                 item(3, "One Piece Trafalgar Law OP05-069 Alt Art PSA 10 English"),           # graded
                 item(4, "One Piece Trafalgar Law OP05-069 Alt Art Japanese"),                 # the other language
                 item(5, "One Piece Trafalgar Law OP05-069 Manga English"),                    # no such English printing
                 item(6, "One Piece Monkey D Luffy OP05-069 Alt Art English"),                 # the name belongs to another card
                 item(7, AA, fb=("90.0", 3)),                                                  # weak seller
                 item(8, AA, image={}),                                                        # nothing to photo-check
                 item(9, AA, itemGroupType="SELLER_DEFINED_VARIATIONS")]                       # pick-your-card listing
        rows, why = S.rows_for(EN, items, IDX, NOW)
        self.assertEqual(rows, [])
        self.assertEqual(why, {"number": 1, "listing": 4, "language": 1, "no_printing": 2, "no_photo": 1})

    def test_language_must_be_the_units(self):
        ja_title = "One Piece Trafalgar Law OP05-069 SR Parallel Japanese"
        self.assertEqual(len(S.rows_for(JA, [item(1, ja_title)], IDX, NOW)[0]), 1)
        self.assertEqual(S.rows_for(JA, [item(1, AA)], IDX, NOW)[1], {"language": 1})
        guess = item(2, "One Piece Trafalgar Law OP05-069 Alternate Art")                      # nothing said: English is only a guess
        self.assertEqual(S.rows_for(EN, [guess], IDX, NOW)[0][0]["lang_by"], "guess")
        self.assertEqual(S.rows_for(EN, [guess], IDX, NOW, {iid(2): "en"})[0][0]["lang_by"], "photo")
        self.assertEqual(S.rows_for(EN, [guess], IDX, NOW, {iid(2): "ja"})[1], {"language": 1})

    def test_duplicates_once_and_a_cap_on_a_busy_number(self):
        self.assertEqual(len(S.rows_for(EN, [item(1, AA), item(1, AA)], IDX, NOW)[0]), 1)
        rows, why = S.rows_for(EN, [item(100 + i, AA) for i in range(S.MAX_PER_UNIT + 5)], IDX, NOW)
        self.assertEqual((len(rows), why), (S.MAX_PER_UNIT, {"over_cap": 5}))

    def test_the_search_words(self):
        self.assertEqual(S.query(EN), "one piece OP05-069")
        self.assertEqual(S.query(JA), "one piece OP05-069 japanese")


class Merge(unittest.TestCase):
    def row(self, n, num="OP05-069", lang="en", seen=NOW - 3600, found=NOW - 9000):
        return {"id": f"v1|{n}|0", "num": num, "lang": lang, "total": 100.0, "seen": seen, "found": found}

    def test_a_searched_card_is_replaced_by_what_the_search_returned(self):
        old = [self.row(1), self.row(2), self.row(3, num="OP05-060")]
        new = [dict(self.row(2), seen=NOW, found=NOW), dict(self.row(4), seen=NOW, found=NOW)]
        got = S.merge(old, new, {("OP05-069", "en")}, NOW)
        self.assertEqual([x["id"] for x in got], ["v1|3|0", "v1|2|0", "v1|4|0"])            # 1 has ended; 3's card wasn't searched this time
        self.assertEqual(next(x for x in got if x["id"] == "v1|2|0")["found"], NOW - 9000)    # first found stays

    def test_an_unsearched_listing_ages_out(self):
        old = [self.row(1, seen=NOW - 31 * 3600)]
        self.assertEqual(S.merge(old, [], set(), NOW), [])


class Photo(unittest.TestCase):
    def rows(self, *items, unit=EN):
        return S.rows_for(unit, list(items), IDX, NOW)[0]

    def test_a_match_is_stamped_and_remembered(self):
        items, saved, done = S.photo_step(self.rows(item(1, AA)), {}, CAT, {}, {}, NOW, one=photo())
        self.assertEqual((done, items[0]["pcheck"]), (1, {"v": "match", "name": "Trafalgar Law (Alternate Art)"}))
        self.assertEqual((saved[iid(1)]["best"], saved[iid(1)]["img"]), ("t:2", "https://i.ebayimg.com/100000000001.jpg"))
        again = S.photo_step(self.rows(item(1, AA)), saved, CAT, {}, {}, NOW, one=lambda x, refs: self.fail("checked twice"))
        self.assertEqual((again[2], again[0][0]["pcheck"]["v"]), (0, "match"))

    def test_an_english_listing_that_is_another_printing_is_relabelled(self):
        items, _s, _d = S.photo_step(self.rows(item(1, AA)), {}, CAT, {}, {}, NOW, one=photo("other", "t:1"))
        self.assertEqual((items[0]["card"], items[0]["pcheck"]), ("t:1", {"v": "match", "name": "Trafalgar Law", "relabel": True}))

    def test_a_japanese_listing_that_is_another_printing_is_dropped(self):
        ja = item(1, "One Piece Trafalgar Law OP05-069 SR Parallel Japanese")
        self.assertEqual(S.photo_step(self.rows(ja, unit=JA), {}, CAT, {}, {}, NOW, one=photo("other", "j:OP05-069"))[0], [])

    def test_unsure_and_unchecked_listings_reach_nobody(self):
        unsure = S.photo_step(self.rows(item(1, AA)), {}, CAT, {}, {}, NOW, one=photo("unsure"))[0]
        waiting = S.photo_step(self.rows(item(2, AA)), {}, CAT, {}, {}, NOW, one=photo(), budget=0)[0]
        self.assertEqual(unsure[0]["pcheck"]["v"], "unsure")
        self.assertNotIn("pcheck", waiting[0])
        for rows in (unsure, waiting):
            self.assertEqual(H.eligible(rows[0], HCAT, NOW)[1], "photo")

    def test_cheapest_first_and_a_broken_picture_does_not_stop_the_run(self):
        order = []

        def one(x, refs):
            order.append(x["total"])
            if x["total"] == 60.0:
                raise OSError("no picture")
            return photo()(x, refs)
        items, saved, done = S.photo_step(self.rows(item(1, AA, price=90.0), item(2, AA, price=50.0), item(3, AA, price=70.0)), {}, CAT, {}, {}, NOW,
                                          one=one, log=lambda *_: None)
        self.assertEqual((order, done, len(saved)), ([60.0, 80.0, 100.0], 2, 2))

    def test_a_new_picture_on_the_same_listing_is_checked_again(self):
        saved = {iid(1): {"img": "https://i.ebayimg.com/old.jpg", "v": "match", "best": "t:2"}}
        self.assertEqual(S.photo_step(self.rows(item(1, AA)), saved, CAT, {}, {}, NOW, one=photo())[2], 1)


class Demand(unittest.TestCase):
    def hunt(self, uid, **filters):
        return {"id": "p-" + uid, "user_id": uid, "name": "h", "enabled": True, "filters": filters}

    def test_two_people_after_the_same_card_share_one_search(self):
        d = S.demand_from([self.hunt("a", targets={"numbers": ["OP05-069"]}, lang="en"), self.hunt("b", targets={"characters": ["Law"]}, lang="en"),
                           self.hunt("b", targets={"numbers": ["OP05-069"]}, lang="en")], {}, {}, HCAT)
        self.assertEqual(d, {EN: {"users": 2, "watch": 0}})

    def test_both_languages_are_two_searches_and_open_hunts_ask_for_none(self):
        d = S.demand_from([self.hunt("a", targets={"numbers": ["OP05-069"]}), self.hunt("b", targets={})], {}, {}, HCAT)
        self.assertEqual(set(d), {EN, JA})

    def test_watchlist_and_missing_cards_come_from_the_persons_own_lists(self):
        d = S.demand_from([self.hunt("a", targets={"watchlist": True})], {"a": {"t:3"}}, {}, HCAT)
        self.assertEqual(d, {("num", "OP05-060", "en"): {"users": 1, "watch": 1}})
        owns_all_but_one = {"a": {"t:1": 1, "t:3": 1, "j:OP05-069": 1, "j:OP05-069_p1": 1}}
        d = S.demand_from([self.hunt("a", targets={"missing_sets": ["OP05"]})], {}, owns_all_but_one, HCAT)
        self.assertEqual(set(d), {EN})


class ReachesTheHunter(unittest.TestCase):
    """The point of the job: a fairly priced English card someone hunts now shows up for them."""

    def feed(self, *items, one=None):
        rows = S.rows_for(EN, list(items), IDX, NOW)[0]
        rows, pchecks, _ = S.photo_step(rows, {}, CAT, {}, {}, NOW, one=one or photo())
        return {"updated": NOW, "items": rows, "pchecks": pchecks}

    def run_hunt(self, feed, intel, now=NOW, **raw):
        prof = H.clean_profile(dict({"targets": {"characters": ["Law"]}, "lang": "en"}, **raw), HCAT)[0]
        return H.hunt(H.shared_pass(feed, HCAT, intel, now), prof, {}, HCAT, now, H.DEFAULTS, {})

    def value(self, usd):
        return {"t:2": ({"ok": True, "w": {"90": {"estimate": usd, "low": usd * .9, "high": usd * 1.1, "n": 6}}, "conf": {"score": 70, "band": "moderate"},
                         "liq": {"code": "active"}, "last": "2026-12-10", "warn": [], "sc": {}}, 1.5)}

    def test_no_value_yet_is_a_match(self):
        r = self.run_hunt(self.feed(item(1, AA, price=140.0)), {})
        self.assertEqual([(x["kind"], x["printing_key"], x["money"]["total"]) for x in r["recs"]], [("match", "t:2", 150.0)])

    def test_at_market_is_a_match_and_under_market_is_a_deal(self):
        self.assertEqual(self.run_hunt(self.feed(item(1, AA, price=140.0)), self.value(100))["recs"][0]["kind"], "match")
        r = self.run_hunt(self.feed(item(1, AA, price=100.0)), self.value(100))["recs"][0]
        self.assertEqual((r["kind"], r["money"]["save"], r["money"]["value"]), ("deal", 40.0, 150.0))

    def test_budget_still_applies(self):
        r = self.run_hunt(self.feed(item(1, AA, price=140.0)), {}, budget={"max": 120})
        self.assertEqual((r["recs"], r["coverage"]["stops"]), ([], {"over_budget": 1}))

    def test_far_below_its_own_printings_value_is_withheld_as_suspect(self):
        r = self.run_hunt(self.feed(item(1, AA, price=40.0)), self.value(100))                 # A$50 against A$150
        self.assertEqual((r["recs"], r["coverage"]["stops"]), ([], {"check:suspect": 1}))

    def test_hunt_listings_stay_valid_for_eight_hours_feed_listings_for_six(self):
        feed = self.feed(item(1, AA, price=140.0))
        self.assertEqual(len(self.run_hunt(feed, {}, now=NOW + 7 * 3600)["recs"]), 1)
        self.assertEqual(len(self.run_hunt(feed, {}, now=NOW + 9 * 3600)["recs"]), 0)
        for x in feed["items"]:
            x.pop("src")
        self.assertEqual(len(self.run_hunt(feed, {}, now=NOW + 7 * 3600)["recs"]), 0)

    def test_a_photo_that_disagrees_with_the_record_is_refused(self):
        feed = self.feed(item(1, AA, price=140.0))
        feed["pchecks"][iid(1)]["best"] = "t:1"
        self.assertEqual(self.run_hunt(feed, {})["coverage"]["stops"], {"check:printing": 1})


class Feeds(unittest.TestCase):
    def test_both_files_become_one_feed_and_the_newer_sighting_wins(self):
        a = {"updated": 100, "items": [{"id": "x", "seen": 50, "total": 1}, {"id": "y", "seen": 50}], "pchecks": {"x": {"v": "match", "best": "t:1"}}}
        b = {"updated": 200, "items": [{"id": "x", "seen": 90, "total": 2, "src": "hunt"}], "pchecks": {"x": {"v": "match", "best": "t:2"}}}
        files = {"ebay_value.json": a, "hunt_listings.json": b}
        real = open

        def fake(path, *args, **kw):
            name = os.path.basename(str(path))
            return io.StringIO(json.dumps(files[name])) if name in files else real(path, *args, **kw)
        with mock.patch("builtins.open", fake):
            feed = H.load_feeds()
        self.assertEqual((feed["updated"], sorted(x["id"] for x in feed["items"])), (200, ["x", "y"]))
        self.assertEqual((next(x for x in feed["items"] if x["id"] == "x")["total"], feed["pchecks"]["x"]["best"]), (2, "t:2"))

    def test_a_missing_hunt_file_is_just_the_feed(self):
        self.assertTrue(H.load_feeds()["items"])


class Job(unittest.TestCase):
    A = "aaaaaaaa-0000-0000-0000-000000000001"

    def run_job(self, used=0, fetch=None, hunt_live=True, tables_missing=False, dry=False, units=None, hunts=None, day=None):
        calls, searches = [], []
        today = S.dt.datetime.fromtimestamp(NOW, S.dt.timezone.utc).strftime("%Y-%m-%d")
        tables = {"hunting_profiles": hunts if hunts is not None else [{"id": "p1", "user_id": self.A, "name": "h", "enabled": True,
                                                                         "filters": {"targets": {"numbers": ["OP05-069", "OP05-060"]}}}],
                  "hunt_search_units": [{"unit": S.DAY_ROW, "runs": used, "last_try": (day or today) + "T00:10:00+00:00"}] + (units or []),
                  "app_settings": [{"value": hunt_live}], "testers": [], "owners": [], "watchlist": [], "owned": []}

        def sb(method, path, body=None, prefer=None):
            calls.append((method, path.split("?")[0], body))
            if tables_missing and path.startswith("hunt"):
                raise RuntimeError("GET hunting_profiles: 404 relation does not exist")
            return tables.get(path.split("?")[0], []) if method == "GET" else None

        def default_fetch(cid, secret, q, min_price, now):
            searches.append(q)
            return [item(700 + len(searches), AA if "japanese" not in q else "One Piece Trafalgar Law OP05-069 SR Parallel Japanese")]
        written = {}
        real = open

        def fake_open(path, mode="r", *args, **kw):
            name = os.path.basename(str(path))
            if name == "hunt_listings.json":
                if "w" in mode:
                    buf = io.StringIO()
                    buf.close = lambda: written.__setitem__("out", buf.getvalue())
                    return buf
                raise OSError("not there yet")
            if name == "market_catalog.json":
                return io.StringIO(json.dumps(CAT))
            if name == "jp_catalog.json":
                return io.StringIO(json.dumps(JP))
            return real(path, mode, *args, **kw)
        lines = []
        with mock.patch.dict(sys.modules, {"push_alerts": mock.Mock(sb=sb)}), mock.patch.dict(os.environ, {"EBAY_CLIENT_ID": "x", "EBAY_CLIENT_SECRET": "y"}), \
                mock.patch.object(S.df, "fetch", fetch or default_fetch), mock.patch.object(S.time, "time", lambda: NOW), \
                mock.patch.object(S.H, "load_catalogue", lambda root=H.HERE: HCAT), mock.patch("builtins.open", fake_open), \
                mock.patch.object(S.ev, "photo_one", lambda x, cat, jpc, comps, refs, log=print: photo()(x, refs)), \
                mock.patch.object(S.ev, "lang_pass", lambda out, old, now: (old or {}, 0, 0)), mock.patch.object(S.tp, "load_comps", lambda root: {}), \
                mock.patch("builtins.print", lambda *a, **k: lines.append(" ".join(map(str, a)))):
            S.main(["--dry"] if dry else [])
        out = json.loads(written["out"]) if written.get("out") else None
        return {"calls": calls, "searches": searches, "out": out, "lines": lines, "saved": [b for m, p, b in calls if m == "POST" and p == "hunt_search_units"]}

    def test_one_search_per_card_and_language_and_the_file_is_written(self):
        r = self.run_job()
        # OP05-060 has no Japanese printing in the catalogue, so nobody can be hunting one: three searches, not four
        self.assertEqual(sorted(r["searches"]), ["one piece OP05-060", "one piece OP05-069", "one piece OP05-069 japanese"])
        self.assertEqual(sorted((x["num"], x["lang"]) for x in r["out"]["items"]), [("OP05-069", "en"), ("OP05-069", "ja")])
        self.assertTrue(all(x["src"] == "hunt" and x["pcheck"]["v"] == "match" for x in r["out"]["items"]))
        self.assertNotIn(self.A, json.dumps(r["out"]))                                    # no account id in the public file
        day = next(x for x in r["saved"][0] if x["unit"] == S.DAY_ROW)
        self.assertEqual(day["runs"], 3)
        self.assertEqual({x["unit"]: x["users"] for x in r["saved"][0] if x["unit"] != S.DAY_ROW},
                         {"num|OP05-069|en": 1, "num|OP05-069|ja": 1, "num|OP05-060|en": 1})

    def test_the_days_budget_is_a_hard_stop(self):
        r = self.run_job(used=S.DAY_BUDGET - 1)
        self.assertEqual(len(r["searches"]), 1)
        self.assertEqual(self.run_job(used=S.DAY_BUDGET)["searches"], [])
        self.assertIsNone(self.run_job(used=S.DAY_BUDGET)["out"])

    def test_yesterdays_count_does_not_carry_over(self):
        r = self.run_job(used=S.DAY_BUDGET, day="2027-01-14")
        self.assertEqual(len(r["searches"]), 3)
        self.assertEqual(next(x for x in r["saved"][0] if x["unit"] == S.DAY_ROW)["runs"], 3)

    def test_a_card_searched_an_hour_ago_is_not_searched_again(self):
        hour_ago = S._iso(NOW - 3600)
        units = [{"unit": "num|OP05-069|en", "last_ok": hour_ago, "last_try": hour_ago, "fails": 0, "runs": 1, "hits": 1, "listings": 3}]
        self.assertNotIn("one piece OP05-069", self.run_job(units=units)["searches"])

    def test_ebays_daily_limit_stops_the_run_and_is_recorded_as_a_failure(self):
        def limited(cid, secret, q, min_price, now):
            raise ew.EbayError("eBay's daily limit for this key is used up.", "limit")
        r = self.run_job(fetch=limited)
        failed = [x for x in r["saved"][0] if x.get("fails")]
        self.assertEqual((len(failed), next(x for x in r["saved"][0] if x["unit"] == S.DAY_ROW)["runs"]), (1, 1))
        self.assertEqual(r["out"]["items"], [])

    def test_a_dry_run_asks_ebay_nothing_and_writes_nothing(self):
        r = self.run_job(dry=True)
        self.assertEqual((r["searches"], r["out"], r["saved"]), ([], None, []))
        self.assertTrue(any("searching 3 now" in s for s in r["lines"]))

    def test_before_the_sql_is_run_it_says_so_and_stops(self):
        r = self.run_job(tables_missing=True)
        self.assertEqual(r["searches"], [])
        self.assertTrue(any("2026-12-20c-deal-hunter.sql" in s for s in r["lines"]))

    def test_only_testers_hunts_are_searched_while_it_is_being_tested(self):
        self.assertEqual(self.run_job(hunt_live=False)["searches"], [])

    def test_an_open_hunt_costs_no_searches(self):
        hunts = [{"id": "p1", "user_id": self.A, "name": "all", "enabled": True, "filters": {"targets": {}}}]
        self.assertEqual(self.run_job(hunts=hunts)["searches"], [])


if __name__ == "__main__":
    unittest.main()
