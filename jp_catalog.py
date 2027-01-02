"""
Builds jp_catalog.json: every Japanese One Piece card for the OneMate app, with Bandai's own card pictures.

    python jp_catalog.py [market_catalog.json] [jp_catalog.json]

Card list: Bandai's official Japanese card list (onepiece-cardgame.com/cardlist), read through the
punk-records dataset (github.com/buhbbl/punk-records, rebuilt from Bandai's site with the vegapull
tool). Every booster, starter, extra and premium booster, the promo cards and the cards from limited
products, including every parallel. Pictures are Bandai's own (www.onepiece-cardgame.com/images/...).

Each Japanese card is matched to its English TCGplayer card (same number) for an English name and,
until it has Japanese eBay sold prices, an English price shown as a guide:
  - the regular print -> the English regular print (the English set with the same code first)
  - parallels in a set -> the English versions of that number in the matching English set: matched
    when it's one on each side; with two on each side, matched in price order (Bandai lists the
    cheaper alt art first) and marked as a guess; with more, not matched
  - promo and limited-product cards -> only when English has a single version of that number
  - reprints (_r) -> the English regular print
Japanese prices themselves come from ebay_comps.py (Japanese-only eBay sold listings).

If the dataset can't be downloaded or looks wrong, the old jp_catalog.json is kept.

Layout:
  {"meta": {...}, "sets": [{id, code, name, jname, kind}] (newest first),
   "cards": [[bandai id, set id, number, English name, rarity, Japanese name, English product id,
              match (0 = same card, 1 = the one English version, 2 = guessed from price order), version,
              (promos only:) where it came from in English, Bandai's Japanese wording]]}
Where each promo came from: promo_sources.py (Bandai's 入手情報 line, saved in jp_promo_sources.json).

Cards the list doesn't have yet (new promos are handed out weeks before Bandai lists them): jp_extra_cards.json,
added by hand under the id the list will give them. The list's own entry wins as soon as it has one.
"""
import datetime as dt
import json
import os
import re
import sys
import urllib.request

import promo_sources

BASE = "https://raw.githubusercontent.com/buhbbl/punk-records/main/japanese/"
UA = "onemate-jp-catalog/1.0 (github.com/leekouris00-maker/onepiece-restock)"
IMG = "https://www.onepiece-cardgame.com/images/cardlist/card/"
MIN_CARDS = 3000          # fewer than this: the download is broken, keep the old file
EXTRA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jp_extra_cards.json")

RARITY = {"Common": "C", "Uncommon": "UC", "Rare": "R", "SuperRare": "SR", "SecretRare": "SEC", "Leader": "L",
          "Special": "SP", "TreasureRare": "TR", "Promo": "P"}
KINDS = [("スタートデッキ", "starter"), ("アルティメットデッキ", "starter"), ("ブースターパック", "booster"),
         ("エクストラブースター", "extra"), ("プレミアムブースター", "premium"), ("ファミリーデッキ", "other"),
         ("限定商品", "promo"), ("プロモーション", "promo")]
# packs without an English set of the same code
SPECIAL = {"550701": ("FAMILY", "Family Deck Set"), "550801": ("LTD", "Cards from limited products"),
           "550901": ("P", "Promotion cards")}
OWN_NAMES = {"EB04": "Extra Booster: Egghead Crisis"}


def fetch(name):
    req = urllib.request.Request(BASE + name, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode("utf-8"))


def code_of(title):
    """'ブースターパック 神の支配【OP-18】' -> 'OP18' (the English catalogue's spelling)."""
    m = re.search(r"【([A-Z]+)-?(\d+)】", title or "")
    if not m:
        return ""
    p, n = m.group(1), m.group(2)
    return f"{p}{n}" if p in ("OP", "EB") else f"{p}-{n}"


def kind_of(title):
    for word, k in KINDS:
        if word in (title or ""):
            return k
    return "other"


def jname_of(title):
    t = re.sub(r"【[^】]*】", "", title or "")
    for word, _ in KINDS:
        t = t.replace(word, "")
    return t.strip() or (title or "")


def en_name(name):
    """'Boa Hancock - OP14-041 (Alternate Art)' -> 'Boa Hancock'."""
    n = re.sub(r"\s*-\s*[A-Z]{1,3}\d{0,2}-\d{3}\b", "", name or "")
    n = re.sub(r"\s*[\(\[][^\)\]]*[\)\]]", "", n)
    return n.strip()


def is_regular(name):
    """No version words: only the number in brackets, if anything."""
    n = re.sub(r"\s*-\s*[A-Z]{1,3}\d{0,2}-\d{3}\b", "", name or "")
    n = re.sub(r"\s*\((?:\d{3}|[A-Z]{1,3}\d{0,2}-\d{3})\)", "", n)
    return "(" not in n and "[" not in n


