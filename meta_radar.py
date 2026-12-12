#!/usr/bin/env python3
"""Meta Radar: what's winning in One Piece tournaments on Limitless TCG, for the OneMate app.

Reads recent One Piece (game=OP) tournaments from the Limitless TCG API, takes the top 8 decklists of each
event with 16+ players, and compares the last 14 days with the 14 days before:
  - leaders: share of top-8 decks per leader / deck type
  - rising / falling: cards whose share of top-8 decklists moved the most
  - decks: the top-8 decklists themselves (current format only), for the app's Top decks page
  - matchups (6 Dec 2026): leader vs leader results from every round of current-format events in the last
    28 days (all players, not just the top 8), from /pairings + each player's deck in /standings. An event's
    games are saved in meta_pairs.json once it's over, so each event's pairings are fetched only once.
  - rising / falling (12 Dec 2026, "field" basis): most big events (the ChinoizeCups) publish every player's
    leader but no decklists, so card play is ESTIMATED across the whole field: for each card,
    sum over leaders of (that leader's share of all players) x (share of that leader's published lists playing
    the card). Leader profiles use every published list of the current format (any placing, any event size);
    a leader gets a separate profile per fortnight only when both fortnights have 5+ lists, otherwise one pooled
    profile, so a thin sample can't fake a card move. coverage_now = share of players whose leader has a profile.
Writes meta.json (the app shows it on the Ban & Meta page, Top decks, card pages and the Morning Log).
Side formats (EXTRA, "[EB05+EGB]") are left out so they don't skew the main meta.

Data: Limitless TCG (https://play.limitlesstcg.com), credited in the app. Optional secret LIMITLESS_KEY
(their docs say an access key is needed for the API; it's sent as X-Access-Key if set).
Gentle on their servers: one request every ~6.5 s (well under 50 per 5 minutes), at most ~40 requests a run.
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
API = "https://play.limitlesstcg.com/api"
OUT = os.path.join(HERE, "meta.json")
PAIRS = os.path.join(HERE, "meta_pairs.json")     # event id -> {"date", "games": [[leader A, leader B, 1|2|0]]}
MATCH_MIN = 5                                      # games before the app shows a matchup win rate
CARD = re.compile(r"(?<![A-Z0-9])((?:OP|ST|EB|PRB)\d{2}-\d{3}|P-\d{3})(?![0-9])", re.I)
MIN_PLAYERS, TOP, WINDOW, MAX_EVENTS = 16, 8, 14, 40
FIELD_MIN = 4          # players: smaller events still count toward the field and the leader profiles
PROFILE_MIN = 5        # published lists a leader needs in BOTH fortnights for separate before/now profiles
MOVE_MIN, RATE_MIN = 0.02, 0.05    # a mover changes 2+ points and is in 5%+ of decks in one of the fortnights


def get(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "OnePieceMarket/1.0 (+https://onemate.au/)", "Accept": "application/json"})
    if os.environ.get("LIMITLESS_KEY"):
        req.add_header("X-Access-Key", os.environ["LIMITLESS_KEY"].strip())
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.loads(r.read().decode())
    time.sleep(6.5)
    return data


def cards_in(decklist):
    """Card numbers + counts from a decklist, whatever shape Limitless uses for One Piece."""
    found = {}
    def walk(x, count=None):
        if isinstance(x, dict):
            n = x.get("count") or x.get("amount") or x.get("qty")
            st, nu = x.get("set") or x.get("set_code"), x.get("number") or x.get("num")
            if isinstance(st, str) and nu is not None and not CARD.search(str(nu)):
                k = f"{st.upper()}-{str(nu).zfill(3)}" if re.match(r"^(OP|ST|EB|PRB)\d{2}$", st, re.I) else None
                if k:
                    found[k] = max(found.get(k, 0), n if isinstance(n, int) else 1)
            for v in x.values():
                walk(v, n if isinstance(n, int) else count)
        elif isinstance(x, list):
            for v in x:
                walk(v, count)
        elif isinstance(x, str):
            for m in CARD.finditer(x):
                k = m.group(1).upper()
                found[k] = max(found.get(k, 0), count or 1)
    walk(decklist)
    return found


FMT = re.compile(r"^\s*\[([A-Z0-9+ ]+)\]")
KEEP_DECKS = 60


def fmt_of(t):
    """The format tag Limitless organisers put in the name, e.g. "[OP18] ChinoizeCup #142" -> "OP18".
    None for side formats (EXTRA, "[EB05+EGB]") that shouldn't be mixed into the main meta."""
    if (t.get("format") or "").upper() == "EXTRA":
        return None
    m = FMT.match(t.get("name") or "")
    if not m:
        return ""
    tag = m.group(1).strip().upper()
    return None if "+" in tag or " " in tag else tag


