"""desk_prices.py: the card values the trade desk's fee and cap are worked out from."""
import contextlib
import io
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import desk_prices as D  # noqa: E402

CARDS = {"t:1": {"num": "OP01-001", "name": "Zoro", "m": 10}, "t:2": {"num": "", "name": "No price", "m": None}, "t:3": {"num": "", "name": "Zero", "m": 0}}
JP = {"cards": [["OP01-001", "g", "OP01-001", "Zoro JP"], ["OP01-002", "g", "OP01-002", "Law JP"], ["OP01-003", "g", "OP01-003", "Guide only"]]}
CM = {"meta": {"eur_usd": 1.2}, "items": {"j:OP01-001": [10, 99, 1, 1, 5], "j:OP01-002": [None, 5, 1, 1, 6]}}
ENV = {"SUPABASE_URL": "https://x", "SUPABASE_SERVICE_KEY": "k"}


def quiet(f, *a):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        r = f(*a)
    return r, out.getvalue()


class DeskPrices(unittest.TestCase):
    def setUp(self):
        for p in (mock.patch.object(D, "app_prices", lambda: (CARDS, lambda k: CARDS[k]["m"], 1.5)),
                  mock.patch.object(D, "load", lambda n: CM if "cardmarket" in n else JP)):
            p.start()
            self.addCleanup(p.stop)

    def test_values(self):
        got = {r["card"]: r["aud"] for r in D.rows()}
        self.assertEqual(got, {"t:1": 15.0, "t:2": None, "t:3": None, "j:OP01-001": 18.0, "j:OP01-002": 9.0, "j:OP01-003": None})
        self.assertEqual(D.rows()[0]["name"], "Zoro")

    def test_sold_prices_like_the_app(self):
        cat = {"meta": {"fx": 1.5}, "cards": [[i, "g", "", n, "", "card", m] for i, n, m in
               (("1", "sold", 10), ("2", "two sales", 10), ("3", "4x off", 10), ("4", "only sold", None), ("5", "old check", 10))]}
        sold = {"t:1": {"median": 12, "count": 3}, "t:2": {"median": 12, "count": 2}, "t:3": {"median": 50, "count": 9}, "t:4": {"median": 7, "count": 1}}
        self.addCleanup(mock.patch.stopall)
        mock.patch.stopall()
        with mock.patch.object(D, "load", lambda n: cat), mock.patch.object(D, "sold_entries", lambda: sold):
            _, ref, fx = D.app_prices()
        self.assertEqual([ref(f"t:{i}") for i in range(1, 6)], [12, 10, 10, 7, 10])

    def test_saves_in_batches(self):
        with mock.patch.dict(os.environ, ENV), mock.patch.object(D, "BATCH", 4), mock.patch.object(D, "forget"), mock.patch.object(D, "tidy_card_photos"), mock.patch.object(D.P, "sb") as sb:
            self.assertEqual(quiet(D.main, [])[0], 0)
        self.assertEqual([len(c.args[2]) for c in sb.call_args_list], [4, 2])

    def test_before_the_sql_is_run(self):
        with mock.patch.dict(os.environ, ENV), mock.patch.object(D.P, "sb", side_effect=RuntimeError("POST desk_prices: 404 PGRST205")):
            r, out = quiet(D.main, [])
        self.assertEqual(r, 0)
        self.assertIn("2026-12-28-desk-gaps.sql", out)

    def test_a_real_failure_is_loud(self):
        with mock.patch.dict(os.environ, ENV), mock.patch.object(D.P, "sb", side_effect=RuntimeError("POST desk_prices: 500 oops")):
            with self.assertRaises(RuntimeError):
                quiet(D.main, [])

    def test_forget_deletes_the_files_before_the_record(self):
        log = []
        sb = lambda m, path, body: log.append(body["p_do"]) or {"photos": ["u/t/a.jpg"], "cleared": 1}  # noqa: E731
        with mock.patch.object(D.P, "sb", sb), mock.patch.object(D, "remove_files", lambda p: log.append(p)):
            quiet(D.forget)
        self.assertEqual(log, [False, ["u/t/a.jpg"], True])

    def test_forget_keeps_the_record_when_a_file_wont_go(self):
        with mock.patch.object(D.P, "sb", return_value={"photos": ["x"]}) as sb, mock.patch.object(D, "remove_files", side_effect=OSError("down")):
            with self.assertRaises(OSError):
                quiet(D.forget)
        self.assertEqual(sb.call_count, 1)

    def test_forget_before_the_sql_is_run(self):
        with mock.patch.object(D.P, "sb", side_effect=RuntimeError("404 PGRST202")):
            self.assertIn("2026-12-28b-account-delete.sql", quiet(D.forget)[1])

    def test_card_photos_files_first_and_from_their_own_bucket(self):
        log = []
        sb = lambda m, path, body: log.append((path, body["p_do"])) or {"photos": ["u/c/a.jpg"]}  # noqa: E731
        with mock.patch.object(D.P, "sb", sb), mock.patch.object(D, "remove_files", lambda p, b: log.append((p, b))):
            quiet(D.tidy_card_photos)
        self.assertEqual(log, [("rpc/proof_tidy", False), (["u/c/a.jpg"], "cardproofs"), ("rpc/proof_tidy", True)])

    def test_card_photos_before_the_sql_is_run(self):
        with mock.patch.object(D.P, "sb", side_effect=RuntimeError("404 PGRST202")):
            self.assertIn("2026-12-28d-meet-in-person.sql", quiet(D.tidy_card_photos)[1])

    def test_dry_and_no_keys_change_nothing(self):
        with mock.patch.object(D.P, "sb") as sb, mock.patch.dict(os.environ, {"SUPABASE_URL": "", "SUPABASE_SERVICE_KEY": ""}):
            quiet(D.main, [])
            quiet(D.main, ["--dry"])
        sb.assert_not_called()


if __name__ == "__main__":
    unittest.main()
