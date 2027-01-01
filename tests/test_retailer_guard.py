"""Shop cooldowns, budgets, suspensions and the two copies working together (retailer_guard.py, v2.35).
No network: clocks, replies and the database are fakes; the refusals are the ones shops really sent.

Run:  python -m unittest tests.test_retailer_guard
"""
import io
import json
import multiprocessing
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.error
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from unittest import mock

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import captcha_watch  # noqa: E402
import retailer_guard as rg  # noqa: E402
import tcg_bot as tb  # noqa: E402

FIX = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures", "shop_refusals.json"), encoding="utf-8"))
NOW = 1_798_000_000.0
A, B, C, D = "a.com.au", "b.com.au", "c.com.au", "d.com.au"


class Clock:
    def __init__(self, t=NOW):
        self.t = t

    def __call__(self):
        return self.t


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.clock = Clock()
        self.g = self.guard()

    def guard(self, worker="pc", name="retailer_state.json"):
        return rg.Guard(os.path.join(self.dir, name), worker, self.clock, rng=lambda: 0.0)


class RetryAfter(unittest.TestCase):
    def test_numbers(self):
        self.assertEqual(rg.retry_after_seconds("120"), 120)
        self.assertEqual(rg.retry_after_seconds(" 7200 "), 7200)
        self.assertEqual(rg.retry_after_seconds("-5"), 0)
        for bad in (None, "", "soon", "nan", "inf"):
            self.assertIsNone(rg.retry_after_seconds(bad), bad)

    def test_dates(self):
        when = datetime.fromtimestamp(NOW, timezone.utc) + timedelta(hours=2)
        self.assertEqual(rg.retry_after_seconds(format_datetime(when, usegmt=True), NOW), 7200)
        self.assertEqual(rg.retry_after_seconds(format_datetime(when - timedelta(hours=3), usegmt=True), NOW), 0)     # already past
        # "-0000" means UTC with no zone given: it was read as the computer's own time, 11 hours out in Melbourne
        self.assertEqual(rg.retry_after_seconds(format_datetime(when).replace("+0000", "-0000"), NOW), 7200)

    def test_the_bot_reads_both(self):
        self.assertEqual(tb._retry_after({"retry-after": "7200"}), 7200)
        soon = format_datetime(datetime.now(timezone.utc) + timedelta(hours=2), usegmt=True)
        self.assertAlmostEqual(tb._retry_after({"retry-after": soon}), 7200, delta=5)
        self.assertEqual(tb._retry_after({}, b'{"retry_after": 1.5}'), 1.5)                 # Discord's own way still works

    def test_never_shorter_than_asked(self):
        for asked in (60, 1799, 1801, 7200, 86400, 30 * 86400):
            for strikes in (0, 3, 9):
                self.assertGreaterEqual(rg.rest_for(asked, strikes), asked)

    def test_our_own_guess_grows_and_stops_at_30_minutes(self):
        self.assertEqual([rg.rest_for(None, n, rng=lambda: 0) for n in range(6)], [120, 240, 480, 960, 1800, 1800])
        self.assertLessEqual(rg.rest_for(None, 9, rng=lambda: 1), 1800 * 1.2)

    def test_two_hours_was_cut_to_thirty_minutes(self):
        http = tb._Http()                                                                       # the bug from the audit
        self.assertEqual(http._cool_down(A, 7200), 7200)
        self.assertGreater(http.cool[A][0] - tb.time.time(), 7190)
        http._cool_down(A, 60)                                                                  # a later, shorter one
        self.assertGreater(http.cool[A][0] - tb.time.time(), 7190)


