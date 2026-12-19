"""OneMate printing boundaries, offline."""
import unittest
import checked_sold as cs
import deal_check_data as dc
from tests.test_top_pick import CAT, NOW, en, sold
from tests.test_checked_sold import check


class PrintingBoundaries(unittest.TestCase):
    def test_no_japanese_parallel_pool(self):
        jp = {"cards": [[f"EB05-055_p{i}", "s", "EB05-055", "Nami", "", "", "", 0, f"Parallel {i}"] for i in range(1, 4)]}
        key = "ja|EB05-055|aa"
        feed = {"items": [dict(id="v1|987654321000|0", lang="ja", num="EB05-055",
                               title="Nami EB05-055 Parallel Japanese", total=25)]}
        # Only p1 has sales, but p2 and p3 exist.
        comps = {"items": {"j:EB05-055_p1": sold()["items"]["t:1"]}}
        table = dc.table(CAT, comps, {key: check([90]*6)}, feed, {}, NOW, jp=jp)
        self.assertEqual(table[key][2:5], [None, None, None])
        self.assertIsNone(table[key][0])

    def test_reprint_does_not_overwrite_original(self):
        cat = dict(CAT, cards=CAT["cards"]+[["4","other","OP09-004","Shanks (SP)","SR","card",110]])
        item = en(card="t:4", seller_id="A")
        table = dc.table(cat, sold(), {}, {"items":[item]}, {}, NOW, jp={})
        row = table["en|OP09-004|sp"]
        self.assertEqual(row[0], "t:1")
        self.assertEqual(row[3][0], 150)
        self.assertIsNone(row[4])
        self.assertIsNone(row[5][0][3])

    def test_old_summary_expires_on_new_rival(self):
        key = "ja|OP12-031|aa"
        versions = {"OP12-031":[("j:OP12-031_p1",["aa"])]}
        old, _ = cs.build({key: check([12]*6)}, versions, {}, {}, NOW)
        self.assertEqual(old["j:OP12-031_p1"]["source_key"], key)
        versions["OP12-031"].append(("j:OP12-031_p2",["aa"]))
        self.assertEqual(cs.build({}, versions, {}, old, NOW)[0], {})

    def test_conflicting_artwork_blocks_even_a_unique_tag_and_its_cache(self):
        versions = {"OP12-031":[("j:OP12-031_p1",["aa"])]}
        key = "ja|OP12-031|aa"
        checks = {key:check([90]*6)}
        records = [dict(lang="ja", num="OP12-031", title="OP12-031 Parallel Japanese",
                        pcheck=dict(v="match",name=n)) for n in ["Parallel 1","Parallel 2"]]
        blocked = cs.mixed_artwork({"items":records})
        self.assertEqual(blocked, {key})
        old, _ = cs.build(checks, versions, {}, {}, NOW)
        self.assertTrue(old)
        self.assertEqual(cs.build(checks, versions, {}, old, NOW, blocked=blocked)[0], {})

    def test_a_sweep_price_goes_to_its_own_catalogue_printing(self):
        """_p1 is the SP here, not the alt art: its sales belong to the SP key and never to "alt art"."""
        jp = {"cards": [["ST18-005", "s", "ST18-005", "Luffy-Tarou", "", "", "", 0, "", ""],
                        ["ST18-005_p1", "s", "ST18-005", "Luffy-Tarou", "", "", "", 0, "SP", ""]]}
        item = dict(sold()["items"]["t:1"])
        table = dc.table(CAT, {"items": {"j:ST18-005_p1": item}}, {}, {"items": []}, {}, NOW, jp=jp)
        self.assertNotIn("ja|ST18-005|aa", table)
        self.assertEqual(table["ja|ST18-005|sp"][0], "j:ST18-005_p1")
        self.assertTrue(table["ja|ST18-005|sp"][3])

    def test_one_pool_saved_under_two_printings_prices_neither(self):
        jp = {"cards": [["OP01-001_p1", "s", "OP01-001", "Zoro", "", "", "", 0, "SP", ""],
                        ["OP01-001_p2", "s", "OP01-001", "Zoro", "", "", "", 0, "Manga", ""]]}
        item = dict(sold()["items"]["t:1"])
        table = dc.table(CAT, {"items": {"j:OP01-001_p1": item, "j:OP01-001_p2": dict(item)}}, {}, {"items": []}, {}, NOW, jp=jp)
        self.assertFalse([k for k, r in table.items() if k.startswith("ja|") and r[3]])

    def test_a_plain_title_is_never_priced_as_a_reprint(self):
        jp = {"cards": [["P-014", "s", "P-014", "Luffy", "", "", "", 0, "Promo", "Jump Festa"],
                        ["P-014_r1", "s", "P-014", "Luffy", "", "", "", 0, "", ""]]}
        item = dict(sold()["items"]["t:1"])
        table = dc.table(CAT, {"items": {"j:P-014_r1": item}}, {}, {"items": []}, {}, NOW, jp=jp)
        self.assertFalse((table.get("ja|P-014|") or [None] * 5)[3])