def record(s):
    r = s.get("record") or {}
    try:
        return "-".join(str(int(r.get(k) or 0)) for k in ("wins", "losses", "ties")).removesuffix("-0")
    except Exception:
        return ""


def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    try:
        events = []
        for page in (1, 2):
            batch = get(f"/tournaments?game=OP&limit=50&page={page}")
            if not isinstance(batch, list) or not batch:
                break
            events += batch
        print(f"{len(events)} One Piece tournaments listed")
    except urllib.error.HTTPError as e:
        msg = f"Limitless API refused the request ({e.code}). It may need an access key: add LIMITLESS_KEY as a repo secret."
        print("::warning::" + msg)
        json.dump({"updated": now.isoformat(timespec="seconds"), "error": msg}, open(OUT, "w"), indent=1)
        return 0
    except Exception as e:
        print(f"::warning::Limitless not reachable: {e}")
        return 0
    pairs = json.load(open(PAIRS, encoding="utf-8")) if os.path.exists(PAIRS) else {}
    return build(events, get, now, pairs)


def games_of(standings, pairings):
    """[[leader A, leader B, result]] for one event: result 1 = A won, 2 = B won, 0 = tie.
    Byes, double losses and players without a deck type are left out."""
    lead = {}
    for s in standings if isinstance(standings, list) else []:
        d = s.get("deck") or {}
        name = d.get("name") or d.get("id")
        if s.get("player") and name:
            lead[str(s["player"])] = name
    out = []
    for m in pairings if isinstance(pairings, list) else []:
        a, b, w = str(m.get("player1") or ""), str(m.get("player2") or ""), m.get("winner")
        if not a or not b or a not in lead or b not in lead or w in (-1, "-1", None):
            continue
        r = 0 if w in (0, "0") else 1 if str(w) == a else 2 if str(w) == b else None
        if r is not None:
            out.append([lead[a], lead[b], r])
    return out


def matchups(pairs, leaders, now, days):
    """Leader vs leader for the leaders shown in the app: wins, losses, ties from A's side. Mirrors left out."""
    names = [l["name"] for l in leaders[:8]]
    keep = set(names)
    tally, overall = {}, {}
    n = 0
    for ev_ in pairs.values():
        for a, b, r in ev_.get("games") or []:
            if a == b:
                continue
            n += 1
            for x, y, res in ((a, b, r), (b, a, {1: 2, 2: 1, 0: 0}[r])):
                o = overall.setdefault(x, [0, 0, 0])
                o[{1: 0, 2: 1, 0: 2}[res]] += 1
                if x in keep and y in keep:
                    t = tally.setdefault((x, y), [0, 0, 0])
                    t[{1: 0, 2: 1, 0: 2}[res]] += 1
    rows = [{"a": a, "b": b, "w": w, "l": l, "t": t} for (a, b), (w, l, t) in sorted(tally.items())]
    return {"days": days, "games": n, "min": MATCH_MIN, "leaders": names, "rows": rows,
            "overall": [{"name": k, "w": v[0], "l": v[1], "t": v[2]} for k, v in overall.items() if k in keep]}


