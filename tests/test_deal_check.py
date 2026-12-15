"""Tests for the Deal Checker's data (16 Dec 2026, deal_check_data.py) and the one promise it makes: the app reads a
listing title exactly as the deals feed does. No network. The app side needs Node (skipped without it).

Run:  python -m unittest tests.test_deal_check
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import deal_check_data as dc  # noqa: E402
import top_pick as tp  # noqa: E402
from tests.test_top_pick import CAT, NOW, en, sold  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
JS = os.path.join(ROOT, "market-app", "src", "dealcheck.js")

# titles that have gone wrong before, plus the awkward shapes (half-width numbers, kana, bundles, PRB, promos)
HARD = [
    "ONE PIECE Card Game Japanese Paramount War Nami OP02-036 SR NM IN STOCK",
    "Tashigi OP12-031 - One Piece Japanese Flagship Battle Top 8 Prize - For Asia",
    "One Piece Monkey D Luffy OP05-119 SEC Alt Art Manga English PSA 10",
    "ワンピースカード ルフィ OP05-119 パラレル", "원피스 카드 OP05-119", "海賊王 OP05-119 航海王",
    "Stussy OP17-054 Grand Battle October Promo", "Shanks OP01-120 SEC PRB-01 The Best reprint",
    "Nami EB05-055 SR Parallel Japanese", "Boa Hancock OP07-051 Special SP Limited",
    "Luffy P-001 promo japanese v jump", "V Jump magazine with Luffy P-041 card", "Luffy P-041 card only no magazine",
    "OP01 120 Shanks super alternate art", "op05119 luffy red super parallel", "ST10-006 Kid alt art x2 playset",
    "Yamato OP01-121 Japanese 1st Anniversary English", "Zoro OP06-118 SEC treasure cup winner serial /1000",
    "Sanji ST14-003 7-Eleven promo", "Kaido OP04-044 SR wanted poster pirate foil", "Custom proxy Luffy OP05-119",
    "Robin EB03-055 SP gold textured", "Ace OP13-002 box topper pre release", "Uta OP06-001 size 10.5 half", "",
]


def titles():
    out = list(HARD)
    try:
        feed = json.load(open(os.path.join(ROOT, "ebay_value.json"), encoding="utf-8"))
        out += [x.get("title") or "" for x in feed.get("items") or []]
    except (OSError, ValueError):
        pass
    comps = tp.load_comps(ROOT)
    for e in list((comps.get("items") or {}).values())[:400]:
        out += [s.get("title") or "" for s in (e.get("sales") or [])[:6] if isinstance(s, dict)]
    return list(dict.fromkeys(out))


def node(script, payload):
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(payload, f)
    try:
        r = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", script, f.name], capture_output=True, text=True, timeout=120)
        if r.returncode:
            raise AssertionError(r.stderr[-2000:])
        return json.loads(r.stdout)
    finally:
        os.unlink(f.name)


READ = """
import fs from 'node:fs';
const m = await import(%s);
const p = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
console.log(JSON.stringify(p.rows.map(([t, c, a, n]) => m.readTitle(t, p.rules, c, a, n === null ? undefined : n))));
""" % json.dumps("file://" + os.path.abspath(JS))


@unittest.skipUnless(shutil.which("node"), "needs Node")
class TheAppReadsTitlesLikeTheFeed(unittest.TestCase):
    def test_every_title(self):
        ts = titles()
        self.assertGreater(len(ts), len(HARD))
        asp = [{"name": "Language", "value": "Japanese"}]
        rows = [[t, "", None, None] for t in ts]
        rows += [[t, c, None, None] for t in ts[:300] for c in ("JP", "CN", "AU")]
        rows += [[t, "US", asp, None] for t in ts[:300]]
        rows += [[t, "", None, n] for t in ts[:200] for n in ("Monkey.D.Luffy (119) (Alternate Art) (Manga)", "Shanks (SP) (Silver)", "Nami (PRB-01)")]
        got = node(READ, {"rules": dc.rules(1.5), "rows": rows})
        bad = []
        for (t, c, a, n), g in zip(rows, got):
            want = dc.read_title(t, c, a, n)
            if g != want:
                bad.append((t, c, n, want, g))
        self.assertFalse(bad, "the app read %d of %d titles differently, first: %r" % (len(bad), len(rows), bad[:3]))


class Table(unittest.TestCase):
    def test_english_card_is_valued_on_its_own_sales(self):
        feed = {"items": [en("a", total=100.0, seller_id="one"), en("b", total=120.0, seller_id="two"), en("c", total=90.0, seller_id="one")]}
        t = dc.table(CAT, sold(), {}, feed, {}, NOW)
        x = feed["items"][0]
        row = t[dc.key_of("en", x["num"], tp.version_of(x["title"], x["num"]))]
        self.assertEqual(row[0], x["card"])
        self.assertEqual(row[3][:2], [150.0, 9])
        self.assertEqual([o[:2] for o in row[4]], [[90.0, "one"], [120.0, "two"]])     # one price per seller, cheapest first

    def test_no_sales_means_no_sold_price(self):
        t = dc.table(CAT, {"items": {}}, {}, {"items": [en("a")]}, {}, NOW)
        self.assertTrue(all(r[3] is None for r in t.values()))

    def test_japanese_parallel_never_borrows_the_plain_cards_sales(self):
        comps = {"items": {"j:OP01-001": dict(sold()["items"]["t:1"]), "j:OP02-002_p1": dict(sold()["items"]["t:1"])}}
        t = dc.table({"meta": {"fx": 1.5}, "cards": []}, comps, {}, {}, {"OP01-001": "Zoro"}, NOW)
        self.assertEqual(t["ja|OP01-001|"][1], "Zoro")
        self.assertIn("ja|OP02-002|aa", t)
        self.assertNotIn("ja|OP01-001|aa", t)
        self.assertNotIn("ja|OP02-002|", t)

    def test_rules_are_the_feeds_own(self):
        r = dc.rules(1.5)
        self.assertEqual(r["red"][0], tp.RED_FLAGS.pattern)
        self.assertEqual(r["max_pct"], tp.SOLID["max_pct"])
        json.dumps(r)


if __name__ == "__main__":
    unittest.main()
