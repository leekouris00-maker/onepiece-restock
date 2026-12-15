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
  - found in (15 Dec 2026): "profiles" = for each leader, the cards its published lists run (lists with the card,
    average copies), so the app can say "found in Franky decks: 11 of 12 lists, usually 4 copies". "decks" now
    keeps EVERY published list of the current format from the last 4 weeks (any placing, any event size), each
    flagged "top" when it placed well, instead of only the top 8 of 16+ player events from the last fortnight
    (which was empty whenever the big cups hid their lists). "played" = the most played cards right now.
  - event cache (15 Dec 2026): a finished event's standings don't change, so each event is boiled down once and
    kept in meta_events.json (8 weeks). A daily run then only asks Limitless for the new events, and leader
    profiles can pool every list of the format from the last 8 weeks instead of 4.
Writes meta.json (the app shows it on the Ban & Meta page, Top decks, card pages and the Morning Log).
Side formats (EXTRA, "[EB05+EGB]") are left out so they don't skew the main meta.

Data: Limitless TCG (https://play.limitlesstcg.com), credited in the app. Optional secret LIMITLESS_KEY
(their docs say an access key is needed for the API; it's sent as X-Access-Key if set).
Gentle on their servers: one request every ~6.5 s (well under 50 per 5 minutes), at most ~45 standings a run
(usually a handful: finished events come from meta_events.json).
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
PROFILE_DAYS = 56      # leader profiles + "found in" pool every published list this recent (current format only)
MAX_FETCH = 45         # standings asked for in one run; the rest wait for the next run (newest first)
CACHE_HOURS, CACHE_LATE = 8, 72    # an event is kept once it's over; one with no lists yet is re-read for 3 days
KEEP_PROFILES, KEEP_CARDS, KEEP_PLAYED = 24, 60, 40
FIELD_MIN = 4          # players: smaller events still count toward the field and the leader profiles
PROFILE_MIN = 5        # published lists a leader needs in BOTH fortnights for separate before/now profiles
MOVE_MIN, RATE_MIN = 0.02, 0.05    # a mover changes 2+ points and is in 5%+ of decks in one of the fortnights


def get(path):
    req = urllib.request.Request(API + path, headers={"User-Agent": "OnePieceMarket/1.0 (+https://onemate.au/)", "Accept": "application/json"})
    if os.environ.get("LIMITLESS_KEY"):
        req.add_header("X-Access-Key", os.environ["LIMITLESS_KEY"].strip())
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.loads(r.read().decode())
            break
        except urllib.error.HTTPError as e:           # busy or a hiccup: wait and ask once more
            if attempt == 2 or e.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(25)
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(25)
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
KEEP_DECKS = 150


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
        old = (now - datetime.timedelta(days=PROFILE_DAYS)).isoformat()
        for page in (1, 2, 3, 4):
            batch = get(f"/tournaments?game=OP&limit=50&page={page}")
            if not isinstance(batch, list) or not batch:
                break
            events += batch
            if page >= 2 and min((t.get("date") or "") for t in batch) < old:      # far enough back
                break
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


def matchups(pairs, leaders, now, days, extra=()):
    """Leader vs leader for the leaders shown in the app: wins, losses, ties from A's side. Mirrors left out.
    `extra`: more leader names that get an overall record (the whole field's leaders), but no matchup rows."""
    names = [l["name"] for l in leaders[:8]]
    keep = set(names)
    over = keep | set(extra)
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
            "overall": [{"name": k, "w": v[0], "l": v[1], "t": v[2]} for k, v in overall.items() if k in over]}


def placed_well(place, players):
    """Did this list place well enough to call it a top deck? Top 8 of a 16+ player event, top 4 of 8-15, the
    winner of anything smaller."""
    if not place:
        return False
    return place <= (TOP if players >= MIN_PLAYERS else 4 if players >= 8 else 1)


def digest(t, st):
    """One event boiled down to what the radar needs (kept in meta_events.json once the event is over):
    field = players per leader, top = [placing, leader name] of the top 8, lists = every published decklist."""
    fld, names, top, lists = {}, {}, [], []
    for s in st if isinstance(st, list) else []:
        deck = s.get("deck") or {}
        key = lead_key(deck)
        lead = deck.get("name") or deck.get("id") or ""
        place = s.get("placing") or 0
        if key:
            names.setdefault(key, deck.get("name") or key)
            fld[key] = fld.get(key, 0) + 1
        if place and place <= TOP and lead:
            top.append([place, lead])
        if s.get("decklist"):
            cs = cards_in(s["decklist"])
            if cs:
                lists.append({"place": place, "player": s.get("name") or s.get("player") or "", "record": record(s),
                              "key": key, "leader": lead or "Unknown", "deck_id": deck.get("id") or "",
                              "cards": [[k, v] for k, v in cs.items()]})
    return {"date": t["date"], "name": t.get("name") or "", "players": t.get("players") or 0,
            "field": fld, "names": names, "top": top, "lists": lists}


def leader_profiles(pool, names, field_now, card_ok=lambda k: True):
    """For each leader: the cards its published lists run. cards = [number, lists with it, average copies in
    those lists], most played first. Cards in a single list are dropped once a leader has 5+ lists (one-offs)."""
    tot = sum(field_now.values()) or 1
    out = []
    for key, decks_ in pool.items():
        n = len(decks_)
        if not n:
            continue
        seen, copies = {}, {}
        for d in decks_:
            for k, v in d.items():
                seen[k] = seen.get(k, 0) + 1
                copies[k] = copies.get(k, 0) + v
        floor = 2 if n >= 5 else 1
        cards = sorted(([k, v, round(copies[k] / v, 1)] for k, v in seen.items() if v >= floor and k != key and card_ok(k)),
                       key=lambda c: (-c[1], -c[2], c[0]))[:KEEP_CARDS]
        out.append({"id": key, "name": names.get(key, key), "lists": n,
                    "share": round(field_now.get(key, 0) / tot, 3), "cards": cards})
    out.sort(key=lambda p: (-p["share"], -p["lists"], p["name"]))
    return out[:KEEP_PROFILES]


def build(events, get, now, pairs=None):
    pairs = dict(pairs or {})
    cache_path = os.path.join(os.path.dirname(OUT), "meta_events.json")
    try:
        cache = json.load(open(cache_path, encoding="utf-8")) if os.path.exists(cache_path) else {}
    except Exception:
        cache = {}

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
    # events Limitless lists now + finished ones we already hold (they drop off its list after a while)
    listed = {t["id"] for t in events}
    events = list(events) + [{"id": k, "name": v.get("name"), "date": v.get("date"), "players": v.get("players")}
                             for k, v in cache.items() if k not in listed and v.get("date")]
    pool_ev = [t for t in events if (t.get("players") or 0) >= FIELD_MIN and age(t) < PROFILE_DAYS and fmt_of(t) is not None]
    pool_ev.sort(key=lambda t: t["date"], reverse=True)
    use = [t for t in pool_ev if age(t) < WINDOW * 2][:MAX_EVENTS]
    # the current format = the tag on the newest tagged event (e.g. OP18 once the new set is legal)
    current = next((fmt_of(t) for t in use if fmt_of(t)), "")
    big = sum(1 for t in use if (t.get("players") or 0) >= MIN_PLAYERS)
    print(f"{len(use)} events with {FIELD_MIN}+ players ({big} with {MIN_PLAYERS}+) in the last {WINDOW * 2} days; "
          f"current format {current or '?'}")
    in_use = {t["id"] for t in use}
    older = [t for t in pool_ev if t["id"] not in in_use and fmt_of(t) in ("", current)]

    places = {"now": [], "before": []}       # every top-8 finish with a deck name, list or not (leader shares)
    top_lists = {"now": 0, "before": 0}      # top-8 decklists of 16+ player events
    decks = []                               # every published list of the last 4 weeks, for the Top decks page
    field = {"now": {}, "before": {}}        # leader key -> players (every player, current format)
    lists = {"now": {}, "before": {}, "older": {}}   # leader key -> [{card number: copies}] (every published list)
    names = {}                               # leader key -> name
    fetched = reused = 0
    for t in use + older:
        w = "older" if t["id"] not in in_use else "now" if age(t) < WINDOW else "before"
        cur = fmt_of(t) in ("", current)
        is_big = (t.get("players") or 0) >= MIN_PLAYERS
        # every round of current-format events, for matchups (fetched once per event: results don't change)
        want_pairs = w != "older" and is_big and t["id"] not in pairs and cur and hours(t) >= CACHE_HOURS      # over by now
        ev_ = cache.get(t["id"]) if not want_pairs else None
        if ev_ is None:
            if fetched >= MAX_FETCH:
                print(f"  {t['name']}: left for the next run ({MAX_FETCH} events read this run)")
                continue
            try:
                st = get(f"/tournaments/{t['id']}/standings")
                fetched += 1
            except Exception as e:
                print(f"  {t['name']}: standings failed ({e})")
                ev_ = cache.get(t["id"])
                if ev_ is None:
                    continue
                st = None
            if st is not None:
                ev_ = digest(t, st)
                if want_pairs:
                    try:
                        pairs[t["id"]] = {"date": t["date"][:10], "games": games_of(st, get(f"/tournaments/{t['id']}/pairings"))}
                    except Exception as e:
                        print(f"  {t['name']}: pairings failed ({e})")
                if hours(t) >= CACHE_HOURS and (ev_["lists"] or hours(t) >= CACHE_LATE):
                    cache[t["id"]] = ev_
        else:
            reused += 1
        if is_big and w != "older":             # top-8 finishes count whatever the format (the "before" side)
            places[w] += [{"leader": lead, "place": place} for place, lead in ev_["top"]]
        if not cur:
            continue
        for key, k in ev_["field"].items():
            names.setdefault(key, ev_["names"].get(key) or key)
            if w != "older":
                field[w][key] = field[w].get(key, 0) + k
        n = 0
        for li in ev_["lists"]:
            if li.get("key"):
                lists[w].setdefault(li["key"], []).append({k: v for k, v in li["cards"]})
            place = li.get("place") or 0
            top8 = is_big and 0 < place <= TOP
            if w != "older" and top8:
                top_lists[w] += 1
                n += 1
            if w != "older" and place:
                decks.append({
                    "id": f"{t['id']}-{place}", "event": t.get("name") or "", "event_id": t["id"],
                    "date": t["date"][:10], "players": t.get("players") or 0, "format": fmt_of(t) or current,
                    "place": place, "player": li.get("player") or "", "record": li.get("record") or "",
                    "leader": li.get("leader") or "Unknown", "deck_id": li.get("deck_id") or "", "key": li.get("key") or "",
                    "top": placed_well(place, t.get("players") or 0),
                    "cards": li["cards"], "total": sum(v for _, v in li["cards"]),
                    "url": f"https://play.limitlesstcg.com/tournament/{t['id']}/standings",
                })
        print(f"  {t['date'][:10]} {fmt_of(t) or '-':5} {(t['name'] or '')[:50]} ({t['players']} players): "
              f"{n} top decklists, {len(ev_['lists'])} published lists")
    print(f"{fetched} events read from Limitless, {reused} from meta_events.json")

    def shares(decks_, key):
        tot = len(decks_) or 1
        out = {}
        for d in decks_:
            for k in key(d):
                out[k] = out.get(k, 0) + 1
        return {k: v / tot for k, v in out.items()}
    est = field_rates(field, lists)
    card_now, card_before = est["now"], est["before"]
    moves = []
    for k in set(card_now) | set(card_before):
        a, b = card_now.get(k, 0), card_before.get(k, 0)
        if max(a, b) >= RATE_MIN:
            moves.append({"num": k, "rate": round(a, 3), "prev": round(b, 3), "delta": round(a - b, 3)})
    rising = sorted([m for m in moves if m["delta"] >= MOVE_MIN], key=lambda m: (-m["delta"], m["num"]))[:15]
    falling = sorted([m for m in moves if m["delta"] <= -MOVE_MIN], key=lambda m: (m["delta"], m["num"]))[:10]
    tot = {w: sum(field[w].values()) for w in ("now", "before")}
    # the most played cards right now (leader cards left out: that's the leader table)
    played = sorted(({"num": k, "rate": round(v, 3), "prev": round(card_before.get(k, 0), 3)}
                     for k, v in card_now.items() if k not in names and v >= 0.02),
                    key=lambda m: (-m["rate"], m["num"]))[:KEEP_PLAYED]
    pool = {}
    for w in lists:
        for key, ls in lists[w].items():
            pool.setdefault(key, []).extend(ls)
    profiles = leader_profiles(pool, names, field["now"])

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
    if len(decks) > KEEP_DECKS:              # too many: lists that placed well stay, then the newest of the rest
        keep = [d for d in decks if d["top"]][:KEEP_DECKS]
        keep += [d for d in decks if not d["top"]][:KEEP_DECKS - len(keep)]
        decks = sorted(keep, key=lambda d: (d["date"], -d["place"]), reverse=True)
    # matchups: only events still in the 4-week window, and only the current format's
    cutoff = (now - datetime.timedelta(days=WINDOW * 2)).strftime("%Y-%m-%d")
    fmt_ok = {t["id"] for t in use if fmt_of(t) in ("", current)}
    pairs = {k: v for k, v in pairs.items() if v.get("date", "") >= cutoff and (k in fmt_ok or k not in {t["id"] for t in use})}
    mu = matchups({k: v for k, v in pairs.items() if k in fmt_ok}, leaders, now, WINDOW * 2, extra=set(names.values()))
    record_of = {o["name"]: o for o in mu["overall"]}
    field_leaders = []
    for k, v in sorted(field["now"].items(), key=lambda kv: -kv[1])[:16]:
        o = record_of.get(names.get(k, k)) or {}
        field_leaders.append({"id": k, "name": names.get(k, k), "share": round(v / (tot["now"] or 1), 3),
                              "prev": round(field["before"].get(k, 0) / (tot["before"] or 1), 3), "players": v,
                              "lists": len(pool.get(k, [])), "w": o.get("w", 0), "l": o.get("l", 0), "t": o.get("t", 0)})
    json.dump(pairs, open(PAIRS, "w", encoding="utf-8"), separators=(",", ":"))
    keep_from = (now - datetime.timedelta(days=PROFILE_DAYS)).isoformat()
    cache = {k: v for k, v in cache.items() if (v.get("date") or "") >= keep_from[:len(v.get("date") or "")]}
    json.dump(cache, open(cache_path, "w", encoding="utf-8"), separators=(",", ":"))
    n_now = sum(len(v) for v in lists["now"].values())
    n_before = sum(len(v) for v in lists["before"].values())
    out = {
        "updated": now.isoformat(timespec="seconds"), "source": "Limitless TCG", "source_url": "https://play.limitlesstcg.com/tournaments?game=OP",
        "window_days": WINDOW, "top": TOP, "min_players": MIN_PLAYERS, "format": current,
        "events": len(use), "decks_now": top_lists["now"], "decks_before": top_lists["before"],
        "finishes_now": len(places["now"]), "finishes_before": len(places["before"]),
        "card_basis": "field", "field_now": tot["now"], "field_before": tot["before"],
        "lists_now": n_now, "lists_before": n_before,
        "lists_pool": sum(len(v) for v in pool.values()), "profile_days": PROFILE_DAYS, "deck_days": WINDOW * 2,
        "coverage_now": round(est["coverage"]["now"], 3), "coverage_before": round(est["coverage"]["before"], 3),
        "field_leaders": field_leaders,
        "leaders": leaders, "rising": rising, "falling": falling, "played": played, "profiles": profiles,
        "decks": decks, "matchups": mu,
        "note": "Online community tournaments on Limitless; official paper events aren't included.",
    }
    json.dump(out, open(OUT, "w"), separators=(",", ":"))      # no indent: 150 decklists would triple the file
    print(f"wrote meta.json: {len(places['now'])} top-{TOP} finishes, {len(decks)} decklists ({current}), "
          f"{tot['now']}/{tot['before']} players now/before, {n_now}/{n_before} published lists "
          f"({out['lists_pool']} in the {PROFILE_DAYS}-day pool), {len(profiles)} leader profiles, "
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
    profile (so the move comes from the leader's share, not from a handful of lists); the pool also takes the
    leader's lists from the weeks before that (lists["older"], up to PROFILE_DAYS). Leaders without any
    published list add nothing; coverage = share of players whose leader has a profile."""
    def incl(sets):
        c = {}
        for s in sets:
            for k in s:
                c[k] = c.get(k, 0) + 1
        return {k: v / len(sets) for k, v in c.items()} if sets else {}
    prof = {}
    for L in set(field["now"]) | set(field["before"]):
        a, b, o = lists["now"].get(L, []), lists["before"].get(L, []), (lists.get("older") or {}).get(L, [])
        if len(a) >= PROFILE_MIN and len(b) >= PROFILE_MIN:
            prof[L] = {"now": incl(a), "before": incl(b)}
        elif a or b or o:
            p = incl(a + b + o)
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
