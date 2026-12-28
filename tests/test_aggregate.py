"""Correctness checks for parsing and aggregation, verified by hand."""
from __future__ import annotations

import unittest

from pipeline.aggregate import Aggregator, balls_faced_band, entry_phase
from pipeline.metrics.player import over_band
from pipeline.sources.cricsheet import parse_match
from tests.fixtures import HANDS, STYLES, maiden_over_match, simple_t20


def build(raw, fmt="t20i"):
    match, deliveries = parse_match(raw, "m1", fmt)
    agg = Aggregator(fmt, styles=STYLES, hands=HANDS)
    agg.add_match(match, deliveries)
    agg.finalise()
    return agg


class TestParsing(unittest.TestCase):
    def test_delivery_count_and_legality(self):
        _match, deliveries = parse_match(simple_t20(), "m1", "t20i")
        self.assertEqual(len(deliveries), 13)          # 7 + 6
        self.assertEqual(sum(1 for d in deliveries if d.is_legal), 12)
        wide = next(d for d in deliveries if d.wides)
        self.assertFalse(wide.is_legal)
        self.assertFalse(wide.is_batter_ball)          # a wide is not faced

    def test_ball_numbering_skips_wides(self):
        _m, deliveries = parse_match(simple_t20(), "m1", "t20i")
        legal = [d.ball_no for d in deliveries if d.is_legal]
        self.assertEqual(legal, list(range(1, 13)))

    def test_phase_assignment(self):
        _m, deliveries = parse_match(simple_t20(), "m1", "t20i")
        self.assertTrue(all(d.phase == "powerplay" for d in deliveries))

    def test_venue_country(self):
        _m, deliveries = parse_match(simple_t20(), "m1", "t20i")
        self.assertEqual(deliveries[0].country, "India")


class TestBatting(unittest.TestCase):
    def setUp(self):
        self.agg = build(simple_t20())

    def test_kohli_totals(self):
        # Kohli faced: 6, (wide not faced), 0, 0-out | 0, 4, 0, 1  = 7 balls, 11 runs
        kohli = self.agg.players["p-kohli"].bat_overall
        self.assertEqual(kohli.balls, 7)
        self.assertEqual(kohli.runs, 11)
        self.assertEqual(kohli.outs, 1)
        self.assertEqual(kohli.sixes, 1)
        self.assertEqual(kohli.fours, 1)
        self.assertEqual(kohli.dots, 4)
        self.assertAlmostEqual(kohli.average, 11.0)
        self.assertAlmostEqual(kohli.strike_rate, 100 * 11 / 7, places=4)

    def test_rohit_totals(self):
        # Rohit: 4,0,1 | 2,1 = 5 balls, 8 runs, not out
        rohit = self.agg.players["p-rohit"].bat_overall
        self.assertEqual((rohit.balls, rohit.runs, rohit.outs), (5, 8, 0))
        self.assertEqual(rohit.average, -1.0)          # never dismissed
        self.assertIsNone(rohit.to_dict()["avg"])

    def test_split_by_bowling_type(self):
        kohli = self.agg.players["p-kohli"]
        # vs Starc (left-arm fast): 6, 0, 0-out -> 3 balls, 6 runs, 1 out
        self.assertEqual(kohli.bat_by_type["lf"].balls, 3)
        self.assertEqual(kohli.bat_by_type["lf"].runs, 6)
        self.assertEqual(kohli.bat_by_type["lf"].outs, 1)
        # vs Zampa (leg break): 0,4,0,1 -> 4 balls, 5 runs, 0 outs
        self.assertEqual(kohli.bat_by_type["lb"].balls, 4)
        self.assertEqual(kohli.bat_by_type["lb"].runs, 5)
        self.assertEqual(kohli.bat_by_family["pace"].balls, 3)
        self.assertEqual(kohli.bat_by_family["spin"].balls, 4)

    def test_batting_position_from_order_of_arrival(self):
        self.assertEqual(self.agg.players["p-rohit"].bat_innings[0].position, 1)
        self.assertEqual(self.agg.players["p-kohli"].bat_innings[0].position, 2)

    def test_innings_log(self):
        inn = self.agg.players["p-kohli"].bat_innings[0]
        self.assertEqual((inn.runs, inn.balls, inn.out), (11, 7, True))
        self.assertEqual(inn.dismissal, "caught")
        self.assertEqual(inn.dismissed_by, "MA Starc")
        self.assertEqual(inn.opposition, "Australia")

    def test_dismissed_by_type_counter(self):
        self.assertEqual(dict(self.agg.players["p-kohli"].dismissed_by_type), {"lf": 1})


