"""The six faults from the 30 Dec 2026 audit of Pro and the deals board. Each test here fails on the code before the fix.
No network."""
import datetime
import json
import os
import re
import sys
import tempfile
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import ebay_value as ev  # noqa: E402
import push_alerts as P  # noqa: E402
import stripe_sync  # noqa: E402
import suggest_pick  # noqa: E402
import top_pick as tp  # noqa: E402

MON = datetime.date(2026, 12, 28)                      # a Monday
D = MON.toordinal()
UP = D - 1                                             # the price files are up to the day before (they run in UTC)
CAT = {"meta": {"fx": 1.5}, "cards": [["1", "g", "OP01-051", "Eustass Kid", "R", "card", 20.0],
                                       ["2", "g", "OP01-016", "Nami", "R", "card", 40.0],
                                       ["3", "g", "OP01-120", "Shanks (Parallel)", "SEC", "card", 900.0]]}
JP = {"cards": [["OP01-016", "jp", "OP01-016", "Nami", "R", "ナミ", "2", 1, "", ""],
                ["OP01-120_p1", "jp", "OP01-120", "Shanks", "SEC", "シャンクス", "3", 1, "Parallel", ""]]}
CM = {"meta": {"eur_usd": 1.1}, "items": {"j:OP01-016": [10.0, 9.0, 5.0, 9.5, 1]}}
HIST = {"1": [[UP - 60, 10.0], [UP - 20, 20.0]],       # hasn't moved for 20 days: still worth US$20
        "2": [[UP - 60, 30.0], [UP - 3, 40.0]]}        # up a third, three days ago


class Folder(unittest.TestCase):
    """push_alerts.collection_alerts and main() over a folder of small files and a pretend database."""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.here = self.dir.name
        os.mkdir(os.path.join(self.here, "price_history"))
        for name, data in (("market_catalog.json", CAT), ("jp_catalog.json", JP), ("jp_cardmarket.json", CM),
                           ("price_history/g.json", HIST), ("price_signals.json", {"day": UP}), ("ebay_comps.json", {"items": {}})):
            self.write(name, data)
        self.sent = []

    def write(self, name, data):
        with open(os.path.join(self.here, name), "w", encoding="utf-8") as f:
            json.dump(data, f)

    def run_it(self, owned, day=MON):
        def sb(method, path, *a, **k):
            return [dict({"user_id": "a", "qty": 1, "status": "owned", "cond": "Raw", "value": None, "lang": "EN"}, **o) for o in owned] \
                if path.startswith("owned") else []
        cards = {"t:" + c[0]: {"num": c[2], "name": c[3], "m": c[6]} for c in CAT["cards"]}
        self.sent = []
        with mock.patch.object(P, "sb", sb), mock.patch.object(P, "pro_state", lambda: (True, {"a"})), mock.patch.object(P, "HERE", self.here):
            P.collection_alerts(cards, 1.5, lambda uid, m: self.sent.append(m) or 1, {"a": [1]}, now_day=day, here=self.here)
        return self.sent

    def weekly(self, owned):
        return next((m for m in self.run_it(owned) if m["tag"] == "weekly"), None)


class MondayTotal(Folder):
    def test_a_card_whose_price_held_still_counts(self):
        m = self.weekly([{"card": "t:1"}, {"card": "t:2"}])
        self.assertIn("Now about A$90 ", m["body"])                         # (20 + 40) x 1.5; it said A$60
        self.assertEqual(m["title"], "Your week: collection up 20.0%")      # 75 -> 90; it said up 33.3%

    def test_an_old_jump_is_not_this_weeks_move(self):
        m = self.weekly([{"card": "t:1"}])                                  # doubled 20 days ago, flat since
        self.assertEqual(m["title"], "Your week: collection steady")
        self.assertNotIn("Biggest mover", m["body"])

    def test_japanese_own_value_and_slabs_count(self):
        self.write("ebay_comps.json", {"items": {"t:1|PSA 10": {"median": 100.0, "count": 4, "newest": "2026-12-20", "sales": [
            {"url": f"https://www.ebay.com/itm/10000000{i}", "price": 100.0, "sold": "2026-12-20"} for i in range(4)]}}})
        m = self.weekly([{"card": "j:OP01-016", "lang": "JP"}, {"card": "t:2", "value": 55}, {"card": "t:1", "cond": "PSA 10"}])
        self.assertIn("Now about A$222 ", m["body"])                        # 10 EUR x 1.1 x 1.5 = 16.5, + 55 + 150

    def test_a_japanese_parallel_is_never_priced_as_the_english_one(self):
        self.assertIsNone(self.weekly([{"card": "j:OP01-120_p1", "lang": "JP"}]))

    def test_old_price_files_send_nothing(self):
        self.write("price_signals.json", {"day": D - 9})
        self.assertEqual(self.run_it([{"card": "t:1"}, {"card": "t:2"}]), [])


