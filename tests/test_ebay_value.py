"""Tests for ebay_value.py (eBay good value, English + Japanese). No network: eBay is faked.

Run:  python -m unittest tests.test_ebay_value
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import ebay_value as ev  # noqa: E402

NOW = 1_800_000_000
CAT = {"meta": {"fx": 1.5}, "sets": [{"code": "OP09"}],
       "cards": [["1", "s", "OP09-004", "Shanks (SP)", "SR", "card", 100.0, 90, []],
                 ["2", "s", "OP09-004", "Shanks", "SR", "card", 2.0, 1, []],
                 ["3", "s", "OP09-119", "Monkey.D.Luffy (119) (Alternate Art)", "SEC", "card", 40.0, 30, []]]}


def item(iid, title, price, country="AU", post=0.0, fb=("99.5", 500)):
    return {"itemId": iid, "title": title, "price": {"value": str(price), "currency": "AUD"},
            "shippingOptions": [{"shippingCost": {"value": str(post), "currency": "AUD"}}],
            "itemLocation": {"country": country}, "buyingOptions": ["FIXED_PRICE"],
            "seller": {"feedbackPercentage": fb[0], "feedbackScore": fb[1]}, "itemWebUrl": "https://ebay/" + iid}


class Lang(unittest.TestCase):
    def test_title_words(self):
        self.assertEqual(ev.language("One Piece OP09-004 Shanks SP Japanese", "AU"), ("ja", "title"))
        self.assertEqual(ev.language("One Piece OP09-004 Shanks SP English", "JP"), ("en", "title"))
        self.assertEqual(ev.language("ワンピース シャンクス OP09-004", "AU")[0], "ja")
        self.assertIsNone(ev.language("One Piece OP09-004 Chinese", "AU")[0])
        self.assertIsNone(ev.language("One Piece OP09-004 Japanese English", "AU")[0])

    def test_seller_country_and_guess(self):
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "JP"), ("ja", "seller"))
        self.assertIsNone(ev.language("One Piece OP09-004 Shanks", "HK")[0])
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "US"), ("en", "guess"))

    def test_field_wins_and_disagreement(self):
        asp = [{"name": "Language", "value": "Japanese"}]
        self.assertEqual(ev.language("One Piece OP09-004 Shanks", "US", asp), ("ja", "ebay"))
        self.assertIsNone(ev.language("One Piece OP09-004 Shanks English", "US", asp)[0])

    def test_anniversary_set_is_english(self):
        self.assertEqual(ev.language("One Piece Japanese 1st Anniversary Set OP01-001", "AU")[0], "en")

    def test_jump_promo_is_japanese(self):
        self.assertEqual(ev.language("One Piece P-033 Luffy Weekly Shonen Jump promo", "AU")[0], "ja")


class Run(unittest.TestCase):
    def setUp(self):
        self.searches = {}
        self.items = {}
        ev.search = lambda cid, s, q, now, min_price=5: self.searches.get(q, self.searches.get("*", []))
        ev.get_item = lambda cid, s, iid, now: self.items.get(iid, {})

    def test_english_good_value_against_tcgplayer(self):
        # Shanks SP market 100 USD = A$150; listed A$90 delivered = 40% under
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 85, post=5),
                              item("e2", "One Piece OP09-004 Shanks", 1, post=1)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        ids = [x["id"] for x in out["items"]]
        self.assertEqual(ids, ["e1"])
        x = out["items"][0]
        self.assertEqual((x["lang"], x["card"], x["ref"], x["pct"]), ("en", "t:1", 150.0, 40.0))

    def test_too_good_is_left_out(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 20)]   # 13% of A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_graded_lots_and_low_feedback_left_out(self):
        self.searches["*"] = [item("g", "PSA 10 One Piece OP09-004 Shanks SP", 80), item("l", "One Piece lot OP09-004 Shanks SP", 80),
                              item("f", "One Piece OP09-004 Shanks SP", 80, fb=("90.0", 500))]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_japanese_valued_against_other_japanese_listings(self):
        others = [item(f"o{i}", "One Piece OP09-004 Shanks SP Japanese", p) for i, p in enumerate([60, 65, 70, 75])]
        self.searches["*"] = []
        for q in ev.JA_SEARCHES:
            self.searches[q] = others + [item("j1", "One Piece OP09-004 Shanks SP Japanese", 35)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["j1"])
        x = out["items"][0]
        self.assertEqual((x["lang"], x["ref_kind"], x["ref_n"], x["ref"]), ("ja", "listings", 4, 67.5))
        self.assertIsNone(x["card"])                       # never an English price

    def test_japanese_needs_four_others(self):
        others = [item(f"o{i}", "One Piece OP09-004 Shanks SP Japanese", p) for i, p in enumerate([60, 65])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks SP Japanese", 35)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x for x in out["items"] if x["lang"] == "ja"], [])

    def test_english_20_percent_under_tcgplayer_gets_in(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 118)]          # 21% under A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["e1"])

    def test_japanese_with_few_copies_gets_in_on_its_sales(self):
        # only 2 other copies listed, but the exact printing sells for A$150 (US$100): A$100 is 33% under
        day = __import__("time").strftime("%Y-%m-%d", __import__("time").localtime(NOW - 86400))
        comps = {"items": {"j:OP09-004": {"count": 12, "median": 100.0, "newest": day, "v": 2}}}
        others = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([140, 150])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks Japanese", 100)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        got = [x for x in out["items"] if x["lang"] == "ja"]
        self.assertEqual([x["id"] for x in got], ["j1"])
        x = got[0]
        self.assertEqual((x["ref_kind"], x["ref"], x["pct"], x["ask_med"]), ("sold", 150.0, 33.3, 125.0))   # ask_med: the card's shared asking reference
        # no sales for the printing: still left out, as before
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps={})
        self.assertEqual([x for x in out["items"] if x["lang"] == "ja"], [])

    def test_sales_dont_beat_the_going_price(self):
        # the printing "sold" for A$150, but other copies are listed at about the same price as this one
        day = __import__("time").strftime("%Y-%m-%d", __import__("time").localtime(NOW - 86400))
        comps = {"items": {"j:OP09-004": {"count": 12, "median": 100.0, "newest": day, "v": 2}}}
        others = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([98, 110, 150])]
        self.searches["*"] = others + [item("j1", "One Piece OP09-004 Shanks Japanese", 100)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        self.assertNotIn("j1", [x["id"] for x in out["items"] if x.get("ref_kind") == "sold"])
        # far too cheap for its sales: never let in that way
        self.searches["*"] = [item("j2", "One Piece OP09-004 Shanks Japanese", 60)]           # 60% under A$150
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, comps=comps)
        self.assertEqual([x for x in out["items"] if x.get("ref_kind") == "sold"], [])

    def test_kept_sales_listings_judged_again(self):
        # from an earlier run, in on its sales; now 2 copies of the same version are listed at about its price
        old = {"items": [{"id": "k1", "lang": "ja", "num": "OP09-004", "vtags": [], "total": 50.0, "ref": 150.0, "ref_kind": "sold",
                          "pct": 33.3, "found": NOW - 600, "seen": NOW - 600, "title": "One Piece OP09-004 Shanks Japanese"}]}
        self.searches["*"] = [item(f"o{i}", "One Piece OP09-004 Shanks Japanese", p) for i, p in enumerate([48, 55])]
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertNotIn("k1", [x["id"] for x in out["items"]])
        self.searches["*"] = []                                                   # nothing near its price: it stays
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertIn("k1", [x["id"] for x in out["items"]])

    def test_language_field_drops_mismatch(self):
        self.searches["*"] = [item("e1", "One Piece Card OP09-004 Shanks SP", 85, post=5)]
        self.items["e1"] = {"localizedAspects": [{"name": "Card Language", "value": "Japanese"}]}
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_language_read_from_the_photo_is_used(self):
        # 15 Dec 2026: nothing says the language (guessed English). An earlier run read Japanese text on the card:
        # it's valued against the other Japanese copies, never at the English price; the blank listing details don't undo it
        others = [item(f"o{i}", "One Piece OP09-004 Shanks SP Japanese", p) for i, p in enumerate([60, 65, 70, 75])]
        self.searches["*"] = others + [item("p1", "One Piece Card OP09-004 Shanks SP", 35)]
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None)
        self.assertEqual([(x["lang"], x["lang_by"], x["card"]) for x in out["items"] if x["id"] == "p1"], [("en", "guess", "t:1")])
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, lang_known={"p1": "ja"})
        x = next(x for x in out["items"] if x["id"] == "p1")
        self.assertEqual((x["lang"], x["lang_by"], x["card"], x["ref_kind"]), ("ja", "photo", None, "listings"))
        # read as English: still English, no longer a guess
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, lang_known={"p1": "en"})
        x = next(x for x in out["items"] if x["id"] == "p1")
        self.assertEqual((x["lang"], x["lang_by"]), ("en", "photo"))
        # the listing itself says Japanese: that wins over an English read, as before
        self.items["p1"] = {"localizedAspects": [{"name": "Language", "value": "Japanese"}]}
        out, _ = ev.run("i", "s", CAT, {}, NOW, log=lambda *a: None, lang_known={"p1": "en"})
        self.assertNotIn("p1", [x["id"] for x in out["items"]])

    def test_gone_listings_drop_off(self):
        old = {"items": [{"id": "x", "lang": "en", "found": NOW - 7200, "seen": NOW - 7200, "total": 50}]}
        self.items["x"] = {"_gone": True}
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertEqual(out["items"], [])

    def test_old_listings_kept_while_live(self):
        old = {"items": [{"id": "x", "lang": "en", "found": NOW - 7200, "seen": NOW - 7200, "total": 50}]}
        self.items["x"] = {"price": {"value": "50", "currency": "AUD"}, "estimatedAvailabilities": [{"estimatedAvailabilityStatus": "IN_STOCK"}]}
        out, _ = ev.run("i", "s", CAT, old, NOW, log=lambda *a: None)
        self.assertEqual([x["id"] for x in out["items"]], ["x"])
        self.assertEqual(out["counts"], {"en": 1, "ja": 0})


class ListingTrust(unittest.TestCase):
    """15 Dec 2026: every feed listing gets a grade from what the run already knows."""
    def x(self, **kw):
        d = dict(id="a", num="OP09-004", lang="en", title="One Piece Shanks OP09-004 SP English", total=80.0, seller=["100.0", 500],
                 seller_id="me", lang_by="ebay", post_guess=False, pcheck={"v": "match", "name": "Shanks (SP)"})
        d.update(kw)
        return d

    def test_one_price_per_seller(self):
        pairs = [(82.0, "big"), (82.0, "big"), (83.0, "big"), (70.0, "me"), (90.0, "other")]
        self.assertEqual(ev.by_seller(pairs, self.x()), [82.0, 90.0])          # my own copies and repeats don't count
        self.assertIsNone(ev.not_the_deal(self.x(), ev.by_seller([(82.0, "big")] * 5, self.x())))
        self.assertIn("going price", ev.not_the_deal(self.x(), ev.by_seller([(82.0, "big"), (85.0, "shop2")], self.x())))

    def test_grades(self):
        sold = {"median": 100.0, "n": 12}
        self.assertEqual(ev.trust_one(self.x(), [120.0], sold), {"s": 100.0, "n": 12, "u": 20.0, "o": [1, 120.0], "g": "A"})
        self.assertEqual(ev.trust_one(self.x(), [], None)["g"], "B")                       # nothing wrong, no sales to go on
        self.assertEqual(ev.trust_one(self.x(), [], None)["w"], ["nosales"])
        self.assertEqual(ev.trust_one(self.x(total=105.0), [], sold)["w"], ["over"])       # dearer than it sells for
        self.assertEqual(ev.trust_one(self.x(total=105.0), [], sold)["g"], "C")
        self.assertEqual(ev.trust_one(self.x(), [60.0], sold)["g"], "C")                   # an established seller has it for much less
        self.assertEqual(ev.trust_one(self.x(seller=["98.0", 40]), [], sold)["g"], "B")
        both = ev.trust_one(self.x(lang_by="guess", pcheck={"v": "unsure"}), [], sold)
        self.assertEqual((both["g"], both["w"]), ("C", ["photo", "lang"]))

    def test_pass_matches_on_the_photo_version(self):
        cat = {"meta": {"fx": 1.5}, "cards": []}
        a = self.x()
        same = [self.x(id=f"s{i}", seller_id=f"s{i}", total=81.0 + i) for i in range(2)]
        other_art = [self.x(id=f"o{i}", seller_id=f"o{i}", total=40.0, pcheck={"v": "match", "name": "Shanks (Parallel)"}) for i in range(2)]
        n = ev.trust_pass([a] + same + other_art, cat, {}, {}, 1_800_000_000)
        self.assertEqual(a["tr"]["o"], [2, 81.0])                # the two cheap ones are another version's photo
        self.assertIn("going", a["tr"]["w"])
        self.assertEqual(sum(n.values()), 5)


class OwnerReminder(unittest.TestCase):
    """15 Dec 2026: picks still waiting are mentioned again every 8 hours, in the daytime only."""
    def test_remind_due(self):
        noon = 1797296400            # 15 Dec 2026 12:00 Melbourne
        self.assertFalse(ev.remind_due(noon - 3 * 3600, noon))
        self.assertTrue(ev.remind_due(noon - 9 * 3600, noon))
        self.assertTrue(ev.remind_due(0, noon))
        self.assertFalse(ev.remind_due(0, noon + 15 * 3600))      # 3am


if __name__ == "__main__":
    unittest.main()


class FakePush:
    """push_alerts stand-in: Pro switch, push sign-ups and notify_prefs, recording what's sent and deleted."""
    def __init__(self, live=True, pro=("u1",), subs=("u1", "u2"), off=(), prefs_missing=False, gone=(),
                 owners=(), testers=(), testers_missing=False):
        self.live, self.pro, self.off, self.prefs_missing, self.gone = live, set(pro), list(off), prefs_missing, set(gone)
        self.owners, self.testers, self.testers_missing = list(owners), list(testers), testers_missing
        self.subs = [{"endpoint": "e-" + u, "user_id": u, "sub": {"endpoint": "e-" + u}} for u in subs]
        self.sent, self.deleted = [], []

    def pro_state(self):
        return self.live, set(self.pro) if self.live else set()

    def keys(self):
        return "pem", "pub"

    def sb(self, method, path, body=None, prefer=None):
        if method == "DELETE":
            self.deleted.append(path)
            return None
        if path.startswith("push_subs"):
            return self.subs
        if path.startswith("owners"):
            return [{"user_id": u} for u in self.owners]
        if path.startswith("testers"):
            if self.testers_missing:
                raise RuntimeError("GET testers: 404 relation public.testers does not exist")
            return [{"user_id": u} for u in self.testers]
        if path.startswith("notify_prefs"):
            if self.prefs_missing:
                raise RuntimeError("GET notify_prefs: 400 column notify_prefs.pick does not exist")
            return [{"user_id": u} for u in self.off]
        raise AssertionError(path)

    def send(self, pem, sub, payload):
        self.sent.append((sub["endpoint"], payload))
        return "gone" if sub["endpoint"][2:] in self.gone else "ok"


