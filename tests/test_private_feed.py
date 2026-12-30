import json, os, tempfile, unittest
from unittest import mock
import private_feed as pf

OUT = {"updated": 5, "items": [{"id": "a"}], "counts": {"en": 1}, "pick": {"id": "p"}, "board": [{"id": "b"}], "queue": [{"id": "q"}],
       "solid": [], "suggest": None, "recorded": ["r"], "review_sent": ["q"]}


class DB:
    def __init__(self, fail=False):
        self.row, self.fail = None, fail

    def __call__(self, method, path, body=None, prefer=None):
        if self.fail:
            raise OSError("no table")
        if method == "GET":
            return [{"data": self.row}] if self.row is not None else []
        self.row = json.loads(json.dumps(body[0]["data"]))


class PrivateFeed(unittest.TestCase):
    def setUp(self):
        self.path = os.path.join(tempfile.mkdtemp(), "ebay_value.json")

    def on(self, v="on"):
        return mock.patch.dict(os.environ, {"PRIVATE_DEALS": v})

    def test_off_the_file_is_as_before_and_the_database_has_a_copy(self):
        db = DB()
        with self.on(""):
            self.assertFalse(pf.save(self.path, OUT, db))
        self.assertEqual(json.load(open(self.path)), OUT)
        self.assertEqual(db.row["board"], [{"id": "b"}])
        self.assertNotIn("items", db.row)

    def test_off_a_missing_table_never_stops_the_job(self):
        with self.on(""):
            pf.save(self.path, OUT, DB(fail=True), log=lambda m: None)
        self.assertEqual(json.load(open(self.path)), OUT)

    def test_on_nothing_private_is_in_the_file_and_it_all_comes_back(self):
        db = DB()
        with self.on():
            self.assertTrue(pf.save(self.path, OUT, db))
        saved = open(self.path).read()
        for word in ("pick", "board", "queue", "recorded", "review"):
            self.assertNotIn(word, saved)
        self.assertEqual(pf.load(self.path, db), OUT)

    def test_on_the_old_file_is_kept_when_the_database_is_down(self):
        open(self.path, "w").write('{"old": 1}')
        with self.on(), self.assertRaises(RuntimeError):
            pf.save(self.path, OUT, DB(fail=True), log=lambda m: None)
        self.assertEqual(json.load(open(self.path)), {"old": 1})

    def test_stripped_file_is_never_read_without_its_private_parts(self):
        json.dump({"items": [], "private": True}, open(self.path, "w"))
        with self.assertRaises(RuntimeError):
            pf.load(self.path, DB())


if __name__ == "__main__":
    unittest.main()