class OneAlertPerMove(Folder):
    def morning(self, n, upto_price):
        """n mornings after the price changed; the price files run up to the day before."""
        self.write("price_history/g.json", {"2": [[UP - 60, 30.0], [UP, upto_price]]})
        self.write("price_signals.json", {"day": UP + n})
        return [m["title"] for m in self.run_it([{"card": "t:2"}], MON + datetime.timedelta(days=n)) if m["tag"].startswith("moves")]

    def test_a_jump_that_holds_pings_once(self):
        got = [self.morning(n, 40.0) for n in range(4)]
        self.assertEqual(got, [["Nami is up 33% this week"], [], [], []])   # it pinged on three mornings

    def test_running_twice_the_same_morning_pings_once(self):
        self.assertEqual(len(self.morning(0, 40.0) + self.morning(0, 40.0)), 1)

    def test_a_missed_morning_is_caught_up(self):
        self.write("moves_alerts_sent.json", {"day": UP - 1})
        self.assertEqual(len(self.morning(1, 40.0)), 1)                     # no run on the day it moved

    def test_a_first_run_after_a_long_gap_doesnt_dig_up_old_moves(self):
        self.write("moves_alerts_sent.json", {"day": UP - 40})
        self.write("price_history/g.json", {"2": [[UP - 60, 30.0], [UP - 8, 40.0]]})
        self.assertEqual([m for m in self.run_it([{"card": "t:2"}], MON + datetime.timedelta(days=1)) if m["tag"].startswith("moves")], [])

    def test_the_place_is_saved_by_the_workflow(self):
        self.morning(0, 40.0)
        self.assertEqual(json.load(open(os.path.join(self.here, "moves_alerts_sent.json"))), {"day": UP})
        wf = open(os.path.join(ROOT, ".github", "workflows", "push-alerts.yml"), encoding="utf-8").read()
        self.assertIn(P.MOVES_SENT, wf)


class JapanesePriceAlerts(Folder):
    def test_an_alert_on_a_japanese_card_reaches_the_phone(self):
        got, patched = [], []

        def sb(method, path, body=None, **k):
            if path.startswith("push_subs"):
                return [{"endpoint": "e", "user_id": "a", "sub": {}}]
            if path.startswith("watchlist?select=user_id,card,below"):
                return [{"user_id": "a", "card": "j:OP01-016", "below": 20, "above": None, "notified": None},
                        {"user_id": "a", "card": "j:OP01-120_p1", "below": 5000, "above": None, "notified": None}]    # no Japanese price: silent
            if method == "PATCH":
                patched.append((path, body))
            return []
        cards = {"t:2": {"num": "OP01-016", "name": "Nami", "m": 40.0}}
        with mock.patch.object(P, "sb", sb), mock.patch.object(P, "HERE", self.here), mock.patch.object(P, "keys", lambda: ("pem", "pub")), \
                mock.patch.object(P, "prices", lambda: (cards, lambda k: 40.0, 1.5)), mock.patch.object(P, "send", lambda pem, sub, m: got.append(m) or "ok"), \
                mock.patch.object(P, "ban_alerts", lambda *a: 0), mock.patch.object(P, "meta_alerts", lambda *a: 0), \
                mock.patch.object(P, "trial_reminders", lambda *a: 0), mock.patch.object(P, "collection_alerts", lambda *a: 0), \
                mock.patch.dict(os.environ, {"SUPABASE_URL": "https://x", "SUPABASE_SERVICE_KEY": "sb_secret_x"}), mock.patch.object(sys, "argv", ["push_alerts.py"]):
            P.main()
        self.assertEqual([m["title"] for m in got], ["Nami (Japanese) dropped to A$16.50"])
        self.assertTrue(got[0]["url"].endswith("card/j:OP01-016"))
        self.assertEqual(patched[0][1]["notified"], "below")
        self.assertEqual(list(cards), ["t:2"])                              # the ban-list alerts after it see the same cards as before


