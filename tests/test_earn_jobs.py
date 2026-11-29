"""Money features (29 Nov 2026): stripe_sync.py matching, Pro-only deal alerts, store request notifications,
Pro first in eBay lookups. Everything is faked: no network."""
import datetime
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import push_alerts  # noqa: E402
import stripe_sync  # noqa: E402
import restock_alerts  # noqa: E402

U1 = "11111111-1111-1111-1111-111111111111"
U2 = "22222222-2222-2222-2222-222222222222"
L1 = "33333333-3333-3333-3333-333333333333"
NOW = datetime.datetime(2026, 11, 29, 12, 0, tzinfo=datetime.timezone.utc)
TS = int(NOW.timestamp())


class StripeSync(unittest.TestCase):
    def run_sync(self, sessions, subs, members=(), recorded=True, dry=False):
        calls = []

        def fake_stripe(path, params=None, key=None):
            if path == "checkout/sessions":
                return {"data": sessions, "has_more": False}
            return subs[path.split("/")[1]]

        def fake_sb(method, path, body=None, prefer=None):
            calls.append((method, path, body, prefer))
            if path.startswith("members?select"):
                return list(members)
            if path == "rpc/record_store_payment":
                return recorded
            if path.startswith("owners"):
                return [{"user_id": U2}]
            if path.startswith("push_subs"):
                return [{"endpoint": "e", "user_id": U2, "sub": {}}]
            return None
        sent = []
        with mock.patch.object(stripe_sync, "stripe", fake_stripe), mock.patch.object(push_alerts, "sb", fake_sb), \
                mock.patch.object(push_alerts, "keys", lambda: ("PEM", "pub")), mock.patch.object(push_alerts, "send", lambda pem, sub, p: sent.append(p) or "ok"):
            rows, new = stripe_sync.sync("rk_test", dry=dry, now=NOW)
        return rows, new, calls, sent

    def test_pro_subscription_matched_to_account(self):
        sessions = [{"id": "cs_1", "mode": "subscription", "client_reference_id": U1, "subscription": "sub_1"},
                    {"id": "cs_x", "mode": "subscription", "client_reference_id": "not-a-user", "subscription": "sub_x"}]
        subs = {"sub_1": {"id": "sub_1", "status": "active", "current_period_end": TS + 30 * 86400, "customer": "cus_1"}}
        rows, new, calls, _ = self.run_sync(sessions, subs)
        self.assertEqual(len(rows), 1)
        r = rows[0]
        self.assertEqual((r["user_id"], r["source"], r["status"], r["stripe_sub"], r["stripe_customer"]), (U1, "stripe", "active", "sub_1", "cus_1"))
        self.assertEqual(r["until"][:10], "2027-01-01")           # 30 days + 3 days grace
        up = [c for c in calls if c[0] == "POST" and c[1].startswith("members")]
        self.assertEqual(len(up), 1)
        self.assertEqual(up[0][3], "resolution=merge-duplicates")

    def test_cancelled_and_unpaid_end_pro(self):
        members = [{"user_id": U1, "stripe_sub": "sub_old"}, {"user_id": U2, "stripe_sub": "sub_bad"}]
        subs = {"sub_old": {"id": "sub_old", "status": "canceled", "ended_at": TS - 86400, "current_period_end": TS - 86400},
                "sub_bad": {"id": "sub_bad", "status": "incomplete_expired", "current_period_end": TS + 86400}}
        rows, *_ = self.run_sync([], subs, members)
        by = {r["user_id"]: r for r in rows}
        self.assertLess(by[U1]["until"], NOW.isoformat())
        self.assertEqual(by[U2]["until"], NOW.isoformat())

    def test_resubscribed_person_keeps_latest(self):
        members = [{"user_id": U1, "stripe_sub": "sub_old"}]
        sessions = [{"id": "cs_2", "mode": "subscription", "client_reference_id": U1, "subscription": "sub_new"}]
        subs = {"sub_old": {"id": "sub_old", "status": "canceled", "ended_at": TS - 86400},
                "sub_new": {"id": "sub_new", "status": "active", "current_period_end": TS + 86400 * 30}}
        rows, *_ = self.run_sync(sessions, subs, members)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["stripe_sub"], "sub_new")

    def test_store_buy_now_recorded_once_and_owner_told(self):
        sessions = [{"id": "cs_pay", "mode": "payment", "payment_status": "paid", "client_reference_id": "listing-" + L1, "amount_total": 32950,
                     "created": TS, "customer_details": {"email": "b@x.com", "name": "Bea"},
                     "shipping_details": {"name": "Bea B", "address": {"city": "Melbourne", "postal_code": "3000"}}},
                    {"id": "cs_unpaid", "mode": "payment", "payment_status": "unpaid", "client_reference_id": "listing-" + L1}]
        rows, new, calls, sent = self.run_sync(sessions, {})
        self.assertEqual(len(new), 1)
        p = new[0]
        self.assertEqual((p["listing_id"], p["amount"], p["email"], p["name"], p["address"]["city"]), (L1, 329.5, "b@x.com", "Bea B", "Melbourne"))
        self.assertEqual(len(sent), 1)
        self.assertIn("329.50", sent[0]["title"])
        # already recorded: no second notification
        rows, new, calls, sent = self.run_sync(sessions, {}, recorded=False)
        self.assertEqual((new, sent), ([], []))

    def test_dry_changes_nothing(self):
        sessions = [{"id": "cs_1", "mode": "subscription", "client_reference_id": U1, "subscription": "sub_1"}]
        subs = {"sub_1": {"id": "sub_1", "status": "active", "current_period_end": TS + 86400}}
        _, _, calls, sent = self.run_sync(sessions, subs, dry=True)
        self.assertFalse([c for c in calls if c[0] in ("POST", "PATCH", "DELETE")])
        self.assertEqual(sent, [])

    def test_no_key_does_nothing(self):
        with mock.patch.dict(os.environ, {"STRIPE_SECRET_KEY": ""}):
            self.assertEqual(stripe_sync.main([]), 0)
        with mock.patch.dict(os.environ, {"STRIPE_SECRET_KEY": "pk_live_x"}):
            self.assertEqual(stripe_sync.main([]), 1)


