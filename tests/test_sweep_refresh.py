"""ebay_comps.sweep_refresh (1 Jan 2027): how long a card waits before its next sold lookup."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import ebay_comps as ec  # noqa: E402

AT = "2026-12-20T21:47+00:00"
SWEEP = {"id": "t:1", "q": "one piece OP01-001", "sweep": True, "refresh": ec.EN_SWEEP_DAYS}


class SweepRefreshTest(unittest.TestCase):
    def test_a_card_that_returned_nothing_waits_longer(self):
        self.assertEqual(ec.sweep_refresh(SWEEP, {"at": AT, "count": 0, "none": True}), 84)
        cheap = dict(SWEEP, refresh=ec.JP_CHEAP_DAYS)
        self.assertEqual(ec.sweep_refresh(cheap, {"at": AT, "count": 0, "none": True}), 120)      # never longer than the cap
        long = dict(SWEEP, refresh=200)
        self.assertEqual(ec.sweep_refresh(long, {"at": AT, "count": 0, "none": True}), 200)       # and never shorter than its own

    def test_a_card_that_sells_often_is_read_more_often(self):
        self.assertEqual(ec.sweep_refresh(SWEEP, {"at": AT, "count": 20, "none": False}), 14)
        self.assertEqual(ec.sweep_refresh(SWEEP, {"at": AT, "count": 19, "none": False}), 28)
        self.assertEqual(ec.sweep_refresh(dict(SWEEP, refresh=7), {"at": AT, "count": 50}), 7)    # already more often: unchanged

    def test_everything_else_keeps_its_interval(self):
        self.assertEqual(ec.sweep_refresh(SWEEP, {"at": AT, "count": 4, "none": False}), 28)
        self.assertEqual(ec.sweep_refresh(SWEEP, None), 28)                                       # never looked up
        self.assertEqual(ec.sweep_refresh(SWEEP, {"count": 0, "none": True}), 28)                 # no lookup date
        self.assertEqual(ec.sweep_refresh(SWEEP, {"at": AT, "count": 0, "none": True, "held": "same-art"}), 28)   # on hold: not a miss
        tracked = {"id": "t:1", "q": "x"}
        self.assertEqual(ec.sweep_refresh(tracked, {"at": AT, "count": 0, "none": True}), ec.REFRESH_DAYS)        # a person asked for it
        self.assertEqual(ec.sweep_refresh(dict(tracked, refresh=3), {"at": AT, "count": 99}), 3)


if __name__ == "__main__":
    unittest.main()