class Words(unittest.TestCase):
    def test_the_pro_page_says_which_cards_are_watched(self):
        for name in ("app/pro.jsx", "src/earn.js", "src/pushui.jsx"):
            text = open(os.path.join(ROOT, "market-app", name), encoding="utf-8").read()
            self.assertNotIn("every card you own", text, name)
            self.assertRegex(text, r"English cards?[^'\n]{0,20}A\$10", name)
        self.assertEqual(P.MOVE_MIN_AUD, 10.0)


NOW = datetime.datetime(2026, 12, 30, tzinfo=datetime.timezone.utc)
END = int(datetime.datetime(2027, 1, 15, tzinfo=datetime.timezone.utc).timestamp())


class CancelledPlan(unittest.TestCase):
    def row(self, **sub):
        r = stripe_sync.member_row("u", dict({"id": "sub_1", "status": "active", "current_period_end": END, "customer": "c"}, **sub), NOW)
        return r["status"], r["until"][:10]

    def test_cancelled_but_paid_up_says_cancelled_and_ends_on_the_day(self):
        self.assertEqual(self.row(cancel_at_period_end=True, cancel_at=END), ("canceled", "2027-01-15"))
        self.assertEqual(self.row(cancel_at=END), ("canceled", "2027-01-15"))              # newer portals set only the date
        self.assertEqual(self.row(status="trialing", cancel_at_period_end=True), ("canceled", "2027-01-15"))

    def test_a_running_plan_keeps_its_grace(self):
        self.assertEqual(self.row(cancel_at_period_end=False, cancel_at=None), ("active", "2027-01-18"))
        self.assertEqual(self.row(cancel_at=END + 90 * 86400), ("active", "2027-01-18"))   # renews before it stops

    def test_the_app_takes_the_same_grace_off_the_renewal_date(self):
        js = open(os.path.join(ROOT, "market-app", "src", "earn.js"), encoding="utf-8").read()
        self.assertEqual(int(re.search(r"STRIPE_GRACE_DAYS = (\d+)", js).group(1)), stripe_sync.GRACE_DAYS)


T = 1798612917
day = lambda n: time.strftime("%Y-%m-%d", time.gmtime(T - n * 86400))


def sale(i, price, n, **k):
    return dict({"url": f"https://www.ebay.com/itm/{300000000 + i}", "price": price, "sold": day(n)}, **k)


