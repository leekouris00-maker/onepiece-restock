"""16 Dec 2026: eBay SOLD sales are checked by the listing's fields and by its photo, not only by the title's words
(sold_photo.py). Real ORB matcher on made-up artworks photographed at an angle (as tests/test_value_photos). No network.

Run:  python -m unittest tests.test_sold_photo
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ebay_comps as ec  # noqa: E402
import sold_photo as sp  # noqa: E402
from test_value_photos import CAT, art, cv2, jpg, photo_of  # noqa: E402

NOW = 1_797_000_000
JP = {"j:OP05-098": ("OP05-098", "Enel", "", None, ""), "j:OP05-098_p1": ("OP05-098", "Enel", "Parallel", None, "")}


@unittest.skipIf(cv2 is None, "opencv not installed")
class SoldPhoto(unittest.TestCase):
    def setUp(self):
        regular = art(1)
        self.pics = {"101": regular, "102": art(2), "103": art(3), "104": regular,      # 104 = reprint, same artwork
                     "201": art(11), "202": art(12), "203": art(13), "OP05-098": art(21), "OP05-098_p1": art(22)}
        self.photos, self.fetched, self.n = {}, [], 0
        self.tg = ec.targets(CAT, JP)

    def fetch(self, url):
        self.fetched.append(url)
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

    def sale(self, title, price, shows=None, card=None, day=10):
        self.n += 1
        iid = str(400000000000 + self.n)
        url = f"https://i.ebayimg.com/images/g/{iid}/s-l500.jpg"
        if shows:
            self.photos[url.replace("s-l500", "s-l800")] = photo_of(self.pics[shows])
        return {"item_id": iid, "title": title, "price": price, "last_sold": f"2026-12-{day:02d}T10:00:00Z",
                "url": f"https://www.ebay.com/itm/{iid}", "image": url if shows else None,
                "card": dict({"graded": False}, **(card or {}))}

    def checker(self, saved=None, ebay=None):
        return sp.Checker(CAT, JP, saved, NOW, fetch=self.fetch, ebay=ebay, log=lambda *_: None,
                          numbers=ec._tp().df.card_numbers)

    def entry(self, key, sales, ph=None):
        return ec.version_entry(sales, self.tg[key], ph=ph or self.checker(), key=key)

    # ---- photo
    def test_alt_art_title_with_the_plain_card_in_the_photo_is_left_out(self):
        s = [self.sale("Monkey D. Luffy EB02-061 SEC Alt Art Foil", 70.0, shows="102"),
             self.sale("Bandai Monkey D. Luffy EB02-061 Secret Rare Alternate Art Foil", 62.0, shows="101")]
        self.assertEqual(ec.version_entry(s, self.tg["t:102"])["count"], 2)          # titles alone: both count
        r = self.entry("t:102", s)
        self.assertEqual([x["price"] for x in r["sales"]], [70.0])
        self.assertEqual(r["sales"][0]["ph"], 1)
        self.assertEqual(r["pc"], [1, 1, 0, 0])                                      # 1 matched, 1 out by photo

    def test_title_without_version_words_counts_when_the_photo_is_this_artwork(self):
        s = [self.sale("Monkey D. Luffy EB02-061 SEC Foil One Piece", 72.0, shows="102")]
        self.assertTrue(ec.version_entry(s, self.tg["t:102"])["none"])               # titles alone: not the alt art
        r = self.entry("t:102", s)
        self.assertEqual((r["count"], r["median"], r["pc"]), (1, 72.0, [1, 0, 1, 0]))

    def test_the_same_sale_is_not_the_plain_card_and_its_photo_is_not_downloaded_twice(self):
        s = [self.sale("Monkey D. Luffy EB02-061 SEC Foil One Piece", 72.0, shows="102")]
        ph = self.checker()
        self.entry("t:102", s, ph)
        before = len(self.fetched)
        r = self.entry("t:101", s, ph)                                               # priced like the alt art, and is it
        self.assertTrue(r["none"])
        self.assertEqual(len(self.fetched), before)

    def test_versions_sharing_an_artwork_are_left_to_the_title(self):
        # the reprint (104) has the regular card's artwork: a "Reprint" title can't be pulled onto the regular card
        s = [self.sale("Monkey D. Luffy EB02-061 SEC Reprint Premium Booster The Best", 18.0, shows="101")]
        self.assertTrue(self.entry("t:101", s)["none"])
        # ...and a regular-titled sale: the reprint has the same words AND the same artwork, so neither the title nor
        # the photo can say which of the two was sold. 20 Dec 2026 (printing_identity.py): it used to count for the
        # regular card (and, looked up from the reprint, for the reprint too). Now it counts for neither, and the
        # entry says why, so the app can say "Multiple printings detected" instead of showing a shared price.
        s = [self.sale("Monkey D. Luffy EB02-061 SEC One Piece", 18.0, shows="101")]
        for k in ("t:101", "t:104"):
            r = self.entry(k, s)
            self.assertEqual((r["count"], r["none"], r["held"], r["found"]), (0, True, "same-art", 1), k)

    def test_twin_printings_with_different_artwork_are_split_by_the_photo(self):
        # Japanese Parallel 1 and Parallel 2: one title, two drawings. Each sale goes to the printing its photo shows,
        # a sale with no photo goes to neither, and the entries are marked proven ("xp").
        jp = dict(JP, **{"j:OP05-098_p2": ("OP05-098", "Enel", "Parallel 2", None, "")})
        jp["j:OP05-098_p1"] = ("OP05-098", "Enel", "Parallel 1", None, "")
        self.pics["OP05-098_p2"] = art(23)
        tg = ec.targets(CAT, jp)
        self.assertTrue(tg["j:OP05-098_p1"].get("twin") and tg["j:OP05-098_p2"].get("twin"))
        title = "Enel OP05-098 SEC Parallel Japanese One Piece"
        sales = [self.sale(title, 40.0, shows="OP05-098_p1", day=10), self.sale(title, 90.0, shows="OP05-098_p2", day=11),
                 self.sale(title, 60.0, day=12)]
        ph = sp.Checker(CAT, jp, None, NOW, fetch=self.fetch, log=lambda *_: None, numbers=ec._tp().df.card_numbers)
        one = ec.version_entry(sales, tg["j:OP05-098_p1"], ph=ph, key="j:OP05-098_p1")
        two = ec.version_entry(sales, tg["j:OP05-098_p2"], ph=ph, key="j:OP05-098_p2")
        self.assertEqual(([x["price"] for x in one["sales"]], one["xp"], one["pv"]), ([40.0], 1, 1))
        self.assertEqual(([x["price"] for x in two["sales"]], two["xp"], two["pv"]), ([90.0], 1, 1))
        # titles alone (no photo checker): nothing is counted for either
        self.assertEqual(ec.version_entry(sales, tg["j:OP05-098_p1"])["held"], "unproven")

    def test_price_rule_is_overruled_only_by_a_matching_photo(self):
        dear = self.sale("Boa Hancock OP14-112 SR One Piece Card", 60.0, shows="201")   # plain card, alt-art money
        self.assertTrue(ec.version_entry([dear], self.tg["t:201"])["none"])
        self.assertEqual(self.entry("t:201", [dear])["count"], 1)
        wrong = self.sale("Boa Hancock OP14-112 SR One Piece Card", 60.0, shows="202")  # really the alt art
        self.assertTrue(self.entry("t:201", [wrong])["none"])
        self.assertEqual(self.entry("t:202", [wrong])["count"], 1)

    def test_no_photo_or_unreadable_photo_changes_nothing(self):
        s = [self.sale("Boa Hancock OP14-112 Alt Art", 65.0), self.sale("Boa Hancock OP14-112 SR", 4.0)]
        bad = self.sale("Boa Hancock OP14-112 Alternate Art", 66.0, shows="202")
        self.photos.clear()                                                          # its photo 404s
        for key, want in (("t:202", [66.0, 65.0]), ("t:201", [4.0])):
            r = self.entry(key, s + [bad])
            self.assertEqual(sorted(x["price"] for x in r["sales"]), sorted(want))
            self.assertNotIn("pc", r)

    def test_only_a_few_new_photos_per_card_and_saved_results_are_reused(self):
        s = [self.sale("Boa Hancock OP14-112 Alt Art", 60.0 + i, shows="202", day=1 + i % 9) for i in range(sp.PHOTO_PER_CARD + 6)]
        ph = self.checker()
        r = self.entry("t:202", s, ph)
        self.assertEqual(ph.n["photos"], sp.PHOTO_PER_CARD)
        self.assertEqual(r["count"], len(s))                                          # unchecked ones still count
        ph2 = self.checker(saved=ph.dump())
        self.fetched.clear()
        self.entry("t:202", s[:3], ph2)
        self.assertFalse([u for u in self.fetched if "ebayimg" in u and u.replace("s-l800", "s-l500") in
                          {x["image"] for x in s if x["item_id"] in ph.photos}])

    def test_explicit_other_version_words_use_saved_results_only(self):
        s = [self.sale("Boa Hancock OP14-112 SP Special Holo", 66.0, shows="202")]     # says SP, is the alt art
        ph = self.checker()
        self.assertTrue(self.entry("t:202", s, ph)["none"])                            # not downloaded for the alt art
        self.assertTrue(self.entry("t:203", s, ph)["none"])                            # the SP's lookup sees it's not SP
        self.assertEqual(self.entry("t:202", s, ph)["count"], 1)                       # now known to be the alt art

    def test_japanese_parallel(self):
        s = [self.sale("Enel OP05-098 Parallel Japanese", 30.0, shows="OP05-098"),     # plain card called a parallel
             self.sale("Enel OP05-098 Parallel Japanese SEC", 31.0, shows="OP05-098_p1")]
        r = self.entry("j:OP05-098_p1", s)
        self.assertEqual([x["price"] for x in r["sales"]], [31.0])

    def test_slabs_are_not_photo_checked(self):
        s = [self.sale("PSA 10 Boa Hancock OP14-112 Alt Art", 300.0, shows="201", card={"graded": True, "grader": "PSA", "grade": "10"})]
        ph = self.checker()
        r = ec.version_entry(s, self.tg["t:202"], True, "PSA 10", ph, "t:202")
        self.assertEqual((r["count"], ph.n["photos"]), (1, 0))

    def test_old_results_are_dropped_from_the_saved_file(self):
        ph = self.checker(saved={"photos": {"1": ["2026-01-01", {}], "2": ["2099-01-01", {}]},
                                 "fields": {"1": ["2026-01-01", ""], "2": ["2099-01-01", "gone"]}})
        self.assertEqual((set(ph.dump()["photos"]), set(ph.dump()["fields"])), ({"2"}, {"2"}))


class SoldFields(unittest.TestCase):
    T = {"num": "OP14-112", "lang": "en", "tags": frozenset(), "ref": "Boa Hancock", "market": 4.0, "others": []}

    def row(self, title="Boa Hancock OP14-112 SR", price=4.0, iid="500000000001", **card):
        return {"item_id": iid, "title": title, "price": price, "last_sold": "2026-12-10", "card": dict({"graded": False}, **card)}

    def test_compsapi_card_fields(self):
        for card, why in (({"language": "zh"}, "language zh"), ({"language": "ja"}, "language ja"), ({"language": "en"}, None),
                          ({"language": None}, None), ({"is_autographed": True}, "signed"), ({"flags": ["lot"]}, "flag lot"),
                          ({"flags": ["keyword_stuffing", "sealed"]}, None), ({"condition": "dmg"}, "condition dmg")):
            self.assertEqual(sp.card_reason(self.row(**card), self.T), why, card)
        self.assertIsNone(sp.card_reason(self.row(is_autographed=True), self.T, graded=True))
        self.assertIsNone(sp.card_reason({"title": "x", "card": None}, self.T))

    def test_ebay_item_specifics(self):
        nums = ec._tp().df.card_numbers
        A = lambda **kw: [{"name": k.replace("_", " "), "value": v} for k, v in kw.items()]  # noqa: E731
        self.assertEqual(sp.aspects_reason(A(Language="Japanese"), self.T), "language japanese")
        self.assertIsNone(sp.aspects_reason(A(Language="English"), self.T))
        self.assertIsNone(sp.aspects_reason(A(Language="English, Japanese"), self.T))       # can't tell
        self.assertEqual(sp.aspects_reason(A(Language="Chinese"), self.T), "language chinese")
        self.assertEqual(sp.aspects_reason(A(Graded="Yes"), self.T), "graded")
        self.assertIsNone(sp.aspects_reason(A(Graded="Yes"), self.T, graded=True))
        self.assertEqual(sp.aspects_reason(A(Autographed="Yes"), self.T), "signed")
        self.assertEqual(sp.aspects_reason(A(Card_Number="OP14-041"), self.T, numbers=nums), "number op14-041")
        self.assertIsNone(sp.aspects_reason(A(Card_Number="112"), self.T, numbers=nums))    # not a full number: ignored
        self.assertIsNone(sp.aspects_reason(A(Card_Number="OP14-112"), self.T, numbers=nums))
        self.assertIsNone(sp.aspects_reason(None, self.T))

    def test_fields_drop_sales_and_are_looked_up_once(self):
        asked = []

        def ebay(iid):
            asked.append(iid)
            return {"1": {"localizedAspects": [{"name": "Language", "value": "Japanese"}]},
                    "2": {"localizedAspects": [{"name": "Language", "value": "English"}]}}.get(iid[-1], {"_gone": True})
        rows = [self.row(iid="50000000000" + str(i), price=4.0 + i) for i in (1, 2, 3)] + [self.row(iid="500000000009", language="ko")]
        ph = sp.Checker({}, {}, None, NOW, ebay=ebay, log=lambda *_: None)
        r = ec.version_entry(rows, self.T, ph=ph, key="t:1")
        self.assertEqual(sorted(x["price"] for x in r["sales"]), [6.0, 7.0])           # Japanese (eBay) and Korean (card) out
        self.assertEqual(r["pc"], [0, 0, 0, 2])
        self.assertEqual(len(asked), 3)
        ph2 = sp.Checker({}, {}, ph.dump(), NOW, ebay=ebay, log=lambda *_: None)
        ec.version_entry(rows, self.T, ph=ph2, key="t:1")
        self.assertEqual(len(asked), 3)                                                # saved: nothing asked again

    def test_stops_asking_when_ebay_no_longer_has_sold_listings(self):
        asked = []
        ph = sp.Checker({}, {}, None, NOW, ebay=lambda iid: asked.append(iid) or {"_gone": True}, log=lambda *_: None)
        for i in range(sp.GONE_STOP + 20):
            ph.field_reason(self.row(iid=str(600000000000 + i)), self.T)
        self.assertEqual(len(asked), sp.GONE_STOP)

    def test_ebay_errors_are_not_answers(self):
        def boom(iid):
            raise RuntimeError("daily limit")
        ph = sp.Checker({}, {}, None, NOW, ebay=boom, log=lambda *_: None)
        r = ec.version_entry([self.row(iid=str(700000000000 + i)) for i in range(12)], self.T, ph=ph, key="t:1")
        self.assertEqual((r["count"], ph.n["err"], ph.dump()["fields"]), (12, sp.ERR_STOP, {}))

    def test_item_id_from_the_link(self):
        self.assertEqual(sp.item_id({"url": "https://www.ebay.com/itm/178466209809?nordt=true"}), "178466209809")
        self.assertEqual(sp.item_id({"item_id": 123456789012}), "123456789012")
        self.assertEqual(sp.item_id({"url": "u0"}), "")

    def test_judge(self):
        g = frozenset(["a"])
        self.assertEqual(sp.judge({"a": 80, "b": 10}, "a", g), "match")
        self.assertEqual(sp.judge({"a": 10, "b": 80}, "a", g), "other")
        self.assertEqual(sp.judge({"a": 40, "b": 35}, "a", g), "unsure")               # both artworks fit: no answer
        self.assertEqual(sp.judge({"a": 12, "b": 9}, "a", g), "unsure")
        self.assertEqual(sp.judge({"b": 80}, "a", g), "unsure")                        # own picture never compared
        self.assertEqual(sp.judge({"a": 5, "b": 80}, "a", frozenset(["a", "b"])), "match")   # b shares a's artwork


if __name__ == "__main__":
    unittest.main()
