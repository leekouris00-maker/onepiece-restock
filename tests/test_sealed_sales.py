"""Sealed products' eBay sales: only one sealed copy of the same product counts (sealed_sales.py, 1 Jan 2027).
The titles are written by hand in the way sellers word them; none came from a live lookup."""
import json
import os
import statistics
import unittest

import ebay_comps as ec
import sealed_sales as ss

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = json.load(open(os.path.join(HERE, "market_catalog.json"), encoding="utf-8"))
T = ss.targets(CAT)


def find(name):
    return next(t for t in T.values() if t["name"] == name)


CASES = [
    ("Pillars of Strength - Booster Box", [
        ("One Piece Card Game OP-03 Pillars of Strength Booster Box English Sealed", 420, None),
        ("One Piece Pillars of Strength Booster Box 24 Packs English New", 410, None),
        ("ONE PIECE CARD GAME OP-03 Pillars of Strength Booster Display Box ENG", 430, None),
        ("One Piece TCG Pillars of Strength OP03 Booster Pack Sealed English", 28, "kind"),
        ("One Piece OP03 Pillars of Strength Sleeved Booster Pack", 30, "kind"),
        ("One Piece OP-03 Pillars of Strength Booster Box Japanese Sealed", 90, "language"),
        ("ワンピースカードゲーム OP-03 Booster Box", 90, "language"),
        ("One Piece Pillars of Strength OP-03 Booster Box Case (12 Boxes) Sealed", 4800, ("kind", "lot")),
        ("One Piece OP-03 Booster Box x2 Sealed", 800, "lot"),
        ("2x One Piece OP-03 Pillars of Strength Booster Box", 800, "lot"),
        ("One Piece OP-03 Pillars of Strength EMPTY Booster Box", 90, "not sealed"),
        ("One Piece OP-03 Pillars of Strength Booster Box Break Spot", 100, "not sealed"),
        ("One Piece OP-03 Pillars of Strength Booster Box Pre-Order", 400, "not sealed"),
        ("One Piece OP-04 Kingdoms of Intrigue Booster Box English", 400, "set"),
        ("One Piece Booster Box English Factory Sealed", 400, "set"),
        ("Portgas D Ace OP03-001 Leader Pillars of Strength Booster Box Fresh", 100, "card"),
        ("One Piece OP-03 Pillars of Strength Booster Box Sealed", 60, "price"),
        ("One Piece OP-03 Pillars of Strength Booster Box PSA 10", 400, "graded"),
    ]),
    ("Two Legends - Booster Box", [
        ("One Piece Two Legends OP-08 Booster Box English Sealed", 210, None),      # "two" is the set's name, not a lot
        ("One Piece Two Legends Booster Box lot of 2", 400, "lot"),
    ]),
    ("Premium Booster - Booster Box", [
        ("One Piece Premium Booster The Best PRB-01 Booster Box English", 900, None),
        ("One Piece Premium Booster The Best Vol. 2 Booster Box", 300, "volume"),
        ("One Piece PRB-02 Premium Booster Box", 300, "set"),
    ]),
    ("Premium Booster Vol. 2 - Booster Box", [
        ("One Piece Premium Booster The Best Vol.2 PRB-02 Booster Box Sealed", 300, None),
        ("One Piece Premium Booster The Best Booster Box", 300, "volume"),
    ]),
    ("Romance Dawn - Booster Box (Wave 1 - Blue)", [
        ("One Piece Romance Dawn OP-01 Booster Box Blue Bottom Wave 1 Sealed", 4000, None),
        ("One Piece Romance Dawn OP-01 Booster Box Sealed", 3900, "wave"),
        ("One Piece Romance Dawn OP-01 Booster Box White Bottom", 1300, "wave"),
    ]),
    ("Starter Deck 24: GREEN Jewelry Bonney", [
        ("One Piece Starter Deck ST-24 Green Jewelry Bonney English Sealed", 24, None),
        ("One Piece Card Game Starter Deck 24 Jewelry Bonney", 25, None),
        ("One Piece ST-24 Jewelry Bonney Starter Deck Display of 6", 140, "kind"),
        ("One Piece ST-25 Buggy Starter Deck", 30, "set"),
    ]),
    ("The Time of Battle Sleeved Booster Pack", [
        ("One Piece OP-16 The Time of Battle Sleeved Booster Pack English", 11, None),
        ("One Piece OP-16 The Time of Battle Booster Pack", 8, "kind"),
    ]),
    ("The World's Strongest Warriors Booster Pack", [
        ("One Piece OP-17 The World's Strongest Warriors Booster Pack Sealed", 7, None),
        ("One Piece OP17 Booster Box", 230, "kind"),
        ("One Piece OP-17 Booster Packs x24", 30, "lot"),
        ("One Piece OP-17 3 Booster Packs", 20, "lot"),
    ]),
    ("Carrying On His Will Booster Box Case", [
        ("One Piece OP-13 Carrying On His Will Booster Box Case 12 Boxes Sealed", 5000, None),
        ("One Piece OP-13 Carrying On His Will Booster Box", 3900, "kind"),
    ]),
    ("Double Pack Set Volume 4", [                       # filed under OP07, but nobody titles it that way
        ("One Piece Double Pack Set Vol. 4 DP-04 English Sealed", 60, None),
        ("One Piece Double Pack Set Vol. 2 DP-02", 60, "volume"),
    ]),
    ("Tournament Pack 2025 Vol. 4", [
        ("One Piece Tournament Pack 2025 Vol 4 Sealed", 1.6, None),
        ("One Piece Tournament Pack 2024 Vol 4 Sealed", 1.6, "set"),
        ("One Piece Tournament Pack 2025 Vol 4 Nami P-041", 3, "card"),
    ]),
    ("Event Pack Vol. 1", [
        ("One Piece Card Game Event Pack Vol. 1 Sealed English", 30, None),
        ("One Piece OP16 The Time of Battle Release Event Pack Sealed", 30, "volume"),
    ]),
    ("Extra Booster: One Piece Heroines Edition Pack", [
        ("One Piece EB-03 Heroines Edition Extra Booster Pack English Sealed", 12, None),
        ("One Piece EB-03 Heroines Edition Extra Booster Box English", 40, "kind"),
    ]),
    ("Extra Booster: One Piece Heroines Edition Vol.2 - Sleeved Booster Pack [Set of 4]", [
        ("One Piece EB-05 Heroines Edition Vol.2 Sleeved Booster Pack Set of 4 English", 60, None),
        ("One Piece EB-05 Heroines Edition Vol.2 Sleeved Booster Pack English", 14, "lot"),
    ]),
    # 2 Jan 2027, from the first real run: a set written with two codes is its first one; the second is shared
    ("The Azure Sea's Seven Booster Box Case", [
        ("One Piece OP-14 The Azure Sea's Seven Booster Box Case 12 Boxes Sealed", 2500, None),
        ("One Piece OP14-EB04 The Azure Sea's Seven Booster Case", 2500, None),
        ("One Piece The Azure Sea’s Seven Booster Box Case English", 2500, None),          # curly apostrophe
        ("One Piece Azure Seas Seven Sealed Case", 2500, None),
        ("One Piece OP15-EB04 Adventure on Kami's Island Booster Box Case", 2500, "set"),    # the shared EB04 is not a match
        ("One Piece EB-04 Booster Box Case", 2500, "set"),
    ]),
    ("Adventure on Kami's Island Booster Box", [
        ("One Piece OP-15 Adventure on Kami's Island Booster Box English Sealed", 240, None),
        ("One Piece OP15 English Booster Box", 240, None),
        ("One Piece Adventure on Kamis Island Booster Box", 240, None),
        ("One Piece OP14-EB04 The Azure Sea's Seven Booster Box", 240, "set"),
    ]),
    ("One Piece Mini Case Set Vol. 3 Display Case", [
        ("One Piece Mini Case Set Vol 3 Display Case of 4 Sealed", 1250, None),
        ("One Piece Card Game Mini Case Set Vol. 3 Display Sealed", 310, "kind"),            # one display is not the case
    ]),
    ("One Piece Mini Case Set Vol. 3 Display", [
        ("One Piece Card Game Mini Case Set Vol. 3 Display Sealed", 310, None),
        ("One Piece Mini Case Set Vol 3 Display Case Sealed", 1250, "kind"),
    ]),
    ("Gift Collection 2023", [
        ("One Piece Card Game Gift Collection 2023 GC-01 English Sealed", 400, None),
        ("One Piece Gift Collection 2023 Display", 400, "kind"),
    ]),
]