class TestBowling(unittest.TestCase):
    def setUp(self):
        self.agg = build(simple_t20())

    def test_starc_figures(self):
        # Starc: 6 legal balls + 1 wide. Runs conceded 4+0+1+6+1(wide)+0+0 = 12
        starc = self.agg.players["p-starc"].bowl_overall
        self.assertEqual(starc.balls, 6)
        self.assertEqual(starc.runs, 12)
        self.assertEqual(starc.wickets, 1)
        self.assertEqual(starc.wides, 1)
        self.assertAlmostEqual(starc.economy, 12.0)

    def test_zampa_figures(self):
        zampa = self.agg.players["p-zampa"].bowl_overall
        self.assertEqual((zampa.balls, zampa.runs, zampa.wickets), (6, 8, 0))
        self.assertAlmostEqual(zampa.economy, 8.0)
        self.assertIsNone(zampa.to_dict()["avg"])

    def test_bowling_vs_hand_split(self):
        starc = self.agg.players["p-starc"]
        self.assertEqual(starc.bowl_by_hand["right"].balls, 6)
        self.assertEqual(starc.bowl_by_hand["left"].balls, 0)

    def test_dot_definition_excludes_extras(self):
        # Starc's wide is not a dot even though the batter scored nothing.
        starc = self.agg.players["p-starc"].bowl_overall
        self.assertEqual(starc.dots, 3)   # balls 2, 6, 7 of the over


class TestBoundaries(unittest.TestCase):
    def test_four_runs_without_a_boundary_are_no_four(self):
        raw = simple_t20()
        whole = build(raw)
        raw["innings"][0]["overs"][0]["deliveries"][0]["runs"]["non_boundary"] = True
        run = build(raw)
        for figures in (lambda a: a.players["p-rohit"].bat_overall, lambda a: a.players["p-starc"].bowl_overall,
                        lambda a: a.players["p-rohit"].bat_innings[0],
                        lambda a: a.players["p-rohit"].faced["p-starc"][0],
                        lambda a: a.players["p-rohit"].bat_by_phase["powerplay"]):
            self.assertEqual(figures(run).fours, figures(whole).fours - 1)
            self.assertEqual(figures(run).runs, figures(whole).runs)


