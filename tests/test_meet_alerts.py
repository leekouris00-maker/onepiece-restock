"""Phone notifications about meeting in person (restock_alerts.meet_alerts)."""
import unittest
from unittest import mock

import restock_alerts as R

ROW = {"rid": "r1-aaaaaaaa", "rev": 2, "tell": "ann", "tell_what": "plan", "trade_requests": {"from_user": "ann", "to_user": "ben", "from_name": "Ann"}}
SUBS = [{"endpoint": "e1", "user_id": "ann", "sub": {}}, {"endpoint": "e2", "user_id": "ben", "sub": {}}]


class MeetAlerts(unittest.TestCase):
    def go(self, rows, dry=False):
        calls, sent = [], []

        def sb(method, path, body=None, **k):
            calls.append((method, path, body))
            return rows if path.startswith("trade_meets?select") else SUBS if path.startswith("push_subs") else [{"user_id": "ben", "name": "Ben"}] if path.startswith("trade_lists") else None
        with mock.patch.object(R, "sb", sb), mock.patch.object(R, "send", lambda pem, s, p: sent.append(p) or "ok"), mock.patch("builtins.print"):
            n = R.meet_alerts("pem", dry)
        return n, sent, [c for c in calls if c[0] == "PATCH"]

    def test_only_the_person_to_tell_once_for_that_version(self):
        n, sent, patched = self.go([ROW])
        self.assertEqual((n, len(sent)), (1, 1))
        self.assertEqual(sent[0]["title"], "Ben suggested where to meet")
        self.assertIn("rid=eq.r1-aaaaaaaa&rev=eq.2&tell_what=eq.plan", patched[0][1])

    def test_the_other_way_round(self):
        self.assertEqual(self.go([{**ROW, "tell": "ben", "tell_what": "agree"}])[1][0]["title"], "Ann agreed to meet")

    def test_never_says_where(self):
        self.assertNotIn("Card shop", str(self.go([{**ROW, "tell_what": "off", "place": "Card shop"}])[1]))

    def test_dry_changes_nothing(self):
        self.assertEqual(self.go([ROW], True), (0, [], []))

    def test_before_the_sql(self):
        with mock.patch.object(R, "sb", side_effect=RuntimeError("404")):
            self.assertEqual(R.meet_alerts("pem"), 0)


if __name__ == "__main__":
    unittest.main()
