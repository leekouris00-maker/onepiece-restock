"""Push: 'a card you watch is in a deck that just won' — once per winning deck, recent winners only."""
import datetime
import json
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import push_alerts as pa

NOW = datetime.datetime(2026, 12, 2, 0, 0, tzinfo=datetime.timezone.utc)
META = {"decks": [
    {"id": "e1-1", "place": 1, "date": "2026-12-01", "leader": "Rocks.D.Xebec", "event": "[OP18] ChinoizeCup #143 TUESDAY",
     "cards": [["OP17-039", 1], ["OP17-050", 4], ["OP17-042", 4]]},
    {"id": "e1-2", "place": 2, "date": "2026-12-01", "leader": "Buggy", "event": "x", "cards": [["OP17-050", 4]]},
    {"id": "e9-1", "place": 1, "date": "2026-11-20", "leader": "Old", "event": "x", "cards": [["OP17-050", 4]]},   # too old
]}
CARDS = {"t:1": {"num": "OP17-050"}, "t:2": {"num": "OP01-001"}}


def setup():
    tmp = tempfile.mkdtemp()
    json.dump(META, open(os.path.join(tmp, "meta.json"), "w"))
    pa.HERE = tmp
    return tmp


def test_once_per_winner():
    tmp = setup()
    got = []
    deliver = lambda uid, p: got.append((uid, p)) or 1
    watch = [{"user_id": "u1", "card": "t:1"}, {"user_id": "u2", "card": "t:2"}, {"user_id": "u3", "card": "t:1"}]
    by_user = {"u1": [1], "u2": [1]}            # u3 has no phone
    assert pa.meta_alerts(CARDS, deliver, by_user, watch, NOW) == 1
    assert len(got) == 1 and got[0][0] == "u1"
    p = got[0][1]
    assert p["title"] == "Rocks.D.Xebec won ChinoizeCup #143", p["title"]
    assert "OP17-050" in p["body"] and p["url"].endswith("/topdeck/e1-1")
    assert json.load(open(os.path.join(tmp, "meta_alerts_sent.json"))) == ["e1-1"]
    got.clear()
    assert pa.meta_alerts(CARDS, deliver, by_user, watch, NOW) == 0 and not got     # not again
    shutil.rmtree(tmp)


def test_jp_watch():
    tmp = setup()
    json.dump({"cards": [["OP17-050_p1", "g", "OP17-050", "n", "SR", "", "", 0, ""]]}, open(os.path.join(tmp, "jp_catalog.json"), "w"))
    got = []
    n = pa.meta_alerts(CARDS, lambda uid, p: got.append(p) or 1, {"u1": [1]}, [{"user_id": "u1", "card": "j:OP17-050_p1"}], NOW)
    assert n == 1 and "OP17-050" in got[0]["body"]
    shutil.rmtree(tmp)


if __name__ == "__main__":
    test_once_per_winner(); print("ok once per winner")
    test_jp_watch(); print("ok jp watch")
