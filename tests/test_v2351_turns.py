"""v2.35.1: what the PC's log showed in v2.35's first hour (2 Jan 2027): JB Hi-Fi's ~85 products never fitted in the shared
5-minute allowance, so its reading started again every check and singles lists and Pokémon got nothing. No network."""
import json
import os
import sys
import tempfile
import unittest
from collections import Counter
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import chain_shops as cs  # noqa: E402
import pokemon_watch as pw  # noqa: E402
import retailer_guard as rg  # noqa: E402
import tcg_bot as tb  # noqa: E402

N = 87


class JbTurns(unittest.TestCase):
    def setUp(self):
        tb.SEALED_OPTS.update(new=True, packs=False)
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        for p in (mock.patch.object(tb, "HERE", self.dir.name), mock.patch.object(tb.HTTP, "fetch", side_effect=self.fetch),
                  mock.patch.object(tb, "_fail"), mock.patch.object(cs, "JB_SEEDS", [])):
            p.start()
            self.addCleanup(p.stop)
        self.room, self.asked, self.price = 999, Counter(), {}
        self.save({"ts": 1000, "bf_ts": 1e12, "handles": {f"op-{i}": {"ok": True} for i in range(N)}})

    def save(self, st):
        cs.save_state(tb, {cs.JB_NAME: st})

    def fetch(self, url, *a, **k):
        if self.room <= 0:
            raise tb.HttpError(429, "allowance used")
        self.room -= 1
        if "products.json" in url:
            return b'{"products": []}'
        h = url.rsplit("/", 1)[-1][:-3]
        self.asked[h] += 1
        box = int(h.split("-")[1]) < 18
        return json.dumps({"title": f"One Piece Card Game {h} " + ("Booster Box" if box else "Starter Deck"), "handle": h,
                           "options": [], "variants": [{"id": 7, "title": "Default Title", "available": True,
                                                        "price": self.price.get(h, 99900)}]}).encode()

    def checks(self, n, room=15, start=100000):
        out = None
        for i in range(n):
            self.room = room
            out = cs.jb_boxes(tb, 260, tb.DEFAULT_SEALED_WATCH, now=start + i * 300)
        return out

    def test_it_finishes_inside_a_small_allowance(self):
        finds, listings = self.checks(14)
        self.assertEqual(len(self.asked), N)
        self.assertEqual(len(listings), N)
        self.assertLessEqual(sum(self.asked.values()), 14 * cs.PER_ROUND)

    def test_boxes_come_round_more_often(self):
        self.checks(60)
        box = [self.asked[f"op-{i}"] for i in range(18)]
        deck = [self.asked[f"op-{i}"] for i in range(18, N)]
        self.assertGreater(min(box), 2 * (sum(deck) / len(deck)))
        self.assertGreaterEqual(min(deck), 4)               # and nobody is forgotten: under 3 hours each

    def test_products_it_already_knew_are_never_news(self):
        known = {}
        tb.new_listings({"JB Hi-Fi": self.checks(1)[1]}, known, [])                # the first check remembers 12 of them
        for i in range(1, 12):
            self.room = 15
            finds, listings = cs.jb_boxes(tb, 260, tb.DEFAULT_SEALED_WATCH, now=100000 + i * 300)
            self.assertEqual(tb.new_listings({"JB Hi-Fi": listings}, known, finds), [])
            self.assertTrue(any(l.get("now") for l in listings))                   # but the app hears they were read just now

    def test_what_was_read_is_kept_when_the_rest_has_to_wait(self):
        self.price["op-3"] = 20000
        self.checks(12)
        before = cs.load_state(tb)[cs.JB_NAME]["prod"]
        self.room = 0
        finds, listings = cs.jb_boxes(tb, 260, tb.DEFAULT_SEALED_WATCH, now=100000 + 12 * 300)
        self.assertEqual([f["id"] for f in finds], ["box|JB Hi-Fi|op-3"])       # still there, so it can't "restock"
        self.assertEqual(len(listings), len(before))
        self.assertTrue(all(l["quiet"] for l in listings))

    def test_the_old_state_file_carries_over(self):
        l = {"id": "list|JB Hi-Fi|op-3", "name": "x", "group": "box"}
        self.save({"ts": 100000 - 60, "handles": {"op-3": {"ok": True}}, "cache": {"finds": [{"id": "box|JB Hi-Fi|op-3"}], "listings": [l]}})
        finds, listings = cs.jb_boxes(tb, 260, tb.DEFAULT_SEALED_WATCH, now=100000)
        self.assertEqual(([f["id"] for f in finds], [x["id"] for x in listings]), (["box|JB Hi-Fi|op-3"], ["list|JB Hi-Fi|op-3"]))


