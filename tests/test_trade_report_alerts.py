"""Trade report phone notifications: each new report → the owner, once; still open 12 hours later → once more."""
import datetime
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import restock_alerts as ra

NOW = datetime.datetime(2026, 12, 17, 10, 0, tzinfo=datetime.timezone.utc)


def run(new, old, owners=("O",), subs=None, missing=False, gone=False, dry=False):
    calls, pushes = [], []

    def fake_sb(method, path, body=None, prefer=None):
        calls.append((method, path, body))
        if method == "GET" and path.startswith("trade_reports") and "notified_at=is.null" in path:
            if missing:
                raise RuntimeError("42703 column trade_reports.notified_at does not exist")
            return new
        if method == "GET" and path.startswith("trade_reports"):
            return old
        if path.startswith("owners"):
            return [{"user_id": o} for o in owners]
        if path.startswith("push_subs") and method == "GET":
            return subs if subs is not None else [{"endpoint": "e1", "user_id": "O", "sub": {"x": 1}}, {"endpoint": "e/2", "user_id": "O", "sub": {"x": 2}}]
        return []

    was = ra.sb, ra.send
    ra.sb, ra.send = fake_sb, lambda pem, sub, payload: pushes.append((sub, payload)) or ("gone" if gone else "ok")
    try:
        n = ra.trade_report_alerts("pem", dry=dry, now=NOW)
    finally:
        ra.sb, ra.send = was
    return n, calls, pushes


R1 = {"id": "rep1", "reason": "Scam or fake cards", "note": "asked for money first", "said": {"name": "Rude Roger"}, "created_at": "2026-12-17T09:58:00+00:00"}
R2 = {"id": "rep2", "reason": "Rude or abusive", "note": None, "said": {}, "created_at": "2026-12-16T20:00:00+00:00"}


def test_new_report_goes_to_the_owner_once():
    n, calls, pushes = run([R1], [])
    assert n == 2 and len(pushes) == 2                      # both of the owner's devices
    p = pushes[0][1]
    assert p["title"] == "Trade report: Rude Roger" and p["body"].startswith("Scam or fake cards. asked for money first")
    assert p["url"].endswith("/stats") and p["tag"] == "report-rep1"
    assert [(pth, list(b)) for m, pth, b in calls if m == "PATCH"] == [("trade_reports?id=eq.rep1", ["notified_at"])]
    assert any("owners" in pth for _, pth, _ in calls) and any("user_id=in.(O)" in pth for _, pth, _ in calls)


def test_still_open_after_twelve_hours_reminds_once():
    n, calls, pushes = run([], [R2])
    assert n == 2 and pushes[0][1]["title"] == "Still open after 12 hours: report of a trader" and pushes[0][1]["body"] == "Rude or abusive"
    assert [(pth, list(b)) for m, pth, b in calls if m == "PATCH"] == [("trade_reports?id=eq.rep2", ["reminded_at"])]
    asked = [pth for m, pth, _ in calls if m == "GET" and pth.startswith("trade_reports") and "reminded_at=is.null" in pth][0]
    assert "done=eq.false" in asked and "notified_at=not.is.null" in asked and "created_at=lt.2026-12-16T22%3A00%3A00" in asked


def test_nothing_new_asks_nothing_more():
    n, calls, pushes = run([], [])
    assert n == 0 and not pushes and not any(pth.startswith(("owners", "push_subs")) for _, pth, _ in calls)


def test_before_the_sql_is_run_it_is_quiet():
    n, calls, pushes = run([R1], [], missing=True)
    assert n == 0 and not pushes and not [c for c in calls if c[0] == "PATCH"]


def test_no_owner_device_still_marks_it():
    n, calls, pushes = run([R1], [], subs=[])
    assert n == 0 and not pushes and [pth for m, pth, _ in calls if m == "PATCH"] == ["trade_reports?id=eq.rep1"]


def test_dead_device_is_removed_and_dry_run_sends_nothing():
    n, calls, pushes = run([R1], [], gone=True)
    assert n == 0 and [pth for m, pth, _ in calls if m == "DELETE"] == ["push_subs?endpoint=eq.e1", "push_subs?endpoint=eq.e%2F2"]
    n, calls, pushes = run([R1], [R2], dry=True)
    assert n == 0 and not pushes and not [c for c in calls if c[0] in ("PATCH", "DELETE")]


if __name__ == "__main__":
    for k, v in list(globals().items()):
        if k.startswith("test_"):
            v()
    print("ok trade report alerts")
