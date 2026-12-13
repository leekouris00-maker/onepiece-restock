"""
Where each Japanese promo came from: the 入手情報 ("how to get it") line on Bandai's official Japanese
card list, for the promotion cards (series 550901) and the cards from limited products (550801).

    python promo_sources.py            # read Bandai's two pages, update jp_promo_sources.json, list new wording

Bandai's page is the source of truth. jp_promo_sources.json keeps the last good read (and is what
OneMate uses if Bandai can't be reached): {"updated", "series": {"550901": {card id: [Japanese, ...]}, ...}}.
Card ids are Bandai's (P-001, OP10-042_p3...), the same as jp_catalog.json.

english() turns Bandai's wording into an English label ("BASE SHOP Limited Card Collection Vol. 1",
"Flagship Battle Apr 2024 Top 8 prize", "Weekly Shonen Jump issue 19 mail-in offer (on sale 7 Apr 2025)").
EXACT covers wording a word list can't; anything new is translated word by word, and whatever is still
Japanese stays Japanese (still searchable), and is listed when this runs so it can be added to EXACT.
"""
import datetime as dt
import html
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request

URL = "https://www.onepiece-cardgame.com/cardlist/?series={}"
SERIES = ("550901", "550801")
UA = "Mozilla/5.0 (compatible; onemate-promo-sources/1.0; +https://github.com/leekouris00-maker/onepiece-restock)"
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "jp_promo_sources.json")
MIN_CARDS = {"550901": 300, "550801": 120}      # fewer than this read from a page: the page changed, keep the old list

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
JP = re.compile(r"[぀-ヿ㐀-鿿]")


# ---------------------------------------------------------------- reading Bandai's page
def parse(page):
    """{card id: [入手情報 lines]} from one card-list page. Each card is <dl class="modalCol" id="...">;
    its source is <div class="getInfo"><h3>入手情報</h3>TEXT<div class="getInfoBtnCol">..."""
    out = {}
    for m in re.finditer(r'<dl\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</dl>', page, re.S):
        cid, body = m.group(1), m.group(2)
        g = re.search(r'class="getInfo"[^>]*>(.*?)(?:<div class="getInfoBtnCol"|</div>)', body, re.S)
        if not g:
            continue
        raw = re.sub(r"<h3\b[^>]*>.*?</h3>", "", g.group(1), flags=re.S)
        for part in re.split(r"<br\s*/?>", raw):
            t = clean(html.unescape(re.sub(r"<[^>]+>", "", part)))
            if t and t not in out.setdefault(cid, []):
                out[cid].append(t)
    return out


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("​", "").replace("﻿", "")).strip()