def build(events, get, now, pairs=None):
    pairs = dict(pairs or {})
    def age(t):
        try:
            return (now - datetime.datetime.fromisoformat(t["date"].replace("Z", "+00:00"))).days
        except Exception:
            return 999

    def hours(t):
        try:
            return (now - datetime.datetime.fromisoformat(t["date"].replace("Z", "+00:00"))).total_seconds() / 3600
        except Exception:
            return 0
    use = [t for t in events if (t.get("players") or 0) >= FIELD_MIN and age(t) < WINDOW * 2 and fmt_of(t) is not None]
    use.sort(key=lambda t: t["date"], reverse=True)
    use = use[:MAX_EVENTS]
    # the current format = the tag on the newest tagged event (e.g. OP18 once the new set is legal)
    current = next((fmt_of(t) for t in use if fmt_of(t)), "")
    big = sum(1 for t in use if (t.get("players") or 0) >= MIN_PLAYERS)
    print(f"{len(use)} events with {FIELD_MIN}+ players ({big} with {MIN_PLAYERS}+) in the last {WINDOW * 2} days; "
          f"current format {current or '?'}")

    windows = {"now": [], "before": []}      # top-8 decklists (cards), for the Top decks page counts
    places = {"now": [], "before": []}       # every top-8 finish with a deck name, list or not (leader shares)
    decks = []                               # the decklists themselves, for the Top decks page
    field = {"now": {}, "before": {}}        # leader key -> players (every player, current format)
    lists = {"now": {}, "before": {}}        # leader key -> [set of card numbers] (every published list)
    names = {}                               # leader key -> name
    shown = [False]
    for t in use:
        try:
            st = get(f"/tournaments/{t['id']}/standings")
        except Exception as e:
            print(f"  {t['name']}: standings failed ({e})")
            continue
        w = "now" if age(t) < WINDOW else "before"
        cur = fmt_of(t) in ("", current)
        is_big = (t.get("players") or 0) >= MIN_PLAYERS
        # every round of current-format events, for matchups (fetched once per event: results don't change)
        if is_big and t["id"] not in pairs and cur and hours(t) >= 8:      # over by now
            try:
                pairs[t["id"]] = {"date": t["date"][:10], "games": games_of(st, get(f"/tournaments/{t['id']}/pairings"))}
            except Exception as e:
                print(f"  {t['name']}: pairings failed ({e})")
        nl = 0
        for s in st if isinstance(st, list) else []:
            if not cur:
                break
            key = lead_key(s.get("deck") or {})
            if not key:
                continue
            names.setdefault(key, (s.get("deck") or {}).get("name") or key)
            field[w][key] = field[w].get(key, 0) + 1
            if s.get("decklist"):
                cs = cards_in(s["decklist"])
                if cs:
                    lists[w].setdefault(key, []).append(set(cs))
                    nl += 1
        n = 0
        for s in st if isinstance(st, list) and is_big else []:
            if not s.get("placing") or s["placing"] > TOP:
                continue
            deck = s.get("deck") or {}
            lead = deck.get("name") or deck.get("id") or ""
            if lead:
                places[w].append({"leader": lead, "place": s["placing"]})
            if not s.get("decklist"):
                continue
            cs = cards_in(s["decklist"])
            if not cs and not shown[0]:
                print("  sample decklist (no card numbers found):", json.dumps(s["decklist"])[:600])
                shown[0] = True
            if not cs:
                continue
            windows[w].append({"leader": lead or "Unknown", "cards": cs})
            n += 1
            if w == "now" and (not current or fmt_of(t) in ("", current)):
                player = s.get("name") or s.get("player") or ""
                decks.append({
                    "id": f"{t['id']}-{s['placing']}", "event": t.get("name") or "", "event_id": t["id"],
                    "date": t["date"][:10], "players": t.get("players") or 0, "format": fmt_of(t) or current,
                    "place": s["placing"], "player": player, "record": record(s),
                    "leader": lead or "Unknown", "deck_id": deck.get("id") or "",
                    "cards": [[k, v] for k, v in cs.items()], "total": sum(cs.values()),
                    "url": f"https://play.limitlesstcg.com/tournament/{t['id']}/standings",
                })
        print(f"  {t['date'][:10]} {fmt_of(t) or '-':5} {t['name'][:50]} ({t['players']} players): "
              f"{n} top decklists, {nl} published lists")

    def shares(decks_, key):
        tot = len(decks_) or 1
        out = {}
        for d in decks_:
            for k in key(d):
                out[k] = out.get(k, 0) + 1
        return {k: v / tot for k, v in out.items()}
    now_d, before_d = windows["now"], windows["before"]
    est = field_rates(field, lists)
    card_now, card_before = est["now"], est["before"]
    moves = []
    for k in set(card_now) | set(card_before):
        a, b = card_now.get(k, 0), card_before.get(k, 0)
        if max(a, b) >= RATE_MIN:
            moves.append({"num": k, "rate": round(a, 3), "prev": round(b, 3), "delta": round(a - b, 3)})
    rising = sorted([m for m in moves if m["delta"] >= MOVE_MIN], key=lambda m: (-m["delta"], m["num"]))[:15]
    falling = sorted([m for m in moves if m["delta"] <= -MOVE_MIN], key=lambda m: (m["delta"], m["num"]))[:10]
    tot = {w: sum(field[w].values()) for w in field}
    field_leaders = sorted(({"id": k, "name": names.get(k, k), "share": round(v / (tot["now"] or 1), 3),
                             "prev": round(field["before"].get(k, 0) / (tot["before"] or 1), 3), "players": v}
                            for k, v in field["now"].items()), key=lambda x: -x["share"])[:16]

    # leaders: share of top-8 finishes (with or without a public list), wins, and the move from the 2 weeks before
    lead_now = shares(places["now"], lambda d: [d["leader"]])
    lead_before = shares(places["before"], lambda d: [d["leader"]])
    wins, tops = {}, {}
    for p in places["now"]:
        tops[p["leader"]] = tops.get(p["leader"], 0) + 1
        if p["place"] == 1:
            wins[p["leader"]] = wins.get(p["leader"], 0) + 1
    leaders = sorted(({"name": k, "share": round(v, 3), "prev": round(lead_before.get(k, 0), 3),
                       "top8": tops.get(k, 0), "wins": wins.get(k, 0), "lists": sum(1 for d in decks if d["leader"] == k)}
                      for k, v in lead_now.items()), key=lambda x: (-x["share"], -x["wins"]))[:16]

    decks.sort(key=lambda d: (d["date"], -d["place"]), reverse=True)
    # matchups: only events still in the 4-week window, and only the current format's
    cutoff = (now - datetime.timedelta(days=WINDOW * 2)).strftime("%Y-%m-%d")
    fmt_ok = {t["id"] for t in use if fmt_of(t) in ("", current)}
    pairs = {k: v for k, v in pairs.items() if v.get("date", "") >= cutoff and (k in fmt_ok or k not in {t["id"] for t in use})}
    mu = matchups({k: v for k, v in pairs.items() if k in fmt_ok}, leaders, now, WINDOW * 2)
    json.dump(pairs, open(PAIRS, "w", encoding="utf-8"), separators=(",", ":"))
    out = {
        "updated": now.isoformat(timespec="seconds"), "source": "Limitless TCG", "source_url": "https://play.limitlesstcg.com/tournaments?game=OP",
        "window_days": WINDOW, "top": TOP, "min_players": MIN_PLAYERS, "format": current,
        "events": len(use), "decks_now": len(now_d), "decks_before": len(before_d),
        "finishes_now": len(places["now"]), "finishes_before": len(places["before"]),
        "card_basis": "field", "field_now": tot["now"], "field_before": tot["before"],
        "lists_now": sum(len(v) for v in lists["now"].values()), "lists_before": sum(len(v) for v in lists["before"].values()),
        "coverage_now": round(est["coverage"]["now"], 3), "coverage_before": round(est["coverage"]["before"], 3),
        "field_leaders": field_leaders,
        "leaders": leaders, "rising": rising, "falling": falling, "decks": decks[:KEEP_DECKS], "matchups": mu,
        "note": "Online community tournaments on Limitless; official paper events aren't included.",
    }
    json.dump(out, open(OUT, "w"), indent=1)
    print(f"wrote meta.json: {len(places['now'])} top-{TOP} finishes, {len(decks)} decklists ({current}), "
          f"{tot['now']}/{tot['before']} players now/before, {out['lists_now']}/{out['lists_before']} published lists, "
          f"coverage {out['coverage_now']:.0%}, {len(rising)} rising / {len(falling)} falling cards, {mu['games']} games for matchups")
    return 0