class ProState(unittest.TestCase):
    def test_off_or_missing_means_everyone(self):
        with mock.patch.object(push_alerts, "sb", lambda *a, **k: []):
            self.assertEqual(push_alerts.pro_state(), (False, set()))

        def missing(*a, **k):
            raise RuntimeError("404")
        with mock.patch.object(push_alerts, "sb", missing):
            self.assertEqual(push_alerts.pro_state(), (False, set()))

    def test_on_lists_members_and_owners(self):
        def fake(method, path, body=None, prefer=None):
            if path.startswith("app_settings"):
                return [{"value": True}]
            if path.startswith("members"):
                return [{"user_id": U1}]
            if path.startswith("owners"):
                return [{"user_id": U2}]
        with mock.patch.object(push_alerts, "sb", fake):
            self.assertEqual(push_alerts.pro_state(), (True, {U1, U2}))


class StoreRequestAlerts(unittest.TestCase):
    def test_owner_told_once(self):
        calls, sent = [], []

        def fake_sb(method, path, body=None, prefer=None):
            calls.append((method, path, body))
            if path.startswith("store_requests?select"):
                return [{"id": "r1", "listing_id": L1, "offer": 280, "qty": 1, "message": "Would you take 280?"}]
            if path.startswith("owners"):
                return [{"user_id": U2}]
            if path.startswith("push_subs"):
                return [{"endpoint": "e", "user_id": U2, "sub": {}}]
            if path.startswith("store_listings"):
                return [{"id": L1, "title": "Monkey.D.Luffy OP05-119", "price": 329}]
        with mock.patch.object(restock_alerts, "sb", fake_sb), mock.patch.object(restock_alerts, "send", lambda pem, sub, p: sent.append(p) or "ok"):
            n = restock_alerts.store_request_alerts("PEM")
        self.assertEqual(n, 1)
        self.assertEqual(sent[0]["title"], "Offer A$280: Monkey.D.Luffy OP05-119")
        self.assertTrue(any(m == "PATCH" and "r1" in p and b.get("notified_at") for m, p, b in calls))

    def test_store_not_set_up(self):
        def missing(*a, **k):
            raise RuntimeError("404")
        with mock.patch.object(restock_alerts, "sb", missing):
            self.assertEqual(restock_alerts.store_request_alerts("PEM"), 0)


if __name__ == "__main__":
    unittest.main()
