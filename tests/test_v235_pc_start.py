"""v2.35: the PC's 2.28-2.33 and the shop changes together, and what the PC's log showed on 2 Jan 2027: after 20 days off,
33 Shopify shops were asked for robots.txt in the same second and all refused, and half the pauses were then lost. No network."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import netguard as ng  # noqa: E402
import retailer_guard as rg  # noqa: E402
import tcg_bot as tb  # noqa: E402

CHALLENGE = {"cf-mitigated": "challenge", "content-type": "text/html"}
PAGE = b"<!DOCTYPE html><title>Just a moment...</title>"
SHOPS = [f"s{i}.example.au" for i in range(33)]


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        for p in (mock.patch.object(tb, "HERE", self.dir.name), mock.patch.object(tb, "IN_ACTIONS", False),
                  mock.patch.object(tb, "post_status")):
            p.start()
            self.addCleanup(p.stop)
        self.reset()
        self.addCleanup(self.reset)
        ng.apply(tb, {"alerts": {}, "extra_shops": False, "chain_shops": False, "pokemon": False})

    def reset(self):
        ng.RT.update(state=None, wstate=None, wsig=None, notices=[], watch=False, on=False, violations=[], applied=None)


class ManyAtOnce(Base):
    def test_every_pause_is_kept_when_many_shops_refuse_together(self):
        for _ in range(4):
            self.reset()
            ng.apply(tb, {"alerts": {}, "extra_shops": False, "chain_shops": False, "pokemon": False})
            path = os.path.join(self.dir.name, ng.WATCH_STATE_NAME)
            if os.path.exists(path):
                os.remove(path)
            go = threading.Barrier(len(SHOPS))

            def refuse(h):
                go.wait()
                ng.on_response(f"https://{h}/robots.txt", 403, CHALLENGE, PAGE)
            ts = [threading.Thread(target=refuse, args=(h,)) for h in SHOPS]
            [t.start() for t in ts]
            [t.join() for t in ts]
            self.assertEqual(sorted(json.load(open(path))["captcha"]), sorted(SHOPS))


class ColdStart(Base):
    def http(self, answer):
        """A bot that has never met these shops. answer(host, path) -> (status, headers, body)."""
        h = tb._Http()
        h.sp_rate, h.sp_host_gap = 40, 0
        h.guard = rg.Guard(os.path.join(self.dir.name, "retailer_state.json"), rng=lambda: 0.0)
        self.sent = []

        def open_(req, timeout=None, context=None):
            u = tb.urllib.parse.urlsplit(req.full_url)
            self.sent.append((time.monotonic(), u.hostname, u.path))
            return answer(u.hostname, u.path)
        p = mock.patch.object(tb.urllib.request, "urlopen", side_effect=open_)
        p.start()
        self.addCleanup(p.stop)
        return h

    def read_all(self, h):
        def one(host):
            try:
                h.fetch(f"https://{host}/collections/x/products.json?limit=250", tries=1)
            except (tb.HttpError, tb.SkipHost, tb.RobotsDisallowed):
                pass
        ts = [threading.Thread(target=one, args=(s,)) for s in SHOPS]
        [t.start() for t in ts]
        [t.join() for t in ts]

    @staticmethod
    def reply(status, headers, body):
        if status >= 400:
            raise tb.urllib.error.HTTPError("https://x/", status, "no", headers, __import__("io").BytesIO(body))
        r = mock.MagicMock(status=status)
        r.__enter__.return_value = r
        r.getheaders.return_value = list(headers.items())
        r.read.return_value = body
        r.geturl.return_value = "https://x/"
        return r

    def test_robots_txt_waits_its_turn_like_any_shopify_request(self):
        h = self.http(lambda host, path: self.reply(200, {"x-shopid": "1"}, b"{}" if "products" in path else b"User-agent: *"))
        self.read_all(h)
        robots = sorted(t for t, _, p in self.sent if p == "/robots.txt")
        self.assertEqual(len(robots), len(SHOPS))
        self.assertGreater(robots[-1] - robots[0], 0.7 * (len(SHOPS) - 1) / 40)         # was: all in the same instant
        self.assertEqual(h.sm["front"], 2 * len(SHOPS))

    def test_a_refusing_platform_is_noticed_after_three_shops(self):
        h = self.http(lambda host, path: self.reply(403, CHALLENGE, PAGE))
        self.read_all(h)
        self.assertLess(len(self.sent), 12)             # three, plus the few already on their way; was 33
        self.assertEqual(h.guard.blocked("new.example.au", shopify=True)[0], "platform_rest")
        self.assertTrue(all(p == "/robots.txt" for _, _, p in self.sent))

    def test_shops_that_answer_keep_going(self):
        bad = set(SHOPS[:12])
        h = self.http(lambda host, path: self.reply(403, CHALLENGE, PAGE) if host in bad else
                      self.reply(200, {"x-shopid": "1"}, b"{}" if "products" in path else b"User-agent: *"))
        h.guard.answered("known.example.au", 200, shopify=True)
        self.read_all(h)
        self.assertEqual({x for _, x, p in self.sent if p != "/robots.txt"}, set(SHOPS) - bad)


class Guard(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.t = 1_900_000_000.0
        self.g = rg.Guard(os.path.join(d.name, "s.json"), clock=lambda: self.t, rng=lambda: 0.0)

    def refuse(self, *hosts):
        for h in hosts:
            self.g.answered(h, 403, challenge="challenge", shopify=True)

    def test_shops_nobody_has_asked_lately_count(self):
        self.refuse("a", "b")
        self.assertIsNone(self.g.blocked("z", shopify=True))
        self.refuse("c")
        self.assertEqual(self.g.blocked("z", shopify=True), ("platform_rest", 600))

    def test_the_same_refusers_dont_start_a_second_rest(self):
        self.refuse("a", "b", "c")
        self.t += 3600
        self.refuse("a", "b", "c")
        self.assertIsNone(self.g.blocked("z", shopify=True))

    def test_not_while_another_shop_is_answering(self):
        self.g.answered("ok", 200, shopify=True)
        self.refuse("a", "b", "c", "d")
        self.assertIsNone(self.g.blocked("z", shopify=True))


class KeptOpen(unittest.TestCase):
    """v2.29 with v2.35: the kept-open connection carries the shop's signature, and a 403 ends the reuse."""
    def setUp(self):
        seen = self.seen = []

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def do_GET(self):
                seen.append((self.client_address[1], dict(self.headers)))
                code = 403 if "no" in self.path else 200
                self.send_response(code)
                self.send_header("Content-Length", "2")
                self.end_headers()
                self.wfile.write(b"{}")

            def log_message(self, *a):
                pass
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.h = tb._Http()
        self.h.reuse = True
        self.url = f"http://127.0.0.1:{self.srv.server_port}/"

    def test_reuse_and_signature(self):
        self.h.signatures = {"127.0.0.1": {"Signature-Input": "sig1=()", "Signature": "sig1=:x:"}}
        for _ in range(3):
            self.assertEqual(self.h._exchange("GET", self.url)[0], 200)
        self.assertEqual(len({p for p, _ in self.seen}), 1)
        self.assertEqual(self.seen[-1][1]["Signature"], "sig1=:x:")
        self.assertEqual(self.seen[-1][1]["User-Agent"], tb.BOT_UA)

    def test_403_goes_back_to_one_connection_each(self):
        self.h._exchange("GET", self.url + "no")
        self.assertEqual(len(self.seen), 1)                         # not sent a second time
        self.h._exchange("GET", self.url)
        self.h._exchange("GET", self.url)
        self.assertEqual(len({p for p, _ in self.seen}), 3)


