#!/usr/bin/env python3
"""Riftbound Meta Radar for OneMate (7 Dec 2026): what's winning in Riftbound tournaments, as riftbound_meta.json.

Same file layout as meta.json (meta_radar.py, One Piece), so the app's Meta tab, Top decks, card pages and
"Before it spikes" work the same way for Riftbound:
  leaders   share of top-8 finishes per Legend, last 14 days vs the 14 before
  rising / falling   cards whose share of top-8 decklists moved the most
  decks     the top-8 decklists themselves, for the Top decks page

Data: TopDeck.gg's free tournament API (https://topdeck.gg/docs/tournaments-v2), the biggest home of Riftbound
online and store events. It needs a free API key: make one at topdeck.gg/developers and save it as the repo secret
TOPDECK_KEY. Their terms ask for a visible credit and link, which the app shows ("Data: TopDeck.gg").
riftdecks.com is not used: its robots.txt forbids scraping by other deck sites.

Card names in decklists are turned into card numbers with riftbound_catalog.json (the regular printing of each name).
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
API = "https://topdeck.gg/api"
OUT = os.path.join(HERE, "riftbound_meta.json")
CATALOG = os.path.join(HERE, "riftbound_catalog.json")
MIN_PLAYERS, TOP, WINDOW, KEEP_DECKS = 16, 8, 14, 60
NUM = re.compile(r"\b((?:OGN|OGS|SFD|UNL|VEN|RAD|LGC|SGN|OPP|JDG|PR)-[A-Z]?\d{2,3})[A-Z*]?\b", re.I)


def norm(s):
    """Same as the app's normName: lower case, no brackets, ' - ' as ', ', only letters/digits/,/'."""
    s = re.sub(r"\s*\([^)]*\)", " ", str(s or "").lower())
    s = re.sub(r"\s+[-–—]\s+", ", ", s)
    s = re.sub(r"[^a-z0-9,' ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def name_index(cat):
    """normalised name -> card number of its regular printing (no alternate-art letter or signature star)."""
    rows = [r for r in cat.get("cards") or [] if r[5] == "card" and r[2]]
    rows.sort(key=lambda r: (bool(re.search(r"[a-z*]$", r[2])), len(r[2])))
    out = {}
    for r in rows:
        out.setdefault(norm(r[3]), r[2].upper())
    return out


def cards_in(decklist, names):
    """{card number: count} from whatever TopDeck gives: deckObj ({"Mainboard": {"Name": {"count": 3}}}) or text."""
    found = {}

    def add(label, n):
        m = NUM.search(str(label))
        k = m.group(1).upper() if m else names.get(norm(label))
        if k and n:
            found[k] = found.get(k, 0) + int(n)

    if isinstance(decklist, dict):
        for sect in decklist.values():
            items = sect.items() if isinstance(sect, dict) else ((None, v) for v in sect) if isinstance(sect, list) else ()
            for label, v in items:
                if isinstance(v, dict):
                    n = v.get("count") or v.get("qty") or v.get("quantity") or 1
                    lab = v.get("id") if NUM.search(str(v.get("id") or "")) else v.get("name") or label
                else:
                    n, lab = v, label
                add(lab or "", n if isinstance(n, int) else 1)
    elif isinstance(decklist, str):
        for line in decklist.replace("~~", "\n").splitlines():
            m = re.match(r"^\s*(\d{1,2})\s*[x×]?\s+(.+?)\s*$", line, re.I)
            if m:
                add(m.group(2), int(m.group(1)))
    return found


def post(path, body, key):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Authorization": key, "Content-Type": "application/json",
                                          "User-Agent": "OneMate/1.0 (+https://onemate.au/)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.loads(r.read().decode())
    time.sleep(2)
    return data


def write(out):
    json.dump(out, open(OUT, "w", encoding="utf-8"), indent=1, ensure_ascii=False)


def build(events, names, now):
    def age(t):
        try:
            return (now - datetime.datetime.fromtimestamp(int(t.get("startDate") or 0), datetime.timezone.utc)).days
        except Exception:
            return 999
    windows = {"now": [], "before": []}
    places = {"now": [], "before": []}
    decks, used, shown = [], 0, False
    for t in sorted(events, key=lambda t: -(t.get("startDate") or 0)):
        st = t.get("standings") or []
        if len(st) < MIN_PLAYERS or age(t) >= WINDOW * 2:
            continue
        used += 1
        w = "now" if age(t) < WINDOW else "before"
        date = datetime.datetime.fromtimestamp(int(t["startDate"]), datetime.timezone.utc).strftime("%Y-%m-%d")
        for i, s in enumerate(st[:TOP]):
            place = s.get("standing") or i + 1
            lead = (s.get("leader") or s.get("archetype") or "").strip()
            if lead:
                places[w].append({"leader": lead, "place": place})
            cs = cards_in(s.get("deckObj") or s.get("decklist"), names)
            if not cs:
                if (s.get("deckObj") or s.get("decklist")) and not shown:
                    print("  sample decklist (no cards found):", json.dumps(s.get("deckObj") or s.get("decklist"))[:600])
                    shown = True
                continue
            windows[w].append({"leader": lead or "Unknown", "cards": cs})
            if w == "now":
                decks.append({"id": f"{t.get('TID')}-{place}", "event": t.get("tournamentName") or "", "event_id": t.get("TID"),
                              "date": date, "players": len(st), "format": t.get("format") or "", "place": place,
                              "player": s.get("name") or "", "record": f"{s.get('wins', 0)}-{s.get('losses', 0)}" + (f"-{s['draws']}" if s.get("draws") else ""),
                              "leader": lead or "Unknown", "deck_id": "", "cards": [[k, v] for k, v in cs.items()],
                              "total": sum(cs.values()), "url": f"https://topdeck.gg/event/{t.get('TID')}"})

    def shares(ds, key):
        tot = len(ds) or 1
        out = {}
        for d in ds:
            for k in key(d):
                out[k] = out.get(k, 0) + 1
        return {k: v / tot for k, v in out.items()}
    cn, cb = shares(windows["now"], lambda d: d["cards"].keys()), shares(windows["before"], lambda d: d["cards"].keys())
    moves = [{"num": k, "rate": round(cn.get(k, 0), 3), "prev": round(cb.get(k, 0), 3), "delta": round(cn.get(k, 0) - cb.get(k, 0), 3)}
             for k in set(cn) | set(cb) if max(cn.get(k, 0), cb.get(k, 0)) >= 0.1]
    ln, lb = shares(places["now"], lambda d: [d["leader"]]), shares(places["before"], lambda d: [d["leader"]])
    wins, tops = {}, {}
    for p in places["now"]:
        tops[p["leader"]] = tops.get(p["leader"], 0) + 1
        if p["place"] == 1:
            wins[p["leader"]] = wins.get(p["leader"], 0) + 1
    leaders = sorted(({"name": k, "share": round(v, 3), "prev": round(lb.get(k, 0), 3), "top8": tops.get(k, 0), "wins": wins.get(k, 0),
                       "lists": sum(1 for d in decks if d["leader"] == k)} for k, v in ln.items()), key=lambda x: (-x["share"], -x["wins"]))[:16]
    decks.sort(key=lambda d: (d["date"], -d["place"]), reverse=True)
    return {
        "updated": now.isoformat(timespec="seconds"), "source": "TopDeck.gg", "source_url": "https://topdeck.gg/",
        "source_note": "online and store events on TopDeck.gg; events elsewhere aren't included",
        "window_days": WINDOW, "top": TOP, "min_players": MIN_PLAYERS, "format": "Constructed",
        "events": used, "decks_now": len(windows["now"]), "decks_before": len(windows["before"]),
        "finishes_now": len(places["now"]), "finishes_before": len(places["before"]),
        "leaders": leaders, "rising": sorted([m for m in moves if m["delta"] > 0.05], key=lambda m: -m["delta"])[:15],
        "falling": sorted([m for m in moves if m["delta"] < -0.05], key=lambda m: m["delta"])[:10],
        "decks": decks[:KEEP_DECKS], "matchups": {"rows": [], "games": 0},
        "note": "Online and store tournaments on TopDeck.gg.",
    }


def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    key = os.environ.get("TOPDECK_KEY", "").strip()
    if not key:
        msg = "Riftbound meta needs a free TopDeck.gg API key (repo secret TOPDECK_KEY)."
        print("::warning::" + msg)
        if not os.path.exists(OUT):
            write({"updated": now.isoformat(timespec="seconds"), "error": msg})
        return 0
    try:
        names = name_index(json.load(open(CATALOG, encoding="utf-8")))
    except (OSError, ValueError):
        names = {}
    try:
        events = post("/v2/tournaments", {"game": "Riftbound", "format": "Constructed", "last": WINDOW * 2, "participantMin": MIN_PLAYERS,
                                          "columns": ["name", "decklist", "wins", "losses", "draws"]}, key)
    except urllib.error.HTTPError as e:
        print(f"::warning::TopDeck.gg refused the request ({e.code}): check the TOPDECK_KEY secret")
        return 0
    except Exception as e:  # noqa: BLE001
        print(f"::warning::TopDeck.gg not reachable: {e}")
        return 0
    if os.environ.get("RB_META_DEBUG"):        # what TopDeck sends, for checking the parser (no player data kept)
        sample = events[0] if isinstance(events, list) and events else events
        st = (sample.get("standings") or [None])[0] if isinstance(sample, dict) else None
        print("DEBUG tournament keys:", sorted(sample.keys()) if isinstance(sample, dict) else type(sample).__name__)
        print("DEBUG standing keys:", sorted(st.keys()) if isinstance(st, dict) else st)
        if isinstance(st, dict):
            print("DEBUG decklist:", json.dumps(st.get("decklist"))[:700])
            print("DEBUG deckObj:", json.dumps(st.get("deckObj"))[:900])
            print("DEBUG leader:", st.get("leader"), "| standing:", st.get("standing"))
        print("DEBUG sizes:", [len(t.get("standings") or []) for t in events[:15]] if isinstance(events, list) else None)
    events = events if isinstance(events, list) else []
    print(f"{len(events)} Riftbound Constructed tournaments on TopDeck.gg in the last {WINDOW * 2} days")
    out = build(events, names, now)
    write(out)
    print(f"wrote riftbound_meta.json: {out['events']} events, {out['finishes_now']} top-{TOP} finishes, {len(out['decks'])} decklists, "
          f"{len(out['rising'])} rising cards")
    return 0


if __name__ == "__main__":
    sys.exit(main())
