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
        self.assertEqual(put, [("jp/X-l.webp", b"r@600"), ("jp/X-s.webp", b"r@200")])
        put.clear()
        ci.copy_one("en/9", lambda k, b: put.append((k, b)), fetch=lambda u, referer=None: b"r", convert=fake_convert)
        self.assertEqual(put[0], ("en/9-l.webp", b"r@400"))


class Run(unittest.TestCase):
    def keys(self):
        return ci.todo_keys(MARKET, JP)

    def test_copies_only_missing_up_to_limit(self):
        put = {}
        have, miss = ci.run(self.keys(), {"en/2"}, {}, lambda k, b: put.__setitem__(k, b), 2, "2026-11-30",
                            fetch=lambda u, referer=None: b"r", convert=fake_convert, log=lambda *a: None)
        self.assertEqual(have, {"en/2", "jp/OP18-001", "en/3"})
        self.assertEqual(len(put), 4)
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


if __name__ == "__main__":
    unittest.main()
