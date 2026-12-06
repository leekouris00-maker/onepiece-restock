"""Meta radar: keeps the top decklists (current format only), leader stats from every top-8 finish."""
import datetime
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import meta_radar as mr

NOW = datetime.datetime(2026, 12, 2, 2, 0, tzinfo=datetime.timezone.utc)


def ev(i, name, days, players=80, fmt=None):
    d = (NOW - datetime.timedelta(days=days)).strftime("%Y-%m-%dT19:00:00.000Z")
    return {"id": f"e{i}", "name": name, "date": d, "players": players, "format": fmt}


def deck(lead_num, extra):
    return {"leader": [{"count": 1, "set": lead_num[:4], "number": lead_num[5:], "name": "L"}],
            "character": [{"count": 4, "set": n[:4], "number": n[5:]} for n in extra]}


EVENTS = [
    ev(1, "[OP18] ChinoizeCup #143 TUESDAY", 1),
    ev(2, "[OP18] ChinoizeCup #142 MONDAY", 2),
    ev(3, "[EB05+EGB] ChinoizeCup #135", 3, fmt="EXTRA"),      # side format: skipped
    ev(4, "[EB05] ChinoizeCup #134 TUESDAY", 20),              # the 2 weeks before
    ev(5, "[OP18] tiny", 1, players=8),                         # too small
]
STANDINGS = {
    "e1": [
        {"placing": 1, "name": "ace", "record": {"wins": 6, "losses": 0, "ties": 0}, "deck": {"id": "xebec", "name": "Rocks.D.Xebec"},
         "decklist": deck("OP17-039", ["OP17-050", "OP17-042"])},
        {"placing": 2, "name": "bob", "deck": {"name": "Buggy"}, "decklist": None},      # no list: still counts for leaders
        {"placing": 9, "name": "cat", "deck": {"name": "Enel"}, "decklist": deck("OP15-058", ["OP15-078"])},  # outside top 8
    ],
    "e2": [
        {"placing": 1, "name": "dan", "deck": {"name": "Rocks.D.Xebec"}, "decklist": deck("OP17-039", ["OP17-050"])},
        {"placing": 3, "name": "eve", "deck": {"name": "Buggy"}, "decklist": deck("OP16-080", ["OP15-078"])},
    ],
    "e3": [{"placing": 1, "name": "x", "deck": {"name": "Nami"}, "decklist": deck("OP11-041", ["OP11-050"])}],
    "e4": [{"placing": 1, "name": "old", "deck": {"name": "Buggy"}, "decklist": deck("OP16-080", ["OP15-078", "OP09-078"])}],
}


PAIRINGS = {}


def fake_get(path):
    tid = path.split("/")[2]
    if path.endswith("/pairings"):
        return PAIRINGS.get(tid, [])
    return STANDINGS.get(tid, [])


def run():
    out = os.path.join(tempfile.mkdtemp(), "meta.json")
    mr.OUT = out
    mr.PAIRS = os.path.join(os.path.dirname(out), "meta_pairs.json")
    mr.build(EVENTS, fake_get, NOW)
    return json.load(open(out))


def test_format_tags():
    assert mr.fmt_of({"name": "[OP18] ChinoizeCup"}) == "OP18"
    assert mr.fmt_of({"name": "[EB05+EGB] x"}) is None
    assert mr.fmt_of({"name": "x", "format": "EXTRA"}) is None
    assert mr.fmt_of({"name": "Plain cup"}) == ""


def test_decks_kept():
    m = run()
    assert m["format"] == "OP18"
    ids = [d["id"] for d in m["decks"]]
    assert ids == ["e1-1", "e2-1", "e2-3"], ids          # newest first, then by placing; no EXTRA, no 9th, no old
    first = m["decks"][0]
    assert first["leader"] == "Rocks.D.Xebec" and first["record"] == "6-0" and first["player"] == "ace"
    assert first["cards"][0] == ["OP17-039", 1] and ["OP17-050", 4] in first["cards"] and first["total"] == 9
    assert first["url"].endswith("/tournament/e1/standings")


