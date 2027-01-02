"""eBay sold prices only count sales of the exact printing (12 Dec 2026): the plain Nefeltari Vivi EB03-024 was
showing its Alt Art's sales, and the Xebec Super Alt Art its plain Alt Art's."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import ebay_comps as e  # noqa: E402

CAT = {"cards": [
    [672767, "g1", "EB03-024", "Nefeltari Vivi (024)", "SR", "card", 15.43],
    [672768, "g1", "EB03-024", "Nefeltari Vivi (024) (Alternate Art)", "SR", "card", 34.64],
    [672822, "g1", "EB03-024", "Nefeltari Vivi (024) (SP)", "SR", "card", 371.36],
    [711, "g2", "OP17-118", "Rocks.D.Xebec (118)", "SR", "card", 9.15],
    [712, "g2", "OP17-118", "Rocks.D.Xebec (118) (Alternate Art)", "SR", "card", 25.51],
    [713, "g2", "OP17-118", "Rocks.D.Xebec (118) (Super Alternate Art)", "SR", "card", 6100.0],
    [800, "g3", "OP02-001", "Edward.Newgate (001)", "L", "card", 2.0],
    [801, "g4", "OP02-001", "Edward.Newgate (001)", "L", "card", 30.0],      # same name and words, very different price
    [803, "g6", "OP02-001", "Edward.Newgate (001)", "L", "card", 12.0],      # release-event stamp ("event")
    [802, "g5", "OP02-001", "Edward.Newgate (001)", "L", "card", 2.4],       # a reprint at about the same price
    [900, "g1", None, "Heroines Edition Booster Box", None, "sealed", 90],
], "sets": [["g1", "EB03: Heroines"], ["g2", "OP17"], ["g3", "OP02"], ["g4", "Demo Deck Cards"], ["g5", "ST"],
                    ["g6", "OP02 Release Event Cards"]]}

VIVI = [  # (title, US$) as CompsAPI returned them for "one piece EB03-024 Nefeltari Vivi"
    ("Bandai One Piece CCG Nefeltari Vivi EB03-024  SR", 13.0),
    ("Bandai Nefeltari Vivi EB03-024 SR Alt Art Holo One Piece CCG English 4000", 36.22),
    ("One Piece Nefeltari Vivi EB03-024 SR Alternate Art Heroines Edition English", 32.0),
    ("Bandai One Piece Card Game Nefeltari Vivi EB03-024 R Foil Blocker 4000 EN", 36.0),   # no version words, AA price
    ("Bandai One Piece Card Game Nefeltari Vivi EB03-024 SR Alt Art Holo", 30.0),
    ("Nefeltari Vivi (024) EB03-024 Extra Booster: One Piece Heroines Edition Foil", 14.0),
    ("One Piece EB03: Heroine's Edition Nefeltari Vivi EB03-024 Super Rare English NM", 15.0),
    ("Bandai One Piece Card Game Nefeltari Vivi EB03-024 Alt Art", 33.89),
    ("Nefeltari Vivi  Alt-art", 40.0),                                                    # no number
    ("One Piece Nefeltari Vivi EB03-024 SP Special Card Heroines", 365.0),
    ("Nefeltari Vivi EB03-024 Japanese", 12.0),
]


def rows(pairs, graded=False, grade=None):
    return [{"title": t, "price": p, "last_sold": f"2026-12-{10 - i % 9:02d}T10:00:00Z", "url": f"u{i}",
             "card": {"graded": graded, "grader": "PSA" if graded else None, "grade": grade if graded else None}}
            for i, (t, p) in enumerate(pairs)]


class Version(unittest.TestCase):
    def setUp(self):
        self.tg = e.targets(CAT, {})

    def test_targets(self):
        self.assertEqual(self.tg["t:672767"]["tags"], frozenset())
        self.assertEqual(self.tg["t:672768"]["tags"], frozenset({"aa"}))
        self.assertEqual(self.tg["t:672822"]["tags"], frozenset({"sp"}))
        self.assertIsNone(e.target_of("t:900", self.tg))                  # sealed: no version check
        self.assertIs(e.target_of("t:672768|PSA 10", self.tg), self.tg["t:672768"])

    def test_plain_vivi_never_gets_alt_art_or_sp_sales(self):
        r = e.version_entry(rows(VIVI), self.tg["t:672767"])
        self.assertEqual(sorted(x["price"] for x in r["sales"]), [13.0, 14.0, 15.0])
        self.assertEqual((r["count"], r["median"], r["v"]), (3, 14.0, e.VERSION_CHECK))

    def test_alt_art_gets_only_alt_art(self):
        r = e.version_entry(rows(VIVI), self.tg["t:672768"])
        self.assertEqual(sorted(x["price"] for x in r["sales"]), [30.0, 32.0, 33.89, 36.22])

    def test_sp_gets_only_sp(self):
        r = e.version_entry(rows(VIVI), self.tg["t:672822"])
        self.assertEqual([x["price"] for x in r["sales"]], [365.0])

    def test_super_alt_art_not_priced_as_alt_art(self):
        sales = [("Bandai Rocks.D.Xebec SR OP17-118 Alt Art Foil", 22.0), ("Rocks D. Xebec OP17-118 SR Alt Art EN", 9.99),
                 ("Rocks.D.Xebec (118) (Super Alternate Art) OP17-118", 3100.0), ("OP17-118 Xebec Super Parallel", 5900.0)]
        r = e.version_entry(rows(sales), self.tg["t:713"])
        self.assertEqual(sorted(x["price"] for x in r["sales"]), [3100.0, 5900.0])

    def test_same_words_split_by_price_only_when_clearly_different(self):
        sales = [("Edward.Newgate OP02-001 Leader", 2.2), ("Edward.Newgate OP02-001 Leader", 28.0)]
        stamp = e.version_entry(rows(sales), self.tg["t:801"])           # 12x the plain card's price: the price rule splits it
        self.assertEqual([x["price"] for x in stamp["sales"]], [28.0])
        self.assertNotIn("twin", self.tg["t:801"])
        # 20 Dec 2026 (printing_identity.py): the plain card (2.4) and its reprint (2.0) have the same words and about
        # the same price. The US$2.20 sale used to be counted for BOTH. A title can't say which it is, so it is
        # "ambiguous" and counts for neither until a photo proves one (here there is no photo check at all).
        for k in ("t:800", "t:802"):
            self.assertTrue(self.tg[k].get("twin"), k)
            self.assertEqual(e.sale_why(sales[0][0], sales[0][1], self.tg[k]), "ambiguous")
            r = e.version_entry(rows(sales), self.tg[k])
            self.assertEqual((r["sales"], r["none"], r["held"], r["found"]), ([], True, "unproven", 1), k)
        self.assertEqual(self.tg["t:803"]["tags"], frozenset({"event"}))
        ev = e.version_entry(rows(sales + [("Edward.Newgate OP02-001 Release Event Promotion Pack", 12.5)]), self.tg["t:803"])
        self.assertEqual([x["price"] for x in ev["sales"]], [12.5])         # only the title that says it's the event one

    def test_slab_lookup_exact_version_and_grade(self):
        sales = rows([("PSA 10 Nefeltari Vivi EB03-024 SR Alt Art", 120.0)], True, "10") + \
            rows([("PSA 10 Nefeltari Vivi EB03-024 SR", 45.0)], True, "10") + \
            rows([("PSA 9 Nefeltari Vivi EB03-024 SR", 30.0)], True, "9")
        r = e.version_entry(sales, self.tg["t:672767"], graded=True, grade="PSA 10")
        self.assertEqual([x["price"] for x in r["sales"]], [45.0])
        self.assertEqual(r["grade"], "PSA 10")

    def test_clean_old_entries(self):
        items = {
            "t:672767": {"q": "one piece EB03-024 Nefeltari Vivi", "at": "2026-12-12T01:30+00:00", "auto": True,
                         "count": 177, "median": 16.0, "sales": [{"title": t, "price": p, "sold": "2026-12-11"} for t, p in VIVI]},
            "t:672768": {"q": "x", "at": "2026-12-01", "count": 40, "median": 20.0, "sales": [{"price": 20.0}], "sweep": True},
            "t:900": {"q": "box", "at": "2026-12-01", "count": 9, "median": 90.0, "sales": []},
        }
        cleaned, dropped = e.clean_old(items, self.tg)
        self.assertEqual((cleaned, dropped), (1, 1))
        self.assertEqual((items["t:672767"]["count"], items["t:672767"]["median"], items["t:672767"]["v"]), (3, 14.0, 1))
        self.assertTrue(items["t:672767"]["auto"])
        self.assertNotIn("t:672768", items)                     # no titles to check, and the number has other printings
        self.assertEqual(items["t:900"]["v"], e.VERSION_CHECK)  # sealed: kept as it is

    def test_main_looks_cards_up_with_sold_and_relooks_old_entries(self):
        d = tempfile.mkdtemp()
        cwd = os.getcwd()
        os.chdir(d)
        try:
            json.dump(CAT, open("market_catalog.json", "w"))
            json.dump([{"id": "t:672767", "q": "one piece EB03-024 Nefeltari Vivi"}, {"id": "t:900", "q": "one piece box"}],
                      open("ebay_comps_watch.json", "w"))
            json.dump({"items": {"t:672767": {"q": "one piece EB03-024 Nefeltari Vivi", "at": dt_today(), "count": 177,
                                              "median": 16.0, "sales": [{"title": VIVI[1][0], "price": 36.22}]}}},
                      open("ebay_comps.json", "w"))
            calls = []

            def fake(path, key, **params):
                calls.append((path, params))
                if path == "usage":
                    return {"monthly_quota": 5000, "monthly_used": 10}
                if path == "sold":
                    return {"ok": True, "items": rows(VIVI)}
                return {"ok": True, "stats": {"count": 9, "median": 90.0}, "items": []}
            with mock.patch.object(e, "call", fake), mock.patch.object(e, "supabase_watch", lambda: []), \
                    mock.patch.object(e, "supabase_owned", lambda: []), mock.patch.dict(os.environ, {"COMPSAPI_KEY": "k"}), \
                    mock.patch.object(sys, "argv", ["ebay_comps.py", "--max", "5"]), mock.patch.object(e.time, "sleep", lambda s: None):
                e.main()
            paths = {p for p, _ in calls}
            self.assertIn("sold", paths)                           # the card: every sale's title checked
            # 1 Jan 2027 (sealed_sales.py): the sealed box has every sale's title checked too (was the search's own
            # figures, "comps"); none of the Vivi card's sales is a box, so it has no price
            self.assertNotIn("comps", paths)
            sold = [p for x, p in calls if x == "sold"][0]
            self.assertEqual(sold["size"], e.SOLD_SIZE)
            self.assertNotIn("exclude", sold)
            out = json.load(open("ebay_comps.json"))["items"]
            self.assertEqual((out["t:672767"]["count"], out["t:672767"]["median"], out["t:672767"]["v"]), (3, 14.0, 2))
            self.assertEqual(out["t:900"]["v"], e.VERSION_CHECK)
            self.assertEqual((out["t:900"]["sv"], out["t:900"]["none"], out["t:900"]["median"]), (2, True, None))
        finally:
            os.chdir(cwd)


def dt_today():
    import datetime as dt
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes")


class ByDay(unittest.TestCase):
    """The sales chart's history: every sale that counts, one row a day (not just the 10 newest sales)."""
    def test_one_row_a_day_oldest_first(self):
        keep = [{"sold": "2026-12-15", "price": 12.4}, {"sold": "2026-12-15", "price": 10.0}, {"sold": "2026-12-15", "price": 12.0},
                {"sold": "2026-10-01", "price": 20}, {"sold": "2026-10-04", "price": 18}, {"sold": "", "price": 5}, {"sold": "2026-12-14", "price": None}]
        self.assertEqual(e.by_day(keep), {"from": "2026-10-01", "p": [[0, 20.0], [3, 18.0], [75, 12.0]]})

    def test_summary_has_days_beyond_the_ten_kept_sales(self):
        keep = [{"sold": f"2026-11-{d:02d}", "price": 10 + d, "title": "t", "url": "", "offer": False, "grade": "Raw"} for d in range(1, 31)]
        r = e.summarize(keep)
        self.assertEqual(len(r["sales"]), 10)
        self.assertEqual(len(r["days"]["p"]), 30)
        self.assertNotIn("days", e.summarize([]))

    def test_firm_figures_leave_offers_and_repeat_items_out(self):
        row = lambda i, p, offer=False: {"sold": "2026-12-01", "price": p, "offer": offer, "url": f"https://www.ebay.com/itm/20000000000{i}"}
        r = e.summarize([row(1, 10), row(1, 10), row(2, 12), row(3, 14), row(4, 20, True)])
        self.assertEqual((r["firm"]["n"], r["firm"]["median"]), (3, 12.0))
        self.assertNotIn("firm", e.summarize([row(1, 10), row(2, 12)]))

    def test_one_grade_drops_all_grade_days(self):
        r = e.summarize([{"sold": "2026-11-01", "price": 10, "grade": "PSA 10"}, {"sold": "2026-11-02", "price": 5, "grade": "PSA 9"}])
        self.assertNotIn("days", e.only_grade(r, "PSA 10"))


if __name__ == "__main__":
    unittest.main()