class TestMoments(unittest.TestCase):
    """simple_t20: over 1 (Starc) to Rohit 4, 0, 1; to Kohli 6, a wide, 0, then
    caught; over 2 (Zampa) to Rohit 2, 1; to Kohli 0, 4, 0, 1 as the fixture has them."""

    def setUp(self):
        self.raw = simple_t20()
        self.agg = build(self.raw)

    def test_every_ball_is_in_each_part_once(self):
        for pid in ("p-rohit", "p-kohli"):
            p = self.agg.players[pid]
            for parts in (p.bat_by_ball_in_over, p.bat_by_balls_faced, p.bat_by_ball_before):
                for what in ("balls", "runs", "fours", "sixes", "dots", "outs"):
                    self.assertEqual(sum(getattr(s, what) for s in parts.values()),
                                     getattr(p.bat_per_ball, what), (pid, what))

    def test_every_ball_belongs_to_an_over_of_the_innings(self):
        for pid in ("p-rohit", "p-kohli", "p-starc", "p-zampa"):
            p = self.agg.players[pid]
            self.assertEqual(sum(s.runs for s in p.bat_by_over.values()), p.bat_per_ball.runs)
            self.assertEqual(sum(s.outs for s in p.bat_by_over.values()), p.bat_per_ball.outs)
            self.assertEqual(sum(s.wickets for s in p.bowl_by_over.values()), p.bowl_overall.wickets)
        self.assertEqual(set(self.agg.players["p-starc"].bowl_by_over), {"1"})
        self.assertEqual(set(self.agg.players["p-zampa"].bowl_by_over), {"2"})

    def test_bands_of_overs(self):
        self.assertEqual([over_band("t20i", n) for n in (0, 5, 19)], ["1", "6", "20"])
        self.assertEqual([over_band("odi", n) for n in (0, 4, 5, 49)], ["1-5", "1-5", "6-10", "46-50"])
        self.assertEqual([over_band("test", n) for n in (0, 9, 10, 79, 80, 150)], ["1-10", "1-10", "11-20", "71-80", "81+", "81+"])

    def test_the_ball_of_the_over_leaves_out_wides(self):
        rohit = self.agg.players["p-rohit"].bat_by_ball_in_over
        # 4 and then 2 off the first ball of each over, 0 and 1 off the second, 1 off the third.
        self.assertEqual([rohit[n].runs for n in ("1", "2", "3")], [6, 1, 1])
        kohli = self.agg.players["p-kohli"].bat_by_ball_in_over
        # 6 off the fourth ball, a wide, a dot off the fifth, out to the sixth; the next over's fifth is a dot too.
        self.assertEqual((kohli["4"].sixes, kohli["5"].dots, kohli["6"].outs), (1, 2, 1))

    def test_what_the_batter_did_with_the_ball_before(self):
        rohit = self.agg.players["p-rohit"].bat_by_ball_before
        self.assertEqual((rohit["first"].runs, rohit["boundary"].dots, rohit["dot"].runs), (4, 1, 1))
        kohli = self.agg.players["p-kohli"].bat_by_ball_before
        self.assertEqual((kohli["first"].runs, kohli["dot"].outs), (6, 1))

    def test_a_bowler_s_balls_by_how_long_the_batter_has_been_in(self):
        for pid in ("p-starc", "p-zampa"):
            p = self.agg.players[pid]
            for what in ("balls", "runs", "wickets", "fours", "sixes", "dots", "wides", "noballs"):
                self.assertEqual(sum(getattr(s, what) for s in p.bowl_by_batter_in.values()),
                                 getattr(p.bowl_overall, what), (pid, what))
        # Eleven balls to one batter: the last is the first of the next band.
        first = self.raw["innings"][0]["overs"][0]["deliveries"][0]
        dot = {**first, "runs": {"batter": 0, "extras": 0, "total": 0}}
        self.raw["innings"][0]["overs"] = [{"over": 0, "deliveries": [dot] * 11}]
        starc = build(self.raw).players["p-starc"].bowl_by_batter_in
        self.assertEqual({k: v.balls for k, v in starc.items()}, {"1-10": 10, "11-20": 1})

    def test_how_each_hand_was_out(self):
        starc = self.agg.players["p-starc"]
        self.assertEqual(dict(starc.wickets_how), {f"{HANDS['p-kohli']}|caught": 1})

    def test_three_dots_in_a_row_are_pressure(self):
        first = self.raw["innings"][0]["overs"][0]["deliveries"][0]
        dot = {**first, "runs": {"batter": 0, "extras": 0, "total": 0}}
        self.raw["innings"][0]["overs"][0]["deliveries"] = [dot, dot, dot, first, first]
        rohit = build(self.raw).players["p-rohit"].bat_by_ball_before
        self.assertEqual((rohit["dot"].balls, rohit["dots"].fours), (2, 1))

    def test_bands_of_balls_faced(self):
        self.assertEqual([balls_faced_band(n) for n in (0, 9, 10, 29, 30, 99, 100, 250)],
                         ["1-10", "1-10", "11-20", "21-30", "31-50", "51-100", "101+", "101+"])

    def test_how_out_to_pace_and_spin(self):
        self.assertEqual(dict(self.agg.players["p-kohli"].dismissed_how), {"pace|caught": 1})


class TestBowlingInningsOrder(unittest.TestCase):
    def test_says_which_innings_of_the_match(self):
        self.assertEqual([i.to_dict()["inn"] for i in build(simple_t20()).players["p-starc"].bowl_innings], [1])


class TestCreditAndMaidens(unittest.TestCase):
    def setUp(self):
        self.agg = build(maiden_over_match())

    def test_run_out_not_credited_to_bowler(self):
        starc = self.agg.players["p-starc"].bowl_overall
        self.assertEqual(starc.wickets, 0)
        self.assertEqual(starc.runs, 0)

    def test_maiden_counted(self):
        self.assertEqual(self.agg.players["p-starc"].bowl_innings[0].maidens, 1)

    def test_non_striker_run_out_is_recorded(self):
        # Kohli was run out at the non-striker's end: no balls faced, but the
        # dismissal still belongs on his record.
        kohli = self.agg.players["p-kohli"]
        self.assertEqual(kohli.bat_overall.balls, 0)
        self.assertEqual(kohli.bat_overall.outs, 1)
        self.assertEqual(kohli.bat_innings[0].dismissal, "run out")
        self.assertEqual(kohli.bat_innings[0].runs, 0)
        # The striker is untouched by it.
        self.assertEqual(self.agg.players["p-rohit"].bat_overall.outs, 0)

    def test_run_out_excluded_from_bowling_type_splits(self):
        kohli = self.agg.players["p-kohli"]
        self.assertEqual(kohli.bat_by_type["lf"].outs, 0)
        self.assertEqual(dict(kohli.dismissed_by_type), {})


