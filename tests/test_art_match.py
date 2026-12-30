"""Tests for the scanner's picture matcher in the deals board's close look (19 Dec 2026): art_match.py and
ebay_value.art_look. No network. The last class runs the real matcher (Node + OpenCV) on cards drawn by the test and
is skipped where either is missing.

Run:  python -m unittest tests.test_art_match
"""
import os
import shutil
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import art_match  # noqa: E402
import ebay_value as ev  # noqa: E402
from tests.test_top_pick import en, ja  # noqa: E402

QUIET = lambda *a, **k: None  # noqa: E731
# one number, four English versions: 1 the set printing, 2 its stamped prize version (same drawing), 3 a deck
# reprint with the same picture as 1, 4 the alt art (another drawing)
NAMES = {"t:1": "Nami", "t:2": "Nami (Winner)", "t:3": "Nami (Reprint)", "t:4": "Nami (Alternate Art)"}
OLD = {"verdict": "match", "scores": {"t:1": 500, "t:2": 480, "t:3": 490, "t:4": 20}, "target": "t:1", "best": "t:1", "best_name": "Nami"}


def seen(k, group=None, drawing=None, by="drawing", sure=None, status="match", target="t:1"):
    return {"status": status, "k": k, "group": group or ([k] if k else []), "drawing": drawing or group or ([k] if k else []),
            "by": by, "sure": sure, "names": NAMES, "target": target, "compared": 4, "ms": 1, "results": []}


class Judge(unittest.TestCase):
    def test_the_valued_version_is_the_one_in_the_photo(self):
        self.assertEqual(art_match.judge(seen("t:1", ["t:1", "t:3"], ["t:1", "t:2", "t:3"]), "t:1"), ("match", "t:1"))

    def test_another_drawing_is_another_version(self):
        self.assertEqual(art_match.judge(seen("t:4"), "t:1"), ("other", "t:4"))

    def test_a_clear_stamp_names_the_version(self):
        r = seen("t:2", ["t:2"], ["t:1", "t:2", "t:3"], by="part", sure=2.4)
        self.assertEqual(art_match.judge(r, "t:1"), ("other", "t:2"))
        self.assertEqual(art_match.judge(r, "t:2"), ("match", "t:2"))

    def test_a_faint_stamp_is_not_enough_to_throw_a_listing_out(self):
        r = seen("t:2", ["t:2"], ["t:1", "t:2", "t:3"], by="part", sure=1.1)
        self.assertEqual(art_match.judge(r, "t:1"), ("match", "t:1"))

    def test_not_sure_none_and_no_valued_version(self):
        self.assertEqual(art_match.judge(seen(None, status="unsure"), "t:1"), ("unsure", None))
        self.assertEqual(art_match.judge(seen(None, status="none"), "t:1"), ("unsure", None))
        self.assertEqual(art_match.judge(seen("t:4"), None), ("unsure", "t:4"))

    def test_the_valued_version_is_compared_first_and_the_list_is_capped(self):
        versions = {"t:%d" % i: ("u", "n") for i in range(40)}
        keys = art_match.order(versions, "t:39")
        self.assertEqual((keys[0], len(keys)), ("t:39", art_match.MAX_CARDS))

    def test_the_largest_listing_photo_is_asked_for(self):
        full = {"image": {"imageUrl": "https://i.ebayimg.com/images/g/a/s-l500.jpg"}, "additionalImages": [{"imageUrl": "https://i.ebayimg.com/images/g/b/s-l225.jpg"}]}
        self.assertEqual(art_match.photo_urls({}, full), ["https://i.ebayimg.com/images/g/a/s-l1600.jpg", "https://i.ebayimg.com/images/g/b/s-l1600.jpg"])


