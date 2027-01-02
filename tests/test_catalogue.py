"""Shop lists: conditions, complete / partial / empty reads, exact printings, and sending them on (v2.35).
No network. The titles are ones the shops really use; the empty list is what Good Games' old address answered on 10 Nov 2026.

Run:  python -m unittest tests.test_catalogue
"""
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
import urllib.error
from unittest import mock

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import catalogue as ca  # noqa: E402
import retailer_guard as rg  # noqa: E402
import shop_identity as si  # noqa: E402
import shop_prices as sp  # noqa: E402
import shop_upload as su  # noqa: E402
import tcg_bot as tb  # noqa: E402

T, H, DAY = 1_798_000_000, 3600, 86400
EA = "https://elementalarcade.com.au"
SHOP = "Elemental Arcade"


def product(handle, title, *variants):
    """variants: (condition label, price, in stock)"""
    return {"handle": handle, "title": title, "variants": [{"id": 100 + i, "title": c, "price": f"{p:.2f}", "available": a}
                                                         for i, (c, p, a) in enumerate(variants)]}


def many(n, price=2.0):
    return [product(f"card-{i}", f"Card - OP01-{i:03d} [Romance Dawn]", ("Near Mint", price, True)) for i in range(1, n + 1)]


class Conditions(unittest.TestCase):
    def test_short_forms(self):
        for t in ("Near Mint", "NM", "nm", "NM Foil", "NM/M", "NM-Mint", "M/NM", "Near-Mint Foil", "NearMint", "Mint", "NM - Foil"):
            self.assertEqual(ca.condition(t), "NM", t)
        for t, want in (("LP", "LP"), ("Lightly Played Foil", "LP"), ("Light Play", "LP"), ("MP", "MP"), ("HP", "HP"),
                        ("Heavily Played", "HP"), ("DMG", "Damaged"), ("Damaged Foil", "Damaged"), ("DM", "Damaged")):
            self.assertEqual(ca.condition(t), want, t)
        for t in ("Default Title", "Foil", "", None, "English", "SP", "Gold / Foil", "Nami"):
            self.assertEqual(ca.condition(t), "", t)

    def test_the_worse_one_wins(self):
        self.assertEqual(ca.condition("NM-LP"), "LP")

    def test_nm_was_missed(self):
        """The audit's defect: with "NM" not recognised, the damaged copy was the price."""
        v = [{"id": 1, "title": "NM", "price": "20.00", "available": True}, {"id": 2, "title": "DMG", "price": "4.00", "available": True}]
        self.assertEqual(tb.nm_copy(v, cents=False), (20.0, 1, "NM"))
        self.assertEqual(tb.catalog_entry(product("a", "A - OP01-001", ("DMG", 4, True), ("NM", 20, True)))["price"], 20)

    def test_a_played_copy_says_so(self):
        e = tb.catalog_entry(product("a", "A - OP01-001", ("LP", 4, True)))
        self.assertEqual((e["price"], e["cond"]), (4, "LP"))

    def test_language_and_slabs(self):
        self.assertEqual([ca.language(t) for t in ("Nami - OP01-016", "Nami (JP) OP01-016", "ナミ OP01-016", "Nami Japanese",
                                                   "Nami Chinese OP01-016")], ["en", "ja", "ja", "ja", "other"])
        self.assertTrue(ca.graded("Nami OP01-016 PSA 10") and ca.graded("Nami CGC 9.5") and ca.graded("Nami slab"))
        self.assertFalse(ca.graded("Portgas.D.Ace OP02-013") or ca.graded("Nami OP01-016 [Romance Dawn]"))


