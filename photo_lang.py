"""Language read from the listing photo (15 Dec 2026).

Lee: "Are we able to use tesseract to check the language of the eBay listing, it's still producing incorrect listings".
A Japanese Monkey.D.Luffy OP01-024 parallel, listed from Australia with no language in the title or the listing's
details, was guessed English and valued at the English price. The photo check can't tell: both languages share the
artwork. The text on the card can.

The listing's main photo is read twice with Tesseract, once as Japanese and once as English, and each read is searched
for the words One Piece cards are written in ("このキャラ", "相手", "ドン" / "your", "opponent", "trash"). Words, not
characters: the Japanese reader "sees" stray kana in artwork, and the English one sees stray letters.

read(photo bytes, card name) -> {"lg": "ja" | "en" | None, "ja": n, "en": n}; None = couldn't tell (glare, sleeve, small
photo, card back). Never raises. Needs the tesseract program with its jpn data (the workflow installs both); without it
every read is None and nothing changes.

    python photo_lang.py --test [n]     read the English listings and n Japanese ones of ebay_value.json, print a table
"""
import os
import re
import shutil
import subprocess
import tempfile

# Words of Japanese card text, two characters or more (a single kana or kanji turns up in noise).
JA_MARKS = ("キャラ", "ドン", "する", "この", "自分", "相手", "登場", "リーダー", "ターン", "アタック", "カウンター", "トリガー",
            "コスト", "パワー", "以下", "以上", "まで", "持つ", "場合", "できる", "できない", "手札", "デッキ", "トラッシュ", "レスト",
            "アクティブ", "起動", "メイン", "ブロッカー", "速攻", "効果", "特徴", "選び", "加える", "一味", "海賊", "海軍", "ライフ",
            "カード", "バトル", "イベント", "ステージ", "付与", "される", "ない", "枚まで", "枚を", "を持", "中、")
# Words of English card text, four letters or more. Not the card types and labels a Japanese card prints in English too
# ("CHARACTER", "LEADER", "EVENT", "STAGE"), and not the game's name.
EN_WORDS = frozenset("""your this turn opponent opponents when attacking play cards hand deck trash rest rested active cost
power during battle then draw look reveal less more once activate main blocker rush banish trigger counter life give gains
gain cannot with type including from bottom have each other return place select choose until attack attacks would instead
that card characters played base effect effects under after their them owner""".split())
# Tuned on the live feed, 16 Dec 2026 (run 49545674795: 26 English-valued listings + 60 the listing itself calls Japanese):
# Japanese ones read 2-17 Japanese card words (54 of 60; the other 6 read 0-1) and never more than 1 English word;
# English ones read 3-17 English words and never more than 1 Japanese word ("ドン" once).
JA_MIN = 2          # distinct Japanese card words for "Japanese"...
JA_EN_MAX = 1       # ...with at most this many English ones
EN_MIN = 3          # distinct English card words (the card's own name counts double) for "English"...
EN_JA_MAX = 1       # ...with at most this many Japanese ones
SIDE = 2000         # the photo's long side when it's read
TIMEOUT = 25         # seconds per read


def available():
    return bool(shutil.which("tesseract"))


def bigger(url):
    """eBay's largest size of a photo."""
    return re.sub(r"s-l\d+", "s-l1600", url or "")


def ja_hits(text):
    t = re.sub(r"\s+", "", text or "")
    return sorted({m for m in JA_MARKS if m in t})


def en_hits(text, name=None):
    words = set(re.findall(r"[a-z]{4,}", (text or "").lower()))
    hits = sorted(words & EN_WORDS)
    own = [w for w in re.findall(r"[a-z]{4,}", re.sub(r"\(.*?\)", " ", str(name or "")).lower()) if w in words]
    return hits, own


def verdict(ja, en, own=()):
    """'ja' | 'en' | None from the Japanese card words, English card words and the card's own name words that were read."""
    e = len(en) + 2 * len(own)
    if len(ja) >= JA_MIN and e <= JA_EN_MAX:
        return "ja"
    if e >= EN_MIN and len(ja) <= EN_JA_MAX:
        return "en"
    return None


def _ocr(path, lang):
    """What Tesseract reads in the picture ('' when it takes too long: very noisy photos can)."""
    try:
        r = subprocess.run(["tesseract", path, "-", "-l", lang, "--psm", "11"], capture_output=True, text=True,
                           timeout=TIMEOUT, encoding="utf-8", errors="replace", env=dict(os.environ, OMP_THREAD_LIMIT="1"))
    except subprocess.TimeoutExpired:
        return ""
    return r.stdout or ""


def read(data, name=None, ocr=None):
    """The language written on the card in this photo. ocr(path, 'jpn' | 'eng') -> text can be passed in (tests)."""
    out = {"lg": None, "ja": 0, "en": 0}
    if not ocr and not available():
        return dict(out, why="tesseract not installed")
    try:
        import cv2
        import numpy as np
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)
        if img is None:
            return dict(out, why="photo didn't open")
        h, w = img.shape[:2]
        s = SIDE / max(h, w)
        img = cv2.resize(img, (max(1, int(w * s)), max(1, int(h * s))), interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "p.png")
            cv2.imwrite(p, img)
            ja = ja_hits((ocr or _ocr)(p, "jpn"))
            en, own = en_hits((ocr or _ocr)(p, "eng"), name)
    except Exception as e:  # noqa: BLE001
        return dict(out, why=type(e).__name__)
    return {"lg": verdict(ja, en, own), "ja": len(ja), "en": len(en) + 2 * len(own), "jw": ja[:6], "ew": (own + en)[:6]}


def _test(n_ja):
    import json
    import time
    import pick_photo
    here = os.path.dirname(os.path.abspath(__file__))
    d = json.load(open(os.path.join(here, "ebay_value.json"), encoding="utf-8"))
    en = [x for x in d["items"] if x["lang"] == "en" and x.get("image")]
    ja = [x for x in d["items"] if x["lang"] == "ja" and x.get("lang_by") == "ebay" and x.get("image")][:n_ja]
    tally = {}
    for x in en + ja:
        t0 = time.time()
        try:
            r = read(pick_photo._get(bigger(x["image"])), x.get("ref_name"))
        except Exception as e:  # noqa: BLE001
            r = {"lg": None, "why": type(e).__name__}
        k = (x["lang"], x.get("lang_by"), r.get("lg"))
        tally[k] = tally.get(k, 0) + 1
        print(f"{x['lang']}/{x.get('lang_by'):6} -> {str(r.get('lg')):4} ja={r.get('ja')} en={r.get('en')} {time.time() - t0:4.1f}s "
              f"{x['num']} {x['url'].rsplit('/', 1)[-1]} {x['title'][:60]} | {' '.join(r.get('jw') or [])} | "
              f"{' '.join(r.get('ew') or [])} {r.get('why') or ''}")
    for k in sorted(tally, key=str):
        print(k, tally[k])


if __name__ == "__main__":
    import sys
    if "--test" in sys.argv:
        i = sys.argv.index("--test")
        _test(int(sys.argv[i + 1]) if len(sys.argv) > i + 1 else 40)
