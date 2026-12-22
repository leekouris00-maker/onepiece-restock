"""Pro from more than one place (22 Dec 2026): an ended Stripe subscription must not replace App Store Pro,
and every SQL file that sets the `members` source rule must allow all six kinds. No network."""
import datetime
import glob
import os
import re
import sys
import unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)
import stripe_sync  # noqa: E402

NOW = datetime.datetime(2026, 12, 22, 2, 0, tzinfo=datetime.timezone.utc)
KINDS = {"stripe", "gift", "trial", "pass", "apple", "google"}


def stripe_row(uid, until):
    return {"user_id": uid, "source": "stripe", "until": until, "status": "x", "stripe_sub": "sub_" + uid}


class EndedStripe(unittest.TestCase):
    def keep(self, rows, current):
        return [r["user_id"] for r in stripe_sync.keep_other_memberships(rows, NOW, current)]

    def test_ended_stripe_leaves_running_apple(self):
        rows = [stripe_row("u1", "2026-12-20T00:00:00+00:00")]
        self.assertEqual(self.keep(rows, [{"user_id": "u1", "source": "apple", "until": "2027-01-20T00:00:00Z"}]), [])

    def test_ended_stripe_leaves_running_gift_trial_pass_google(self):
        for kind in ("gift", "trial", "pass", "google"):
            rows = [stripe_row("u1", "2026-12-20T00:00:00+00:00")]
            self.assertEqual(self.keep(rows, [{"user_id": "u1", "source": kind, "until": "2026-12-25T00:00:00+00:00"}]), [], kind)

    def test_ended_stripe_still_written_over_its_own_row(self):
        rows = [stripe_row("u1", "2026-12-20T00:00:00+00:00")]
        self.assertEqual(self.keep(rows, [{"user_id": "u1", "source": "stripe", "until": "2027-01-20T00:00:00+00:00"}]), ["u1"])

    def test_ended_stripe_written_when_other_membership_is_over(self):
        rows = [stripe_row("u1", "2026-12-20T00:00:00+00:00")]
        self.assertEqual(self.keep(rows, [{"user_id": "u1", "source": "apple", "until": "2026-12-01T00:00:00Z"}]), ["u1"])
        self.assertEqual(self.keep(rows, []), ["u1"])

    def test_live_stripe_always_written(self):
        rows = [stripe_row("u1", "2027-01-25T00:00:00+00:00"), stripe_row("u2", "2026-12-20T00:00:00+00:00")]
        cur = [{"user_id": "u1", "source": "apple", "until": "2027-06-01T00:00:00Z"},
               {"user_id": "u2", "source": "apple", "until": "2027-06-01T00:00:00Z"}]
        self.assertEqual(self.keep(rows, cur), ["u1"])

    def test_no_database_read_when_nothing_ended(self):
        rows = [stripe_row("u1", "2027-01-25T00:00:00+00:00")]
        self.assertEqual([r["user_id"] for r in stripe_sync.keep_other_memberships(rows, NOW)], ["u1"])   # current=None: would call the database


class SourceRule(unittest.TestCase):
    def test_every_file_that_sets_the_rule_allows_all_kinds(self):
        seen = 0
        for path in glob.glob(os.path.join(ROOT, "market-app", "supabase", "**", "*.sql"), recursive=True):
            for m in re.finditer(r"add constraint members_source_check\s+check \(source in \(([^)]*)\)\)", open(path, encoding="utf-8").read()):
                seen += 1
                self.assertEqual(set(re.findall(r"'(\w+)'", m.group(1))), KINDS, os.path.basename(path))
        self.assertGreaterEqual(seen, 3)

    def test_apple_sync_is_in_the_scheduled_workflow(self):
        wf = open(os.path.join(ROOT, ".github", "workflows", "stripe-sync.yml"), encoding="utf-8").read()
        self.assertIn("python iap_sync.py", wf)
        self.assertTrue(os.path.exists(os.path.join(ROOT, "iap_sync.py")))


if __name__ == "__main__":
    unittest.main()
