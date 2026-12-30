import hashlib, json, os, tempfile, unittest
import data_publish as dp


class Publish(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        os.mkdir(os.path.join(self.d, "price_history"))
        self.write("game.json", {"a": 1})
        self.write("price_history/1.json", {"b": 2})
        self.write("ebay_value.json", {"items": [], "board": [1]})
        self.write("seen.json", {})

    def write(self, name, data):
        with open(os.path.join(self.d, name), "w") as f:
            json.dump(data, f)

    def test_only_the_apps_files_and_not_the_deals_board(self):
        self.assertEqual(dp.wanted(self.d), ["game.json", "price_history/1.json"])
        self.write("ebay_value.json", {"items": [], "private": True})
        self.assertIn("ebay_value.json", dp.wanted(self.d))

    def test_sends_what_changed_and_says_ready_last(self):
        md5 = hashlib.md5(open(os.path.join(self.d, "game.json"), "rb").read()).hexdigest()
        put = []
        self.assertEqual(dp.publish(self.d, {"game.json": md5}, lambda n, b: put.append((n, b)), 77.9), ["price_history/1.json"])
        self.assertEqual([n for n, _ in put], ["price_history/1.json", "ready.json"])
        self.assertEqual(json.loads(put[-1][1]), {"at": 77})

    def test_names_for_shared_links(self):
        market = {"meta": {"fx": 1.5}, "sets": [{"id": "9", "code": "OP09", "name": "Emperors"}],
                  "cards": [["77", "9", "OP09-001", "Shanks (Alternate Art)", "L", "card", 10.0, 9, []], ["78", "9", "", "Box", "", "sealed", None, None, []]]}
        files = dp.link_files(market, {"sets": [{"id": "j9", "name": "JP set"}], "cards": [["OP09-001_p1", "j9", "OP09-001", "Shanks", "L", ""]]})
        self.assertEqual(json.loads(files[f"names/{dp.shard('t:77')}.json"])["t:77"], ["Shanks (Alternate Art)", "OP09-001", "Emperors", 15.0])
        self.assertEqual(json.loads(files[f"names/{dp.shard('j:OP09-001_p1')}.json"])["j:OP09-001_p1"][0], "Shanks (Japanese)")
        self.assertEqual(json.loads(files[f"names/{dp.shard('s:OP09')}.json"])["s:OP09"], ["Emperors", None, 2])
        self.assertIn(b"/card/t:77<", files["sitemap.xml"])
        self.assertNotIn(b"/card/t:78<", files["sitemap.xml"])

    def test_a_broken_file_stops_it_before_ready(self):
        open(os.path.join(self.d, "game.json"), "w").write("<<<<<<< HEAD")
        put = []
        with self.assertRaises(ValueError):
            dp.publish(self.d, {}, lambda n, b: put.append(n), 1)
        self.assertEqual(put, [])

    def test_a_failed_send_stops_it_before_ready(self):
        put = []

        def send(name, body):
            if name == "game.json":
                raise OSError("no answer")
            put.append(name)
        with self.assertRaises(OSError):
            dp.publish(self.d, {}, send, 1)
        self.assertNotIn("ready.json", put)


if __name__ == "__main__":
    unittest.main()