class SealedSales(unittest.TestCase):
    def test_titles(self):
        for name, rows in CASES:
            t = find(name)
            for title, price, want in rows:
                with self.subTest(product=name, title=title):
                    got = ss.sale_why(title, price, t)
                    if isinstance(want, tuple):
                        self.assertIn(got, want)
                    else:
                        self.assertEqual(got, want)

    def test_every_sealed_product_has_a_target(self):
        n = len({c[0] for c in CAT["cards"] if c[5] == "sealed"})
        self.assertEqual(len(T), n)
        self.assertTrue(all(t["kind"] in ss.KINDS for t in T.values()))
        # a box, a pack or a deck is told by its set; nothing is left with no words at all to go on
        self.assertTrue(all(t["by_set"] or t["words"] for t in T.values()), [t["name"] for t in T.values() if not (t["by_set"] or t["words"])])
        self.assertTrue(all(t["by_set"] for t in T.values() if t["kind"] == "box"))

    def test_the_entry_is_only_the_kept_sales(self):
        t = find("Pillars of Strength - Booster Box")
        def row(title, price, day):
            return {"title": title, "price": price, "last_sold": f"2026-12-{day:02d}", "url": f"https://www.ebay.com/itm/{100000000000 + day}"}
        items = [row("One Piece OP-03 Pillars of Strength Booster Box English Sealed", p, d) for d, p in enumerate((400, 410, 420, 430, 440), 1)]
        items += [row("One Piece OP03 Pillars of Strength Booster Pack English", 28 + d, d) for d in range(6, 26)]     # 20 packs
        items += [row("One Piece OP-03 Pillars of Strength Booster Box Japanese", 80, d) for d in range(1, 11)]        # 10 Japanese boxes
        items.append({"title": "One Piece OP-03 Pillars of Strength Booster Box", "price": 400, "last_sold": "2026-12-20", "card": {"graded": True}})
        raw = statistics.median(float(i["price"]) for i in items)
        e = ss.entry(items, t, ec.summarize)
        self.assertLess(raw, 100)                       # what the unfiltered search would have said
        self.assertEqual((e["count"], e["median"], e["sv"], e["kind"]), (5, 420.0, ss.CHECK, "box"))
        self.assertEqual(e["left_out"], {"graded": 1, "kind": 20, "language": 10})
        self.assertTrue(ss.checked(e))
        self.assertFalse(ss.checked({"count": 181, "median": 80.23, "v": 2}))    # an entry from before the check
        none = ss.entry(items[5:], t, ec.summarize)
        self.assertTrue(none["none"])
        self.assertIsNone(none["median"])


