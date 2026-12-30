"""13 Dec 2026: every eBay good-value listing's photo is compared with the official picture of each version of its
number, so an alt art listing that's really the plain card (or the reverse) isn't valued as the wrong version.
Uses the real ORB matcher on made-up "artworks" (random shapes), photographed at an angle. No network.

Run:  python -m unittest tests.test_value_photos
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import art_match  # noqa: E402
import ebay_value as ev  # noqa: E402

try:
    import cv2
    import numpy as np
except ImportError:          # pragma: no cover
    cv2 = None

NOW = 1_797_000_000
CAT = {"meta": {"fx": 1.5}, "cards": [
    ["101", "s", "EB02-061", "Monkey.D.Luffy (061)", "SEC", "card", 18.2, 0, []],
    ["102", "s", "EB02-061", "Monkey.D.Luffy (061) (Alternate Art)", "SEC", "card", 74.56, 0, []],
    ["103", "s", "EB02-061", "Monkey.D.Luffy (061) (Manga)", "SEC", "card", 4759.95, 0, []],
    ["104", "s", "EB02-061", "Monkey.D.Luffy - EB02-061 (Reprint)", "SEC", "card", 18.9, 0, []],
    ["201", "s", "OP14-112", "Boa Hancock - OP14-112", "SR", "card", 4.07, 0, []],
    ["202", "s", "OP14-112", "Boa Hancock - OP14-112 (Alternate Art)", "SR", "card", 69.62, 0, []],
    ["203", "s", "OP14-112", "Boa Hancock - OP14-112 (SP)", "SR", "card", 486.3, 0, []],
    ["301", "s", "ST37-001", "Monkey.D.Luffy (001)", "L", "card", 0.84, 0, []],
    ["302", "s", "ST37-001", "Monkey.D.Luffy (001) (Alternate Art)", "L", "card", 26.72, 0, []],
]}
# Japanese: OP05-098 plain, a parallel, and a promo printing
JPC = {"j:OP05-098": ("OP05-098", "Enel", "", None), "j:OP05-098_p1": ("OP05-098", "Enel", "Parallel", None),
       "j:OP05-098_p4": ("OP05-098", "Enel", "Limited product", None)}


def art(seed):
    """A made-up card picture: lots of random shapes and text (ORB needs corners)."""
    rng = np.random.default_rng(seed)
    img = np.full((560, 400, 3), 235, np.uint8)
    for _ in range(140):
        c = tuple(int(v) for v in rng.integers(0, 255, 3))
        x, y = int(rng.integers(0, 400)), int(rng.integers(0, 560))
        k = rng.integers(0, 3)
        if k == 0:
            cv2.circle(img, (x, y), int(rng.integers(4, 30)), c, -1)
        elif k == 1:
            cv2.rectangle(img, (x, y), (x + int(rng.integers(5, 50)), y + int(rng.integers(5, 50))), c, -1)
        else:
            cv2.putText(img, "OP" + str(int(rng.integers(10, 99))), (x, y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, c, 2)
    return img


def same_drawing(img, seed):
    """Another printing of img: the same drawing, with a new background along the top."""
    out = img.copy()
    out[:150] = art(seed)[:150]
    return out


def photo_of(img):
    """The card photographed: tilted, on a darker table, slightly smaller."""
    h, w = img.shape[:2]
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    dst = np.float32([[60, 40], [w + 20, 70], [w + 40, h + 50], [30, h + 20]])
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(img, m, (w + 100, h + 100), borderValue=(40, 40, 40))


def jpg(img):
    return cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])[1].tobytes()


@unittest.skipIf(cv2 is None, "opencv not installed")
class ValuePhotos(unittest.TestCase):
    def setUp(self):
        regular = art(1)
        self.pics = {  # official pictures (reprint = same art as the regular card)
            "101": regular, "102": art(2), "103": art(3), "104": regular,
            "201": art(11), "202": art(12), "203": art(13),
            "301": art(31), "302": same_drawing(art(31), 32),
            "OP05-098": art(21), "OP05-098_p1": art(22), "OP05-098_p4": art(23),
        }
        self.photos = {}

    def fetch(self, url):
        if "tcgplayer" in url:
            pid = url.rsplit("/", 1)[1].split("_")[0]
            if pid not in self.pics:
                raise OSError("404")
            return jpg(self.pics[pid])
        if "onepiece-cardgame" in url:
            for k in sorted(self.pics, key=len, reverse=True):
                if k + ".png" in url.replace("%2F", "/"):
                    return jpg(self.pics[k])
            raise OSError("404")
        return jpg(self.photos[url.replace("s-l1600", "s-l800")])       # the scanner's matcher asks for the largest size

    def listing(self, iid, title, num, total, card=None, ref=None, lang="en", shows=None):
        url = f"https://i.ebayimg.com/images/g/{iid}/s-l500.jpg"
        self.photos[url.replace("s-l500", "s-l800")] = photo_of(self.pics[shows])
        x = {"id": iid, "title": title, "num": num, "total": total, "lang": lang, "image": url, "found": NOW, "seen": NOW}
        if lang == "en":
            x.update(card=card, ref=ref, ref_kind="tcgplayer", pct=round((ref - total) / ref * 100, 1))
        else:
            x.update(card=None, ref=ref, ref_kind="listings", pct=round((ref - total) / ref * 100, 1))
        return x

    def pass_(self, items, old=None):
        out = {"items": items}
        saved, done, dropped = ev.photo_pass(out, CAT, JPC, {}, old, NOW, log=lambda *_: None, fetch=self.fetch)
        return out, saved, done, dropped

    def test_plain_card_listed_as_alt_art_is_dropped(self):
        # "Secret Rare Alternate Art Foil" but the photo is the plain SEC: worth A$18 x1.5, not the alt art's price
        x = self.listing("a", "Bandai Monkey D. Luffy EB02-061 Secret Rare Alternate Art Foil", "EB02-061", 49.6,
                         "t:102", 111.84, shows="101")
        out, saved, done, dropped = self.pass_([x])
        self.assertEqual((done, dropped, out["items"]), (1, 1, []))
        self.assertEqual(saved["a"]["v"], "other")

    def test_real_alt_art_is_kept_and_marked(self):
        x = self.listing("b", "Bandai Monkey D. Luffy EB02-061 SEC Alt Art Foil", "EB02-061", 49.6, "t:102", 111.84, shows="102")
        out, saved, *_ = self.pass_([x])
        # "k" (20 Dec 2026): the one printing the photo shows, which printing_identity resolves a listing with
        self.assertEqual(out["items"][0]["pcheck"], {"v": "match", "name": "Monkey.D.Luffy (061) (Alternate Art)", "k": "t:102", "x": 1})

    def test_wrong_version_revalued_when_still_a_deal(self):
        # listed as the alt art (A$104) but it's the SP (A$729): the photo says SP, and it's a much better deal
        x = self.listing("c", "Boa Hancock OP14-112 Alt Art", "OP14-112", 166.25, "t:202", 104.43, shows="203")
        x["pct"] = -59.0
        out, *_ = self.pass_([x])
        y = out["items"][0]
        self.assertEqual((y["card"], y["ref"], y["pcheck"]["relabel"]), ("t:203", 729.45, True))
        self.assertGreater(y["pct"], 70)

    def test_sp_listing_that_is_the_plain_card(self):
        x = self.listing("d", "Bandai One Piece Boa Hancock OP14-112 SP Special Holo", "OP14-112", 166.25, "t:203", 729.45, shows="201")
        out, saved, done, dropped = self.pass_([x])
        self.assertEqual((dropped, out["items"]), (1, []))

    def test_result_reused_next_run(self):
        x = self.listing("e", "Monkey D. Luffy EB02-061 Alternate Art", "EB02-061", 49.6, "t:102", 111.84, shows="101")
        _, saved, *_ = self.pass_([dict(x)])
        self.photos.clear()                                   # nothing downloaded again
        out, saved2, done, dropped = self.pass_([dict(x)], saved)
        self.assertEqual((done, dropped), (0, 1))

    def test_new_photo_checked_again(self):
        x = self.listing("f", "Monkey D. Luffy EB02-061 Alternate Art", "EB02-061", 49.6, "t:102", 111.84, shows="102")
        _, saved, *_ = self.pass_([dict(x)])
        saved["f"]["img"] = "https://i.ebayimg.com/old.jpg"
        _, _, done, _ = self.pass_([dict(x)], saved)
        self.assertEqual(done, 1)

    def test_missing_official_picture_is_unsure_not_other(self):
        del self.pics["102"]                                  # TCGplayer has no picture of the alt art yet
        x = self.listing("g", "Monkey D. Luffy EB02-061 Alt Art", "EB02-061", 80.0, "t:102", 111.84, shows="103")   # 28% under
        out, saved, *_ = self.pass_([x])
        self.assertEqual(out["items"][0]["pcheck"]["v"], "unsure")

    def test_very_cheap_and_no_photo_match_is_left_out(self):
        del self.pics["102"]
        x = self.listing("u", "Monkey D. Luffy EB02-061 Alt Art Signed", "EB02-061", 49.6, "t:102", 111.84, shows="103")
        out, saved, done, dropped = self.pass_([x])                 # 56% under (the real one, 13 Dec), photo unsure
        self.assertEqual((saved["u"]["v"], dropped, out["items"]), ("unsure", 1, []))
        y = self.listing("v", "Monkey D. Luffy EB02-061 Alt Art", "EB02-061", 80.0, "t:102", 111.84, shows="103")
        out, *_ = self.pass_([y])                                    # 28% under: kept with the warning
        self.assertEqual(out["items"][0]["pcheck"]["v"], "unsure")

    def test_japanese_parallel_that_is_the_plain_card(self):
        x = self.listing("h", "Enel OP05-098 Parallel Japanese", "OP05-098", 30.0, ref=60.0, lang="ja", shows="OP05-098")
        out, saved, done, dropped = self.pass_([x])
        self.assertEqual((dropped, saved["h"]["v"]), (1, "other"))

    def test_japanese_plain_card_kept(self):
        x = self.listing("i", "Enel OP05-098 L Japanese", "OP05-098", 5.0, ref=9.0, lang="ja", shows="OP05-098")
        out, *_ = self.pass_([x])
        self.assertEqual(out["items"][0]["pcheck"]["v"], "match")

    # 30 Dec 2026: Luffy ST37-001. The regular and the alt art share one drawing, only the background differs: the photo
    # scored 335 and 318, and the title ("Alt Art Foil Leader") was believed
    LUFFY = "Bandai One Piece CCG Monkey D. Luffy ST37-001 Alt Art Foil Leader ENG 5000"

    def test_regular_sold_as_an_alt_art_with_the_same_drawing_is_left_out(self):
        x = self.listing("l", self.LUFFY, "ST37-001", 32.54, "t:302", 40.08, shows="301")
        out, saved, done, dropped = self.pass_([x])
        self.assertIsNone(saved["l"]["x"])
        self.assertEqual((dropped, out["items"]), (1, []))

    @unittest.skipUnless(art_match.available(), "node isn't installed")
    def test_the_genuine_alt_art_with_the_same_drawing_is_kept(self):
        x = self.listing("m", self.LUFFY, "ST37-001", 32.54, "t:302", 40.08, shows="302")
        out, saved, *_ = self.pass_([x])
        self.assertEqual((saved["m"]["v"], saved["m"]["best"], saved["m"]["near"]), ("match", "t:302", []))
        self.assertEqual(out["items"][0]["pcheck"]["v"], "match")

    def test_the_second_look(self):
        x, _ = self.luffy([])
        def ask(k, status="match", group=None, sure=4.0):
            r = {"status": status, "k": k, "group": group or [k], "drawing": ["t:301", "t:302"], "by": "part", "sure": sure}
            return ev.tie_break(x, "match", "t:302", ["t:301"], CAT, {}, {}, {}, log=lambda *_: None, check=lambda *a, **kw: r)
        self.assertEqual(ask("t:302"), ("match", "t:302", []))                          # it is the alt art
        self.assertEqual(ask("t:301"), ("other", "t:301", []))                          # it is the regular
        self.assertEqual(ask("t:302", sure=1.0), ("match", "t:302", ["t:301"]))         # not clear enough: still undecided
        self.assertEqual(ask(None, status="unsure"), ("match", "t:302", ["t:301"]))

    def luffy(self, near, best="t:302", v="match", total=32.54):
        x = {"id": "l", "title": self.LUFFY, "num": "ST37-001", "total": total, "lang": "en", "image": "u", "card": "t:302",
             "ref": 40.08, "pct": round((40.08 - total) / 40.08 * 100, 1)}
        pc = {"img": "u", "v": v, "best": best, "x": None, "near": near, "name": "Alt", "target": "Alt", "s": 318, "why": None}
        return x, pc

    def test_hidden_when_the_prices_are_far_apart_and_warned_when_they_are_close(self):
        x, pc = self.luffy(["t:301"])
        self.assertIsNone(ev.apply_photo(dict(x), pc, ev.catalog_index(CAT)))
        close = {"meta": {"fx": 1.5}, "cards": [list(r) for r in CAT["cards"] if r[2] == "ST37-001"]}
        close["cards"][0][6] = 15.0                                                   # A$22.50 against A$40.08
        self.assertEqual(ev.apply_photo(dict(x), pc, ev.catalog_index(close))["pcheck"]["v"], "unsure")
        close["cards"][0][6] = 25.0                                                   # worth about the same: no harm either way
        self.assertEqual(ev.apply_photo(dict(x), pc, ev.catalog_index(close))["pcheck"]["v"], "match")
        close["cards"][0][6] = None                                                   # no price for the other one: as before
        self.assertEqual(ev.apply_photo(dict(x), pc, ev.catalog_index(close))["pcheck"]["v"], "match")

    def test_a_plain_card_is_never_hidden_for_looking_like_a_dearer_one(self):
        x, pc = self.luffy(["t:302"], best="t:301", total=1.0)
        self.assertEqual(ev.undecided(x, "t:301", ["t:302"], ev.catalog_index(CAT)), (None, None))

    def test_a_photo_that_settles_it_is_kept(self):
        x, pc = self.luffy([])
        self.assertEqual(ev.apply_photo(x, dict(pc, x="t:302"), ev.catalog_index(CAT))["pcheck"]["v"], "match")

    def test_near_keys(self):
        self.assertEqual(ev.near_keys({"t:301": 335, "t:302": 318}, "t:302"), ["t:301"])
        self.assertEqual(ev.near_keys({"a": 458, "b": 60, "c": 437}, "a"), ["c"])           # Ace OP02-013 manga: its reprint only
        self.assertEqual(ev.near_keys({}, None), [])

    def test_japanese_parallel_title_that_fits_the_plain_card_too_is_warned(self):
        x = {"id": "j", "title": "Enel OP05-098 Parallel Japanese", "num": "OP05-098", "lang": "ja", "total": 50.0, "pct": 20.0, "image": "u"}
        pc = {"img": "u", "v": "match", "best": "j:OP05-098_p1", "x": None, "near": ["j:OP05-098"], "name": "Enel", "target": None}
        self.assertEqual(ev.apply_photo(dict(x), pc, {})["pcheck"]["v"], "unsure")
        promo = dict(x, title="Enel OP05-098 Flagship Battle Promo Japanese")                # shares its picture by nature
        self.assertEqual(ev.apply_photo(promo, pc, {})["pcheck"]["v"], "match")

    def test_unsettled_results_saved_before_this_are_looked_at_once_more(self):
        x, pc = self.luffy([])
        old = {k: v for k, v in pc.items() if k != "near"}
        self.assertTrue(ev.needs_photo(x, old))
        self.assertFalse(ev.needs_photo(x, dict(old, x="t:302")))                       # settled: nothing to redo
        self.assertFalse(ev.needs_photo(x, pc))
        self.assertTrue(ev.needs_photo(dict(x, image="new"), pc))

    def test_budget(self):
        xs = [self.listing(f"z{i}", "Monkey D. Luffy EB02-061 Alt Art", "EB02-061", 49.6, "t:102", 111.84, shows="102") for i in range(4)]
        out = {"items": xs}
        saved, done, _ = ev.photo_pass(out, CAT, JPC, {}, None, NOW, log=lambda *_: None, fetch=self.fetch, budget=2)
        self.assertEqual(done, 2)
        self.assertEqual(sum(1 for x in out["items"] if x.get("pcheck")), 2)      # the rest wait for the next run


if __name__ == "__main__":
    unittest.main()
