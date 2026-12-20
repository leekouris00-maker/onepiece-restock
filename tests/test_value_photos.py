"""13 Dec 2026: every eBay good-value listing's photo is compared with the official picture of each version of its
number, so an alt art listing that's really the plain card (or the reverse) isn't valued as the wrong version.
Uses the real ORB matcher on made-up "artworks" (random shapes), photographed at an angle. No network.

Run:  python -m unittest tests.test_value_photos
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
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
        return jpg(self.photos[url])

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

    def test_budget(self):
        xs = [self.listing(f"z{i}", "Monkey D. Luffy EB02-061 Alt Art", "EB02-061", 49.6, "t:102", 111.84, shows="102") for i in range(4)]
        out = {"items": xs}
        saved, done, _ = ev.photo_pass(out, CAT, JPC, {}, None, NOW, log=lambda *_: None, fetch=self.fetch, budget=2)
        self.assertEqual(done, 2)
        self.assertEqual(sum(1 for x in out["items"] if x.get("pcheck")), 2)      # the rest wait for the next run


if __name__ == "__main__":
    unittest.main()
