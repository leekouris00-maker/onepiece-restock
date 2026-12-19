"""The scanner's picture matcher, used by the deals board's close look (19 Dec 2026).

Lee: "Are we able to utilise the card image recognition technology for the deals board? The upgrade we made to the
scanner" -> "Upgrade and build please".

pick_photo.py (OpenCV's ORB, 12 Dec) counts the points a listing photo shares with each version's official picture.
Versions of one card share the frame, the name, the text box and the number, and a stamped prize version (Pre-Release,
Winner, Championship, Tournament Pack, Judge) shares the whole drawing with the regular card, so on those it can only
say "the same". The scanner's matcher (market-app/src/artmatch.js, 16-17 Dec) compares the versions' pictures with each
other first and asks the photo only about the parts where they differ: which drawing, then which stamp, text or
colours. It also leaves out the see-through "SAMPLE" printed over many official pictures.

It is the app's own JavaScript file, run here with Node (art_match_node.mjs), so the board and the scanner use one
engine. This file fetches the pictures, hands them over as plain pixels and turns the answer into the feed's verdicts.

check() -> {"status": "match" | "unsure" | "none" | "off", "k", "group", "drawing", "by", "sure", "why", "names",
            "target", "compared", "ms"}
  match   the photo shows version k ("group": printings that can't be told from it; "drawing": every version with
          that artwork, whatever the stamp, text or colours; "by": "drawing" or "part"; "sure": how clear a part was)
  unsure  a card of this kind is there, but which picture isn't clear
  none    the photo doesn't show any of these pictures
  off     it couldn't be tried (no Node, no OpenCV, pictures didn't load): the caller falls back to pick_photo
Never raises.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile
import time

import pick_photo

REF_SIDE, PHOTO_SIDE = 560, 1100      # longest side the pixels are handed over at (artmatch.js: refSide, photoSide)
MAX_CARDS = 24                        # versions compared at once (artmatchweb.js: MAX_CARDS)
SURE = 1.5                            # a version named only by its stamp, text or colours has to be this clear
#                                       (the scanner's own line for adding a card without asking, 17 Dec)
SECONDS = 90                          # the matcher is stopped after this long
NODE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "art_match_node.mjs")
IMAGES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "card_images.json")
_own = None


def available():
    return bool(shutil.which("node")) and os.path.exists(NODE)


def own_picture(k):
    """OneMate's own copy of a version's picture (img.onemate.au, the one the scanner compares with), or None."""
    global _own
    if _own is None:
        try:
            with open(IMAGES, encoding="utf-8") as f:
                j = json.load(f)
            _own = (str(j.get("base") or "").rstrip("/"), bool(j.get("all")), set(j.get("en") or []), set(j.get("jp") or []),
                    set(j.get("miss") or {}))
        except (OSError, ValueError):
            _own = ("", False, set(), set(), set())
    base, every, en, jp, miss = _own
    if not base or k[:2] not in ("t:", "j:"):
        return None
    lang, cid = ("en" if k[0] == "t" else "jp"), k[2:]
    if f"{lang}/{cid}" in miss or not (every or cid in (en if lang == "en" else jp)):
        return None
    return f"{base}/{lang}/{cid}-l.webp"


def photo_urls(x, full=None):
    """The listing's photos at the size the matcher reads them (eBay's largest), main one first."""
    return [re.sub(r"s-l\d+", "s-l1600", u) for u in pick_photo.listing_images(x, full)]


def _pixels(data, side, cv2, np):
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    s = side / max(h, w)
    if s < 1:
        img = cv2.resize(img, (max(48, round(w * s)), max(48, round(h * s))), interpolation=cv2.INTER_AREA)
    return cv2.cvtColor(img, cv2.COLOR_BGR2RGBA)


def _run(job, seconds=SECONDS):
    """Start the matcher on a written-out job; its answer as a dict (or {"error"})."""
    p = subprocess.run(["node", NODE, job], capture_output=True, text=True, timeout=seconds)
    line = (p.stdout or "").strip().splitlines()
    try:
        return json.loads(line[-1])
    except (IndexError, ValueError):
        return {"error": (p.stderr or "no answer").strip()[-200:]}


def order(versions, target):
    """The versions to compare, the valued one first, at most MAX_CARDS."""
    keys = sorted(versions, key=lambda k: k != target)
    return keys[:MAX_CARDS]


def check(x, cat, jpc, full=None, ja_key=None, fetch=None, log=print, refs=None, run=None):
    """The listing's photos against every version of its number. refs: a dict kept between calls so each official
    picture is downloaded once per run. run: the matcher (tests pass a stand-in)."""
    t0 = time.time()

    def off(why):
        return {"status": "off", "k": None, "group": [], "drawing": [], "why": why}
    try:
        import cv2
        import numpy as np
    except ImportError:
        return off("opencv not installed")
    if run is None and not available():
        return off("node isn't installed")
    fetch = fetch or pick_photo._get
    versions, target = pick_photo.version_images(cat, jpc, x, ja_key)
    if not versions:
        return off("no official pictures")
    names = {k: v[1] for k, v in versions.items()}
    refs = refs if refs is not None else {}
    try:
        with tempfile.TemporaryDirectory(prefix="artmatch-") as tmp:
            def put(name, px):
                path = os.path.join(tmp, name)
                with open(path, "wb") as f:
                    f.write(px.tobytes())
                return {"file": path, "w": int(px.shape[1]), "h": int(px.shape[0])}
            photos = []
            for u in photo_urls(x, full):
                try:
                    px = _pixels(fetch(u), PHOTO_SIDE, cv2, np)
                    if px is not None:
                        photos.append(put(f"photo{len(photos)}.rgba", px))
                except Exception as e:  # noqa: BLE001
                    log(f"  photo {u[:60]}: {type(e).__name__}")
            if not photos:
                return off("listing photos didn't load")
            cards = []
            for k in order(versions, target):
                if ("art", k) not in refs:
                    px = None
                    for u in (own_picture(k), versions[k][0]):
                        if not u:
                            continue
                        try:
                            px = _pixels(fetch(u), REF_SIDE, cv2, np)
                        except Exception as e:  # noqa: BLE001
                            log(f"  picture {k}: {type(e).__name__}")
                        if px is not None:
                            break
                    refs[("art", k)] = px
                if refs[("art", k)] is not None:
                    cards.append(dict(put(f"ref{len(cards)}.rgba", refs[("art", k)]), k=k))
            if not cards:
                return off("our pictures didn't load")
            job = os.path.join(tmp, "job.json")
            with open(job, "w", encoding="utf-8") as f:
                json.dump({"refs": cards, "photos": photos}, f)
            got = (run or _run)(job)
    except Exception as e:  # noqa: BLE001
        return off(f"{type(e).__name__}: {e}"[:160])
    if got.get("error") or not got.get("results"):
        return off(str(got.get("error") or "no answer")[:160])
    # the main photo first; a later photo only when it is the first to show one of these cards
    best = next((r for r in got["results"] if r.get("status") == "match"), got["results"][0])
    return dict(best, names=names, target=target, compared=len(cards), ms=int((time.time() - t0) * 1000))


def shown(r):
    """The versions the photo can be showing: the named printing(s) when a stamp, the text or the colours settled it
    clearly, otherwise every version with that artwork."""
    if r.get("status") != "match":
        return []
    if r.get("by") == "part" and (r.get("sure") or 0) >= SURE:
        return list(r.get("group") or [])
    return list(r.get("drawing") or r.get("group") or [])


def judge(r, target):
    """(verdict, best key) for a listing valued as `target`: "match", "other" (the photo clearly shows another
    version: another drawing, or the same drawing with a clearly different stamp, text or colours) or "unsure"."""
    keys = shown(r)
    if not keys or not target:
        return "unsure", (r.get("k") if keys else None)
    if target in keys:
        return "match", target
    return "other", r.get("k") or keys[0]


def line(r):
    """One log line of what the matcher saw."""
    if r.get("status") == "off":
        return f"off ({r.get('why')})"
    top = sorted(r.get("results") or [], key=lambda v: -(v.get("art") or 0))[:3]
    seen = " ".join(f"{v['k']} in{v.get('inliers')} art{v.get('art')}" for v in top)
    how = f" by {r.get('by')}" + (f" sure {r.get('sure')}" if r.get("sure") is not None else "") if r.get("status") == "match" else ""
    return f"{r.get('status')} {r.get('k') or ''}{how} ({r.get('compared')} versions, {r.get('ms')} ms) {seen}".strip()
