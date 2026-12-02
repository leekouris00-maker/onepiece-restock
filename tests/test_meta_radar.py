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


def fake_get(path):
    tid = path.split("/")[2]
    return STANDINGS.get(tid, [])


def run():
    out = os.path.join(tempfile.mkdtemp(), "meta.json")
    mr.OUT = out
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
