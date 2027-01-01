"""Tests for card_images.py (OneMate's own copies of card pictures). No network, no R2, no Pillow needed.

Run:  python -m unittest discover -s tests
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import card_images as ci  # noqa: E402

MARKET = {"sets": [{"id": "old", "date": "2023-01-01"}, {"id": "new", "date": "2026-11-07"}],
          "cards": [["1", "old", "OP01-001"], ["2", "new", "OP18-001"], ["3", "new", "OP18-002"]]}
JP = {"sets": [{"id": "jpnew"}, {"id": "jpold"}],
      "cards": [["OP01-001", "jpold"], ["OP18-001", "jpnew"], ["OP18-001_p1", "jpnew"]]}
fake_convert = lambda raw, w: raw + b"@" + str(w).encode()  # noqa: E731


class Order(unittest.TestCase):
    def test_newest_sets_first_alternating(self):
        self.assertEqual(ci.todo_keys(MARKET, JP),
                         ["en/2", "jp/OP18-001", "en/3", "jp/OP18-001_p1", "en/1", "jp/OP01-001"])

    def test_have_needs_both_sizes(self):
        self.assertEqual(ci.have_keys(["en/1-s.webp", "en/1-l.webp", "en/2-l.webp", "jp/A-s.webp"]), {"en/1"})


class Download(unittest.TestCase):
    def test_english_from_tcgplayer(self):
        f = mock.Mock(return_value=b"x")
        self.assertEqual(ci.download("en/42", f), b"x")
        self.assertEqual(f.call_args[0][0], "https://tcgplayer-cdn.tcgplayer.com/product/42_400w.jpg")

    def test_japanese_falls_back_to_resizer(self):
        calls = []

        def f(url, referer=None):
            calls.append(url)
            if "wsrv" not in url:
                raise OSError("403")
            return b"png"
        self.assertEqual(ci.download("jp/OP18-001_p1", f), b"png")
        self.assertEqual(calls[0], "https://www.onepiece-cardgame.com/images/cardlist/card/OP18-001_p1.png")
        self.assertTrue(calls[1].startswith("https://wsrv.nl/?url=www.onepiece-cardgame.com%2Fimages"))

    def test_sizes_and_order(self):
        put = []
        ci.copy_one("jp/X", lambda k, b: put.append((k, b)), fetch=lambda u, referer=None: b"r", convert=fake_convert)
        self.assertEqual(put, [("jp/X-m.webp", b"r@280"), ("jp/X-l.webp", b"r@600"), ("jp/X-s.webp", b"r@200")])
        put.clear()
        ci.copy_one("en/9", lambda k, b: put.append((k, b)), fetch=lambda u, referer=None: b"r", convert=fake_convert)
        self.assertEqual(put[1], ("en/9-l.webp", b"r@400"))


class Run(unittest.TestCase):
    def keys(self):
        return ci.todo_keys(MARKET, JP)

    def test_copies_only_missing_up_to_limit(self):
        put = {}
        have, miss = ci.run(self.keys(), {"en/2"}, {}, lambda k, b: put.__setitem__(k, b), 2, "2026-11-30",
                            fetch=lambda u, referer=None: b"r", convert=fake_convert, log=lambda *a: None)
        self.assertEqual(have, {"en/2", "jp/OP18-001", "en/3"})
        self.assertEqual(len(put), 6)
        self.assertEqual(miss, {})

    def test_failures_recorded_and_retried_after_a_week(self):
        def fetch(u, referer=None):
            raise OSError("404")
        have, miss = ci.run(["en/1"], set(), {}, lambda k, b: None, 10, "2026-11-30", fetch=fetch, convert=fake_convert, log=lambda *a: None)
        self.assertEqual(miss, {"en/1": "2026-11-30"})
        # within the week: skipped
        n = mock.Mock(return_value=b"r")
        ci.run(["en/1"], set(), miss, lambda k, b: None, 10, "2026-12-03", fetch=n, convert=fake_convert, log=lambda *a: None)
        n.assert_not_called()
        # a week later: tried again
        have, miss = ci.run(["en/1"], set(), miss, lambda k, b: None, 10, "2026-12-08", fetch=n, convert=fake_convert, log=lambda *a: None)
        self.assertEqual((have, miss), ({"en/1"}, {}))

    def test_summary_lists_until_complete(self):
        keys = self.keys()
        s = ci.summary("https://img.onemate.au", keys, {"en/2", "jp/OP18-001"}, {}, "2026-11-30")
        self.assertEqual((s["count"], s["left"], s["en"], s["jp"]), (2, 4, ["2"], ["OP18-001"]))
        self.assertNotIn("all", s)
        s = ci.summary("b", keys, set(keys) - {"en/1"}, {"en/1": "2026-11-30"}, "2026-11-30")
        self.assertTrue(s["all"])
        self.assertNotIn("en", s)
        self.assertEqual(s["miss"], {"en/1": "2026-11-30"})


class Main(unittest.TestCase):
    def test_no_secrets_does_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            m, j, o = (os.path.join(d, n) for n in ("m.json", "j.json", "o.json"))
            json.dump(MARKET, open(m, "w"))
            json.dump(JP, open(j, "w"))
            env = {k: v for k, v in os.environ.items() if not k.startswith("R2_")}
            with mock.patch.dict(os.environ, env, clear=True), mock.patch("builtins.print"):
                self.assertEqual(ci.main(["--market", m, "--jp", j, "--out", o]), 0)
            self.assertFalse(os.path.exists(o))


class ServingTest(unittest.TestCase):
    def test_serving(self):
        self.assertTrue(ci.serving("https://img.x", set()))
        self.assertTrue(ci.serving("https://img.x", {"en/1"}, fetch=lambda u: u == "https://img.x/en/1-s.webp"))

        def boom(u):
            raise OSError("no such host")
        self.assertFalse(ci.serving("https://img.x", {"en/1"}, fetch=boom))


class Extra(unittest.TestCase):
    """Cards TCGplayer doesn't sell (extra_cards.json): the picture address in "img"."""
    def setUp(self):
        ci.EXTRA.clear()
        ci.EXTRA.update(ci.extra_sources({"cards": [
            {"id": "x-nike-gomu-en", "img": "https://en.onepiece-cardgame.com/a/luffy.webp"},
            {"id": "x-no-picture"}, {"id": "712849", "img": "https://x/y.webp"}, {"id": "x-http", "img": "http://x/y.webp"}]}))

    def tearDown(self):
        ci.EXTRA.clear()

    def test_sources(self):
        self.assertEqual(ci.EXTRA, {"en/x-nike-gomu-en": "https://en.onepiece-cardgame.com/a/luffy.webp"})

    def test_downloads_its_own_picture(self):
        f = mock.Mock(return_value=b"x")
        with mock.patch.object(ci, "card_shaped", return_value=True):
            self.assertEqual(ci.download_extra(ci.EXTRA["en/x-nike-gomu-en"], f, shaped=lambda raw: True), b"x")
        self.assertEqual(f.call_args[0][0], "https://en.onepiece-cardgame.com/a/luffy.webp")
        self.assertEqual(f.call_args[1]["referer"], "https://en.onepiece-cardgame.com/")

    def test_resizer_when_refused(self):
        calls = []

        def f(url, referer=None):
            calls.append(url)
            if len(calls) == 1:
                raise OSError("403")
            return b"y"
        self.assertEqual(ci.download_extra("https://en.onepiece-cardgame.com/a/luffy.webp", f, shaped=lambda raw: True), b"y")
        self.assertEqual(calls[1], "https://wsrv.nl/?url=en.onepiece-cardgame.com%2Fa%2Fluffy.webp")

    def test_not_card_shaped_is_a_miss(self):
        with self.assertRaises(ValueError):
            ci.download_extra("https://x/banner.webp", lambda url, referer=None: b"z", shaped=lambda raw: False)

    def test_extra_goes_through_download(self):
        with mock.patch.object(ci, "download_extra", return_value=b"p") as d:
            self.assertEqual(ci.download("en/x-nike-gomu-en", "fetch"), b"p")
        d.assert_called_once_with("https://en.onepiece-cardgame.com/a/luffy.webp", "fetch")

    def test_retried_every_run(self):
        put = mock.Mock()
        with mock.patch.object(ci, "download_extra", return_value=b"p"):
            have, miss = ci.run(["en/x-nike-gomu-en", "en/9"], set(), {"en/x-nike-gomu-en": "2026-12-15", "en/9": "2026-12-15"},
                                put, 10, "2026-12-16", fetch=lambda *a, **k: b"q", convert=fake_convert, log=lambda *a: None)
        self.assertEqual(have, {"en/x-nike-gomu-en"})
        self.assertEqual(miss, {"en/9": "2026-12-15"})

    def test_real_file_has_a_picture_for_every_nike_card(self):
        root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
        src = ci.extra_sources(json.load(open(os.path.join(root, "extra_cards.json"), encoding="utf-8")))
        self.assertEqual(len([k for k in src if k.startswith("en/x-nike-")]), 8)      # six DON!! cards and Monkey.D.Luffy in two languages (1 Jan 2027)


