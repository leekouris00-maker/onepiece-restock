"""Binder photo phone notifications: new photos → one notification to the owner for the batch, once."""
import datetime
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import restock_alerts as ra

NOW = datetime.datetime(2026, 12, 18, 10, 0, tzinfo=datetime.timezone.utc)


def run(new, subs=None, missing=False, gone=False, dry=False):
    calls, pushes = [], []

    def fake_sb(method, path, body=None, prefer=None):
        calls.append((method, path, body))
        if method == "GET" and path.startswith("trade_proofs"):
            if missing:
                raise RuntimeError("42P01 relation trade_proofs does not exist")
            return new
        if path.startswith("owners"):
            return [{"user_id": "O"}]
        if path.startswith("push_subs") and method == "GET":
            return subs if subs is not None else [{"endpoint": "e1", "user_id": "O", "sub": {"x": 1}}, {"endpoint": "e/2", "user_id": "O", "sub": {"x": 2}}]
        return []

    was = ra.sb, ra.send
    ra.sb, ra.send = fake_sb, lambda pem, sub, payload: pushes.append((sub, payload)) or ("gone" if gone else "ok")
    try:
        n = ra.binder_photo_alerts("pem", dry=dry, now=NOW)
    finally:
        ra.sb, ra.send = was
    return n, calls, pushes


def test_nothing_new_sends_nothing():
    n, calls, pushes = run([])
    assert n == 0 and not pushes and not any(m == "PATCH" for m, _, _ in calls)


def test_table_missing_is_quiet():
    n, calls, pushes = run([], missing=True)
    assert n == 0 and not pushes


def test_one_notification_for_the_batch_then_marked():
    n, calls, pushes = run([{"user_id": "A"}, {"user_id": "B"}])
    assert n == 2 and len(pushes) == 2                       # the owner's two phones, one notification each
    assert pushes[0][1]["title"] == "2 binder photos to look at" and pushes[0][1]["url"].endswith("stats")
    patch = [c for c in calls if c[0] == "PATCH"]
    assert len(patch) == 1 and "user_id=in.(A,B)" in patch[0][1] and patch[0][2] == {"notified_at": NOW.isoformat()}


def test_one_photo_wording_and_dead_phone_removed():
    n, calls, pushes = run([{"user_id": "A"}], gone=True)
    assert n == 0 and pushes[0][1]["title"] == "Binder photo to look at"
    assert any(m == "DELETE" and "e%2F2" in p for m, p, _ in calls)
    assert any(m == "PATCH" for m, _, _ in calls)             # still marked, so it doesn't repeat every 5 minutes


def test_dry_run_changes_nothing():
    n, calls, pushes = run([{"user_id": "A"}], dry=True)
    assert n == 0 and not pushes and not any(m in ("PATCH", "DELETE") for m, _, _ in calls)
