"""Collection alerts in push_alerts.py (8 Dec 2026): big moves on cards you own, new highs, Monday report."""
import datetime
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import push_alerts as P  # noqa: E402

T = datetime.date(2026, 12, 7).toordinal()        # a Monday
CARDS = {"t:1": {"name": "Eustass Kid", "num": "OP01-051"}, "t:2": {"name": "Nami", "num": "OP01-016"},
         "t:3": {"name": "Zoro", "num": "OP01-025"}}


def daily(prices, end=T):
    """[[ordinal, usd]] ending today, one a day."""
    return [[end - len(prices) + 1 + i, p] for i, p in enumerate(prices)]


class Move(unittest.TestCase):
    def test_first_day_over_20pct_fires(self):
        s = daily([100] * 20 + [110, 115, 118, 119, 119, 119, 125])   # 7 days ago 100 → now 125 (yesterday 119 = +19%)
        m = P.card_move(s, T)
        self.assertAlmostEqual(m["pct"], 0.25)

    def test_second_day_over_doesnt_fire_again(self):
        s = daily([100] * 20 + [110, 115, 118, 119, 119, 121, 125])   # yesterday already +21%
        self.assertIsNone(P.card_move(s, T)["pct"])

    def test_drop_fires(self):
        s = daily([100] * 20 + [95, 92, 90, 88, 85, 85, 78])
        self.assertAlmostEqual(P.card_move(s, T)["pct"], -0.22)

    def test_new_high_only_after_a_gap(self):
        s = daily([50] * 5 + [90] + [60] * 20 + [91])                 # old high 90, 21 days ago
        self.assertTrue(P.card_move(s, T)["high"])
        s2 = daily([60] * 20 + [90, 92])                                # previous high was yesterday
        self.assertFalse(P.card_move(s2, T)["high"])

    def test_stale_file_says_nothing(self):
        self.assertIsNone(P.card_move(daily([100] * 10 + [200], end=T - 5), T))


class Rows(unittest.TestCase):
    def test_skips_graded_sold_own_value_and_jp(self):
        rows = [dict(card="t:1", cond="Raw"), dict(card="t:1", cond="PSA 10"), dict(card="t:2", status="sold"),
                dict(card="t:3", value=50), dict(card="j:9"), dict(card="t:2", cond="Sealed")]
        self.assertEqual([r["card"] for r in P.own_rows(rows)], ["t:1", "t:2"])


class Messages(unittest.TestCase):
    def test_one_card(self):
        m = P.moves_message([("t:1", 2, {"pct": 0.24, "high": True, "now": 80, "then": 64.5})], CARDS, 1.5)
        self.assertEqual(m["title"], "Eustass Kid is up 24% this week")
        self.assertIn("you own 2", m["body"])
        self.assertIn("highest price ever", m["body"])
        self.assertTrue(m["url"].endswith("card/t:1"))

    def test_several_cards(self):
        hits = [("t:1", 1, {"pct": 0.3, "high": False, "now": 30, "then": 23}), ("t:2", 1, {"pct": None, "high": True, "now": 20, "then": 19}),
                ("t:3", 1, {"pct": -0.21, "high": False, "now": 10, "then": 12.7}), ("t:4", 1, {"pct": 0.2, "high": False, "now": 10, "then": 8})]
        m = P.moves_message(hits, CARDS, 1.5)
        self.assertEqual(m["title"], "4 cards you own moved")
        self.assertIn("Nami new high", m["body"])
        self.assertIn("and 1 more", m["body"])
        self.assertTrue(m["url"].endswith("report"))

    def test_weekly(self):
        series = {"t:1": daily([10] * 10 + [12]), "t:2": daily([20] * 11)}
        rows = [dict(card="t:1", qty=2), dict(card="t:2", qty=1)]
        m = P.weekly_message(rows, series, CARDS, 1.5, T)
        # then 2×10 + 20 = 40, now 2×12 + 20 = 44 → +10%
        self.assertEqual(m["title"], "Your week: collection up 10.0%")
        self.assertIn("A$66", m["body"])
        self.assertIn("Eustass Kid +20%", m["body"])