def test_leaders_count_finishes_without_lists():
    m = run()
    L = {l["name"]: l for l in m["leaders"]}
    assert L["Rocks.D.Xebec"]["wins"] == 2 and L["Rocks.D.Xebec"]["top8"] == 2 and L["Rocks.D.Xebec"]["lists"] == 2
    assert L["Buggy"]["top8"] == 2 and L["Buggy"]["lists"] == 1 and L["Buggy"]["prev"] == 1.0
    assert "Nami" not in L and "Enel" not in L
    assert m["finishes_now"] == 4 and m["finishes_before"] == 1


def test_rising_falling():
    m = run()
    rising = {r["num"] for r in m["rising"]}
    falling = {r["num"] for r in m["falling"]}
    assert "OP17-050" in rising and "OP09-078" in falling


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
            print("ok", k)


# ---- matchups (6 Dec 2026) ----
def test_games_of_reads_rounds():
    st = [{"player": "a1", "deck": {"name": "Buggy"}}, {"player": "b1", "deck": {"name": "Rocks.D.Xebec"}},
          {"player": "c1", "deck": {"name": "Buggy"}}, {"player": "d1", "deck": {}}]
    pr = [{"round": 1, "player1": "a1", "player2": "b1", "winner": "a1"},
          {"round": 2, "player1": "b1", "player2": "a1", "winner": "b1"},
          {"round": 3, "player1": "a1", "player2": "c1", "winner": 0},        # tie (a mirror)
          {"round": 4, "player1": "a1", "player2": "", "winner": "a1"},       # bye
          {"round": 5, "player1": "a1", "player2": "b1", "winner": -1},       # double loss
          {"round": 6, "player1": "a1", "player2": "d1", "winner": "a1"}]     # no deck type
    assert mr.games_of(st, pr) == [["Buggy", "Rocks.D.Xebec", 1], ["Rocks.D.Xebec", "Buggy", 1], ["Buggy", "Buggy", 0]]


def test_matchups_both_sides_no_mirrors():
    leaders = [{"name": "Buggy"}, {"name": "Rocks.D.Xebec"}, {"name": "Enel"}]
    pairs = {"e1": {"date": "2026-12-01", "games": [["Buggy", "Rocks.D.Xebec", 1], ["Rocks.D.Xebec", "Buggy", 1],
                                                    ["Buggy", "Rocks.D.Xebec", 1], ["Buggy", "Buggy", 1], ["Enel", "Nami", 0]]}}
    mu = mr.matchups(pairs, leaders, NOW, 28)
    rows = {(r["a"], r["b"]): (r["w"], r["l"], r["t"]) for r in mu["rows"]}
    assert rows[("Buggy", "Rocks.D.Xebec")] == (2, 1, 0)
    assert rows[("Rocks.D.Xebec", "Buggy")] == (1, 2, 0)
    assert ("Buggy", "Buggy") not in rows and mu["games"] == 4
    over = {o["name"]: (o["w"], o["l"], o["t"]) for o in mu["overall"]}
    assert over["Enel"] == (0, 0, 1) and "Nami" not in over


def test_pairings_fetched_once_and_saved():
    calls = []
    PAIRINGS["e2"] = [{"player1": "p1", "player2": "p2", "winner": "p1"}]      # e1 ended under 8 hours ago: not yet
    STANDINGS["e2"][0]["player"] = "p1"
    STANDINGS["e2"][1]["player"] = "p2"

    def get(path):
        calls.append(path)
        return fake_get(path)
    d = tempfile.mkdtemp()
    mr.OUT, mr.PAIRS = os.path.join(d, "meta.json"), os.path.join(d, "meta_pairs.json")
    mr.build(EVENTS, get, NOW)
    out = json.load(open(mr.OUT))
    assert out["matchups"]["games"] == 1
    assert {"a": "Rocks.D.Xebec", "b": "Buggy", "w": 1, "l": 0, "t": 0} in out["matchups"]["rows"]
    assert "/tournaments/e3/pairings" not in calls and "/tournaments/e4/pairings" not in calls   # side format, old format
    assert "/tournaments/e1/pairings" not in calls
    saved = json.load(open(mr.PAIRS))
    calls.clear()
    mr.build(EVENTS, get, NOW, saved)
    assert not [c for c in calls if c.endswith("/pairings") and c.split("/")[2] in saved]
    PAIRINGS.clear()
    STANDINGS["e2"][0].pop("player"); STANDINGS["e2"][1].pop("player")