class CheckerTable(unittest.TestCase):
    """deal_check.json's sealed table: a sold price only from a lookup whose sales were read (deal_check_data.py)."""
    def test_only_checked_sales_reach_the_checker(self):
        import time
        import deal_check_data as dc
        cat = SealedLookup.CAT
        now = time.mktime((2027, 1, 1, 0, 0, 0, 0, 0, 0))
        old = {"t:900": {"count": 181, "median": 80.23, "p25": 28.99, "p75": 414.01, "newest": "2026-12-30", "v": 2}}
        new = {"t:900": {"count": 12, "median": 420.0, "p25": 400.0, "p75": 440.0, "newest": "2026-12-30", "v": 2, "sv": ss.CHECK}}
        self.assertEqual(dc.sealed_table(cat, old, now)["t:900"], ["t:900", "Pillars of Strength - Booster Box", 700.5, None, "box", "OP03: Pillars of Strength"])
        self.assertEqual(dc.sealed_table(cat, new, now)["t:900"][3], [630.0, 12, 600.0, 660.0])
        self.assertEqual(dc.sealed_table(cat, {}, now)["t:900"][3], None)
        few = {"t:900": dict(new["t:900"], count=2)}
        self.assertIsNone(dc.sealed_table(cat, few, now)["t:900"][3])        # the checker's own 3-sale floor still applies