class Middle(unittest.TestCase):
    NAMES = ["en/1-s.webp", "en/1-l.webp", "en/1-m.webp", "en/2-s.webp", "en/2-l.webp", "jp/A-s.webp", "jp/A-l.webp", "en/3-l.webp"]

    def test_made_from_the_large_copy_only_where_missing(self):
        put, asked = {}, []
        done = ci.add_middle(self.NAMES, "https://img.x", put.__setitem__, fetch=lambda u: asked.append(u) or b"L", convert=lambda raw, w: raw + b"@%d" % w, log=lambda m: None)
        self.assertTrue(done)
        self.assertEqual(put, {"en/2-m.webp": b"L@280", "jp/A-m.webp": b"L@280"})
        self.assertEqual(sorted(asked), ["https://img.x/en/2-l.webp", "https://img.x/jp/A-l.webp"])

    def test_not_ready_until_every_picture_has_one(self):
        self.assertFalse(ci.add_middle(self.NAMES, "b", lambda k, b: None, limit=1, fetch=lambda u: b"L", convert=lambda r, w: r, log=lambda m: None))

        def broken(url):
            raise OSError("404")
        self.assertFalse(ci.add_middle(self.NAMES, "b", lambda k, b: None, fetch=broken, convert=lambda r, w: r, log=lambda m: None))

    def test_the_app_is_told(self):
        self.assertTrue(ci.summary("b", ["en/1"], {"en/1"}, {}, "2026-12-30", True)["mid"])
        self.assertNotIn("mid", ci.summary("b", ["en/1"], {"en/1"}, {}, "2026-12-30"))


if __name__ == "__main__":
    unittest.main()
