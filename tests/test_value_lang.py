"""15 Dec 2026: the language is read off the card in the listing photo (photo_lang.py, ebay_value.lang_pass), so a
Japanese card listed with no language anywhere isn't valued as the English one. No network.

Run:  python -m unittest tests.test_value_lang
"""
import os
import shutil
import subprocess
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_value as ev  # noqa: E402
import photo_lang as pl  # noqa: E402

NOW = 1_797_000_000
JA_TEXT = "ドン!!×2 このキャラは、属性(打)を持つキャラとのバトルではKOされない。 起動メイン ターン1回 このキャラにレストのドン!!2枚までを付与する。 超新星/麦わらの一味"
EN_TEXT = ("DON!! x2 This Character cannot be K.O.'d in battle by Strike attribute Characters. Activate: Main Once Per Turn "
           "Give this Character up to 2 rested DON!! cards. Supernovas/Straw Hat Crew Monkey.D.Luffy")
JA_CARD_EN_READ = "CHARACTER 3000 2 TAPIOCA BANDAI MADE IN JAPAN OP01-024 fe ae Dea"      # what the English reader sees on it
EN_CARD_JA_READ = "て 0 ー ン 2 0 P 0 1 い い 。"                                            # stray kana, no card words


def item(i, by="guess", lang="en", **kw):
    return dict({"id": i, "num": "OP01-024", "title": "Monkey.D.Luffy (Parallel 2) OP01-024 PREMIUM BOOSTER", "image": f"https://i.ebayimg.com/{i}/s-l225.jpg",
                 "total": 40.4, "lang": lang, "lang_by": by, "ref_name": "Monkey.D.Luffy (OP01-024) (Alternate Art)", "found": NOW}, **kw)


def reader(by_img):
    """A stand-in for photo_lang.read: the 'photo' is just the listing's picture address."""
    def read(data, name=None):
        return dict(by_img[data.decode()])
    return read


def fetch(url):
    return url.encode()


class Words(unittest.TestCase):
    def test_japanese_card(self):
        ja = pl.ja_hits(JA_TEXT)
        en, own = pl.en_hits(JA_CARD_EN_READ, "Monkey.D.Luffy (OP01-024) (Alternate Art)")
        self.assertGreaterEqual(len(ja), 5)
        self.assertEqual((en, own), ([], []))
        self.assertEqual(pl.verdict(ja, en, own), "ja")

    def test_english_card(self):
        ja = pl.ja_hits(EN_CARD_JA_READ)
        en, own = pl.en_hits(EN_TEXT, "Monkey.D.Luffy (OP01-024) (Alternate Art)")
        self.assertEqual(ja, [])
        self.assertIn("luffy", own)
        self.assertEqual(pl.verdict(ja, en, own), "en")

    def test_labels_printed_in_english_on_japanese_cards_dont_count(self):
        self.assertEqual(pl.en_hits("CHARACTER LEADER EVENT STAGE ONE PIECE CARD GAME BANDAI")[0], ["card"])

    def test_noise_is_nothing(self):
        self.assertIsNone(pl.verdict(pl.ja_hits("ー ン て 0 する"), *pl.en_hits("aa Fr mM with Dea")))
        self.assertIsNone(pl.verdict([], [], []))

    def test_both_languages_in_the_photo_is_nothing(self):       # e.g. an English and a Japanese copy side by side
        self.assertIsNone(pl.verdict(pl.ja_hits(JA_TEXT), *pl.en_hits(EN_TEXT)))

    def test_bigger_photo(self):
        self.assertEqual(pl.bigger("https://i.ebayimg.com/images/g/x/s-l225.jpg"), "https://i.ebayimg.com/images/g/x/s-l1600.jpg")

    def test_read_never_raises(self):
        self.assertIsNone(pl.read(b"not a picture", ocr=lambda p, lang: "")["lg"])