class Together(unittest.TestCase):
    def test_quiet_period_and_retry_after_the_longer_one_wins(self):
        h = tb._Http()
        h.long_refused, h.long_wait = {"a.au"}, 3 * 86400
        self.assertEqual(h._cool_down("a.au", 60), 3 * 86400)
        self.assertEqual(h._cool_down("a.au", 5 * 86400), 5 * 86400)
        self.assertEqual(h._cool_down("b.au", 7200), 7200)          # not cut to 30 minutes

    def test_one_rest_for_shopify_not_two(self):
        keep = tb.HTTP.guard, tb.HTTP.sp_rest_on
        self.addCleanup(lambda: (setattr(tb.HTTP, "guard", keep[0]), setattr(tb.HTTP, "sp_rest_on", keep[1])))
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ):
            os.environ.pop("GITHUB_ACTIONS", None)
            tb.HTTP.guard = rg.Guard(os.path.join(d, "s.json"))
            tb.begin_check({}, {})
            self.assertFalse(tb.HTTP.sp_rest_on)
            tb.begin_check({"shopify_pace": {"rest": True}}, {})
            self.assertTrue(tb.HTTP.sp_rest_on)
            tb.HTTP.guard = None
            tb.begin_check({}, {})
            self.assertTrue(tb.HTTP.sp_rest_on)

    def test_the_pc_settings_are_known(self):
        for k in ("reuse_connections", "refused_quiet_days", "app_feed", "app_feed_token", "inbox_watch", "retailer_guard"):
            self.assertIn(k, tb.KNOWN_SETTINGS)

    def test_inbox_watch_is_off_until_its_password_is_there(self):
        import inbox_watch
        self.assertEqual(inbox_watch.settings({"alerts": {}})["password"], "")
        self.assertIn("not set up", inbox_watch.status_line({"alerts": {}}))


if __name__ == "__main__":
    unittest.main()
