"""Riftbound (7 Dec 2026): the price catalogue from TCGCSV, and eBay lookups for owned Riftbound cards ('r:' keys)."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import riftbound_catalog as rc  # noqa: E402
import tcgplayer as tp  # noqa: E402
import ebay_comps as e  # noqa: E402

PAGES = {
    "/last-updated.txt": "2026-12-06T20:05:00+0000",
    "/tcgplayer/categories": {"results": [{"categoryId": 68, "name": "One Piece Card Game"},
                                          {"categoryId": 89, "name": "Riftbound League of Legends Trading Card Game"}]},
    "/tcgplayer/89/groups": {"results": [{"groupId": 24344, "name": "Origins", "abbreviation": "OGN", "publishedOn": "2025-10-31T00:00:00"},
                                         {"groupId": 24343, "name": "Riftbound Promotional Cards", "abbreviation": "PR", "publishedOn": "2025-10-31T00:00:00"},
                                         {"groupId": 24502, "name": "Riftbound Worlds Bundle 2025", "abbreviation": "RWB", "publishedOn": "2025-10-28T00:00:00"}]},
    "/tcgplayer/89/24344/products": {"results": [
        {"productId": 635368, "name": "Origins - Booster Display", "extendedData": []},
        {"productId": 652854, "name": "Yasuo, Remorseful (Alternate Art)", "extendedData": [{"name": "Number", "value": "076a/298"}, {"name": "Rarity", "value": "Showcase"}]},
        {"productId": 652850, "name": "Sona, Harmonious", "extendedData": [{"name": "Number", "value": "073/298"}, {"name": "Rarity", "value": "Rare"}]}]},
    "/tcgplayer/89/24344/prices": {"results": [
        {"productId": 635368, "marketPrice": 180.5, "lowPrice": 170, "subTypeName": "Normal"},
        {"productId": 652854, "marketPrice": 95.2, "lowPrice": 90, "subTypeName": "Foil"},
        {"productId": 652850, "marketPrice": 1.2, "lowPrice": 0.9, "subTypeName": "Normal"},
        {"productId": 652850, "marketPrice": 3.4, "lowPrice": 2.9, "subTypeName": "Foil"}]},
    "/tcgplayer/89/24343/products": {"results": [{"productId": 700001, "name": "Jinx, Loose Cannon (Promo)", "extendedData": [{"name": "Number", "value": "012"}]}]},
    "/tcgplayer/89/24343/prices": {"results": [{"productId": 700001, "marketPrice": 12.0, "lowPrice": 10, "subTypeName": "Normal"}]},
    "/tcgplayer/89/24502/products": {"results": []},
    "/tcgplayer/89/24502/prices": {"results": []},
}


class Catalogue(unittest.TestCase):
    def setUp(self):
        self.old = tp._get

        def fake(url, tries=3):
            path = url.replace(tp.TCGCSV, "")
            if path in PAGES:
                v = PAGES[path]
                return (v if isinstance(v, str) else json.dumps(v)).encode()
            if "frankfurter" in url:
                return b'{"rates":{"AUD":1.52}}'
            raise OSError("no " + url)
        tp._get = fake
        self.dir = tempfile.mkdtemp()

    def tearDown(self):
        tp._get = self.old

    def test_card_numbers(self):
        self.assertEqual(rc.card_num("OGN", "076A/298"), "OGN-076a")
        self.assertEqual(rc.card_num("SFD", "227*/221"), "SFD-227*")
        self.assertEqual(rc.card_num("PR", "012"), "PR-012")
        self.assertEqual(rc.card_num("RAD", "R01B"), "RAD-R01b")
        self.assertEqual(rc.card_num("OGN", ""), "")

    def test_kinds(self):
        self.assertEqual(rc.kind_of("OGN", "Origins"), "booster")
        self.assertEqual(rc.kind_of("OPP", "Riftbound Organized Play Promotional Cards"), "promo")
        self.assertEqual(rc.kind_of("RWB", "Riftbound Worlds Bundle 2025"), "other")

    def test_sync_and_build(self):
        store = tp.load_store(os.path.join(self.dir, "none.json"))
        self.assertEqual(rc.sync(store, sleep=lambda s: None, log=lambda *a: None), "done")
        out = os.path.join(self.dir, "riftbound_catalog.json")
        meta = rc.build(store, out)
        self.assertEqual(meta["game"], "riftbound")
        d = json.load(open(out))
        rows = {r[0]: r for r in d["cards"]}
        self.assertEqual(len(rows), 4)                         # one row per product, Normal + Foil included
        self.assertEqual(rows["652850"][6], 1.2)              # the Normal price wins
        self.assertEqual(rows["652850"][3], "Sona, Harmonious")
        self.assertEqual(rows["652854"][2], "OGN-076a")
        self.assertEqual(rows["635368"][5], "sealed")
        self.assertEqual(rows["700001"][2], "PR-012")
        self.assertEqual({s["kind"] for s in d["sets"]}, {"booster", "promo", "other"})
        # same TCGCSV day again: nothing to do
        self.assertEqual(rc.sync(store, sleep=lambda s: None, log=lambda *a: None), "same")

    def test_backfill_insert(self):
        h = [[100, 5.0], [110, 6.0]]
        rc._insert(h, 95, 4.0)
        rc._insert(h, 100, 9.0)               # a day the live sync already has: kept as it was
        rc._insert(h, 105, 5.0)               # same as the price before it: no new point
        self.assertEqual(h, [[95, 4.0], [100, 5.0], [110, 6.0]])


class EbayLookups(unittest.TestCase):
    CAT = {"cards": [[123, "g1", "OP16-080", "Marshall.D.Teach", "L", "card", 16.5]], "sets": [],
           "rb_cards": [["652854", "24344", "OGN-076a", "Yasuo, Remorseful (Alternate Art)", "Showcase", "card", 95.2]],
           "rb_sets": [{"id": "24344", "code": "OGN", "name": "Origins"}]}

    def test_owned_riftbound_card_is_searched_as_riftbound(self):
        owned = [{"card": "r:652854", "qty": 1, "cond": "Raw"}, {"card": "t:123", "qty": 1, "cond": "Raw"},
                 {"card": "r:m-abc", "qty": 1, "cond": "Raw"}]
        w = {x["id"]: x for x in e.auto_watch(owned, self.CAT, set())}
        self.assertEqual(set(w), {"r:652854", "t:123"})
        self.assertEqual(w["r:652854"]["q"], "riftbound OGN-076a Yasuo, Remorseful Alternate Art")
        self.assertTrue(w["t:123"]["q"].startswith("one piece "))

    def test_graded_riftbound(self):
        w = e.graded_watch([{"card": "r:652854", "cond": "PSA 10"}], self.CAT, set())
        self.assertEqual(w[0]["id"], "r:652854|PSA 10")
        self.assertTrue(w[0]["q"].startswith("riftbound OGN-076a"))


if __name__ == "__main__":
    unittest.main()
