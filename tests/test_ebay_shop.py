"""Tests for ebay_shop.py (Market > Shop > eBay rows). No network: eBay and the database are faked.

Run:  python -m unittest tests.test_ebay_shop
"""
import datetime
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_shop as es  # noqa: E402

NOW = datetime.datetime(2026, 12, 8, 3, 0, tzinfo=datetime.timezone.utc).timestamp()
CAT = {"sets": [{"id": "a", "code": "OP17", "name": "OP17: The World's Strongest Warriors", "date": "2026-08-28", "kind": "booster"},
                {"id": "b", "code": "OP18", "name": "OP18: The Dominance of God", "date": "2026-11-20", "kind": "booster"},
                {"id": "c", "code": "OP19", "name": "OP19: Come In, World", "date": "2027-03-05", "kind": "booster"},
                {"id": "d", "code": "PRB02", "name": "Premium Booster 2", "date": "2026-12-01", "kind": "premium"}]}


def iso(minutes):
    return datetime.datetime.fromtimestamp(NOW + minutes * 60, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def item(iid, title, price=30.0, auction=False, ends=60, bids=0, country="US", post=5.0, fb=("99.8", 900), cur="AUD", seller=None):
    it = {"itemId": iid, "title": title, "itemWebUrl": f"https://www.ebay.com.au/itm/{iid}?hash=x",
          "image": {"imageUrl": f"https://i.ebayimg.com/images/g/{iid}/s-l225.jpg"},
          "itemLocation": {"country": country}, "seller": {"feedbackPercentage": fb[0], "feedbackScore": fb[1], "username": seller or f"s{iid}"},
          "shippingOptions": [{"shippingCost": {"value": str(post), "currency": "AUD"}}],
          "buyingOptions": ["AUCTION"] if auction else ["FIXED_PRICE", "BEST_OFFER"]}
    if auction:
        it.update(currentBidPrice={"value": str(price), "currency": cur}, bidCount=bids, itemEndDate=iso(ends))
    else:
        it["price"] = {"value": str(price), "currency": cur}
    return it


def row(rid):
    return next(r for r in es.rows(CAT, "2026-12-08") if r["id"] == rid)


class Rows(unittest.TestCase):
    def test_rows_and_newest_released_set(self):
        rs = es.rows(CAT, "2026-12-08")
        self.assertEqual([r["id"] for r in rs], ["ending_graded", "ending_sealed", "bin_graded", "bin_sealed", "latest_set"])
        self.assertEqual(rs[-1]["code"], "OP18")                     # OP19 isn't out yet; PRB isn't a booster
        self.assertEqual(rs[-1]["title"], "New from OP-18 · The Dominance of God")
        self.assertEqual([r["sort_order"] for r in rs], [0, 1, 2, 3, 4])

    def test_no_catalog_no_set_row(self):
        self.assertEqual(len(es.rows({}, "2026-12-08")), 4)


class Fits(unittest.TestCase):
    def test_graded(self):
        g = row("ending_graded")
        self.assertTrue(es.fits(g, "PSA 10 2024 One Piece Ccg Jpn Kaido Prb01 Alternate Art 044"))
        self.assertTrue(es.fits(g, "One Piece Card Game Luffy OP05-119 BGS 9.5"))
        self.assertFalse(es.fits(g, "One Piece Card Game Luffy OP05-119 Alt Art NM"))       # raw
        self.assertFalse(es.fits(g, "Pokemon PSA 10 Charizard One Piece lot"))              # other game
        self.assertFalse(es.fits(g, "PSA 10 One Piece Luffy PROXY card"))
        self.assertFalse(es.fits(g, "One Piece Portgas D Ace 10 card OP02-013 near mint"))  # 'Ace 10' isn't a grade

    def test_sealed(self):
        s = row("bin_sealed")
        self.assertTrue(es.fits(s, "New One Piece TCG The Dominance Of God Op-18 Double Pack Set 13"))
        self.assertTrue(es.fits(s, "One Piece Mini Tin Vol 3 Op-17 Luffy Brand New Sealed"))
        self.assertTrue(es.fits(s, "One Piece Card Game OP-09 Booster Box Japanese Sealed"))
        self.assertFalse(es.fits(s, "One Piece OP05-119 Luffy SEC Pack Fresh"))              # a single
        self.assertFalse(es.fits(s, "One Piece Booster Box EMPTY no packs"))
        self.assertFalse(es.fits(s, "PSA 10 One Piece Booster Box Sealed"))                 # graded goes in the graded rows
        self.assertFalse(es.fits(s, "One Piece Luffy Figure Sealed Box"))                    # not cards
        # from the first live run (8 Dec 2026)
        self.assertFalse(es.fits(s, "Bandai One Piece Card Game Metal Tin Set Lot of 3 - NO CARDS - TINS ONLY"))
        self.assertFalse(es.fits(s, "One Piece TCG 47 card Lot And 4 Foils deck building Year 2023/26"))
        self.assertFalse(es.fits(s, "One Piece Zoro Promo Card Novel Zoro JUMP Books Japanese First Edition SEALED"))
        self.assertFalse(es.fits(s, "One Piece Card Game OP-18 OP-16 Booster Packs Set of 12 Japan Used Japanese"))
        self.assertTrue(es.fits(s, "Bandai One Piece Card Game OP-17 World's Strongest Warriors Booster Box EN"))
        self.assertTrue(es.fits(s, "One Piece Card Game Illustration Box Vol. 7 IB-07 Factory Sealed New!"))
        self.assertTrue(es.fits(s, "6 Pack One Piece Card Game OP-18 The Dominance of God Japanese Booster Pack"))

    def test_set(self):
        r = row("latest_set")
        self.assertTrue(es.fits(r, "One Piece OP18-001 Edward Newgate Leader Parallel"))
        self.assertTrue(es.fits(r, "One Piece TCG OP-18 Booster Box"))
        self.assertFalse(es.fits(r, "One Piece OP17-001 Edward Newgate"))


class Listing(unittest.TestCase):
    def test_auction_fields(self):
        x = es.listing(row("ending_graded"), item("1", "2026 One Piece PSA 10 Monkey D Luffy US Voyage 055", 277.19, True, 25, 45), NOW)
        self.assertEqual(x["p"], 277.19)
        self.assertEqual(x["bids"], 45)
        self.assertEqual(x["kind"], "auction")
        self.assertEqual(x["grade"], "PSA 10")
        self.assertEqual(x["loc"], "US")
        self.assertEqual(x["url"], "https://www.ebay.com.au/itm/1")        # no tracking junk: the app adds the affiliate link
        self.assertTrue(x["img"].endswith("/s-l500.jpg"))
        self.assertTrue(x["end"].startswith("2026-12-08T03:25"))

    def test_auction_ending_too_soon_is_skipped(self):
        self.assertIsNone(es.listing(row("ending_graded"), item("1", "One Piece PSA 10 Luffy", 50, True, 6), NOW))

    def test_wrong_kind_currency_feedback(self):
        self.assertIsNone(es.listing(row("ending_graded"), item("1", "One Piece PSA 10 Luffy", 50), NOW))          # BIN in an auction row
        self.assertIsNone(es.listing(row("bin_graded"), item("1", "One Piece PSA 10 Luffy", 50, True), NOW))       # auction in a BIN row
        self.assertIsNone(es.listing(row("bin_graded"), item("1", "One Piece PSA 10 Luffy", 50, cur="USD"), NOW))
        self.assertIsNone(es.listing(row("bin_graded"), item("1", "One Piece PSA 10 Luffy", 50, fb=("91.0", 900)), NOW))
        self.assertIsNone(es.listing(row("bin_graded"), item("1", "One Piece PSA 10 Luffy", 50, fb=("100", 3)), NOW))
        self.assertIsNone(es.listing(row("bin_graded"), item("1", "One Piece PSA 10 Luffy", 2), NOW))              # under A$5

    def test_bin_fields(self):
        x = es.listing(row("bin_graded"), item("9", "PSA 10 One Piece World Prb01 Holofoil OP06-038", 53.7, country="AU", post=0), NOW)
        self.assertEqual((x["p"], x["post"], x["loc"], x["kind"], x.get("offers")), (53.7, 0.0, "AU", "bin", True))
        self.assertNotIn("end", x)

    def test_auction_with_buy_it_now_shows_as_buy_now(self):
        it = item("7", "One Piece Card Game Illustration Box Shanks IB-10 Sealed", 43.1, auction=True, ends=3000)
        it["buyingOptions"] = ["AUCTION", "FIXED_PRICE"]
        it["price"] = {"value": "43.10", "currency": "AUD"}
        x = es.listing(row("bin_sealed"), it, NOW)
        self.assertEqual((x["kind"], x["p"]), ("bin", 43.1))
        self.assertNotIn("end", x)
        self.assertEqual(es.listing(row("ending_sealed"), it, NOW)["kind"], "auction")

    def test_one_seller_cant_fill_a_row(self):
        items = [item(str(i), f"ONE PIECE Nami OP0{i % 9 + 1}-0{i:02d} CGC 10", 20 + i, True, 30 + i, seller="bigshop") for i in range(10)]
        items += [item("x1", "One Piece Zoro OP01-025 PSA 10", 90, True, 50), item("x2", "One Piece Sanji OP01-013 PSA 9", 40, True, 55)]
        out = es.pick(row("ending_graded"), items, NOW)
        self.assertEqual(len(out), es.PER_SELLER + 2)
        self.assertNotIn("_seller", out[0])

    def test_pick_dedupes_and_caps(self):
        items = [item(str(i), "One Piece PSA 10 Luffy OP05-119", 100) for i in range(3)]       # same title + price
        items += [item(str(10 + i), f"One Piece PSA 9 Zoro OP01-{i:03d}", 20 + i) for i in range(40)]
        out = es.pick(row("bin_graded"), items, NOW)
        self.assertEqual(len(out), es.KEEP)
        self.assertEqual(sum(1 for x in out if "Luffy" in x["t"]), 1)


VCAT = dict(CAT, meta={"fx": 1.5}, cards=[
    [1, "op05", "OP05-119", "Monkey.D.Luffy", "SEC", "card", 100.0],
    [2, "op05", "OP05-119", "Monkey.D.Luffy (Alternate Art)", "SEC", "card", 400.0],
    [3, "op18", "OP18-119", "Saint Shamrock", "SEC", "card", 20.0]])


def ask(iid, title, price, post=0.0, country="US"):
    return item(iid, title, price, country=country, post=post)


class Value(unittest.TestCase):
    def setUp(self):
        self.asked = []

    def lookup(self, listings):
        def f(q):
            self.asked.append(q)
            return listings
        return f

    def judge(self, rid, x, listings=(), cache=None, budget=12):
        cache = {} if cache is None else cache
        r = row(rid)
        es.value_rows([(r, [x])], VCAT, cache, self.lookup(list(listings)), NOW, budget, log=lambda *_: None)
        return x.get("v"), cache

    def test_grade_reading(self):
        self.assertEqual(es.grade_of("One Piece Luffy OP05-119 Beckett 9.5"), "BGS 9.5")
        self.assertEqual(es.grade_of("PSA 10 GEM MINT One Piece"), "PSA 10")
        self.assertEqual(es.grade_of("CGC Pristine 10 Nami OP01-016"), "CGC 10")
        self.assertIsNone(es.grade_of("One Piece Portgas D Ace 10 card"))

    def test_raw_english_against_tcgplayer(self):
        x = es.listing(row("latest_set"), item("1", "Saint Shamrock SEC OP18-119 One Piece DOMINANCE OF GOD ENGLISH", 33.4, post=5), NOW)
        v, _ = self.judge("latest_set", x)
        self.assertEqual((v["r"], v["by"], v["s"], v["pct"]), (30.0, "tcg", "high", 11))   # A$33.40 (post left out) vs US$20 x 1.5
        # from the first live run: the base card's price for a listing that's really another version
        x = es.listing(row("latest_set"), item("2", "Bandai One Piece Saint Shamrock OP18-119 SEC Gold Foil EN", 1002.43, post=5), NOW)
        self.assertIsNone(self.judge("latest_set", x)[0])
        self.assertEqual(self.asked, [])                                              # no eBay search needed

    def test_graded_against_same_grade_listings(self):
        same = [ask(f"a{i}", f"One Piece OP05-119 Luffy Alt Art PSA 10", p) for i, p in enumerate((300, 320, 340, 360))]
        other = [ask("b1", "One Piece OP05-119 Luffy Alt Art PSA 9", 150), ask("b2", "One Piece OP05-119 Luffy Alt Art BGS 10", 900),
                 ask("b3", "One Piece OP05-119 Luffy PSA 10", 120), ask("b4", "One Piece OP05-119 Luffy Alt Art PSA 10 Japanese", 200)]
        x = es.listing(row("ending_graded"), item("me", "ONE PIECE Luffy OP05-119 Alt Art PSA 10", 250, True, 30, 4, post=10), NOW)
        v, cache = self.judge("ending_graded", x, same + other)
        self.assertEqual((v["r"], v["by"], v["n"], v["s"]), (330.0, "ask", 4, "good"))   # only the 4 alt art PSA 10s
        self.assertEqual(self.asked, ["one piece OP05-119 PSA 10"])
        self.assertIn("OP05-119|en|PSA 10|aa", cache)

    def test_verdicts(self):
        same = [ask(f"a{i}", "One Piece OP05-119 Luffy Alt Art PSA 10", 100) for i in range(4)]
        for price, want in ((90, "good"), (95, "fair"), (110, "fair"), (111, "high")):
            self.asked = []
            x = es.listing(row("bin_graded"), item("me", "One Piece OP05-119 Luffy Alt Art PSA 10", price, post=0), NOW)
            self.assertEqual(self.judge("bin_graded", x, same)[0]["s"], want, price)
        x = es.listing(row("bin_graded"), item("me", "One Piece OP05-119 Luffy Alt Art PSA 10", 20, post=0), NOW)
        self.assertIsNone(self.judge("bin_graded", x, same)[0])          # 20% of the others: probably not the same card

    def test_too_few_and_own_listing_left_out(self):
        same = [ask("me", "One Piece OP05-119 Luffy Alt Art PSA 10", 50)] + [ask(f"a{i}", "One Piece OP05-119 Luffy Alt Art PSA 10", 100) for i in range(2)]
        x = es.listing(row("bin_graded"), item("me", "One Piece OP05-119 Luffy Alt Art PSA 10", 50, post=0), NOW)
        self.assertIsNone(self.judge("bin_graded", x, same)[0])

    def test_cache_and_budget(self):
        same = [ask(f"a{i}", "One Piece OP05-119 Luffy Alt Art PSA 10", 100) for i in range(4)]
        x = es.listing(row("bin_graded"), item("me", "One Piece OP05-119 Luffy Alt Art PSA 10", 80, post=0), NOW)
        cache = {"OP05-119|en|PSA 10|aa": {"vals": [[f"a{i}", 100.0] for i in range(4)], "at": NOW - 3600}}
        self.assertEqual(self.judge("bin_graded", x, same, cache)[0]["s"], "good")
        self.assertEqual(self.asked, [])                                           # fresh cache: no search
        x = es.listing(row("bin_graded"), item("me", "One Piece OP06-001 Uta PSA 10", 80, post=0), NOW)
        self.assertIsNone(self.judge("bin_graded", x, same, budget=0)[0])          # out of lookups this run
        self.assertEqual(self.asked, [])

    def test_sealed_and_lots_not_judged(self):
        x = es.listing(row("bin_sealed"), item("me", "One Piece OP-18 Booster Box Sealed", 300), NOW)
        self.assertIsNone(self.judge("bin_sealed", x)[0])
        x = es.listing(row("bin_graded"), item("me", "One Piece OP05-119 OP05-118 PSA 10 pair", 300), NOW)
        self.assertIsNone(self.judge("bin_graded", x)[0])
        self.assertEqual(self.asked, [])


class Run(unittest.TestCase):
    def test_failed_row_keeps_old(self):
        def fetch(r):
            if r["id"] == "bin_sealed":
                raise OSError("timeout")
            return [item("5", "One Piece PSA 10 Luffy OP05-119", 99, auction=r["kind"] == "auction"),
                    item("6", "One Piece OP-18 Booster Box Sealed", 180, auction=r["kind"] == "auction")]
        logs = []
        done = dict((r["id"], items) for r, items in es.run(fetch, CAT, NOW, "2026-12-08", logs.append))
        self.assertIsNone(done["bin_sealed"])
        self.assertEqual([x["id"] for x in done["ending_graded"]], ["5"])
        self.assertEqual([x["id"] for x in done["ending_sealed"]], ["6"])
        self.assertEqual([x["id"] for x in done["latest_set"]], ["6"])
        self.assertTrue(any("failed" in m for m in logs))

    def test_daily_limit_stops_asking_and_is_not_a_failure(self):
        import io
        import urllib.error
        asked = []

        def fetch(r):
            asked.append(r["id"])
            raise urllib.error.HTTPError("https://api.ebay.com/x", 429, "Too Many Requests", {}, io.BytesIO(b"{}"))
        logs = []
        done = es.run(fetch, CAT, NOW, "2026-12-08", logs.append)
        self.assertEqual(len(asked), 1)                               # one refusal is enough: the other rows aren't asked
        self.assertTrue(all(items is None for _r, items in done))
        self.assertFalse(any("::warning::" in m for m in logs))
        self.assertTrue(any("daily limit" in m for m in logs))

    def test_price_checks_stop_after_the_limit(self):
        import io
        import urllib.error
        asked = []

        def lookup(q):
            asked.append(q)
            raise urllib.error.HTTPError("https://api.ebay.com/x", 429, "Too Many Requests", {}, io.BytesIO(b"{}"))
        row = {"id": "bin_graded", "kind": "bin", "need": "graded"}
        items = [{"id": str(i), "t": f"One Piece PSA 10 Luffy OP05-{100 + i} japanese", "p": 50.0, "post": 5.0, "loc": "JP", "kind": "bin"}
                 for i in range(5)]
        es.value_rows([(row, items)], CAT, {}, lookup, NOW, log=lambda m: None)
        self.assertEqual(len(asked), 1)

    def test_no_keys_does_nothing(self):
        old = {k: os.environ.pop(k, None) for k in ("EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET")}
        try:
            self.assertEqual(es.main([]), 0)
        finally:
            for k, v in old.items():
                if v is not None:
                    os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