def en_index(catalog):
    """English cards by number, and English sets by code (OP14-EB04 counts as OP14)."""
    sets = {s["id"]: s for s in catalog.get("sets") or []}
    by_code = {}
    for s in sets.values():
        if s.get("kind") in ("event", "pre-release") or re.search(r"\s", s.get("code", "")):
            continue
        code = re.sub(r"-EB\d+$", "", s.get("code", ""))
        by_code.setdefault(code, s)
    by_num = {}
    for row in catalog.get("cards") or []:
        pid, g, num, name, _r, t, m = row[:7]
        s = sets.get(str(g)) or {}
        if t != "card" or not num or s.get("kind") in ("event", "pre-release"):
            continue
        by_num.setdefault(num.upper(), []).append({"id": str(pid), "g": str(g), "code": re.sub(r"-EB\d+$", "", s.get("code", "")),
                                                   "date": s.get("date", ""), "name": name, "m": m})
    return by_code, by_num


def regular_of(num, code, by_num):
    """The English regular print: in the set with the same code, else where the number comes from, else the oldest."""
    regs = [e for e in by_num.get(num, []) if is_regular(e["name"])]
    if not regs:
        return None
    pre = num.split("-")[0]
    for want in (code, pre, pre[:2] + "-" + pre[2:] if pre[:2] == "ST" else pre):
        hit = [e for e in regs if e["code"] == want]
        if hit:
            return hit[0]
    return sorted(regs, key=lambda e: e["date"] or "9999")[0]


def load_extra(path=EXTRA):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def merge_extra(cards, packs, extra, sources=None):
    """Adds the hand-kept cards the list doesn't have yet. Returns (cards, own, notes):
    own = {card id: (where it came from in English, Bandai's wording or "")} for the ones added.
    The list always wins: an id it already has is left alone, and a note says ours can go."""
    out, own, notes = dict(cards), {}, []
    for x in (extra or {}).get("cards") or []:
        cid, pack, name = str(x.get("id") or ""), str(x.get("pack") or ""), str(x.get("name") or "").strip()
        if not re.fullmatch(r"[A-Z]{1,3}\d{0,2}-\d{3}(_[pr]\d+)?", cid) or pack not in packs or not name:
            notes.append(f"jp_extra_cards.json: {cid or '(no id)'} left out (needs an id like P-163 or OP09-102_p1, a pack on Bandai's list and a name)")
            continue
        if cid in cards:
            theirs = " / ".join((sources or {}).get(cid) or []) or (cards[cid].get("name") or "")
            word = "check it is the same card (ours was a guessed id), then remove it" if x.get("guess") else "ours can be removed"
            notes.append(f"jp_extra_cards.json: Bandai's list now has {cid} ({theirs}); {word}")
            continue
        theirs = (sources or {}).get(cid) or []
        if x.get("guess") and theirs and str(x.get("source_ja") or "") not in theirs:
            notes.append(f"jp_extra_cards.json: Bandai's page gives {cid} as {' / '.join(theirs)}, not ours; our guessed id is wrong, left out")
            continue
        out[cid] = {"card_id": cid, "pack_id": pack, "name": name, "rarity": x.get("rarity") or "Promo", "en_name": x.get("en_name") or ""}
        ja = str(x.get("source_ja") or "").strip()
        en = str(x.get("source") or "").strip() or (promo_sources.label([ja]) if ja else "")
        if en:
            own[cid] = (en, ja)
    return out, own, notes


