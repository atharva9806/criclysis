"""Catches, stumpings and run-outs, with answers worked out on paper."""
from __future__ import annotations

import unittest

from pipeline.aggregate import Aggregator
from pipeline.config import THRESHOLDS as T
from pipeline.fielding import FieldingCohort, is_keeper
from pipeline.metrics.player import FieldingRecord, PlayerFormat
from pipeline.sources.cricsheet import parse_match

from tests.test_dismissals import PEOPLE, ball, match


def out(kind, player="A", *fielders):
    """A ball that gets ``player`` out; ``fielders`` are Cricsheet's entries."""
    d = ball("A", "B", 0, (kind, player))
    if fielders:
        d["wickets"][0]["fielders"] = list(fielders)
    return d


X, Y = {"name": "X"}, {"name": "Y"}


def fielding(*balls, second=None, fmt="t20i"):
    raw = match(list(balls), fmt)
    if second:
        raw["innings"].append(second)
    agg = Aggregator(fmt)
    agg.add_match(*parse_match(raw, "m1", fmt))
    return agg, lambda name: agg.players[PEOPLE[name]].fielding


class CreditTests(unittest.TestCase):
    def test_each_kind_goes_to_the_right_person(self):
        _agg, of = fielding(out("caught", "A", Y), out("caught and bowled"), out("stumped", "A", Y),
                            out("run out", "B", X, Y), out("bowled"), out("lbw"))
        self.assertEqual(of("X"), FieldingRecord(innings=1, catches=1, caught_bowled=1, run_outs=1, most=1))
        self.assertEqual(of("Y"), FieldingRecord(innings=1, catches=1, stumpings=1, run_outs=1, most=2))
        self.assertEqual(of("A"), FieldingRecord())

    def test_a_substitute_gets_nothing(self):
        sub = {"name": "Y", "substitute": True}
        agg, of = fielding(out("caught", "A", sub), out("run out", "A", sub, X))
        self.assertEqual((of("Y").catches, of("Y").run_outs, of("X").run_outs), (0, 0, 1))
        self.assertEqual((agg.held, agg.held_unnamed), (1, 0))

    def test_a_catch_with_no_name_is_counted_as_unnamed(self):
        agg, of = fielding(out("caught"), out("caught", "A", {"substitute": True}), out("caught", "A", Y))
        self.assertEqual((of("Y").catches, agg.held, agg.held_unnamed), (1, 3, 2))

    def test_named_twice_in_a_run_out_counts_once(self):
        _agg, of = fielding(out("run out", "A", Y, X, Y))
        self.assertEqual(of("Y").run_outs, 1)

    def test_innings_in_the_field_not_matches(self):
        bowled = {"team": "Home", "overs": [{"over": 0, "deliveries": [out("caught", "A", Y)]}]}
        _agg, of = fielding(out("caught", "A", Y), out("caught", "A", Y), second=bowled, fmt="test")
        self.assertEqual((of("Y").innings, of("Y").catches, of("Y").most), (2, 3, 2))
        self.assertEqual(of("A").innings, 0)

    def test_super_overs_are_left_out(self):
        decider = {"team": "Home", "super_over": True,
                   "overs": [{"over": 0, "deliveries": [out("caught", "A", Y)]}]}
        _agg, of = fielding(ball("A", "B"), second=decider)
        self.assertEqual(of("Y"), FieldingRecord(innings=1))


def cohort(rows):
    """{id: (role, FieldingRecord)} as a FieldingCohort."""
    players = {pid: PlayerFormat(pid, pid, "odi", fielding=rec) for pid, (_role, rec) in rows.items()}
    return FieldingCohort(players, {pid: {"role": role} for pid, (role, _rec) in rows.items()})


class RankTests(unittest.TestCase):
    def test_who_is_a_keeper(self):
        gloves, none = FieldingRecord(stumpings=2), FieldingRecord()
        self.assertIs(is_keeper("Wicketkeeper Batter", none), True)
        self.assertIs(is_keeper("", gloves), True)
        self.assertIs(is_keeper("", none), False)
        self.assertIs(is_keeper("Bowler", none), False)
        self.assertIsNone(is_keeper("Batter", gloves))

    def test_keepers_and_fielders_are_ranked_apart(self):
        n = T.min_fielding_cohort
        rows = {f"f{i}": ("Batter", FieldingRecord(innings=100, catches=10 + i)) for i in range(n)}
        rows |= {f"k{i}": ("Wicketkeeper", FieldingRecord(innings=100, catches=100 + i, stumpings=i)) for i in range(n)}
        c = cohort(rows)
        best, worst = (c.payload(p, rows[p][1])["rank"] for p in (f"f{n - 1}", "k0"))
        self.assertEqual(best, {"percentile": 97.5, "median": 0.195, "players": n})
        self.assertEqual((worst["percentile"], worst["players"]), (2.5, n))

    def test_small_samples_and_mixed_jobs_get_no_rank(self):
        rows = {f"f{i}": ("Batter", FieldingRecord(innings=100, catches=i)) for i in range(T.min_fielding_cohort)}
        rows["few"] = ("Batter", FieldingRecord(innings=T.min_innings_fielded - 1, catches=40))
        rows["both"] = ("Batter", FieldingRecord(innings=300, catches=200, stumpings=5))
        rows["gloves"] = ("Wicketkeeper", FieldingRecord(innings=300, catches=300))
        c = cohort(rows)
        for pid in ("few", "both", "gloves"):       # the only keeper has nobody to be compared with
            self.assertIsNone(c.payload(pid, rows[pid][1])["rank"], pid)
        self.assertEqual(c.payload("f3", rows["f3"][1])["rank"]["players"], T.min_fielding_cohort)


if __name__ == "__main__":
    unittest.main()