class Cooldowns(Base):
    def test_kept_across_a_restart(self):
        self.g.take(A)
        self.g.answered(A, 429, 7200)
        self.clock.t += 3600
        again = self.guard()                                                                    # a new program, same folder
        self.assertEqual(again.take(A), ("rate_limited", 3600))
        self.clock.t += 3601
        self.assertIsNone(again.take(A))

    def test_a_shorter_refusal_never_shortens_a_longer_one(self):
        self.g.answered(A, 429, 7200)
        self.g.answered(A, 429, 30)
        self.assertEqual(self.g.blocked(A)[1], 7200)

    def test_503_with_a_time_counts_and_without_one_doesnt(self):
        self.g.answered(A, 503, 3600)
        self.assertEqual(self.g.blocked(A), ("rate_limited", 3600))
        self.g.answered(B, 503)
        self.assertIsNone(self.g.blocked(B))

    def test_a_person_can_clear_it(self):
        self.g.answered(A, 429, 7200)
        self.g.clear(A)
        self.assertIsNone(self.g.take(A))

    def test_an_unreadable_file_doesnt_mean_no_cooldowns(self):
        self.g.answered(A, 429, 7200)
        with open(self.g.path, "w") as f:
            f.write('{"hosts": {')
        self.assertEqual(self.g.blocked(A)[0], "rate_limited")

    def test_a_missing_folder_never_stops_the_bot(self):
        shutil.rmtree(self.dir)
        self.assertIsNone(self.g.take(A))
        self.g.answered(A, 429, 600)
        self.assertEqual(self.g.blocked(A)[0], "rate_limited")

    def test_captcha_pause_keeps_the_shops_own_time(self):
        st = {}
        captcha_watch.pause(st, A, "Cloudflare challenge", "https://a.com.au/x", now=NOW, status=429, retry_after=8 * 3600)
        self.assertTrue(captcha_watch.is_paused(st, A, now=NOW + 8 * 3600 - 1))                 # our own pause stops at 4 hours
        self.assertFalse(captcha_watch.is_paused(st, A, now=NOW + 8 * 3600 + 1))
        st = {}                                                                                 # a 403 challenge: the bot's own 15-minute try waits too
        captcha_watch.pause(st, A, "x", "u", now=NOW, status=403, auto_tries=(900, 7200), retry_after=3600)
        self.assertTrue(captcha_watch.is_paused(st, A, now=NOW + 1000))
        self.assertFalse(captcha_watch.is_paused(st, A, now=NOW + 3601))


class Denied(Base):
    def test_a_429_never_suspends(self):
        for _ in range(50):
            self.g.answered(A, 429)
            self.clock.t += 7200
        self.assertFalse(self.g.host(A).get("suspended"))
        self.assertEqual(rg.classify(self.g.host(A), self.clock.t), rg.LIMITED)

    def test_refused_access_over_a_day_waits_for_a_person(self):
        for _ in range(3):
            self.g.answered(A, 403, path="/collections/x")
            self.clock.t += 11 * 3600
        self.assertEqual(self.g.take(A)[0], "suspended")
        self.clock.t += 365 * 86400
        self.assertEqual(self.g.take(A)[0], "suspended")                                        # time alone never lifts it
        self.assertEqual(rg.classify(self.g.host(A), self.clock.t), rg.RESTRICTED)
        self.g.lift(A)
        self.assertIsNone(self.g.take(A))

    def test_three_quick_ones_or_a_good_answer_in_between_dont(self):
        for _ in range(3):
            self.g.answered(A, 403, path="/search")
        self.assertFalse(self.g.host(A).get("suspended"))
        for _ in range(4):
            self.g.answered(B, 403, path="/search")
            self.clock.t += 11 * 3600
            self.g.answered(B, 200)
        self.assertFalse(self.g.host(B).get("suspended"))

    def test_only_that_part_of_the_shop_rests_at_first(self):
        self.g.answered(A, 403, path="/search/suggest.json")
        self.assertEqual(self.g.blocked(A, "/search/suggest.json")[0], "denied")
        self.assertIsNone(self.g.blocked(A, "/collections/x/products.json"))
        self.g.answered(A, 200, path="/collections/x/products.json")                            # the rest of the shop being fine
        self.assertEqual(self.g.blocked(A, "/search/suggest.json")[0], "denied")                # doesn't reopen what it refused

    def test_a_no_from_the_shop_suspends(self):
        self.g.permission(A, "refused", "email 3 Jan")
        self.assertEqual(self.g.take(A)[0], "suspended")
        self.assertFalse(self.g.permitted(A))