class PokemonRound(unittest.TestCase):
    CFG = {"pokemon": {"collections": [], "shops": [{"name": "A", "base": "https://a.au"}, {"name": "B", "base": "https://b.au"}]}}

    def test_only_shops_we_held_back_wait(self):
        def search(tb_, pc, shop, section):
            if shop["name"] == "B":
                tb.HTTP.no_room.add("b.au")
                return None
            return None if shop["name"] == "A" and section["slug"] == first else []     # A failed by itself once
        first = [s["slug"] for s in pw.settings(self.CFG)["sections"] if s["enabled"]][0]
        with mock.patch.object(pw, "_shopify", side_effect=search):
            r = pw.check(self.CFG, tb)
        self.assertEqual({a for a, _ in r.waiting}, {"B"})
        done = {f"{a}|{b}" for a, b in set(r.listings) - r.waiting}
        with mock.patch.object(pw, "_shopify", return_value=[]) as m:
            r2 = pw.check(self.CFG, tb, None, done)
        self.assertEqual({c.args[2]["name"] for c in m.call_args_list}, {"B"})
        self.assertEqual(len(r2.skipped), len(done))
        self.assertFalse(r2.waiting)

    def test_boxes_finish_before_pokemon_starts(self):
        order = []
        with mock.patch.object(tb, "check_sealed", side_effect=lambda *a: (__import__("time").sleep(0.05), order.append("boxes"), ([], {}))[2]), \
                mock.patch.object(pw, "check", side_effect=lambda *a: order.append("pokemon")):
            tb.run_checks_all({}, True, False, True)
        self.assertEqual(order, ["boxes", "pokemon"])


class Lists(unittest.TestCase):
    def test_a_waiting_list_goes_before_searches_that_can_wait(self):
        with tempfile.TemporaryDirectory() as d:
            g = rg.Guard(os.path.join(d, "s.json"))
            g.window_max = 10
            g.shares["low"] = tb.LISTS_FIRST
            self.assertEqual(sum(g.take(f"p{i}.au", shopify=True, kind="low") is None for i in range(10)), 7)
            self.assertEqual(sum(g.take(f"l{i}.au", shopify=True, kind="lists") is None for i in range(5)), 2)
            self.assertEqual(rg.SHARES["low"], 0.85)

    def test_held_back_is_remembered_and_cleared(self):
        keep = tb.HTTP.guard
        self.addCleanup(lambda: setattr(tb.HTTP, "guard", keep))
        with tempfile.TemporaryDirectory() as d, mock.patch.object(tb, "DROPS_PATH", os.path.join(d, "p.json")):
            tb.HTTP.guard = rg.Guard(os.path.join(d, "s.json"))
            cfg = {"singles": {"shops": {"Elemental Arcade": "https://elementalarcade.com.au"}}, "alerts": {}}
            st = {}

            def held(url):
                tb.HTTP.m["guard_platform_budget"] += 1
                return None, False
            with mock.patch.object(tb, "read_catalog", side_effect=held):
                tb.run_price_drops(cfg, st, now=2e9)
            self.assertTrue(st["drops_waiting"])
            with mock.patch.object(tb, "read_catalog", return_value=([{"handle": "a", "title": "Nami OP01-016", "variants": [
                    {"id": 1, "title": "Near Mint", "price": "2.00", "available": True}]}], True)):
                tb.run_price_drops(cfg, st, now=2e9 + 300)
            self.assertFalse(st["drops_waiting"])


if __name__ == "__main__":
    unittest.main()
