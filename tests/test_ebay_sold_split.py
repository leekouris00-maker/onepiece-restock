"""ebay_comps.py (8 Dec 2026): English sweep, and sweep results split into ebay_sold/<set>.json."""
import json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import ebay_comps as E  # noqa: E402

CAT = {"cards": [["101", "g1", "OP01-001", "Roronoa Zoro", "L", "card", 25.0],
                 ["102", "g1", "OP01-002", "Cheap", "C", "card", 0.5],
                 ["103", "g2", "", "Booster Box", "", "sealed", 90.0],
                 ["x-9", "g2", "P-001", "Extra", "", "card", 50.0]],
       "sets": [{"id": "g1", "name": "Romance Dawn"}, {"id": "g2", "name": "Romance Dawn Pre-Release"}]}
JP = {"cards": [["j1", "jg", "OP01-001", "Zoro", "L", "", "101", 0, ""]]}


class Sweep(unittest.TestCase):
    def test_en_sweep_picks_valuable_cards_and_sealed(self):
        sw = {w["id"]: w for w in E.en_sweep(CAT, {"t:999"})}
        self.assertEqual(set(sw), {"t:101", "t:103"})            # not the cheap one, not x- extras
        self.assertTrue(sw["t:101"]["sweep"]); self.assertEqual(sw["t:101"]["refresh"], E.EN_SWEEP_DAYS)
        self.assertIsNone(sw["t:103"]["graded"])                  # sealed: any listing
        self.assertIn("pre-release", sw["t:103"]["q"])            # set name disambiguation
        self.assertEqual(E.en_sweep(CAT, {"t:101"})[0]["id"], "t:103")   # owned/tracked cards are skipped

    def test_split(self):
        with tempfile.TemporaryDirectory() as d:
            cwd = os.getcwd(); os.chdir(d)
            try:
                os.makedirs(E.SOLD_DIR); open(os.path.join(E.SOLD_DIR, "old.json"), "w").write("{}")
                sale = {"title": "x", "price": 3, "sold": "2026-12-01", "url": "u"}
                items = {"t:101": {"q": "a", "median": 30, "count": 4, "sales": [sale], "sweep": True},
                         "j:j1": {"q": "b", "median": 20, "count": 3, "newest": "2026-12-01", "sales": [sale], "at": "t"},
                         "t:555": {"q": "owned", "median": 9, "sales": [sale]}}
                out = {"updated": "x", "items": items}
                E.save_split(out, items, {"j:j1"}, E.buckets(CAT, JP))
                main = json.load(open(E.OUT))["items"]
                self.assertEqual(set(main), {"j:j1", "t:555"})            # English sweep card only in its set file
                self.assertNotIn("sales", main["j:j1"]); self.assertEqual(main["j:j1"]["median"], 20)
                self.assertEqual(main["t:555"]["sales"], [sale])          # owned cards stay in full
                self.assertEqual(sorted(os.listdir(E.SOLD_DIR)), ["g1.json", "jp-jg.json"])   # stale file removed
                self.assertEqual(json.load(open(os.path.join(E.SOLD_DIR, "g1.json")))["items"]["t:101"]["median"], 30)
                self.assertIn("sales", json.load(open(os.path.join(E.SOLD_DIR, "jp-jg.json")))["items"]["j:j1"])
            finally:
                os.chdir(cwd)


if __name__ == "__main__":
    unittest.main()