class SealedLookup(unittest.TestCase):
    """ebay_comps.main() on a catalogue of one booster box: the lookup asks for every sale's title, keeps the boxes,
    and an entry saved before the check is looked up again."""
    CAT = {"meta": {"fx": 1.5}, "sets": [{"id": "g3", "code": "OP03", "name": "OP03: Pillars of Strength", "kind": "booster"}],
           "cards": [["900", "g3", "", "Pillars of Strength - Booster Box", "", "sealed", 467.0, 450.0, []]]}

    def run_main(self, saved):
        import contextlib, io, sys, tempfile
        from unittest import mock
        calls = []

        def call(path, key, **params):
            calls.append((path, params))
            if path == "usage":
                return {"ok": True, "plan": "paid", "remaining": 4000, "limit": 5000}
            def row(title, price, day):
                return {"title": title, "price": price, "last_sold": f"2026-12-{day:02d}", "url": f"https://www.ebay.com/itm/{200000000000 + day}"}
            return {"ok": True, "items": [row("One Piece OP-03 Pillars of Strength Booster Box English Sealed", 400 + d, d) for d in range(1, 6)]
                    + [row("One Piece OP03 Pillars of Strength Booster Pack", 30, d) for d in range(6, 20)]}
        with tempfile.TemporaryDirectory() as d:
            cwd = os.getcwd(); os.chdir(d)
            try:
                json.dump(self.CAT, open("market_catalog.json", "w"))
                os.makedirs(ec.SOLD_DIR)
                json.dump({"items": saved}, open(os.path.join(ec.SOLD_DIR, "g3.json"), "w"))
                out = io.StringIO()
                with mock.patch.object(ec, "call", call), mock.patch.object(ec, "supabase_watch", lambda: []), \
                        mock.patch.object(ec, "supabase_owned", lambda: []), mock.patch.object(ec, "remaining", lambda u: 4000), \
                        mock.patch.object(ec.time, "sleep", lambda s: None), mock.patch.object(sys, "argv", ["ebay_comps.py", "--max", "5"]), \
                        mock.patch.dict(os.environ, {"COMPSAPI_KEY": "k", "SOLD_CHECKS": "off"}), contextlib.redirect_stdout(out):
                    self.assertEqual(ec.main(), 0)
                files = [f for f in os.listdir(ec.SOLD_DIR) if f.endswith(".json")]
                items = {}
                for f in files:
                    items.update(json.load(open(os.path.join(ec.SOLD_DIR, f)))["items"])
                self.ledger = {}                                   # what this run recorded, in ITS folder
                for f in os.listdir("market_ledger") if os.path.isdir("market_ledger") else []:
                    self.ledger.update(json.load(open(os.path.join("market_ledger", f)))["cards"])
                return calls, items, out.getvalue()
            finally:
                os.chdir(cwd)

    def test_old_entry_is_looked_up_again_and_filtered(self):
        old = {"t:900": {"q": "one piece Pillars of Strength - Booster Box", "at": "2026-12-30T00:00+00:00", "auto": True, "count": 181,
                         "median": 80.23, "p25": 28.99, "p75": 414.01, "newest": "2026-12-12", "none": False, "v": 2, "sweep": True, "sales": []}}
        calls, items, log = self.run_main(old)
        sold = [c for c in calls if c[0] == "sold"]
        self.assertEqual(len(sold), 1, log)                       # two days old, but from before the check: due
        self.assertNotIn("exclude", sold[0][1])
        self.assertFalse([c for c in calls if c[0] == "comps"])
        e = items["t:900"]
        self.assertEqual((e["count"], e["median"], e["sv"]), (5, 403.0, ss.CHECK), log)
        self.assertEqual(e["left_out"], {"kind": 14})
        self.assertTrue(all("title" not in s for s in e["sales"]))
        # 2 Jan 2027: the sales ledger gets every sale that passed, each marked as read, and none that didn't
        card = self.ledger["t:900"]
        self.assertEqual(sorted(r[1] for r in card["s"].values()), [401.0, 402.0, 403.0, 404.0, 405.0])
        self.assertEqual(sorted(card[f"sv{ss.CHECK}"]), sorted(card["s"]))

    def test_a_checked_entry_waits_its_turn(self):
        ok = {"t:900": {"q": "one piece Pillars of Strength Booster Box", "at": "2026-12-31T00:00+00:00", "auto": True, "count": 5, "median": 403.0,
                        "newest": "2026-12-05", "none": False, "v": 2, "sv": ss.CHECK, "sweep": True, "sales": []}}
        q = ec.en_sweep(self.CAT, set())[0]["q"]
        ok["t:900"]["q"] = q
        ok["t:900"]["at"] = __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(timespec="minutes")
        calls, items, log = self.run_main(ok)
        self.assertFalse([c for c in calls if c[0] in ("sold", "comps")], log)
        self.assertEqual(items["t:900"]["median"], 403.0)


if __name__ == "__main__":
    unittest.main()