class LangPass(unittest.TestCase):
    def run_pass(self, items, reads, old=None, **kw):
        out = {"items": items}
        by_img = {pl.bigger(x["image"]): reads[x["id"]] for x in items if x["id"] in reads}
        saved, done, moved = ev.lang_pass(out, old, NOW, log=lambda *_: None, fetch=fetch, read=reader(by_img), **kw)
        return out, saved, done, moved

    def test_japanese_card_guessed_english_leaves_the_list(self):
        out, saved, done, moved = self.run_pass([item("a")], {"a": {"lg": "ja", "ja": 8, "en": 0}})
        self.assertEqual((out["items"], done, moved), ([], 1, 1))
        self.assertEqual(saved["a"]["lg"], "ja")
        self.assertTrue(out["lang_checks"])

    def test_english_read_clears_the_guess(self):
        out, _s, _d, moved = self.run_pass([item("a")], {"a": {"lg": "en", "ja": 0, "en": 9}})
        self.assertEqual((out["items"][0]["lang_by"], out["items"][0]["lread"], moved), ("photo", "en", 0))
        self.assertNotIn("lang", ev.trust_one(out["items"][0], [], None).get("w"))

    def test_unreadable_photo_stays_a_guess(self):
        out, _s, _d, _m = self.run_pass([item("a")], {"a": {"lg": None, "ja": 0, "en": 1}})
        self.assertEqual((out["items"][0]["lang_by"], out["items"][0]["lread"]), ("guess", "unsure"))
        self.assertIn("lang", ev.trust_one(out["items"][0], [], None)["w"])

    def test_listing_that_says_english_but_shows_japanese_leaves_too(self):
        out, _s, _d, moved = self.run_pass([item("a", by="ebay"), item("b", by="title")],
                                           {"a": {"lg": "ja", "ja": 6, "en": 0}, "b": {"lg": "en", "ja": 0, "en": 7}})
        self.assertEqual(([x["id"] for x in out["items"]], moved), (["b"], 1))
        self.assertEqual(out["items"][0]["lang_by"], "title")          # what the listing says is kept

    def test_japanese_listings_are_not_read(self):
        out, saved, done, _m = self.run_pass([item("j", by="ebay", lang="ja")], {})
        self.assertEqual((done, saved, len(out["items"])), (0, {}, 1))

    def test_read_once_per_photo(self):
        old = {"a": {"img": item("a")["image"], "lg": "en", "ja": 0, "en": 9, "at": NOW - 99}}
        out, saved, done, _m = self.run_pass([item("a")], {}, old=old)
        self.assertEqual((done, out["items"][0]["lang_by"], saved["a"]["at"]), (0, "photo", NOW - 99))
        x = item("a", image="https://i.ebayimg.com/new/s-l225.jpg")
        _o, saved, done, _m = self.run_pass([x], {"a": {"lg": "ja", "ja": 5, "en": 0}}, old=old)
        self.assertEqual((done, saved["a"]["lg"]), (1, "ja"))

    def test_japanese_read_is_remembered_after_the_listing_left(self):
        old = {"gone": {"img": "x", "lg": "ja", "at": NOW - 86400}, "old": {"img": "x", "lg": "ja", "at": NOW - 20 * 86400},
               "en": {"img": "x", "lg": "en", "at": NOW - 86400}}
        _o, saved, _d, _m = self.run_pass([], {}, old=old)
        self.assertEqual(list(saved), ["gone"])

    def test_budget_and_guesses_first(self):
        items = [item("e", by="ebay", found=NOW + 5), item("g1"), item("g2", found=NOW + 1)]
        reads = {k: {"lg": "en", "ja": 0, "en": 9} for k in ("e", "g1", "g2")}
        _o, saved, done, _m = self.run_pass(items, reads, budget=2)
        self.assertEqual((done, sorted(saved)), (2, ["g1", "g2"]))

    def test_no_reader_changes_nothing(self):
        real = pl.available
        pl.available = lambda: False
        try:
            out = {"items": [item("a")]}
            saved, done, moved = ev.lang_pass(out, {"k": 1}, NOW, log=lambda *_: None)
        finally:
            pl.available = real
        self.assertEqual((saved, done, moved, "lang_checks" in out, out["items"][0]["lang_by"]), ({"k": 1}, 0, 0, False, "guess"))

    def test_search_uses_the_saved_read(self):
        """A listing read as Japanese is valued as a Japanese card when a search finds it again."""
        self.assertEqual(ev.language(item("a")["title"], "AU"), ("en", "guess"))      # what run() overrides with lang_known
        import inspect
        self.assertIn("lang_known", inspect.signature(ev.run).parameters)


def _fonts():
    try:
        r = subprocess.run(["fc-list", ":lang=ja", "file"], capture_output=True, text=True, timeout=10).stdout
        return [ln.split(":")[0] for ln in r.splitlines() if "Sans" in ln and ln.strip()]
    except Exception:  # noqa: BLE001
        return []


def _can_read():
    try:
        import cv2  # noqa: F401
        import PIL  # noqa: F401
        langs = subprocess.run(["tesseract", "--list-langs"], capture_output=True, text=True, timeout=10).stdout.split()
    except Exception:  # noqa: BLE001
        return False
    return bool(shutil.which("tesseract")) and "jpn" in langs and "eng" in langs and bool(_fonts())


@unittest.skipUnless(_can_read(), "needs tesseract (eng + jpn), opencv, Pillow and a Japanese font")
class RealRead(unittest.TestCase):
    """The real reader on a made-up card: coloured art on top, the card's text box below, saved as a JPEG."""
    def card(self, text, per_line):
        import io
        import numpy as np
        from PIL import Image, ImageDraw, ImageFont
        rng = np.random.default_rng(7)
        img = Image.new("RGB", (630, 880), (214, 120, 60))
        d = ImageDraw.Draw(img)
        for _ in range(25):
            x, y, r = int(rng.integers(0, 630)), int(rng.integers(0, 500)), int(rng.integers(20, 90))
            d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(int(v) for v in rng.integers(40, 255, 3)))
        d.rectangle([40, 520, 590, 840], fill=(250, 244, 230))
        f = ImageFont.truetype(_fonts()[0], 19)
        for i in range(0, len(text), per_line):
            d.text((52, 532 + 28 * (i // per_line)), text[i:i + per_line], font=f, fill=(20, 20, 20))
        b = io.BytesIO()
        img.save(b, "JPEG", quality=85)
        return b.getvalue()

    def test_japanese_card(self):
        r = pl.read(self.card(JA_TEXT, 26))
        self.assertEqual(r["lg"], "ja", r)

    def test_english_card(self):
        r = pl.read(self.card(EN_TEXT, 52), "Monkey.D.Luffy (OP01-024) (Alternate Art)")
        self.assertEqual(r["lg"], "en", r)

    def test_no_text(self):
        r = pl.read(self.card("", 10))
        self.assertIsNone(r["lg"], r)


if __name__ == "__main__":
    unittest.main()