def lead_key(deck):
    """A player's leader: the leader card number when Limitless gives one (deck id "OP18-060"), else the deck name."""
    i, n = str(deck.get("id") or ""), deck.get("name") or ""
    m = CARD.fullmatch(i.strip()) if i else None
    return m.group(1).upper() if m else (n or i)


def field_rates(field, lists):
    """Estimated share of ALL decks playing each card, per fortnight: sum over leaders of
    (leader's players / all players) x (share of that leader's published lists with the card).
    A leader gets its own before/now profile only with PROFILE_MIN+ lists in both fortnights, else one pooled
    profile (so the move comes from the leader's share, not from a handful of lists). Leaders without any
    published list add nothing; coverage = share of players whose leader has a profile."""
    def incl(sets):
        c = {}
        for s in sets:
            for k in s:
                c[k] = c.get(k, 0) + 1
        return {k: v / len(sets) for k, v in c.items()} if sets else {}
    prof = {}
    for L in set(field["now"]) | set(field["before"]):
        a, b = lists["now"].get(L, []), lists["before"].get(L, [])
        if len(a) >= PROFILE_MIN and len(b) >= PROFILE_MIN:
            prof[L] = {"now": incl(a), "before": incl(b)}
        elif a or b:
            p = incl(a + b)
            prof[L] = {"now": p, "before": p}
    out = {"coverage": {}}
    for w in ("now", "before"):
        n = sum(field[w].values())
        rates, cov = {}, 0
        for L, k in field[w].items():
            if L not in prof or not n:
                continue
            cov += k
            for c, p in prof[L][w].items():
                rates[c] = rates.get(c, 0) + k / n * p
        out[w] = rates
        out["coverage"][w] = cov / n if n else 0
    return out


if __name__ == "__main__":
    sys.exit(main())
