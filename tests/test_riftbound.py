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
        {"productId": 652850, "name": "Sona, Harmonious", "extendedData": [{"name": "Number", "value": "073/298"}, {"name": "Rarity", "value": "Rare"}, {"name": "Card Type", "value": "Champion Unit"}]}]},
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
        self.assertEqual(rows["652850"][9], "Champion Unit")          # card type, 10th place
        self.assertEqual(len(rows["635368"]), 9)                     # sealed: no card type
        self.assertEqual({s["code"]: s.get("size") for s in d["sets"]}["OGN"], 298)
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


class EbayValue(unittest.TestCase):
    """eBay good value for Riftbound listings: the number in the title, the version it asks for."""
    CAT = {"meta": {"fx": 1.5, "game": "riftbound"}, "cards": [
        ["653102", "24344", "OGN-303*", "Ahri, Nine-Tailed Fox (Signature)", "Showcase", "card", 4000.0],
        ["653101", "24344", "OGN-303", "Ahri, Nine-Tailed Fox (Overnumbered)", "Showcase", "card", 300.0],
        ["652803", "24344", "OGN-030a", "Jinx, Demolitionist (Alternate Art)", "Showcase", "card", 2.0],
        ["652802", "24344", "OGN-030", "Jinx, Demolitionist", "Rare", "card", 0.5]]}

    def test_numbers_and_versions(self):
        import ebay_value as ev
        idx = ev.rb_index(self.CAT)
        (m, k, _), num = ev.rb_value(idx, "Riftbound Ahri Signature OGN 303/298 NM")
        self.assertEqual((k, num, m), ("r:653102", "OGN-303*", 6000.0))
        (_m, k, _), _ = ev.rb_value(idx, "Riftbound Ahri OGN-303 overnumbered")
        self.assertEqual(k, "r:653101")
        (_m, k, _), _ = ev.rb_value(idx, "Jinx Demolitionist OGN-030 alt art riftbound")
        self.assertEqual(k, "r:652803")
        self.assertIsNone(ev.rb_value(idx, "riftbound lot OGN 001 OGN 002"))

    def test_top_pick_reads_riftbound_keys(self):
        import top_pick as tpk
        rows = tpk.catalog_rows(self.CAT)
        self.assertIn("r:653102", rows)
        self.assertNotIn("t:653102", rows)


class Meta(unittest.TestCase):
    def test_decklists_by_name_and_number(self):
        import riftbound_meta as rm
        cat = {"cards": [["1", "g", "OGN-030", "Jinx, Demolitionist", "Rare", "card", 1.0],
                         ["2", "g", "OGN-030a", "Jinx, Demolitionist (Alternate Art)", "Showcase", "card", 2.0],
                         ["3", "g", "OGN-251", "Jinx, Loose Cannon", "Rare", "card", 1.0]]}
        names = rm.name_index(cat)
        self.assertEqual(rm.cards_in({"Legend": {"Jinx - Loose Cannon": {"count": 1}}, "Mainboard": {"Jinx, Demolitionist": 3}}, names),
                         {"OGN-251": 1, "OGN-030": 3})
        self.assertEqual(rm.cards_in("3 OGN-030a\n1 Jinx, Loose Cannon", names), {"OGN-030": 3, "OGN-251": 1})

    def test_no_key_writes_an_error_once(self):
        import riftbound_meta as rm
        old = rm.OUT
        rm.OUT = os.path.join(tempfile.mkdtemp(), "m.json")
        try:
            os.environ.pop("TOPDECK_KEY", None)
            rm.main()
            self.assertIn("error", json.load(open(rm.OUT)))
        finally:
            rm.OUT = old