class BothSearches(unittest.TestCase):
    """Yamato OP16-079: the sweep asked for "parallel", the check asked for "alt art". One printing, two sets of sales."""

    def setUp(self):
        import printing_identity as pid
        cat = {"meta": {"fx": 1.0}, "cards": []}
        jp = {"cards": [["OP16-079", "g", "OP16-079", "Yamato", "SR", "", None, 0, "", ""], ["OP16-079_p1", "g", "OP16-079", "Yamato", "SR", "", None, 0, "Parallel", ""],
                        ["OP07-051", "g", "OP07-051", "Hancock", "SR", "", None, 0, "", ""],
                        ["OP07-051_p1", "g", "OP07-051", "Hancock", "SR", "", None, 0, "Parallel 1", ""], ["OP07-051_p2", "g", "OP07-051", "Hancock", "SR", "", None, 0, "Parallel 2", ""]]}
        self.ident = pid.Catalogue(cat, jp)

    def got(self, num="OP16-079", key="j:OP16-079_p1", at=3, sweep=None, live=None, xp=None):
        x = {"id": "1", "title": f"Yamato ONE PIECE Card Japanese {num} Alt Art", "lang": "ja", "num": num, "pcheck": {"v": "match", "k": key}}
        rows = sweep or [sale(1, 70.0, 16), sale(2, 66.0, 20), sale(3, 72.0, 30), sale(4, 68.0, 40)]
        entry = {"v": 3, "median": 69.0, "count": len(rows), "newest": day(16), "at": day(16) + "T21:47+00:00", "sales": rows}
        if xp:
            entry["xp"] = 1
        checks = {tp.check_key(x): {"at": T - at * 86400, "q": "q", "sales": live or [[day(5), 40.0], [day(7), 42.0], [day(9), 44.0], [day(12), 50.0], [day(20), 66.0]]}}
        return tp.sold_for(x, 2, {"items": {key: entry}, "ident": self.ident}, checks, 1.0, T, tp.KEEP_CHECK_DAYS)

    def test_a_newer_check_joins_the_sweep(self):
        s = self.got()
        self.assertEqual((s["n"], s["median"]), (8, 58.0))                  # 40 42 44 50 66 68 70 72: the A$66 sale is in both, counted once

    def test_a_check_older_than_the_sweep_or_out_of_date_changes_nothing(self):
        self.assertEqual(self.got(at=8)["median"], 69.0)
        self.assertEqual(self.got(at=6, sweep=[sale(i, 69.0, 1) for i in range(4)])["n"], 4 + 5)

    def test_words_that_fit_two_printings_never_pool(self):
        s = self.got("OP07-051", "j:OP07-051_p1", xp=True)
        self.assertEqual((s["n"], s["median"]), (4, 69.0))                  # the check could hold Parallel 2's sales

    def test_offers_stay_out(self):
        s = self.got(sweep=[sale(1, 70.0, 16), sale(2, 10.0, 20, offer=True)])
        self.assertEqual(s["n"], 6)


class CheckedTime(unittest.TestCase):
    def test_the_board_shows_when_the_listing_was_looked_at(self):
        x = {"id": "v1|1|0", "title": "One Piece Yamato OP16-079 SP Japanese", "url": "u", "image": "i", "price": 60.0, "post": 0.0, "gst": 0.0, "total": 60.0,
             "num": "OP16-079", "lang": "ja", "lang_by": "ebay", "seller": ["100.0", 500], "seller_id": "s", "listed": T - 86400}
        facts = dict(gain=0, worth=80.0, under=20.0, pct_under=25.0, sold=80.0, sold_n=5, base="sold", worth_from="sold", trust=0.9, seller_pct=100.0, seller_n=500, hours=24.0)
        looked = T - 90 * 60
        cache = {x["id"]: {"verdict": "ok", "notes": [], "total": 60.0, "at": looked, "photo": {"verdict": "match"}}}
        with mock.patch.object(tp, "solid_ranked", lambda *a, **k: [(20.0, x, facts)]):
            rows, calls = ev.solid_now("c", "s", {"items": [x]}, CAT, {}, [{"id": x["id"], "picked": T - 9000}], T, log=lambda *_: None, cache=cache)
        self.assertEqual((calls, rows[0]["checked"]), (0, looked))          # it said T, 90 minutes too fresh
        self.assertEqual(rows[0]["picked"], T - 9000)

    def test_the_suggested_pick_too(self):
        c = dict(key="t:1", num="OP01-051", name="Kid", worth=50, n30=20, pos=0.1, d7=0, d30=0, drying=False, meta=None)
        x = dict(id="1", title="t", url="u", total=40.0, photo="match")
        with mock.patch.object(suggest_pick, "why", lambda c, x: []):
            self.assertEqual(suggest_pick.make(c, x, T, looked=T - 3600)["checked"], T - 3600)
            self.assertEqual(suggest_pick.make(c, x, T)["checked"], T)


if __name__ == "__main__":
    unittest.main()