class Shopify(Base):
    def ok(self, *hosts):
        for h in hosts:
            self.g.answered(h, 200, shopify=True)

    def test_20_november(self):
        """Replays that check's refusals: with the guard, three shops refuse, then nobody is asked."""
        t = FIX["timeline_20_nov"]
        self.clock.t = float(t["start"])
        self.ok(*t["refused_at"])
        refused = held = 0
        for host, at in sorted(t["refused_at"].items(), key=lambda x: x[1]):
            self.clock.t = t["start"] + at
            if self.g.take(host, "/search/suggest.json", True):
                held += 1
                continue
            refused += 1
            self.g.answered(host, 429, challenge="Cloudflare challenge", shopify=True)
        self.assertEqual((refused, held), (3, 20))
        self.assertEqual(self.g.blocked("www.gumnut.com.au", shopify=True)[0], "platform_rest")
        self.assertIsNone(self.g.blocked("www.jtoys.com.au"))                                   # not Shopify: carries on

    def test_shops_that_always_refuse_dont_stop_the_others(self):
        """16 Nov 2026: a rest that counted long-refusing shops also stopped the ten that were answering."""
        self.ok(A)
        for i in range(25):
            self.g.answered(f"old{i}.com.au", 429, 60, shopify=True)
        self.assertIsNone(self.g.take(A, shopify=True))

    def test_rest_doubles_and_is_forgotten(self):
        def trip():
            self.ok(A, B, C)
            for h in (A, B, C):
                self.g.answered(h, 429, shopify=True)
            return self.g.blocked(D, shopify=True)[1]
        self.assertEqual(trip(), 600)
        self.clock.t += 3600
        self.assertEqual(trip(), 1200)
        self.clock.t += 7 * 3600
        self.assertEqual(trip(), 600)

    def test_five_minute_budget_is_shared(self):
        self.g.window_max = 5
        other = self.guard("commands")                                                          # another program, same computer
        got = [(self.g if i % 2 else other).take(f"s{i}.com.au", shopify=True) for i in range(6)]
        self.assertEqual(got[:5], [None] * 5)
        self.assertEqual(got[5][0], "platform_budget")
        self.assertIsNone(self.g.take("woo.com.au"))
        self.clock.t += 301
        self.assertIsNone(self.g.take(A, shopify=True))

    def test_boxes_keep_their_share(self):
        self.g.window_max = 9
        got = [self.g.take(f"p{i}.com.au", shopify=True, kind="low") for i in range(8)]
        self.assertEqual([x and x[0] for x in got], [None] * 6 + ["platform_budget"] * 2)
        got = [self.g.take(f"s{i}.com.au", shopify=True, kind="lists") for i in range(3)]       # singles still get a turn
        self.assertEqual([x and x[0] for x in got], [None] * 2 + ["platform_budget"])
        self.assertIsNone(self.g.take("b.com.au", shopify=True))
        self.assertEqual(self.g.take("b9.com.au", shopify=True)[0], "platform_budget")

    def test_a_clock_set_back_doesnt_jam_it(self):
        self.g.window_max = 2
        self.clock.t += 7200
        self.g.take(A, shopify=True), self.g.take(B, shopify=True)
        self.clock.t -= 7200
        self.assertIsNone(self.g.take(C, shopify=True))

    def test_daily_budget_per_shop(self):
        self.g.day_max = 3
        self.assertEqual([self.g.take(A) for _ in range(3)], [None] * 3)
        self.assertEqual(self.g.take(A)[0], "day_budget")
        self.assertIsNone(self.g.take(B))
        self.clock.t += 86400
        self.assertIsNone(self.g.take(A))


def _hammer(path, n):
    g = rg.Guard(path, "w")
    for _ in range(n):
        g.take(A, shopify=True)