class Whole(unittest.TestCase):
    def run_it(self, live, pro, prefs, day=datetime.date(2026, 12, 7)):
        owned = [dict(user_id="a", card="t:1", qty=1, cond="Raw"), dict(user_id="b", card="t:1", qty=1, cond="Raw"),
                 dict(user_id="c", card="t:1", qty=1, cond="Raw")]
        hist = {"1": daily([100] * 20 + [110, 115, 118, 119, 119, 119, 125], end=day.toordinal())}
        cat = {"cards": [["1", "g1"]]}
        def sb(method, path, *a, **k):
            if path.startswith("notify_prefs"):
                if prefs is None:
                    raise RuntimeError("column notify_prefs.moves does not exist")
                return prefs
            if path.startswith("owned"):
                return owned
            if path.startswith("watch?"):
                return []
            raise AssertionError(path)
        def fake_open(path, *a, **k):
            import io, json
            return io.StringIO(json.dumps(hist if "price_history" in path else cat))
        sent = []
        with mock.patch.object(P, "sb", sb), mock.patch.object(P, "pro_state", lambda: (live, pro)), mock.patch("builtins.open", fake_open):
            P.collection_alerts(CARDS, 1.5, lambda uid, msg: sent.append((uid, msg["tag"])) or 1, {"a": [1], "b": [1], "c": [1]}, now_day=day)
        return sent

    def test_pro_on_only_members_and_opt_out_respected(self):
        sent = self.run_it(True, {"a", "b"}, [{"user_id": "b", "moves": False, "weekly": True}])
        self.assertIn(("a", "moves-t:1"), sent)
        self.assertNotIn(("b", "moves-t:1"), sent)            # switched off
        self.assertIn(("b", "weekly"), sent)                  # Monday report still on
        self.assertFalse([s for s in sent if s[0] == "c"])    # free account while Pro is on

    def test_pro_off_everyone_and_no_report_on_tuesday(self):
        sent = self.run_it(False, set(), [], day=datetime.date(2026, 12, 8))
        self.assertEqual(sorted(sent), [("a", "moves-t:1"), ("b", "moves-t:1"), ("c", "moves-t:1")])

    def test_prefs_table_missing_means_on(self):
        sent = self.run_it(True, {"a"}, None)
        self.assertEqual(sorted(sent), [("a", "moves-t:1"), ("a", "weekly")])


class Trial(unittest.TestCase):
    def test_reminder_once_in_the_window(self):
        now = datetime.datetime(2026, 12, 14, 22, 7, tzinfo=datetime.timezone.utc)
        seen = []
        def sb(method, path, *a, **k):
            if path.startswith("members"):
                seen.append(path)
                return [{"user_id": "a", "until": "2026-12-15T23:00:00+00:00"}, {"user_id": "z", "until": "2026-12-15T23:00:00+00:00"}]
            if path.startswith("app_settings"):
                return [{"value": "A$4.99 a month"}]
            raise AssertionError(path)
        sent = []
        with mock.patch.object(P, "sb", sb), mock.patch.object(P, "pro_state", lambda: (True, set())):
            n = P.trial_reminders(lambda uid, msg: sent.append((uid, msg)) or 1, {"a": [1]}, now=now)
        self.assertEqual(n, 1)                                         # z has no phone signed up
        self.assertEqual(sent[0][1]["title"], "Your free Pro trial ends tomorrow")
        self.assertIn("A$4.99 a month", sent[0][1]["body"])
        self.assertIn("until=gte.2026-12-15T10%3A07", seen[0])        # 12 h ahead
        self.assertIn("until=lt.2026-12-16T10%3A07", seen[0])         # 36 h ahead

    def test_nothing_while_pro_is_off(self):
        with mock.patch.object(P, "pro_state", lambda: (False, set())):
            self.assertEqual(P.trial_reminders(lambda *a: 1, {"a": [1]}), 0)


if __name__ == "__main__":
    unittest.main()
