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
    assert "OP17-050" in rising and m["card_basis"] == "field"
    assert m["field_before"] == 0 and m["falling"] == []         # the 2 weeks before were another format: no field


# ---- field basis (12 Dec 2026): every player's leader x the leader's published lists ----
def player(place, lead_num, name, cards=None):
    return {"placing": place, "name": f"p{place}", "deck": {"id": lead_num, "name": name},
            "decklist": deck(lead_num, cards) if cards is not None else None}


def run_field(events, standings):
    out = os.path.join(tempfile.mkdtemp(), "meta.json")
    mr.OUT, mr.PAIRS = out, os.path.join(os.path.dirname(out), "meta_pairs.json")
    mr.build(events, lambda p: [] if p.endswith("/pairings") else standings.get(p.split("/")[2], []), NOW)
    return json.load(open(out))


def test_field_shares_move_cards_without_new_lists():
    # before: 6 Gunko, 2 Franky; now: 2 Gunko, 6 Franky. Only the old event published lists (pooled profiles).
    evs = [ev("a", "[OP18] cup now", 2, players=8), ev("b", "[OP18] cup before", 20, players=8)]
    st = {"ea": [player(i, "OP18-060", "Saint Gunko") for i in (1, 2)] + [player(i, "OP18-021", "Franky") for i in range(3, 9)],
          "eb": [player(i, "OP18-060", "Saint Gunko", ["OP18-084"]) for i in range(1, 7)]
                + [player(7, "OP18-021", "Franky", ["OP18-061", "EB02-017"]), player(8, "OP18-021", "Franky", ["OP18-061"])]}
    m = run_field(evs, st)
    assert m["field_now"] == 8 and m["field_before"] == 8 and m["lists_now"] == 0 and m["lists_before"] == 8
    assert m["coverage_now"] == 1.0
    up = {r["num"]: r for r in m["rising"]}
    down = {r["num"]: r for r in m["falling"]}
    assert up["OP18-061"]["rate"] == 0.75 and up["OP18-061"]["prev"] == 0.25
    assert up["EB02-017"]["rate"] == 0.375 and up["EB02-017"]["prev"] == 0.125      # in half of Franky's lists
    assert down["OP18-084"]["rate"] == 0.25 and down["OP18-084"]["prev"] == 0.75
    fl = {l["id"]: l for l in m["field_leaders"]}
    assert fl["OP18-021"]["name"] == "Franky" and fl["OP18-021"]["share"] == 0.75 and fl["OP18-021"]["prev"] == 0.25
    assert m["decks"] == []                                      # 8-player events: not "top decks"


def test_separate_profiles_need_five_lists_each_side():
    field = {"now": {"X": 10}, "before": {"X": 10}}
    five_new = [{"A", "NEW"}] * 5
    five_old = [{"A", "OLD"}] * 5
    r = mr.field_rates(field, {"now": {"X": five_new}, "before": {"X": five_old}})
    assert r["now"]["NEW"] == 1.0 and "NEW" not in r["before"] and r["before"]["OLD"] == 1.0
    r = mr.field_rates(field, {"now": {"X": five_new[:4]}, "before": {"X": five_old}})     # 4 new lists: pooled
    assert r["now"] == r["before"] and abs(r["now"]["NEW"] - 4 / 9) < 1e-9


def test_leaders_without_lists_lower_coverage():
    r = mr.field_rates({"now": {"X": 3, "Y": 1}, "before": {}}, {"now": {"X": [{"A"}]}, "before": {}})
    assert r["coverage"]["now"] == 0.75 and r["now"]["A"] == 0.75 and r["coverage"]["before"] == 0


def test_lead_key():
    assert mr.lead_key({"id": "OP18-060", "name": "Saint Gunko"}) == "OP18-060"
    assert mr.lead_key({"id": "xebec", "name": "Rocks.D.Xebec"}) == "Rocks.D.Xebec"
    assert mr.lead_key({"name": "Buggy"}) == "Buggy" and mr.lead_key({}) == ""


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