PICK = {"id": "v1|1|0", "num": "OP09-004", "ref_name": "Shanks (SP)", "lang": "en", "pct": 31.4, "total": 119.45,
        "worth": 175.0, "under": 55.55}


class NewPickAlert(unittest.TestCase):
    def setUp(self):
        self.real = sys.modules.get("push_alerts")

    def tearDown(self):
        if self.real is None:
            sys.modules.pop("push_alerts", None)
        else:
            sys.modules["push_alerts"] = self.real

    def run_with(self, fake):
        sys.modules["push_alerts"] = fake
        return ev.notify_pro(PICK, log=lambda *_: None)

    # 17 Dec 2026: picks are for testers only while they're tested, so the alert goes to testers and owners
    def test_only_testers_and_owners(self):
        f = FakePush(pro=("u1", "u2", "u3"), subs=("u1", "u2", "u3"), owners=("u1",), testers=("u3",))
        self.assertEqual(self.run_with(f), 2)
        self.assertEqual([e for e, _ in f.sent], ["e-u1", "e-u3"])

    def test_pro_members_who_are_not_testers_hear_nothing(self):
        f = FakePush(pro=("u1", "u2"), subs=("u1", "u2"))
        self.assertEqual(self.run_with(f), 0)

    def test_not_everyone_while_pro_is_off(self):
        f = FakePush(live=False, subs=("u1", "u2"), testers=("u2",))
        self.assertEqual(self.run_with(f), 1)
        self.assertEqual([e for e, _ in f.sent], ["e-u2"])

    def test_a_free_tester_hears(self):
        f = FakePush(pro=(), subs=("u1", "u2"), testers=("u2",))
        self.assertEqual([self.run_with(f), [e for e, _ in f.sent]], [1, ["e-u2"]])

    def test_before_the_testers_sql_owner_only(self):
        f = FakePush(subs=("u1", "u2"), owners=("u1",), testers=("u2",), testers_missing=True)
        self.assertEqual(self.run_with(f), 1)
        self.assertEqual([e for e, _ in f.sent], ["e-u1"])

    def test_switched_off_is_skipped(self):
        f = FakePush(testers=("u1", "u2"), off=("u2",))
        self.run_with(f)
        self.assertEqual([e for e, _ in f.sent], ["e-u1"])

    def test_before_the_prefs_sql_everyone_on(self):
        f = FakePush(testers=("u1", "u2"), prefs_missing=True)
        self.assertEqual(self.run_with(f), 2)

    def test_dead_signup_removed(self):
        f = FakePush(testers=("u1", "u2"), gone=("u2",))
        self.assertEqual(self.run_with(f), 1)
        self.assertEqual(len(f.deleted), 1)
        self.assertIn("e-u2", f.deleted[0])

    def test_message(self):
        m = ev.pick_message(PICK)
        self.assertEqual(m["title"], "New top pick: 31% under")
        self.assertIn("Shanks (SP) OP09-004 (English)", m["body"])
        self.assertIn("A$119.45 delivered", m["body"])
        self.assertIn("A$56 under", m["body"])
        self.assertEqual(m["url"], "https://onemate.au/pick")
        self.assertEqual(ev.pick_message({**PICK, "ref_name": None, "under": None, "lang": "ja"})["body"][:19], "OP09-004 (Japanese)")

    def test_failure_never_raises(self):
        class Broken(FakePush):
            def keys(self):
                raise RuntimeError("no table")
        self.assertEqual(self.run_with(Broken()), 0)


class PickNoteAfterSave(unittest.TestCase):
    def test_sent_once_then_removed(self):
        import json
        import tempfile
        path = os.path.join(tempfile.mkdtemp(), "pick_notify.json")
        json.dump(PICK, open(path, "w"))
        real = sys.modules.get("push_alerts")
        f = FakePush(testers=("u1",))
        sys.modules["push_alerts"] = f
        try:
            self.assertEqual(ev.send_pick_note(path, log=lambda *_: None), 1)
            self.assertFalse(os.path.exists(path))
            self.assertEqual(ev.send_pick_note(path, log=lambda *_: None), 0)   # nothing left: no second message
            self.assertEqual(len(f.sent), 1)
        finally:
            if real is None:
                sys.modules.pop("push_alerts", None)
            else:
                sys.modules["push_alerts"] = real