class CloseLook(unittest.TestCase):
    """ebay_value.art_look: the matcher's answer against pick_photo's."""
    def setUp(self):
        self._env = os.environ.pop("PHOTO_MATCH", None)

    def tearDown(self):
        os.environ.pop("PHOTO_MATCH", None)
        if self._env is not None:
            os.environ["PHOTO_MATCH"] = self._env

    def look(self, r, old=OLD, x=None):
        return ev.art_look(x or en(), {}, {}, None, {}, dict(old), log=QUIET, check=lambda *a, **k: r)

    def test_a_stamped_version_valued_as_the_plain_card_is_out(self):
        # pick_photo can't see it: the stamped card has the plain card's whole drawing
        got = self.look(seen("t:2", ["t:2"], ["t:1", "t:2", "t:3"], by="part", sure=2.4))
        self.assertEqual((got["verdict"], got["best_name"]), ("other", "Nami (Winner)"))

    def test_the_right_card_is_a_match(self):
        got = self.look(seen("t:1", ["t:1", "t:3"], ["t:1", "t:2", "t:3"], by="part", sure=2.0))
        self.assertEqual((got["verdict"], got["best_name"]), ("match", "Nami"))

    def test_another_artwork_is_out_even_when_the_old_check_passed_it(self):
        self.assertEqual(self.look(seen("t:4"))["verdict"], "other")

    def test_when_it_cannot_tell_the_old_answer_stands(self):
        for r in (seen(None, status="unsure"), seen(None, status="none"), {"status": "off", "why": "node isn't installed"}):
            self.assertEqual(self.look(r), OLD)

    def test_the_old_check_wins_inside_one_artwork_when_the_new_one_is_not_clear(self):
        # a foil or reprint the matcher couldn't separate, and pick_photo saw another version fit twice as well
        old = dict(OLD, verdict="other", best="t:3", best_name="Nami (Reprint)")
        self.assertEqual(self.look(seen("t:1", ["t:1", "t:2", "t:3"]), old)["verdict"], "other")

    def test_two_clear_answers_that_disagree_say_check_it_yourself(self):
        old = dict(OLD, verdict="other", best="t:4", best_name="Nami (Alternate Art)")
        got = self.look(seen("t:1", ["t:1", "t:3"], ["t:1", "t:2", "t:3"]), old)
        self.assertEqual((got["verdict"], got["why"]), ("unsure", "the two picture checks disagree"))

    def test_it_says_which_printings_it_could_not_tell_apart(self):
        self.assertEqual(self.look(seen("t:1", ["t:1", "t:2"], ["t:1", "t:2", "t:3"]))["near"], ["t:2", "t:3"])
        self.assertEqual(self.look(seen("t:1", ["t:1"], ["t:1", "t:2", "t:3"], by="part", sure=2.0))["near"], [])   # a clear part

    def test_it_can_be_turned_off(self):
        os.environ["PHOTO_MATCH"] = "old"
        self.assertEqual(self.look(seen("t:4")), OLD)

    def test_nothing_is_tried_when_the_pictures_did_not_load(self):
        old = {"verdict": "unsure", "why": "listing photos didn't load"}
        self.assertEqual(ev.art_look(en(), {}, {}, None, {}, old, log=QUIET, check=lambda *a, **k: self.fail("looked")), old)

    def test_a_crash_in_the_matcher_changes_nothing(self):
        def boom(*a, **k):
            raise RuntimeError("x")
        self.assertEqual(ev.art_look(en(), {}, {}, None, {}, dict(OLD), log=QUIET, check=boom), OLD)

    def test_a_japanese_sp_title_needs_a_parallel_in_the_photo(self):
        names = {"j:OP01-016": "Nami", "j:OP01-016_p1": "Nami (Parallel)", "j:OP01-016_p2": "Nami (Promo)"}
        old = {"verdict": "unsure", "scores": {"j:OP01-016": 6}, "target": None, "best": None}
        x = ja(title="One Piece Nami OP01-016 SP Japanese")
        plain = dict(seen("j:OP01-016", target=None), names=names)
        fancy = dict(seen("j:OP01-016_p2", target=None), names=names)
        self.assertEqual(self.look(plain, old, x)["verdict"], "other")
        got = self.look(fancy, old, x)
        self.assertEqual((got["verdict"], got["best_name"]), ("match", "Nami (Promo)"))
        # and the plain card listed as the plain card
        self.assertEqual(self.look(plain, old, ja(title="One Piece Nami OP01-016 Japanese"))["verdict"], "match")


def _tools():
    try:
        import cv2  # noqa: F401
        import numpy  # noqa: F401
    except ImportError:
        return False
    return bool(shutil.which("node"))