class TestMeetings(unittest.TestCase):
    """Who faced whom, innings by innings, from both sides."""

    def test_each_batter_against_each_bowler(self):
        players = build(simple_t20()).players
        faced = {(b, w): [m.to_list() for m in met]
                 for b in ("p-rohit", "p-kohli") for w, met in players[b].faced.items()}
        # [match, innings, runs, balls, dots, fours, sixes, how out]
        self.assertEqual(faced[("p-rohit", "p-starc")], [["m1", 1, 5, 3, 1, 1, 0, ""]])
        # Six, a wide (not faced), a dot and a wicket.
        self.assertEqual(faced[("p-kohli", "p-starc")], [["m1", 1, 6, 3, 2, 0, 1, "caught"]])
        self.assertEqual(faced[("p-kohli", "p-zampa")][0][2:4], [5, 4])
        self.assertIs(players["p-starc"].bowled_to["p-kohli"][0], players["p-kohli"].faced["p-starc"][0])

    def test_a_run_out_is_no_wicket_for_the_bowler(self):
        players = build(maiden_over_match(), "odi").players
        met = [m for p in players.values() for ms in p.faced.values() for m in ms]
        self.assertTrue(met)
        self.assertNotIn("run out", {m.out for m in met})
        self.assertEqual(sum(1 for m in met if m.out),
                         sum(p.bowl_overall.wickets for p in players.values()))


class TestEntryPhase(unittest.TestCase):
    def test_boundaries(self):
        self.assertEqual(entry_phase(0), "new")
        self.assertEqual(entry_phase(14), "new")
        self.assertEqual(entry_phase(15), "settling")
        self.assertEqual(entry_phase(39), "settling")
        self.assertEqual(entry_phase(40), "set")

    def test_entry_split_accumulates(self):
        agg = build(simple_t20())
        kohli = agg.players["p-kohli"]
        self.assertEqual(kohli.bat_by_entry["new"].balls, 7)


if __name__ == "__main__":
    unittest.main(verbosity=2)


class TestClaimText(unittest.TestCase):
    """The wording of a percentile must match its direction."""

    def _text(self, percentile):
        from pipeline.analyze import Dimension, _claim_text
        dim = Dimension("vs_type", "Bowling type", "bat_by_type", "batting",
                        "average", "average", True)
        return _claim_text(dim, "Leg break", 22.0, 45.0, percentile, -0.05, 400, "batting")

    def test_low_percentile_reads_as_bottom(self):
        self.assertIn("bottom 5%", self._text(5.0))
        self.assertNotIn("bottom 95%", self._text(5.0))

    def test_high_percentile_reads_as_top(self):
        self.assertIn("top 8%", self._text(92.0))

    def test_includes_evidence(self):
        text = self._text(5.0)
        self.assertIn("400 balls", text)
        self.assertIn("45.0", text)     # the player's own baseline
        self.assertIn("-51%", text)     # the change that was ranked
        self.assertIn("-5%", text)      # the cohort's median change


class TestPhaseDefinitions(unittest.TestCase):
    """Every phase label states exactly the overs its boundaries cover."""

    def test_labels_match_boundaries(self):
        import re
        from pipeline.config import PHASES
        for fmt, phases in PHASES.items():
            previous_end = 0
            for key, start, end, label in phases:
                self.assertEqual(start, previous_end, f"{fmt} {key} leaves a gap")
                previous_end = end
                closed = re.search(r"\((\d+)-(\d+)\)", label)
                open_ended = re.search(r"\((\d+)\+\)", label)
                if closed:
                    # Over indexes are 0-based: overs start+1 .. end.
                    self.assertEqual((int(closed.group(1)), int(closed.group(2))),
                                     (start + 1, end), f"{fmt} {label}")
                else:
                    self.assertIsNotNone(open_ended, f"{fmt} {label}")
                    self.assertEqual(int(open_ended.group(1)), start + 1, f"{fmt} {label}")
                    self.assertGreaterEqual(end, 1000)

    def test_second_new_ball_after_80_overs(self):
        from pipeline.sources.cricsheet import phase_for
        self.assertEqual(phase_for("test", 79), "old_ball")      # the 80th over
        self.assertEqual(phase_for("test", 80), "second_new")    # the 81st