class Reads(unittest.TestCase):
    def setUp(self):
        self.s = {"v": 1, "shops": {}, "items": {}}

    def read(self, products, t, complete=True, base=EA):
        return tb.record_catalog(self.s, SHOP, base, products, complete, t)

    def shop(self):
        return self.s["shops"][SHOP]

    def stock(self):
        return sum(1 for i in self.s["items"].values() if i["p"][-1][2] and "gone" not in i)

    def test_complete(self):
        self.read(many(100), T)
        self.assertEqual((self.shop()["scans"], self.shop()["full_n"], self.shop()["last"]["s"]), ([T], 100, "complete"))

    def test_partial_never_makes_old_prices_look_fresh(self):
        self.read(many(100), T)
        self.read(many(30, 1.5), T + 5 * DAY, complete=False)
        self.assertEqual(self.shop()["scans"], [T])
        self.assertEqual(self.shop()["last"]["s"], "partial")
        self.assertEqual(self.stock(), 100)                                            # nothing taken as sold
        self.assertEqual(self.s["items"][SHOP + "|card-1"]["p"][-1][1], 1.5)            # ...but what was seen is noted
        self.assertEqual(sp.from_bot_record(self.s)[SHOP]["read"], T)
        self.assertEqual(su.rows_for(self.s, now=T + 5 * DAY), [])                      # too old to send

    def test_good_games_10_november(self):
        """An empty list marked all 1,256 singles "gone" and stamped the shop as freshly read, eleven times."""
        self.read(many(200), T)
        for i in range(1, 12):
            self.assertEqual(self.read([], T + i * H), 0)
        self.assertEqual((self.stock(), self.shop()["scans"]), (200, [T]))
        self.assertEqual(self.shop()["last"]["s"], "empty")

    def test_a_list_that_collapses_has_to_say_so_for_a_day(self):
        self.read(many(200), T)
        self.read(many(20), T + H)
        self.read(many(20), T + 2 * H)
        self.assertEqual((self.shop()["last"]["s"], self.stock()), ("suspect", 200))
        self.read(many(20), T + 26 * H)
        self.assertEqual((self.shop()["last"]["s"], self.stock()), ("complete", 20))    # a real clear-out is believed in the end

    def test_one_card_selling_out_is_ordinary(self):
        self.read(many(100), T)
        self.read(many(99), T + H)
        self.assertEqual((self.shop()["last"]["s"], self.stock()), ("complete", 99))

    def test_a_shop_that_moves_starts_again(self):
        self.read(many(200), T)
        self.read(many(60), T + H, base="https://new.example")
        self.assertEqual(self.shop()["last"]["s"], "complete")

    def test_how_soon_again(self):
        self.assertEqual([ca.next_gap(x) / H for x in ({}, {"moved": 0.001}, {"moved": 0.05}, {"moved": 0.3})], [6, 12, 6, 3])