@unittest.skipUnless(_tools(), "needs Node and OpenCV")
class RealMatcher(unittest.TestCase):
    """The app's own matcher, started from Python, on cards drawn here: A the set printing, S the same drawing with a
    prize stamp, B new art. The photo is a tilted, blurred shot of one of them on a desk."""
    CAT = {"cards": [["1", "g", "OP01-016", "Nami", "R", "card"], ["2", "g", "OP01-016", "Nami (Winner)", "R", "card"],
                     ["4", "g", "OP01-016", "Nami (Alternate Art)", "R", "card"]]}

    @classmethod
    def setUpClass(cls):
        import cv2
        import numpy as np
        cls.cv2, cls.np = cv2, np
        W, H = 400, 558

        def art(seed):
            r = np.random.RandomState(seed)
            img = np.zeros((H, W, 3), np.uint8)
            img[:] = r.randint(40, 220, 3)
            for _ in range(60):
                c = tuple(int(v) for v in r.randint(0, 255, 3))
                p = (int(r.randint(0, W)), int(r.randint(20, int(H * 0.62))))
                if r.rand() < 0.5:
                    cv2.circle(img, p, int(r.randint(6, 46)), c, -1, cv2.LINE_AA)
                else:
                    cv2.rectangle(img, p, (p[0] + int(r.randint(8, 70)), p[1] + int(r.randint(8, 60))), c, -1)
            return img

        def frame(img):
            out = img.copy()
            cv2.rectangle(out, (0, 0), (W - 1, H - 1), (235, 235, 235), 14)
            cv2.rectangle(out, (14, int(H * 0.66)), (W - 14, H - 14), (40, 40, 200), -1)
            cv2.rectangle(out, (24, int(H * 0.68)), (W - 24, int(H * 0.86)), (226, 236, 232), -1)
            for i in range(4):
                cv2.putText(out, "When attacking draw one card", (30, int(H * 0.72) + i * 20), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (25, 25, 25), 1, cv2.LINE_AA)
            cv2.putText(out, "NAMI", (150, int(H * 0.93)), cv2.FONT_HERSHEY_DUPLEX, 0.9, (250, 250, 250), 2, cv2.LINE_AA)
            cv2.putText(out, "OP01-016", (W - 110, H - 22), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (250, 250, 250), 1, cv2.LINE_AA)
            return out
        a = frame(art(11))
        s = a.copy()
        cv2.rectangle(s, (250, 250), (372, 318), (20, 170, 240), -1)
        cv2.putText(s, "WINNER", (256, 292), cv2.FONT_HERSHEY_DUPLEX, 0.8, (10, 10, 60), 2, cv2.LINE_AA)
        cls.cards = {"1": a, "2": s, "4": frame(art(29))}

    def setUp(self):
        self._own = art_match._own
        art_match._own = ("", False, set(), set(), set())          # no own copies: the catalogue's picture address is used

    def tearDown(self):
        art_match._own = self._own

    def photo(self, pid, seed=3):
        cv2, np = self.cv2, self.np
        card = self.cards[pid]
        h, w = card.shape[:2]
        r = np.random.RandomState(seed)
        S = 900
        desk = np.zeros((S, S, 3), np.uint8)
        desk[:] = (70, 90, 110)
        for _ in range(20):
            cv2.rectangle(desk, tuple(int(v) for v in r.randint(0, S, 2)), tuple(int(v) for v in r.randint(0, S, 2)), tuple(int(v) for v in r.randint(0, 255, 3)), -1)
        desk = cv2.GaussianBlur(desk, (0, 0), 7)
        dst = np.float32([[250, 120], [640, 150], [660, 720], [230, 700]])
        M = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), dst)
        shot = cv2.warpPerspective(card, M, (S, S))
        mask = cv2.warpPerspective(np.full((h, w), 255, np.uint8), M, (S, S))
        out = np.where(mask[..., None] > 127, shot, desk)
        out = cv2.GaussianBlur(cv2.convertScaleAbs(out, alpha=0.9, beta=12), (0, 0), 0.8)
        return cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 82])[1].tobytes()

    def fetch(self, shown):
        def get(url):
            if "ebayimg" in url:
                return self.photo(shown)
            pid = url.split("/product/")[1].split("_")[0]
            return self.cv2.imencode(".png", self.cards[pid])[1].tobytes()
        return get

    def check(self, shown, valued):
        x = en(card="t:" + valued, num="OP01-016", image="https://i.ebayimg.com/images/g/a/s-l500.jpg")
        r = art_match.check(x, self.CAT, {}, None, None, fetch=self.fetch(shown), log=QUIET)
        return r, art_match.judge(r, r.get("target"))

    def test_the_card_itself(self):
        r, v = self.check("1", "1")
        self.assertEqual((r["status"], v), ("match", ("match", "t:1")), r)

    def test_the_alt_art_listed_as_the_plain_card(self):
        r, v = self.check("4", "1")
        self.assertEqual(v, ("other", "t:4"), r)

    def test_the_stamp_tells_the_prize_version_from_the_plain_card(self):
        r, v = self.check("2", "1")
        self.assertEqual(v, ("other", "t:2"), r)
        r, v = self.check("1", "2")
        self.assertEqual(v, ("other", "t:1"), r)
        r, v = self.check("2", "2")
        self.assertEqual(v, ("match", "t:2"), r)

    def test_a_photo_that_does_not_load_is_off(self):
        def gone(url):
            raise OSError("no")
        x = en(card="t:1", num="OP01-016", image="https://i.ebayimg.com/images/g/a/s-l500.jpg")
        self.assertEqual(art_match.check(x, self.CAT, {}, None, None, fetch=gone, log=QUIET)["status"], "off")


if __name__ == "__main__":
    unittest.main()
