"""App Store / Google Play Pro (8 Dec 2026): iap_sync.py reads RevenueCat answers into members rows.
Everything is faked: no network."""
import datetime
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import iap_sync  # noqa: E402

NOW = datetime.datetime(2026, 12, 8, 5, 0, tzinfo=datetime.timezone.utc)


def rc(expires, store="app_store", **sub):
    return {"entitlements": {"pro": {"expires_date": expires, "product_identifier": "onemate_pro_monthly"}},
            "subscriptions": {"onemate_pro_monthly": {"store": store, "period_type": "normal", **sub}}}


class MemberFromRC(unittest.TestCase):
    def test_active_apple(self):
        m = iap_sync.member_from_rc(rc("2027-01-08T05:00:00Z"), NOW)
        self.assertEqual(m, {"source": "apple", "until": "2027-01-08T05:00:00Z", "status": "active", "note": "App Store"})

    def test_google(self):
        self.assertEqual(iap_sync.member_from_rc(rc("2027-01-08T05:00:00Z", "play_store"), NOW)["source"], "google")

    def test_states(self):
        f = lambda **k: iap_sync.member_from_rc(rc("2027-01-08T05:00:00Z", **k), NOW)["status"]
        self.assertEqual(f(unsubscribe_detected_at="2026-12-07T00:00:00Z"), "canceled")
        self.assertEqual(f(billing_issues_detected_at="2026-12-07T00:00:00Z"), "past_due")
        self.assertEqual(f(refunded_at="2026-12-07T00:00:00Z"), "refunded")
        self.assertEqual(f(period_type="trial"), "trialing")

    def test_none(self):
        self.assertIsNone(iap_sync.member_from_rc({"entitlements": {}}, NOW))
        self.assertIsNone(iap_sync.member_from_rc(None, NOW))


class Sync(unittest.TestCase):
    def run_sync(self, rows, answers):
        calls = []

        def sb(method, path, body=None, prefer=None):
            calls.append((method, path, body))
            return rows if method == "GET" else None
        with mock.patch.object(iap_sync.P, "sb", sb):
            n = iap_sync.sync("sk_x", now=NOW, fetch=lambda uid, key: answers[uid])
        return n, [c for c in calls if c[0] == "PATCH"]

    def test_renewal_moves_date(self):
        rows = [{"user_id": "u1", "source": "apple", "until": "2026-12-09T05:00:00Z", "status": "active", "updated_at": "2026-12-08T04:00:00Z"}]
        n, patches = self.run_sync(rows, {"u1": rc("2027-01-09T05:00:00Z")})
        self.assertEqual(n, 1)
        self.assertEqual(patches[0][1], "members?user_id=eq.u1")
        self.assertEqual(patches[0][2]["until"], "2027-01-09T05:00:00Z")

    def test_recently_checked_far_off_is_skipped(self):
        rows = [{"user_id": "u1", "source": "apple", "until": "2027-01-01T00:00:00Z", "status": "active", "updated_at": "2026-12-08T03:00:00Z"}]
        n, patches = self.run_sync(rows, {})
        self.assertEqual((n, patches), (0, []))

    def test_unchanged_only_touches_checked_time(self):
        rows = [{"user_id": "u1", "source": "apple", "until": "2027-01-01T00:00:00Z", "status": "active", "updated_at": "2026-12-07T00:00:00Z"}]
        n, patches = self.run_sync(rows, {"u1": rc("2027-01-01T00:00:00Z")})
        self.assertEqual(n, 0)
        self.assertEqual(list(patches[0][2]), ["updated_at"])

    def test_cancel_seen(self):
        rows = [{"user_id": "u1", "source": "apple", "until": "2027-01-01T00:00:00Z", "status": "active", "updated_at": "2026-12-07T00:00:00Z"}]
        n, patches = self.run_sync(rows, {"u1": rc("2027-01-01T00:00:00Z", unsubscribe_detected_at="2026-12-07T09:00:00Z")})
        self.assertEqual(n, 1)
        self.assertEqual(patches[0][2]["status"], "canceled")

    def test_network_error_leaves_row(self):
        rows = [{"user_id": "u1", "source": "apple", "until": "2026-12-09T00:00:00Z", "status": "active", "updated_at": None}]

        def boom(uid, key):
            raise OSError("down")
        calls = []
        with mock.patch.object(iap_sync.P, "sb", lambda m, p, b=None, prefer=None: calls.append(m) or (rows if m == "GET" else None)):
            self.assertEqual(iap_sync.sync("sk", now=NOW, fetch=boom), 0)
        self.assertEqual(calls, ["GET"])

    def test_no_key_does_nothing(self):
        with mock.patch.dict(os.environ, {"REVENUECAT_SECRET_KEY": "", "SUPABASE_URL": "", "SUPABASE_SERVICE_KEY": ""}):
            self.assertEqual(iap_sync.main([]), 0)


if __name__ == "__main__":
    unittest.main()