def fetch(series):
    req = urllib.request.Request(URL.format(urllib.parse.quote(series)),
                                 headers={"User-Agent": UA, "Accept-Language": "ja,en;q=0.5"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def load_cache(path=CACHE):
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d.get("series"), dict) else {"series": {}}
    except (OSError, ValueError):
        return {"series": {}}


def refresh(path=CACHE, fetcher=fetch):
    """Read both pages; a page that can't be read (or looks wrong) keeps its last good list.
    Returns (sources {card id: [Japanese]}, notes)."""
    cache, notes, changed = load_cache(path), [], False
    for s in SERIES:
        try:
            got = parse(fetcher(s))
        except Exception as e:  # noqa: BLE001
            notes.append(f"Bandai page {s} couldn't be read ({e}); kept the saved list")
            continue
        if len(got) < MIN_CARDS[s]:
            notes.append(f"Bandai page {s} gave only {len(got)} cards; kept the saved list")
            continue
        if got != cache["series"].get(s):
            cache["series"][s], changed = got, True
    if changed:
        cache["updated"] = dt.date.today().isoformat()
        with open(path, "w", encoding="utf-8") as f:
            json.dump(cache, f, ensure_ascii=False, indent=0, sort_keys=True)
            f.write("\n")
    merged = {}
    for s in SERIES:
        for cid, v in (cache["series"].get(s) or {}).items():
            merged.setdefault(cid, []).extend(x for x in v if x not in merged.get(cid, []))
    return merged, notes


# ---------------------------------------------------------------- English labels
# Whole wording that reads badly word by word (after NFKC, so （）＆！ are ASCII).
EXACT = {
    "始めようキャンペーン プロモーションパック": "Let's Start campaign Promotion Pack",
    "3周年!ワンピースカードトレジャーキャンペーンパック": "3rd Anniversary ONE PIECE Card Treasure Campaign Pack",
    "セブンイレブンタイアップキャンペーン オリジナルカード": "7-Eleven tie-in campaign card",
    "モスバーガータイアップキャンペーン オリジナルカード": "MOS Burger tie-in campaign card",
    "シリアルナンバー入りルフィ ゲットキャンペーン": "Serial-numbered Luffy giveaway",
    "シリアルナンバー入りナミ ゲットキャンペーン": "Serial-numbered Nami giveaway",
    "「プロモーションカードセット2025」ゲットキャンペーン": "Promotion Card Set 2025 giveaway",
    "『ONE PIECE FILM RED』入場者プレゼント フィナーレセット": "ONE PIECE FILM RED cinema gift: Finale Set",
    "『ONE PIECE FILM RED』入場者プレゼント アンコールパック": "ONE PIECE FILM RED cinema gift: Encore Pack",
    "『ONE PIECE FILM RED』第2弾入場者プレゼント チュートリアルデッキ": "ONE PIECE FILM RED 2nd cinema gift: Tutorial Deck",
    "『ONE PIECE学園 10巻』付録": "ONE PIECE Academy Vol. 10 (book bonus card)",
    "一番くじ ONE PIECE CARD GAME 購入者特典": "Ichiban Kuji ONE PIECE CARD GAME buyer bonus",
    "『MONSTERS 一百三情飛龍侍極』セットBOX特典": "MONSTERS (Hyakusan Jouhiryuu Jigoku) set box bonus",
    "ONE PIECE ODYSSEYデラックスエディション": "ONE PIECE ODYSSEY Deluxe Edition",
    "ONE PIECE magazine別冊 Focus on〝ONE PIECE FAN LETTER〟付録": "ONE PIECE magazine special: Focus on \"ONE PIECE FAN LETTER\" (bonus card)",
    "ONE PIECE magazine 特集 週刊少年ジャンプとONE PIECE 020 付録": "ONE PIECE magazine feature \"Weekly Shonen Jump and ONE PIECE\" 020 (bonus card)",
    "交流会(小学生以下限定含む)": "Meetup event (incl. kids' session)",
    "チャンピオンシップセット2023(旧四皇)": "Championship Set 2023 (Former Four Emperors)",
    "チャンピオンシップセット2023(エース・サボ・ルフィ)": "Championship Set 2023 (Ace, Sabo, Luffy)",
    "オフィシャルプレイマット ネフェルタリ・ビビ": "Official Playmat Nefeltari Vivi",
    "メラメラの実争奪戦 上位記念品": "Mera Mera no Mi Battle top-placing prize",
}

# Word list, longest first so 'スタンダードバトルパック' wins over 'スタンダードバトル'.
WORDS = [
    ("ONE PIECEカードゲーム", ""), ("ONE PIECE カードゲーム", ""),
    ("BASE SHOPリミテッドカードコレクション", "BASE SHOP Limited Card Collection "),
    ("プレミアムブースター", "Premium Booster "), ("ストレージボックスセット", " Storage Box Set"),
    ("プレミアムカードコレクション", "Premium Card Collection "), ("ベストセレクション", "Best Selection "),
    ("25周年エディション", "25th Anniversary Edition"), ("Live Action Edition", "Live Action Edition "),
    ("麦わらの一味", "Straw Hat Crew"), ("バロックワークス", "Baroque Works"), ("ウタ", "Uta"),
    ("メラメラの実争奪戦", "Mera Mera no Mi Battle "), ("オフィシャルプレイマット", "Official Playmat "),
    ("リミテッドエディション", "Limited Edition "), ("カードセット", " Card Set "),
    ("スタンダードバトルパック", "Standard Battle Pack "), ("スタンダードバトル", "Standard Battle "),
    ("フラッグシップバトル", "Flagship Battle "), ("エクストラグランドバトル", "Extra Grand Battle "),
    ("8パックバトル", "8-Pack Battle "), ("チャンピオンシップセット", "Championship Set "),
    ("チャンピオンシップ", "Championship "), ("プロモーションパック", "Promotion Pack "),
    ("プロモーションカードセット", "Promotion Card Set "), ("交流会", "Meetup event "),
    ("エリア決勝大会権利獲得記念品", " Area Final qualifier prize"), ("エリア決勝大会", " Area Final"),
    ("決勝トーナメント上位記念品", " Final Tournament top-placing prize"), ("決勝トーナメント", " Final Tournament"),
    ("決勝大会", " Final"), ("エリア大会", " Area event"), ("1次予選", " Qualifier 1"), ("2次予選", " Qualifier 2"),
    ("予選", " Qualifier"), ("開催記念品", " prize"), ("優勝記念品", " winner prize"), ("上位記念品", " top-placing prize"),
    ("来場記念品", " attendee gift"), ("来場者特典", " attendee gift"), ("記念品", " prize"),
    ("限定特典カード", " (bonus card)"), ("特典カード", " bonus card"), ("購入者特典", " buyer bonus"), ("特典", " bonus"),
    ("週刊少年ジャンプ", "Weekly Shonen Jump "), ("最強ジャンプ", "Saikyo Jump "), ("勉タメジャンプ", "Bentame Jump "),
    ("ジャンプGIGA", "Jump GIGA "), ("Vジャンプ", "V Jump "), ("ワンピース・マガジン", "ONE PIECE magazine "),
    ("応募者全員大サービス", " mail-in offer"), ("応募者全員サービス", " mail-in offer"), ("付録", " (bonus card)"),
    ("ゲットキャンペーン", " giveaway"), ("キャンペーン", " campaign"), ("Volume.", "Vol. "),
]
WORDS.sort(key=lambda w: -len(w[0]))


def _month(m):
    return MONTHS[int(m) - 1] if 1 <= int(m) <= 12 else m + "月"


def english(ja):
    """Bandai's 入手情報 wording -> an English label. Never raises; worst case some Japanese is left."""
    s = clean(unicodedata.normalize("NFKC", ja or "").replace("\u2010", "-").replace("\u2011", "-"))
    if s in EXACT:
        return EXACT[s]
    # sale dates and issue numbers first, while the Japanese markers are still there
    s = re.sub(r"\((\d{4})年(\d{1,2})月(\d{1,2})日売\)",
               lambda m: f" (on sale {int(m.group(3))} {_month(m.group(2))} {m.group(1)})", s)
    s = re.sub(r"(\d{1,2})・(\d{1,2})合併特大号", r" issue \1-\2 (double issue)", s)
    s = re.sub(r"(\d{4})年(\d{1,2})月特大号", lambda m: f" {_month(m.group(2))} {m.group(1)} special issue", s)
    s = re.sub(r"(\d{1,2})月特大号", lambda m: f" {_month(m.group(1))} special issue", s)
    s = re.sub(r"(\d{1,2})月号", lambda m: f" {_month(m.group(1))} issue", s)
    s = re.sub(r"(\d{1,3})号", r" issue \1", s)
    # event dates: "2024 4月", "2025年9月~11月", "2023年10月", "2023年", "9月"
    s = re.sub(r"(\d{4})年(\d{1,2})月\s*[~〜]\s*(\d{1,2})月",
               lambda m: f" {_month(m.group(2))}-{_month(m.group(3))} {m.group(1)} ", s)
    s = re.sub(r"(\d{4})年?\s?(\d{1,2})月", lambda m: f" {_month(m.group(2))} {m.group(1)} ", s)
    s = re.sub(r"(\d{4})年", r" \1 ", s)
    s = re.sub(r"(?<![\d.])(\d{1,2})月", lambda m: f" {_month(m.group(1))} ", s)
    s = re.sub(r"ベスト(\d+)記念品", r" Top \1 prize", s)
    s = re.sub(r"ベスト(\d+)", r" Top \1", s)
    for a, b in WORDS:
        s = s.replace(a, b)
    s = re.sub(r"[『』「」]", "", s)
    s = re.sub(r"(?i)\bvol\.\s*", "Vol. ", s)
    s = re.sub(r"(Season)\s*(\d)", r"\1 \2", s)
    s = re.sub(r"(\d)(Season)", r"\1 \2", s)
    s = re.sub(r"(Set|Pack|Battle|Championship|Collection) ?(\d{4})", r"\1 \2", s)
    s = re.sub(r"\s*-\s*(.*?)\s*-\s*$", r" -\1-", s)          # "Premium Card Collection - Best Selection Vol. 4 -"
    s = re.sub(r"\s+\)", ")", re.sub(r"\(\s+", "(", s))
    return clean(s)


def label(sources):
    """[Japanese, ...] -> one English line ("A · B")."""
    out = []
    for j in sources or []:
        e = english(j)
        if e and e not in out:
            out.append(e)
    return " · ".join(out)


def untranslated(sources):
    return sorted({j for v in sources.values() for j in v if JP.search(english(j))})


def main():
    src, notes = refresh()
    for n in notes:
        print(f"::warning::{n}")
    left = untranslated(src)
    print(f"jp_promo_sources.json: {len(src)} promo cards with a source, {len({j for v in src.values() for j in v})} wordings")
    if left:
        print(f"::notice::{len(left)} promo source wording(s) still partly Japanese (add to EXACT in promo_sources.py): "
              + " | ".join(left[:20]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
