"""Offline checks for dated observations, exact versions and late evidence."""
import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

import market_intel as mi
import market_value as mv
from tests.test_printing_identity import JP, CAT

D = dt.date(2026, 12, 20)
A, B = "j:EB05-055_p1", "j:EB05-055_p2"


def sale(i, price=20, **extra):
    return dict(url=f"https://www.ebay.com/itm/{100000000000+i}", price=price,
                sold="2026-12-15", **extra)


class ThinValues(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        for name, data in [('market_catalog', CAT), ('jp_catalog', JP)]:
            (self.root / (name + '.json')).write_text(json.dumps(data))
        self.ledger = mi.Ledger(root.name, today=D)

    def test_old_ph_is_not_exact_and_proof_is_per_sale(self):
        l = self.ledger
        l.add(A, [sale(i, ph=1) for i in range(4)], n90=50, at=str(D))
        l.add(B, [sale(1, ph=1)])
        self.assertFalse(mi.resolved(l)[0][A])
        l.today += dt.timedelta(days=1)
        l.sink(A, None, [sale(1, ph=1, exact=1)])
        l.save()
        restored = mi.Ledger(str(self.root), today=l.today).load_all()
        rows, amb = mi.resolved(restored)
        self.assertEqual((len(rows[A]), len(rows[B]), amb[A]), (1, 0, 3))
        self.assertEqual(len(restored.rows(A)), 4)
        self.assertFalse(mi.snapshot(A, rows[A], amb[A], D, seen_by=D)["val"]["completed"])
        snap = mi.snapshot(A, rows[A], amb[A], l.today, restored.card(A))
        self.assertEqual(snap["liq"]["n90"], 1)
        self.assertEqual(mi.compact(A, snap, 1.5)["observations"], [["2026-12-15", 20]])

    def test_holding_a_sibling_does_not_verify_the_other_copy(self):
        for key in (A, "j:EB05-055"):
            self.ledger.add(key, [sale(1)])
        rows, amb = mi.resolved(self.ledger)
        self.assertFalse(any(rows.values()))
        self.assertEqual(sum(amb.values()), 2)

    def test_contradictory_exact_proofs_are_excluded(self):
        for key in (A, B):
            self.ledger.add(key, [sale(1, ph=1)], exact=True)
        self.assertEqual(mi.resolved(self.ledger)[0], {A: [], B: []})

    def test_unproven_old_parallel_and_rebuilt_photo_winner(self):
        entry = dict(at=str(D), v=2, xp=1, sales=[sale(1), sale(2)])
        (self.root / "ebay_comps.json").write_text(json.dumps({"items": {A: entry}}))
        (self.root / "ebay_sold_checks.json").write_text(json.dumps({"photos": {
            "100000000001": [str(D), {A: 150, B: 10}], "100000000002": [str(D), {A: 150, B: 150}]}}))
        self.ledger.absorb()
        self.assertEqual([s["id"] for s in mi.resolved(self.ledger)[0][A]], ["100000000001"])

    def test_thin_values_never_mix_offers_grades_or_old_sales(self):
        sales = [sale(1), sale(2, 31), sale(3, offer=True), sale(4, grade="PSA 10"),
                 dict(sale(5), sold="2026-01-01")]
        self.ledger.add("t:1", sales)
        e = mi.compact("t:1", mi.snapshot("t:1", self.ledger.rows("t:1"), 0, D), 1.5)
        self.assertFalse(e["ok"])
        self.assertFalse(e["sc"])
        self.assertIsNone(e["w"]["90"])
        self.assertEqual([x[1] for x in e["observations"]], [31, 20])

    def test_backfill_and_incomplete_horizon(self):
        sales = [dict(mv.norm_sale(sale(i)), day=D + dt.timedelta(days=i), seen=D.isoformat())
                 for i in [0, 1, 2, 8, 9, 10]]
        self.assertEqual(len(mv.backtest(sales, known_through=D + dt.timedelta(days=37))), 1)
        self.assertFalse(mv.backtest(sales, known_through=D + dt.timedelta(days=36)))
        sales[0]["seen"] = (D + dt.timedelta(days=8)).isoformat()
        self.assertFalse(mv.backtest(sales, known_through=D + dt.timedelta(days=37)))
        self.assertEqual(len(mv.backtest(sales)), 1)