def build(cards, packs, catalog, sources=None, own=None):
    by_code, by_num = en_index(catalog)
    sets, pack_code = [], {}
    for pid, p in sorted(packs.items(), reverse=True):        # newest first (Bandai's ids count up)
        title = (p or {}).get("raw_title") or ""
        code, name = SPECIAL.get(pid, (code_of(title), ""))
        en = by_code.get(code)
        name = name or OWN_NAMES.get(code) or (en and en.get("name")) or jname_of(title)
        pack_code[pid] = code
        # no date: the English release date would be wrong for Japan, so the list's order stands in for it
        sets.append({"id": "jp" + pid, "code": code, "name": f"{name} (Japanese)", "jname": jname_of(title), "kind": kind_of(title)})

    # parallels of each number in each pack, in Bandai's order (_p1, _p2…)
    groups = {}
    for cid, c in cards.items():
        if "_p" in cid:
            groups.setdefault((c.get("pack_id"), cid.split("_")[0].upper()), []).append(cid)
    guess, rank = {}, {}
    for (pid, num), ids in groups.items():
        ids = sorted(ids, key=lambda x: int(re.sub(r"\D", "", x.split("_p")[1]) or 0))
        for i, cid in enumerate(ids):
            rank[cid] = (i + 1, len(ids))
        code = pack_code.get(pid, "")
        if not code or pid in SPECIAL:
            continue
        en = sorted((e for e in by_num.get(num, []) if e["code"] == code and not is_regular(e["name"])
                     and "reprint" not in e["name"].lower() and e["m"] is not None), key=lambda e: e["m"])
        if en and len(en) == len(ids) <= 2:
            for cid, e in zip(ids, en):
                guess[cid] = (e, len(ids))

    rows = []
    for cid, c in cards.items():
        num = cid.split("_")[0].upper()
        pid = str(c.get("pack_id") or "")
        code = pack_code.get(pid, "")
        reg = regular_of(num, code, by_num)
        if pid in SPECIAL:                    # promos: only when English has just the one version
            reg = by_num[num][0] if len(by_num.get(num, [])) == 1 else None
        anyen = reg or (by_num.get(num) or [None])[0]
        ename = en_name(anyen["name"]) if anyen else (c.get("en_name") or "")
        jn = (c.get("name") or "").strip()
        suffix = cid.split("_")[1] if "_" in cid else ""
        if not suffix:
            ver, link, g = "", reg, 0
        elif suffix.startswith("r"):
            ver, link, g = "Reprint", reg, 0
        else:
            i, n = rank.get(cid, (1, 1))
            ver = "Promo" if pid == "550901" else "Limited product" if pid == "550801" else "Parallel" + (f" {i}" if n > 1 else "")
            link, g = guess.get(cid, (None, 0))
            g = 2 if g == 2 else 1
        row = [cid, "jp" + pid, num, ename or jn, RARITY.get(c.get("rarity"), c.get("rarity") or ""), jn,
               link["id"] if link else "", g if link else 0, ver]
        got = (sources or {}).get(cid)
        if got:                               # where it came from (promos and limited products): English, Japanese
            row += [promo_sources.label(got), " / ".join(got)]
        elif cid in (own or {}):              # a hand-added card: our own wording until Bandai's page has a line for it
            row += list(own[cid])
        rows.append(row)
    rows.sort(key=lambda r: (r[1], r[2], r[0]))
    return sets, rows


def main(cat_path="market_catalog.json", out="jp_catalog.json"):
    try:
        cards = fetch("index/cards_by_id.json")
        packs = fetch("packs.json")
        made = fetch("manifest.json").get("generated_at")
    except Exception as e:  # noqa: BLE001
        print(f"::warning::Japanese card list couldn't be downloaded ({e}); kept the old jp_catalog.json")
        return 0
    if not isinstance(cards, dict) or len(cards) < MIN_CARDS or not isinstance(packs, dict):
        print(f"::warning::Japanese card list looks wrong ({len(cards) if isinstance(cards, dict) else '?'} cards); kept the old file")
        return 0
    catalog = json.load(open(cat_path, encoding="utf-8-sig"))
    sources, notes = promo_sources.refresh()
    for n in notes:
        print(f"::warning::{n}")
    listed = len(cards)
    cards, own, extra_notes = merge_extra(cards, packs, load_extra(), sources)
    for n in extra_notes:
        print(f"::warning::{n}")
    sets, rows = build(cards, packs, catalog, sources, own)
    linked = sum(1 for r in rows if r[6])
    with_src = sum(1 for r in rows if len(r) > 9)
    left = promo_sources.untranslated(sources)
    if left:
        print(f"::notice::{len(left)} promo source wording(s) still partly Japanese (add them to EXACT in promo_sources.py): "
              + " | ".join(left[:20]))
    meta = {"source": "Bandai official Japanese card list (via punk-records)", "img": IMG,
            "list_date": dt.datetime.fromtimestamp(made, dt.timezone.utc).date().isoformat() if isinstance(made, (int, float)) else "",
            "updated": dt.date.today().isoformat(), "cards": len(rows), "sets": len(sets), "with_english": linked,
            "with_source": with_src}
    if len(cards) > listed:
        meta["hand_added"] = len(cards) - listed    # from jp_extra_cards.json, not on Bandai's list yet
    with open(out, "w", encoding="utf-8") as f:
        f.write('{"meta": ' + json.dumps(meta, ensure_ascii=False) + ",\n")
        f.write(' "sets": ' + json.dumps(sets, ensure_ascii=False, separators=(",", ":")) + ",\n")
        f.write(' "cards": [\n')
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows))
        f.write("\n]}\n")
    print(f"jp_catalog.json: {len(rows):,} Japanese cards in {len(sets)} sets, {linked:,} matched to an English card, "
          f"{with_src:,} promos with where they came from")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