class Pages(unittest.TestCase):
    URL = EA + "/collections/one-piece-singles/products.json?limit=250"

    def setUp(self):
        self.now, self.most, self.fail = 0, 0, set()
        self.items = many(600)

        def fetch(url, tries=2):
            self.now += 1
            self.most = max(self.most, self.now)
            page = int(url.split("page=")[1]) if "page=" in url else 1
            self.now -= 1
            return None if page in self.fail else {"products": self.items[(page - 1) * 250: page * 250]}
        for p in (mock.patch.object(tb, "fetch_json", fetch), mock.patch("builtins.print")):
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(tb.HTTP.market.clear)

    def test_one_page_at_a_time(self):
        tb.PAGE_HINTS[self.URL] = 3
        products, complete = tb.read_catalog(self.URL)
        self.assertEqual((len(products), complete, self.most), (600, True, 1))

    def test_us_dollar_prices_are_never_read_as_australian(self):
        for cookie, ok in (("cart_currency=USD; path=/", False), ("localization=US", False), ("cart_currency=AUD; localization=AU", True), ("", True)):
            tb.HTTP.market["elementalarcade.com.au"] = ca.market({"set-cookie": cookie})
            self.assertEqual(tb.read_catalog(self.URL)[1], ok, cookie)

    def test_unchanged_pages_cost_nothing(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        http = tb._Http()
        http.robots_on, http._ctx, http.sp_on, http.pages = False, object(), False, ca.PageCache(d)
        http.gzip_urls.add(self.URL.split("?")[0])
        seen = []

        def urlopen(req, timeout=None, context=None):
            seen.append(req.get_header("If-none-match"))
            if seen[-1] == '"v1"':
                raise urllib.error.HTTPError(req.full_url, 304, "Not Modified", {}, io.BytesIO())
            r = mock.MagicMock()
            r.__enter__.return_value = r
            r.status, r.getheaders.return_value, r.read.return_value = 200, [("ETag", '"v1"')], b'{"products":[]}'
            return r
        with mock.patch.object(tb.urllib.request, "urlopen", urlopen), mock.patch.object(tb, "netguard", None), mock.patch.object(tb, "HOST_GAP", 0):
            first = http.fetch(self.URL, memo=False)
            http2 = tb._Http()                                                         # after a restart
            http2.robots_on, http2._ctx, http2.sp_on, http2.pages = False, object(), False, ca.PageCache(d)
            http2.gzip_urls.add(self.URL.split("?")[0])
            self.assertEqual(http2.fetch(self.URL, memo=False), first)
        self.assertEqual(seen, [None, '"v1"'])


class CarryOn(unittest.TestCase):
    def test_a_half_read_list_carries_on_where_it_stopped(self):
        """The bot's own allowance ran out after page 2: the next check asks for pages 3 to 5 only, and nothing is
        called complete until all five are in."""
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        now = [1_798_000_000.0]
        g = rg.Guard(os.path.join(d, "s.json"), clock=lambda: now[0], rng=lambda: 0.0)
        http = tb._Http()
        http.robots_on, http._ctx, http.sp_on, http.guard, http.pages = False, object(), False, g, ca.PageCache(os.path.join(d, "c"))
        asked, all_ = [], many(1100)

        def urlopen(req, timeout=None, context=None):
            page = int(req.full_url.split("page=")[1]) if "page=" in req.full_url else 1
            asked.append(page)
            os.utime(d)
            r = mock.MagicMock()
            r.__enter__.return_value = r
            r.status, r.getheaders.return_value = 200, []
            r.read.return_value = json.dumps({"products": all_[(page - 1) * 250: page * 250]}).encode()
            return r
        cfg, st = {"singles": {"shops": {SHOP: EA}}, "alerts": {}, "shop_upload": False}, {}
        with mock.patch.object(tb, "HTTP", http), mock.patch.object(tb, "DROPS_PATH", os.path.join(d, "p.json")), \
                mock.patch.object(tb.urllib.request, "urlopen", urlopen), mock.patch.object(tb, "netguard", None), \
                mock.patch.object(tb, "HOST_GAP", 0), mock.patch.object(tb, "exact_printings", lambda p: None), mock.patch("builtins.print"), \
                mock.patch.object(ca.os.path, "getmtime", lambda p: now[0]):
            g.window_max = 3                                                           # two of them for lists
            tb.run_price_drops(cfg, st, now=now[0])
            sh = json.load(open(os.path.join(d, "p.json")))["shops"][SHOP]
            self.assertEqual((asked, sh["last"]["s"], sh["scans"]), ([1, 2], "partial", []))
            g.window_max = 90
            now[0] += 301
            http.memo.clear()
            tb.run_price_drops(cfg, st, now=now[0])
            sh = json.load(open(os.path.join(d, "p.json")))["shops"][SHOP]
        self.assertEqual((asked, sh["last"]["s"], sh["full_n"]), ([1, 2, 3, 4, 5], "complete", 1100))


class Moves(unittest.TestCase):
    def test_old_good_games_addresses_are_followed(self):
        cfg = tb.follow_moves({"singles": {"shops": {"Good Games": "https://tcg.goodgames.com.au", "Mayhem": "https://www.mayhemcollectables.com.au"},
                                           "cards": [{"handles": {"Good Games": ["old"], "Mayhem": ["x"]}}]},
                               "sealed": {"shopify_collections": [{"url": "https://shop.goodgames.com.au/collections/a/products.json?limit=250"}]}})
        self.assertEqual(cfg["singles"]["shops"]["Good Games"], "https://www.goodgames.com.au")
        self.assertEqual(cfg["singles"]["cards"][0]["handles"], {"Mayhem": ["x"]})
        self.assertEqual(cfg["sealed"]["shopify_collections"][0]["url"], "https://www.goodgames.com.au/collections/a/products.json?limit=250")

    def test_no_setting_still_points_at_them(self):
        text = open(os.path.join(ROOT, "config.json"), encoding="utf-8").read()
        self.assertNotIn("tcg.goodgames", text)
        self.assertNotIn("shop.goodgames", text)

    def test_mayhem_waits_for_a_yes(self):
        cfg = {"singles": {"shops": {"Mayhem": "https://www.mayhemcollectables.com.au", "Good Games": "https://www.goodgames.com.au"}}}
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        g = rg.Guard(os.path.join(d, "s.json"))
        with mock.patch.object(tb.HTTP, "guard", g):
            self.assertEqual([s["name"] for s in tb.drops_settings(cfg)["shops"]], ["Good Games"])
            g.permission("www.mayhemcollectables.com.au", "granted")
            self.assertEqual(sorted(s["name"] for s in tb.drops_settings(cfg)["shops"]), ["Good Games", "Mayhem"])


# ---------------------------------------------------------------- which printing
CAT = {"sets": [{"id": 1, "name": "OP08: Two Legends"}, {"id": 2, "name": "PRB02: Premium Booster -The Best- Vol. 2"},
                {"id": 3, "name": "EB05: Extra Booster One Piece Heroines Edition Vol. 2"}, {"id": 4, "name": "One Piece Promotion Cards"},
                {"id": 5, "name": "ST-25: Starter Deck 25 BLUE Buggy"}, {"id": 6, "name": "OP01: Romance Dawn"}],
       "cards": [["11", "1", "OP08-023", "Carrot (023)", "SR", "card", 1], ["12", "1", "OP08-023", "Carrot (023) (Parallel)", "SR", "card", 9],
                 ["13", "1", "OP08-023", "Carrot (023) (Manga)", "SR", "card", 90],
                 ["21", "2", "OP08-023", "Carrot (Reprint)", "SR", "card", 2], ["22", "2", "OP08-023", "Carrot (SP)", "SR", "card", 80],
                 ["31", "3", "EB05-028", "Boa Hancock (028)", "SR", "card", 3], ["32", "3", "EB05-028", "Boa Hancock (028) (SP)", "SR", "card", 70],
                 ["41", "4", "OP08-023", "Carrot (Tournament Pack Vol. 9) [Winner]", "P", "card", 15],
                 ["42", "4", "OP08-023", "Carrot (Tournament Pack Vol. 9) [Participant]", "P", "card", 4],
                 ["43", "4", "OP08-023", "Carrot (English Version 1st Anniversary Set)", "P", "card", 6],
                 ["51", "5", "ST25-001", "Buggy", "L", "card", 1],
                 ["61", "6", "OP01-068", "Gecko Moria (Normal)", "C", "card", 1], ["62", "6", "OP01-068", "Gecko Moria (Foil)", "C", "card", 2],
                 ["71", "1", "", "DON!! Card (Gold)", "DON!!", "card", 40]]}


class Printings(unittest.TestCase):
    def setUp(self):
        self.ids = si.Shops(CAT)

    def test_each_printing_is_its_own(self):
        for title, want in (("Carrot - OP08-023 [Two Legends]", "t:11"), ("Carrot (Parallel) - OP08-023 [Two Legends]", "t:12"),
                            ("Carrot (Manga) - OP08-023 [Two Legends]", "t:13"),
                            ("Carrot (Reprint) - OP08-023 [Premium Booster -The Best- Vol. 2]", "t:21"),
                            ("Carrot (SP) [Premium Booster -The Best- Vol. 2] (OP08-023)", "t:22"),
                            ("Carrot (Tournament Pack Vol. 9) [Winner] - OP08-023 [One Piece Promotion Cards]", "t:41"),
                            ("Carrot (Tournament Pack Vol. 9) [Participant] - OP08-023 [One Piece Promotion Cards]", "t:42"),
                            ("Carrot (English Version 1st Anniversary Set) - OP08-023 [One Piece Promotion Cards]", "t:43"),
                            ("Buggy - ST25-001 [Starter Deck: Blue Buggy]", "t:51"),
                            # Good Games' new site writes the set in round brackets and the finish at the end
                            ("Boa Hancock EB05-028 (Extra Booster: One Piece Heroines Edition Vol. 2) - Foil", "t:31"),
                            ("Boa Hancock EB05-028 (SP) (Extra Booster: One Piece Heroines Edition Vol. 2) - Foil", "t:32")):
            self.assertEqual(self.ids.resolve(title), (want, None), title)

    def test_never_guessed(self):
        for title, why in (("Gecko Moria - OP01-068 [Romance Dawn]", "no_such_name"),             # foil or not: the shop doesn't say
                           ("Carrot (Alternate Art) - OP08-023 [Premium Booster -The Best- Vol. 2]", "no_such_name"),
                           ("Carrot - OP08-023", "no_set"), ("Carrot - OP08-023 [Some New Set]", "unknown_set"),
                           ("DON!! Card (Gold) [Two Legends]", "no_number"), ("DON!! Card (Alternate Art) (Gold) [Two Legends]", "no_number"),
                           ("Carrot - OP08-023 and OP08-024 [Two Legends]", "several_numbers"),
                           ("Carrot - OP08-023 [Two Legends] PSA 10", "graded"), ("Carrot (Japanese) - OP08-023 [Two Legends]", "language"),
                           ("Two Legends Booster Box", "no_number"), ("", "no_number")):
            self.assertEqual(self.ids.resolve(title), (None, why), title)

    def test_printing_safety_has_the_last_word(self):
        safety = mock.Mock(en={"OP08-023": [("t:11", frozenset()), ("t:99", frozenset({"aa"}))]})
        safety.resolve.return_value = mock.Mock(key="t:99", how="words", candidates=("t:99",))
        ids = si.Shops(CAT, safety)
        self.assertEqual(ids.resolve("Carrot (Parallel) - OP08-023 [Two Legends]"), ("t:12", None))       # not one it knows: nothing to compare
        safety.en["OP08-023"].append(("t:12", frozenset({"manga"})))
        self.assertEqual(ids.resolve("Carrot (Parallel) - OP08-023 [Two Legends]"), (None, "conflict"))

    def test_the_real_record_against_the_real_catalogue(self):
        """Every saved listing of both shops (Oct-Nov 2026): at least 95 in 100 are one exact printing, and no two
        listings of a shop ever land on the same one."""
        ids = si.load(ROOT)
        rec = json.load(open(os.path.join(ROOT, "singles_prices.json"), encoding="utf-8"))["items"]
        for shop in ("Elemental Arcade", "Good Games"):
            keys = [ids.resolve(v["n"])[0] for k, v in rec.items() if k.startswith(shop + "|")]
            if not keys:
                continue
            good = [k for k in keys if k]
            self.assertGreaterEqual(len(good) / len(keys), 0.95, shop)
            self.assertEqual(len(good), len(set(good)), shop)


class Files(unittest.TestCase):
    def reads(self):
        return {SHOP: {"base": EA, "read": T, "items": [
            ["carrot", "Carrot - OP08-023 [Two Legends]", 1.0, 1], ["carrot-p", "Carrot (Parallel) - OP08-023 [Two Legends]", 14.0, 2],
            ["carrot-lp", "Carrot (Manga) - OP08-023 [Two Legends]", 60.0, 3, "LP"], ["carrot-jp", "Carrot (Japanese) - OP08-023 [Two Legends]", 0.2, 4],
            ["carrot-psa", "Carrot - OP08-023 [Two Legends] PSA 10", 0.1, 5], ["moria", "Gecko Moria - OP01-068 [Romance Dawn]", 1.0, 6],
            ["boa", "Boa Hancock EB05-028 (Extra Booster: One Piece Heroines Edition Vol. 2) - Foil", 3.0, 7]]}}

    def test_printings_are_never_mixed(self):
        out = sp.build(self.reads(), now=T, identity=si.Shops(CAT))
        self.assertEqual(out["printings"], {"t:11": [[0, 1.0, "carrot", 1]], "t:12": [[0, 14.0, "carrot-p", 2]], "t:31": [[0, 3.0, "boa", 7]]})
        self.assertEqual(out["shops"][0]["held"], {"condition LP": 1, "language": 1, "graded": 1, "no_such_name": 1})
        self.assertEqual(out["kind"], "asking, in stock")

    def test_the_deck_list_still_has_the_cheapest_english_copy(self):
        out = sp.build(self.reads(), now=T, identity=si.Shops(CAT))
        self.assertEqual(out["cards"]["OP08-023"], [[0, 1.0, "carrot", 1, ""]])                    # not the Japanese or graded one
        self.assertEqual(out["cards"]["EB05-028"][0][4], "")                                       # the set's "Edition Vol. 2" is not a version

    def test_the_app_still_reads_it(self):
        old, new = sp.build(self.reads(), now=T), sp.build(self.reads(), now=T, identity=si.Shops(CAT))
        self.assertEqual(set(old), {"updated", "shops", "cards"})
        self.assertLessEqual(set(old), set(new))
        for s in new["shops"]:
            self.assertLessEqual({"name", "base", "read", "n"}, set(s))


class Sending(unittest.TestCase):
    def setUp(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        self.g = rg.Guard(os.path.join(d, "s.json"))
        self.store, self.status, self.sent = {"v": 1, "shops": {}, "items": {}}, {}, []
        tb.record_catalog(self.store, SHOP, EA, many(60), True, T)
        self.cfg = {"app_feed_token": "t", "app_anon_key": "k"}
        self.down = False
        p = mock.patch("builtins.print")
        p.start()
        self.addCleanup(p.stop)

    def send(self, now=T + 60, **cfg):
        def opener(req, timeout=0):
            if self.down:
                raise urllib.error.URLError("down")
            self.sent.append(json.loads(req.data))
            return io.BytesIO(b"60")
        return su.send_due({**self.cfg, **cfg}, self.store, self.status, self.g, now, opener)

    def test_nothing_goes_without_a_yes(self):
        self.assertTrue(self.send())
        self.assertEqual(self.sent, [])
        self.g.permission("elementalarcade.com.au", "granted")
        self.assertTrue(self.send())
        self.assertEqual((len(self.sent), len(self.sent[0]["p_items"])), (1, 60))

    def test_sent_once_then_again_only_after_a_new_read(self):
        self.g.permission("elementalarcade.com.au", "granted")
        self.send()
        self.send()
        self.assertEqual(len(self.sent), 1)
        tb.record_catalog(self.store, SHOP, EA, many(20), False, T + H)                            # half a list is never sent
        self.send(T + H)
        self.assertEqual(len(self.sent), 1)
        tb.record_catalog(self.store, SHOP, EA, many(61), True, T + 2 * H)
        self.send(T + 2 * H)
        self.assertEqual([x["p_read_at"] for x in self.sent], [T, T + 2 * H])

    def test_a_failed_send_is_tried_again(self):
        self.g.permission("elementalarcade.com.au", "granted")
        self.down = True
        self.assertFalse(self.send())
        self.down = False
        self.assertTrue(self.send())
        self.assertEqual(len(self.sent), 1)

    def test_not_set_up_is_not_a_failure(self):
        self.cfg = {}
        self.g.permission("elementalarcade.com.au", "granted")
        self.assertTrue(self.send())

    def test_the_bot_calls_it_and_keeps_trying(self):
        """The audit's defect: shop_upload.py existed and nothing ever ran it."""
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        calls = []
        cfg = {"singles": {"shops": {SHOP: EA}}, "alerts": {}}
        with mock.patch.object(tb, "DROPS_PATH", os.path.join(d, "s.json")), mock.patch.object(tb.HTTP, "guard", None), \
                mock.patch.object(tb, "read_catalog", lambda url: (many(60), True)), \
                mock.patch.object(tb.shop_upload, "send_due", lambda *a: calls.append(a) or len(calls) > 1):
            st = {}
            tb.run_price_drops(cfg, st, now=T)
            self.assertTrue(st["shop_upload_due"])
            tb.run_price_drops(cfg, st, now=T + 300)                                               # nothing to read, but still to send
            tb.run_price_drops(cfg, st, now=T + 600)
        self.assertEqual((len(calls), st["shop_upload_due"]), (2, False))


if __name__ == "__main__":
    unittest.main()
