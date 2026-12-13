"""Tests for suggest_pick.py (Our suggested pick, 14 Dec 2026). No network.

Run:  python -m unittest tests.test_suggest_pick
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import suggest_pick as sg  # noqa: E402

NOW = 1_800_000_000
# fx 1.5. Law manga: US$500 now, was 510 a week ago, 520 a month ago. Luffy: falling fast. New: out 20 days.
CAT = {"meta": {"fx": 1.5}, "cards": [
    ["10", "g", "OP10-119", "Trafalgar Law (119) (Manga)", "SEC", "card", 500.0, 480, [[30, 520.0], [7, 505.0], [1, 500.0]]],
    ["11", "g", "OP05-119", "Monkey.D.Luffy (119) (Alternate Art)", "SEC", "card", 60.0, 50, [[30, 100.0], [7, 75.0]]],
    ["12", "g", "OP18-031", "Nico Robin (Manga)", "SR", "card", 800.0, 780, [[20, 900.0], [7, 805.0]]],
]}
SIG = {
    "t:10": {"liq": {"n30": 22}, "sold": 510.0, "range": {"lo": 450, "hi": 900, "pos": 0.11}, "life": {"days": 400}},
    "t:11": {"liq": {"n30": 30}, "sold": 60.0, "range": {"lo": 50, "hi": 120, "pos": 0.14}, "life": {"days": 400}},
    "t:12": {"liq": {"n30": 90}, "sold": 820.0, "range": {"lo": 790, "hi": 1000, "pos": 0.05}, "life": {"days": 20}},
}
COMPS = {"items": {"t:10": {"v": 2}, "t:11": {"v": 2}, "t:12": {"v": 2}}}
WORTH = 510.0 * 1.5          # A$765


def listing(iid, total, title="One Piece Trafalgar Law OP10-119 Manga Rare English NM", pct="100.0", n=500, country="AU"):
    return {"itemId": iid, "title": title, "itemWebUrl": f"https://www.ebay.com/itm/{iid}", "image": {"imageUrl": "img"},
            "price": {"value": str(total), "currency": "AUD"}, "itemLocation": {"country": country},
            "shippingOptions": [{"shippingCost": {"value": "0", "currency": "AUD"}}],
            "seller": {"feedbackPercentage": pct, "feedbackScore": n, "username": "shop_" + iid}}


def full(item, gone=False):
    if gone:
        return {"_gone": True}
    return dict(item, localizedAspects=[{"name": "Language", "value": "English"}])


class Candidates(unittest.TestCase):
    def test_rules(self):
        cs = sg.candidates(CAT, SIG, COMPS)
        self.assertEqual([c["key"] for c in cs], ["t:10"])            # Luffy: under A$40... and falling; Robin: too new
        c = cs[0]
        self.assertEqual((c["worth"], c["n30"]), (WORTH, 22))

    def test_falling_or_at_its_low_is_out(self):
        sig = {"t:10": dict(SIG["t:10"], range={"lo": 450, "hi": 900, "pos": 0.0})}
        self.assertEqual(sg.candidates(CAT, sig, COMPS), [])          # still making new lows
        cat = {"meta": {"fx": 1.5}, "cards": [CAT["cards"][0][:8] + [[30, 600.0], [7, 560.0]]]}
        self.assertEqual(sg.candidates(cat, SIG, COMPS), [])          # 11% down this week

    def test_needs_exact_printing_sales(self):
        self.assertEqual(sg.candidates(CAT, SIG, {"items": {"t:10": {"v": 1}}}), [])


class Look(unittest.TestCase):
    def setUp(self):
        self.c = sg.candidates(CAT, SIG, COMPS)[0]

    def run_look(self, found, gone=(), photo="match"):
        items = {it["itemId"]: it for it in found}
        return sg.look("id", "s", self.c, CAT, NOW, log=lambda *_: None,
                       search=lambda *a: found,
                       get_item=lambda cid, sec, iid, now: full(items[iid], iid in gone),
                       photo=lambda *a, **k: {"verdict": photo, "best_name": "Trafalgar Law"})

    def test_cheapest_clean_copy_under_what_it_sells_for(self):
        x, why, _ = self.run_look([listing("a", 700), listing("b", 740), listing("c", 900)])
        self.assertEqual((x["id"], x["next"], x["photo"]), ("a", 740, "match"))

    def test_overseas_gst_counts(self):
        x, _, _ = self.run_look([listing("us", 700, country="US")])      # A$700 + 10% GST = A$770, over A$765
        self.assertIsNone(x)

    def test_dirty_copies_are_ignored(self):
        found = [listing("p", 400, title="Trafalgar Law OP10-119 Manga Proxy"),                 # red flag
                 listing("j", 450, title="Trafalgar Law OP10-119 Manga Japanese"),              # wrong language
                 listing("s", 500, pct="97.0"),                                                # weak seller
                 listing("v", 520, title="One Piece Trafalgar Law OP10-119 Alternate Art"),     # another version
                 listing("ok", 720)]
        x, _, _ = self.run_look(found)
        self.assertEqual(x["id"], "ok")

    def test_nothing_under_what_it_sells_for(self):
        x, why, _ = self.run_look([listing("c", 900)])
        self.assertIsNone(x)
        self.assertIn("no clean copy", why)

    def test_alone_at_the_bottom_or_sold(self):
        x, _, _ = self.run_look([listing("a", 420), listing("b", 740)])     # under 60% of the next: skipped
        self.assertEqual(x["id"], "b")
        x, _, _ = self.run_look([listing("a", 700), listing("b", 740)], gone={"a"})
        self.assertEqual(x["id"], "b")

    def test_photo_of_another_version(self):
        x, _, _ = self.run_look([listing("a", 700)], photo="other")
        self.assertIsNone(x)


class Posting(unittest.TestCase):
    def setUp(self):
        self.copy = {"id": "a", "title": "Law", "url": "u", "total": 700.0, "price": 700.0, "next": 740.0, "photo": "match"}
        self.looks = 0

    def look(self, cid, secret, c, cat, now, log):
        self.looks += 1
        return dict(self.copy), "ok", 2

    def run_sg(self, reviews, old=None, now=NOW):
        return sg.run("id", "s", CAT, SIG, COMPS, reviews, old or {}, now, log=lambda *_: None, look_fn=self.look)

    def test_waits_for_lee_then_shows(self):
        none = {"approved": set(), "rejected": set(), "banned": set(), "when": {}}
        live, queue, checks, calls = self.run_sg(none)
        self.assertIsNone(live)
        self.assertEqual([q["id"] for q in queue], ["s:t:10"])
        self.assertEqual(queue[0]["kind"], "suggest")
        self.assertTrue(any("22 sales" in w for w in queue[0]["why"]))
        posted = dict(none, approved={"s:t:10"}, when={"s:t:10": NOW - 3600})
        live, queue, _, _ = self.run_sg(posted, {"checks": checks})
        self.assertEqual((live["id"], queue), ("s:t:10", []))
        self.assertEqual(self.looks, 1)                      # the look from the first run (under 2 h old) was reused

    def test_posted_one_stops_after_a_week_or_when_it_fails(self):
        posted = {"approved": {"s:t:10"}, "rejected": set(), "when": {"s:t:10": NOW - 8 * 86400}}
        self.assertIsNone(self.run_sg(posted)[0])
        self.copy = None
        self.look = lambda *a, **k: (None, "no clean copy at or under what it sells for", 1)
        posted["when"] = {"s:t:10": NOW - 3600}
        self.assertIsNone(self.run_sg(posted)[0])

    def test_skipped_comes_back_after_30_days(self):
        skip = {"approved": set(), "rejected": {"s:t:10"}, "when": {"s:t:10": NOW - 5 * 86400}}
        self.assertEqual(self.run_sg(skip)[1], [])
        skip["when"] = {"s:t:10": NOW - 31 * 86400}
        self.assertEqual(len(self.run_sg(skip)[1]), 1)

    def test_no_approval_table_no_suggestion(self):
        live, queue, _, calls = self.run_sg(None)
        self.assertEqual((live, queue, calls), (None, [], 0))


if __name__ == "__main__":
    unittest.main()


class MainFlow(unittest.TestCase):
    """ebay_value.main(): deal queue + suggestions saved, Lee notified once per new pick, Pro told about a posted
    suggestion only when no new deal pick is going out."""
    def setUp(self):
        import tempfile
        import ebay_value as ev
        self.ev, self.d = ev, tempfile.mkdtemp()
        self.saved = {k: getattr(ev, k) for k in ("OUT", "CHECKS", "PICK_NOTE", "run", "sold_checks", "reviews_now", "photo_pass",
                                                     "pick_now", "notify_owner")}
        self.sg_run = sg.run
        ev.OUT, ev.CHECKS, ev.PICK_NOTE = (os.path.join(self.d, n) for n in ("v.json", "c.json", "note.json"))
        ev.run = lambda *a, **k: ({"items": []}, 0)
        ev.sold_checks = lambda *a, **k: ({"checks": {}, "used": ["d", 0]}, 0)
        ev.reviews_now = lambda *a, **k: {"approved": {"s:t:10"}, "rejected": set(), "banned": set(), "when": {}}
        ev.photo_pass = lambda *a, **k: ({}, 0, 0)
        self.notified = []
        ev.notify_owner = lambda new, log=print: self.notified.append([q["id"] for q in new])
        self.deal = None
        ev.pick_now = lambda *a, **k: (self.deal, None, 0)
        self.live = {"kind": "suggest", "id": "s:t:10", "num": "OP10-119", "name": "Law", "total": 700.0, "worth": 765.0}
        self.waiting = [{"kind": "suggest", "id": "s:t:20", "num": "EB03-053", "name": "Nami", "total": 800.0, "worth": 860.0}]
        sg.run = lambda *a, **k: (self.live, self.waiting, {}, 0)
        os.environ.setdefault("EBAY_CLIENT_ID", "x")
        os.environ.setdefault("EBAY_CLIENT_SECRET", "y")

    def tearDown(self):
        for k, v in self.saved.items():
            setattr(self.ev, k, v)
        sg.run = self.sg_run

    def main(self):
        import json
        argv = sys.argv
        sys.argv = ["ebay_value.py"]
        try:
            self.ev.main()
        finally:
            sys.argv = argv
        note = json.load(open(self.ev.PICK_NOTE)) if os.path.exists(self.ev.PICK_NOTE) else None
        if note:
            os.remove(self.ev.PICK_NOTE)
        return json.load(open(self.ev.OUT)), note

    def test_flow(self):
        out, note = self.main()
        self.assertEqual((out["suggest"]["id"], [q["id"] for q in out["suggest_queue"]]), ("s:t:10", ["s:t:20"]))
        self.assertEqual(self.notified, [["s:t:20"]])
        self.assertEqual(note["id"], "s:t:10")              # Pro hears about the posted suggestion once...
        out, note = self.main()
        self.assertEqual(self.notified, [["s:t:20"]])       # ...and Lee isn't told twice either
        self.assertIsNone(note)

    def test_new_deal_pick_goes_first(self):
        import json
        json.dump({"items": [], "suggest": None, "suggest_sent": None, "pick_sent": None}, open(self.ev.OUT, "w"))
        self.deal = {"id": "d1", "num": "OP09-004", "pct": 30, "total": 90.0, "title": "Shanks", "label": "Top pick",
                     "worth": 130.0, "sold_n": 9}
        out, note = self.main()
        self.assertEqual(note["id"], "d1")
        out, note = self.main()
        self.assertEqual(note["id"], "s:t:10")              # the suggestion's turn on the next run
