"""Trade request phone notifications: new request → the person asked; answer → the person asking. Once each."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import restock_alerts as ra

calls, pushes = [], []


def fake_sb(method, path, body=None, prefer=None):
    calls.append((method, path, body))
    if method == "GET" and path.startswith("trade_requests?select=id,to_user"):
        return [{"id": "r1", "to_user": "A", "from_name": "Bo", "items": [{"name": "Mamaragan"}, {"name": "Kaido"}], "cash": 20, "message": "Swap?"}]
    if method == "GET" and path.startswith("trade_requests?select=id,from_user"):
        return [{"id": "r2", "from_user": "C", "list_id": "aaaaaaaaaaaa", "status": "accepted", "reply": "Clayton Sat?"}]
    if path.startswith("push_subs"):
        return [{"endpoint": "e1", "user_id": "A", "sub": {"x": 1}}, {"endpoint": "e2", "user_id": "C", "sub": {"x": 2}}]
    if path.startswith("trade_lists"):
        return [{"id": "aaaaaaaaaaaa", "name": "Lee"}]
    return []


def test_alerts():
    old = ra.sb, ra.send
    ra.sb, ra.send = fake_sb, lambda pem, sub, payload: pushes.append((sub, payload)) or "ok"
    try:
        n = ra.trade_request_alerts("pem")
    finally:
        ra.sb, ra.send = old
    assert n == 2
    (s1, p1), (s2, p2) = pushes
    assert s1 == {"x": 1} and p1["title"] == "Trade request from Bo" and "Mamaragan + 1 more + A$20" in p1["body"] and p1["url"].endswith("/trades")
    assert s2 == {"x": 2} and p2["title"] == "Lee accepted your trade request" and p2["body"] == "Clayton Sat?"
    patched = [(p, b) for m, p, b in calls if m == "PATCH"]
    assert ("trade_requests?id=eq.r1", "notified_at") in [(p, list(b)[0]) for p, b in patched]
    assert ("trade_requests?id=eq.r2", "answer_notified_at") in [(p, list(b)[0]) for p, b in patched]


if __name__ == "__main__":
    test_alerts(); print("ok trade alerts")