class Workers(Base):
    def test_programs_count_together(self):
        path = os.path.join(self.dir, "shared.json")
        ps = [multiprocessing.get_context("spawn").Process(target=_hammer, args=(path, 15)) for _ in range(3)]
        [p.start() for p in ps]
        [p.join(60) for p in ps]
        self.assertEqual(rg.Guard(path).host(A)["requests"], 45)

    def test_threads_count_together(self):
        ts = [threading.Thread(target=lambda: [self.g.take(A) for _ in range(10)]) for _ in range(4)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(self.g.host(A)["requests"], 40)

    def test_one_reader_at_a_time(self):
        other = self.guard()
        self.assertTrue(self.g.lease("catalogue:x", 600))
        with mock.patch.object(rg.os, "getpid", return_value=999999):
            self.assertFalse(other.lease("catalogue:x", 600))
            self.clock.t += 601                                                                 # its owner died: free again
            self.assertTrue(other.lease("catalogue:x", 600))

    def test_a_cooldown_reaches_the_other_copy(self):
        pc, cloud = self.g, self.guard("cloud", "cloud.json")
        pc.answered(A, 429, 7200)
        cloud.merge([{"host": h, **e} for h, e in pc.state()["hosts"].items()])
        self.assertEqual(cloud.take(A), ("rate_limited", 7200))

    def test_the_later_time_wins_and_clearing_voids_older_ones(self):
        self.g.answered(A, 429, 7200)
        self.g.merge([{"host": A, "cooldown": NOW + 60, "set_at": NOW}])
        self.assertEqual(self.g.blocked(A)[1], 7200)
        self.g.merge([{"host": A, "cooldown": NOW + 9000, "set_at": NOW}])
        self.assertEqual(self.g.blocked(A)[1], 9000)
        self.g.merge([{"host": A, "cooldown": 0, "set_at": 0, "cleared": NOW + 1}])             # cleared on the other copy
        self.assertIsNone(self.g.blocked(A))
        self.g.merge([{"host": A, "cooldown": NOW + 9000, "set_at": NOW}])                      # an old row can't bring it back
        self.assertIsNone(self.g.blocked(A))

    def test_cleared_then_refused_again_keeps_the_new_one(self):
        self.g.answered(A, 429, 90000)
        self.g.merge([{"host": A, "cooldown": NOW + 600, "set_at": NOW + 5, "cleared": NOW + 2}])
        self.assertEqual(self.g.blocked(A)[1], 600)

    def test_sync_is_optional_and_never_raises(self):
        self.assertIsNone(self.g.sync({}, force=True))

        def down(req, timeout=0):
            raise urllib.error.URLError("no internet")
        cfg = {"app_feed_token": "t", "app_anon_key": "k"}
        self.assertIs(self.g.sync(cfg, force=True, opener=down), False)
        sent = {}

        def up(req, timeout=0):
            sent.update(json.loads(req.data))
            return io.BytesIO(json.dumps([{"host": B, "cooldown": NOW + 500, "set_at": NOW, "why": "challenge"}]).encode())
        self.g.answered(A, 429, 7200)
        self.assertTrue(self.g.sync(cfg, force=True, opener=up))
        self.assertEqual(sent["p_rows"][0]["cooldown"], NOW + 7200)
        self.assertEqual(self.g.blocked(B), ("challenge", 500))


class Words(Base):
    def test_each_state(self):
        for status, kw, want in ((200, {}, rg.HEALTHY), (429, {}, rg.LIMITED), (429, {"challenge": "x"}, rg.CHALLENGED),
                                 (404, {}, rg.OUTDATED), (401, {"problem": "password"}, rg.LOCKED), (403, {}, rg.UNKNOWN),
                                 (None, {"problem": "dns"}, rg.NETWORK), (None, {"problem": "parse"}, rg.PARSER)):
            g = self.guard(name=f"{status}{kw}.json".replace("/", ""))
            g.answered(A, status, **kw)
            self.assertEqual(rg.classify(g.host(A), NOW), want)
        self.assertEqual(rg.classify({}, NOW), rg.UNKNOWN)

    def test_an_old_refusal_says_nothing_about_today(self):
        self.g.answered(A, 429, challenge="x")
        self.assertEqual(rg.classify(self.g.host(A), NOW + 8 * 86400), rg.UNKNOWN)

    def test_report_has_every_field(self):
        self.g.take(A)
        self.g.answered(A, 200)
        self.g.scan(A, "complete", 3281, matched=3141, quarantined=140, pages=14, method="Shopify list")
        self.g.scan(A, "partial", 250)
        (r,) = rg.report(self.g, {A: "Shop A"})
        self.assertEqual((r["shop"], r["state"], r["requests"], r["matched"], r["quarantined"]), ("Shop A", rg.HEALTHY, 1, 3141, 140))
        self.assertEqual((r["last_scan"], r["products"]), ("partial", 250))
        self.assertTrue(r["last_complete"])
        self.assertEqual(r["permission"], "not asked")

    def test_private_files_are_never_committed(self):
        ignored = open(os.path.join(ROOT, ".gitignore"), encoding="utf-8").read()
        self.assertIn("retailer_state.json*", ignored)
        self.assertIn("catalogue_cache/", ignored)


# ---------------------------------------------------------------- through the bot's own request code
class Reply:
    def __init__(self, status=200, headers=None, body=b"{}", url=None):
        self.status, self._h, self._b, self._u = status, headers or {}, body, url

    def __enter__(self): return self
    def __exit__(self, *a): return False
    def getheaders(self): return list(self._h.items())
    def read(self): return self._b
    def geturl(self): return self._u or "https://a.com.au/products.json"


class ThroughTheBot(Base):
    URL = "https://a.com.au/collections/x/products.json"

    def setUp(self):
        super().setUp()
        self.replies, self.asked = [], []
        self.g = rg.Guard(os.path.join(self.dir, "s.json"), "pc", rng=lambda: 0.0)

        def urlopen(req, timeout=None, context=None):
            self.asked.append(req)
            r = self.replies.pop(0) if self.replies else Reply()
            if isinstance(r, Exception):
                raise r
            if r.status >= 400 or r.status == 304:
                raise urllib.error.HTTPError(req.full_url, r.status, "x", r._h, io.BytesIO(r._b))
            return r
        for p in (mock.patch.object(tb.urllib.request, "urlopen", side_effect=urlopen), mock.patch.object(tb, "netguard", None),
                  mock.patch.object(tb, "HOST_GAP", 0)):
            p.start()
            self.addCleanup(p.stop)
        self.http = self.new_http()

    def new_http(self):
        h = tb._Http()
        h.robots_on, h._ctx, h.sp_on, h.guard = False, object(), False, self.g
        return h

    def refusal(self, name, **more):
        f = FIX[name]
        return Reply(f["status"], {**f["headers"], **more}, f["body"].encode())

    def test_a_new_run_doesnt_ask_a_resting_shop(self):
        """main.yml starts a new program for every check: before v2.35 each one started with no memory at all."""
        self.replies = [self.refusal("plain_limit", **{"Retry-After": "7200"})]
        with self.assertRaises(tb.HttpError):
            self.http.fetch(self.URL, memo=False)
        with self.assertRaises(tb.HttpError) as e:
            self.new_http().fetch(self.URL, memo=False)
        self.assertEqual((e.exception.status, len(self.asked)), (429, 1))
        self.assertGreater(e.exception.retry_after, 7000)

    def test_a_drop_window_doesnt_override_it(self):
        self.g.answered("a.com.au", 429, 7200)
        with mock.patch.object(tb, "HTTP", self.http), mock.patch.object(tb, "load_status", return_value={}):
            tb.begin_check({}, {}, drop={"name": "OP-19 eve"})
            self.assertEqual(self.http.guard.window_max, rg.WINDOW_MAX * tb.SHOPIFY_WINDOW_DROP)
            with self.assertRaises(tb.HttpError):
                self.http.fetch(self.URL, memo=False)
            self.assertIn("a.com.au", self.http.cooling())                                     # the fast lane looks here
        self.assertEqual(self.asked, [])

    def test_a_429_is_sent_once_not_retried(self):
        self.replies = [self.refusal("plain_limit")]
        with self.assertRaises(tb.HttpError):
            self.http.fetch(self.URL, tries=3, memo=False)
        self.assertEqual(len(self.asked), 1)

    def test_503_with_a_long_wait_is_respected(self):
        self.replies = [Reply(503, {"Retry-After": "3600"})]
        with self.assertRaises(tb.HttpError):
            self.http.fetch(self.URL, tries=3, memo=False)
        self.assertEqual(len(self.asked), 1)
        self.assertIn("a.com.au", self.http.cooling())

    def test_403_three_days_running_stops_for_good(self):
        clock = Clock(tb.time.time() - 3 * 86400)
        self.g.clock = clock
        for _ in range(3):
            self.replies = [Reply(403)]
            with self.assertRaises(tb.HttpError):
                self.new_http().fetch(self.URL, tries=1, memo=False)
            clock.t += 86400
        with self.assertRaises(tb.SkipHost):
            self.new_http().fetch(self.URL, memo=False)
        self.assertEqual(len(self.asked), 3)

    def test_a_challenge_page_is_noted_and_not_got_round(self):
        fake = mock.Mock(gate=lambda u: None, on_response=lambda *a: True)
        fake.Blocked = type("Blocked", (OSError,), {})
        self.replies = [self.refusal("cloudflare_challenge")]
        with mock.patch.object(tb, "netguard", fake), self.assertRaises(tb.SkipHost):
            self.http.fetch(self.URL, memo=False)
        e = self.g.host("a.com.au")
        self.assertEqual((e["challenges"], rg.classify(e)), (1, rg.CHALLENGED))
        self.assertEqual(captcha_watch.detect(429, FIX["cloudflare_challenge"]["headers"], FIX["cloudflare_challenge"]["body"].encode()),
                         "Cloudflare challenge")
        self.assertIsNone(captcha_watch.detect(429, FIX["plain_limit"]["headers"], b""))

    def test_a_closed_store_is_told_from_an_open_one(self):
        self.replies = [Reply(200, {}, b"<html>Opening soon</html>", "https://a.com.au/password")]
        with self.assertRaises(tb.HttpError) as e:
            self.http.fetch(self.URL, memo=False)
        self.assertEqual(e.exception.status, 401)
        self.assertEqual(rg.classify(self.g.host("a.com.au")), rg.LOCKED)

    def test_no_address_is_a_network_problem(self):
        import socket
        self.replies = [urllib.error.URLError(socket.gaierror(-2, "Name or service not known"))] * 2
        with self.assertRaises(OSError):
            self.http.fetch(self.URL, tries=1, memo=False)
        self.assertEqual(rg.classify(self.g.host("a.com.au")), rg.NETWORK)

    def test_an_answer_that_isnt_data_is_a_parser_problem(self):
        self.replies = [Reply(200, {}, b"<html>maintenance</html>")]
        with mock.patch.object(tb, "HTTP", self.http), mock.patch("builtins.print"):
            self.assertIsNone(tb.fetch_json("https://www.jtoys.com.au/wp-json/wc/store/v1/products"))
        self.assertEqual(rg.classify(self.g.host("www.jtoys.com.au")), rg.PARSER)

    def test_the_bot_says_what_it_is(self):
        self.http.fetch(self.URL, memo=False)
        ua = self.asked[0].get_header("User-agent")
        self.assertIn(tb.ROBOT_TOKEN, ua)
        self.assertNotIn("Chrome", ua)

    def test_a_shops_signature_goes_to_that_shop_only(self):
        ok = {"Signature-Input": f'sig1=("@authority");expires={int(tb.time.time()) + 999}', "Signature": "sig1=:abc:",
              "Signature-Agent": '"https://shopify.com"'}
        self.http.signatures = {"a.com.au": ok, "old.com.au": {**ok, "Signature-Input": "sig1=();expires=1000"}}
        with mock.patch("builtins.print"):
            for h in ("a", "b", "old"):
                self.http.fetch(f"https://{h}.com.au/x", memo=False)
        self.assertEqual([r.get_header("Signature") for r in self.asked], ["sig1=:abc:", None, None])
        self.assertNotIn("Signature", self.asked[0].headers)                                   # what urllib repeats after a redirect

    def test_holding_back_is_not_the_shop_refusing(self):
        self.g.window_max = 0
        said = []
        with mock.patch.object(tb, "HTTP", self.http), mock.patch("builtins.print", lambda *a: said.append(a[0])):
            tb.begin_check({"retailer_sync": False, "shopify_pace": False, "respect_robots": False}, {})
            self.g.window_max = 0
            self.assertIsNone(tb.fetch_json("https://a.com.au/products.json"))
            self.assertIsNone(tb.fetch_json("https://b.com.au/products.json"))
        self.assertEqual((self.asked, set(tb._host_refused)), ([], set()))                     # no "shops keep refusing" post
        self.assertEqual(sum("holding back" in x for x in said), 1)                            # said once, not once a shop

    def test_slow_down_for_robots_txt_is_not_no_rules(self):
        """It was kept for a day as "no robots.txt: everything allowed"."""
        self.http.robots_on = True
        self.replies = [self.refusal("plain_limit")]
        with self.assertRaises(tb.HttpError) as e:
            self.http.fetch(self.URL, memo=False)
        self.assertEqual(e.exception.status, 429)
        self.assertNotIn("a.com.au", self.http.robots)
        self.assertEqual(len(self.asked), 1)

    def test_work_that_can_wait_stays_marked_across_threads(self):
        got = tb._low(tb.pmap, lambda x: tb.pmap(lambda y: tb.can_wait(), [1, 2]), [1, 2], False)
        self.assertEqual(got, [[True, True]] * 2)
        self.assertEqual(tb.pmap(lambda y: tb.can_wait(), range(40)), [False] * 40)

    def test_switched_off_changes_nothing(self):
        with mock.patch.object(tb, "HTTP", self.http):
            self.assertIsNone(tb.attach_guard({"retailer_guard": False}))
            self.http.fetch(self.URL, memo=False)
        self.assertEqual(self.g.state()["hosts"], {})


class NeverBothAtOnce(unittest.TestCase):
    def test_sweep_waits_for_the_next_check_when_pokemon_is_due(self):
        self.assertTrue(tb.sweep_waits(True, True, 5, None, False))
        self.assertFalse(tb.sweep_waits(True, False, 5, None, False))             # the next check: Pokémon isn't due
        self.assertFalse(tb.sweep_waits(True, True, 5, {"name": "OP-19 eve"}, False))
        self.assertFalse(tb.sweep_waits(True, True, None, None, False))           # a single run by hand
        self.assertFalse(tb.sweep_waits(True, True, 5, None, True))


if __name__ == "__main__":
    unittest.main()
