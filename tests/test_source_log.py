"""source_log.py: each price source's reading, day by day (1 Jan 2027). No network."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import source_log as sl  # noqa: E402


def src(day, items):
    return {"meta": {"file_date": day + "T03:00:00+0100", "currency": "EUR"}, "items": {k: [a, t, None, None, 1] for k, (t, a) in items.items()}}


class AddDay(unittest.TestCase):
    def test_first_day_writes_every_card_then_only_moves(self):
        log = {}
        self.assertEqual(sl.add_day(log, "2027-01-02", {"a": (1.0, 1.1), "b": (50.0, 52.0), "c": (None, 0.3)}), 3)
        n = sl.add_day(log, "2027-01-03", {"a": (1.0, 1.1), "b": (50.4, 52.0), "c": (None, 0.3)})   # 0.8%: not a move
        self.assertEqual(n, 0)
        n = sl.add_day(log, "2027-01-04", {"a": (1.03, 1.1), "b": (51.0, 52.0), "c": (0.25, 0.3)})
        self.assertEqual(n, 3)
        self.assertEqual(log["days"], ["2027-01-02", "2027-01-03", "2027-01-04"])
        self.assertEqual(log["items"]["b"], [[0, 50.0, 52.0], [2, 51.0, 52.0]])

    def test_a_cent_on_a_cheap_card_is_not_a_move(self):
        log = {}
        sl.add_day(log, "2027-01-02", {"a": (0.05, 0.05)})
        self.assertEqual(sl.add_day(log, "2027-01-03", {"a": (0.06, 0.05)}), 0)
        self.assertEqual(sl.add_day(log, "2027-01-04", {"a": (0.07, 0.05)}), 1)

    def test_same_or_older_day_is_never_written_again(self):
        log = {}
        sl.add_day(log, "2027-01-03", {"a": (1.0, 1.0)})
        self.assertEqual(sl.add_day(log, "2027-01-03", {"a": (9.0, 9.0)}), 0)
        self.assertEqual(sl.add_day(log, "2027-01-02", {"a": (9.0, 9.0)}), 0)
        self.assertEqual(log["items"]["a"], [[0, 1.0, 1.0]])

    def test_new_and_dropped_cards(self):
        log = {}
        sl.add_day(log, "2027-01-02", {"a": (1.0, 1.0)})
        sl.add_day(log, "2027-01-03", {"b": (2.0, 2.0)})
        sl.add_day(log, "2027-01-04", {"b": (2.0, 2.0)})
        self.assertEqual(log["items"]["a"], [[0, 1.0, 1.0], [1, None, None]])     # said once
        self.assertEqual(log["items"]["b"], [[1, 2.0, 2.0]])
        self.assertIsNone(sl.reading(log, "a", "2027-01-04"))
        self.assertEqual(sl.reading(log, "a", "2027-01-02"), (1.0, 1.0))

    def test_reading_is_the_last_entry_on_or_before_the_day(self):
        log = {}
        sl.add_day(log, "2027-01-02", {"a": (1.0, 1.0)})
        sl.add_day(log, "2027-01-05", {"a": (2.0, 1.2)})
        self.assertIsNone(sl.reading(log, "a", "2027-01-01"))
        self.assertEqual(sl.reading(log, "a", "2027-01-04"), (1.0, 1.0))
        self.assertEqual(sl.reading(log, "a", "2027-01-09"), (2.0, 1.2))
        self.assertIsNone(sl.reading(log, "zz", "2027-01-09"))


class Run(unittest.TestCase):
    def put(self, d, name, data):
        with open(os.path.join(d, name), "w", encoding="utf-8") as f:
            json.dump(data, f)

    def test_month_files_status_and_the_wait(self):
        with tempfile.TemporaryDirectory() as d:
            self.put(d, "jp_cardmarket.json", src("2027-01-31", {"j:A": (1.0, 1.1)}))
            status, notes = sl.run(d, today="2027-01-31")
            self.assertEqual(status["cardmarket-en"], {"days": 0, "ready": False})
            self.assertIn("no en_cardmarket.json yet", " ".join(notes))
            self.put(d, "jp_cardmarket.json", src("2027-02-01", {"j:A": (1.0, 1.1)}))
            self.put(d, "en_cardmarket.json", src("2027-02-01", {"t:1": (3.0, 3.2)}))
            status, _ = sl.run(d, today="2027-02-01")
            jan = json.load(open(os.path.join(d, "source_log", "cardmarket-jp", "2027-01.json"), encoding="utf-8"))
            feb = json.load(open(os.path.join(d, "source_log", "cardmarket-jp", "2027-02.json"), encoding="utf-8"))
            self.assertEqual((jan["days"], feb["days"]), (["2027-01-31"], ["2027-02-01"]))
            self.assertEqual(feb["items"]["j:A"], [[0, 1.0, 1.1]])       # a new month starts with every card
            self.assertEqual(feb["fields"], ["trend", "avg30"])
            s = status["cardmarket-jp"]
            self.assertEqual((s["first"], s["last"], s["days"], s["ready_on"], s["ready"]), ("2027-01-31", "2027-02-01", 2, "2027-03-02", False))
            self.assertEqual(status["cardmarket-en"]["ready_on"], "2027-03-03")
            status, notes = sl.run(d, today="2027-02-01")                 # the job run twice in a day
            self.assertIn("already logged", " ".join(notes))
            saved = json.load(open(os.path.join(d, "source_log", "status.json"), encoding="utf-8"))
            self.assertEqual(saved["wait_days"], sl.WAIT_DAYS)

    def test_ready_needs_the_wait_and_most_of_its_days(self):
        days = ["2027-01-%02d" % i for i in range(2, 32)] + ["2027-02-01"]
        self.assertTrue(sl.status_of(days, 10, "2027-02-01")["ready"])
        self.assertFalse(sl.status_of(days, 10, "2027-01-31")["ready"])                       # a day short
        self.assertFalse(sl.status_of(days[:1] + days[-5:], 10, "2027-02-05")["ready"])       # 30 days passed, 6 readings

    def test_a_file_with_no_date_is_not_logged(self):
        with tempfile.TemporaryDirectory() as d:
            self.put(d, "jp_cardmarket.json", {"meta": {}, "items": {"j:A": [1, 1, None, None, 1]}})
            _status, notes = sl.run(d, today="2027-01-02")
            self.assertIn("no date", " ".join(notes))
            self.assertFalse(os.path.isdir(os.path.join(d, "source_log", "cardmarket-jp")))


if __name__ == "__main__":
    unittest.main()
