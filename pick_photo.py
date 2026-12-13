"""Photo check for Our top pick (12 Dec 2026).

Lee: "Every top pick has been bad so far". Titles can say anything; the photo can't. Before a listing goes to Lee for
approval, its photos are compared with the official picture of the version it's valued as, and of every other version
with the same number (regular, parallel/alt art, SP, manga, reprints, starter-deck copies...). Different versions have
different artwork, so a regular or reprint listed as the alt art matches the wrong picture.

Matching: ORB keypoints (OpenCV) + ratio test + RANSAC homography; the score is the number of inliers, which copes
with a card photographed at an angle, in a sleeve or on a stand. A fake of the right card still matches: that's what
the other checks and Lee's approval are for.

verdict: "match" (the valued version's picture matches best), "other" (another version's picture matches clearly
better: rejected), "unsure" (no picture matched well, or a picture couldn't be loaded).
"""
import re
import urllib.parse
import urllib.request

MATCH = 25          # inliers for a picture to count as the same artwork (different art scored ~12 in tests)
CLEAR = 2.0         # another version must beat the valued one by this much to reject
BANDAI_IMG = "www.onepiece-cardgame.com/images/cardlist/card/"
UA = "Mozilla/5.0 (OneMate top pick photo check; +https://onemate.au)"


def version_images(cat, jpc, x, ja_key=None):
    """{key: (picture url, name)} for every version sharing the listing's number and language, and the key of the
    version it's valued as (or None)."""
    num = str(x.get("num") or "").upper()
    out = {}
    if x.get("lang") == "ja":
        for k, row in (jpc or {}).items():
            if str(row[0] or "").upper() == num:
                url = "https://wsrv.nl/?url=" + urllib.parse.quote(BANDAI_IMG + k[2:] + ".png") + "&w=600&output=jpg"
                out[k] = (url, f"{row[1]} ({row[2]})" if row[2] else str(row[1]))
        return out, (ja_key if ja_key in out else None)
    for row in cat.get("cards") or []:
        pid, _g, n, name, _r, kind = row[:6]
        if kind == "card" and str(n or "").upper() == num and "japanese" not in str(name).lower() and not str(pid).startswith("x-"):
            out["t:" + str(pid)] = (f"https://tcgplayer-cdn.tcgplayer.com/product/{pid}_400w.jpg", name)
    return out, (x.get("card") if x.get("card") in out else None)


def listing_images(x, full=None):
    """The listing's photos, biggest size, main one first (up to 3)."""
    urls = []
    if full:
        img = (full.get("image") or {}).get("imageUrl")
        urls += [img] if img else []
        urls += [(a or {}).get("imageUrl") for a in full.get("additionalImages") or []]
    elif x.get("image"):
        urls.append(x["image"])
    out = []
    for u in urls:
        if u and u not in out:
            out.append(re.sub(r"s-l\d+", "s-l800", u))
    return out[:3]


def _get(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _decode(data, cv2, np, size=900):
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
    if img is None:
        return None
    h, w = img.shape[:2]
    s = size / max(h, w)
    if s < 1:
        img = cv2.resize(img, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
    return img


def inliers(a, b, cv2, np):
    """How many keypoints of picture a land consistently (one homography) on picture b."""
    orb = cv2.ORB_create(nfeatures=2500)
    ka, da = orb.detectAndCompute(a, None)
    kb, db = orb.detectAndCompute(b, None)
    if da is None or db is None or len(ka) < 8 or len(kb) < 8:
        return 0
    pairs = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(da, db, k=2)
    good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
    if len(good) < 8:
        return 0
    src = np.float32([ka[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst = np.float32([kb[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    _h, mask = cv2.findHomography(src, dst, cv2.RANSAC, 6.0)
    return int(mask.sum()) if mask is not None else 0


def judge(scores, target):
    """verdict from {version key: inliers} and the valued version's key."""
    if not scores:
        return "unsure", None
    best = max(scores, key=lambda k: scores[k])
    t = scores.get(target, 0) if target else 0
    if best != target and scores[best] >= MATCH and scores[best] >= CLEAR * max(t, 1):
        return "other", best
    if target and t >= MATCH:
        return "match", target
    return "unsure", best if scores[best] >= MATCH else None


def check(x, cat, jpc, full=None, ja_key=None, fetch=None, log=print, refs=None):
    """{"verdict", "scores", "best", "best_name"} for listing x. Never raises (any failure is "unsure").
    refs: a dict kept between calls so each official picture is downloaded once per run."""
    try:
        import cv2
        import numpy as np
    except ImportError:
        return {"verdict": "unsure", "why": "opencv not installed"}
    fetch = fetch or _get
    versions, target = version_images(cat, jpc, x, ja_key)
    if not versions:
        return {"verdict": "unsure", "why": "no official pictures"}
    photos = []
    for u in listing_images(x, full):
        try:
            img = _decode(fetch(u), cv2, np)
            if img is not None:
                photos.append(img)
        except Exception as e:  # noqa: BLE001
            log(f"  photo {u[:60]}: {type(e).__name__}")
    if not photos:
        return {"verdict": "unsure", "why": "listing photos didn't load"}
    scores = {}
    refs = refs if refs is not None else {}
    for k, (url, _name) in versions.items():
        if url not in refs:
            try:
                refs[url] = _decode(fetch(url), cv2, np, size=700)
            except Exception as e:  # noqa: BLE001
                log(f"  picture {k}: {type(e).__name__}")
                refs[url] = None
        ref = refs[url]
        if ref is not None:
            scores[k] = max(inliers(ref, p, cv2, np) for p in photos)
    verdict, best = judge(scores, target)
    return {"verdict": verdict, "scores": scores, "target": target, "best": best,
            "best_name": versions[best][1] if best in versions else None}
