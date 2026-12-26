"""Ground ratings (pipeline/grounds.py, ARCHITECTURE.md §1.10), by hand."""
from __future__ import annotations

import unittest

from pipeline.build import Builder
from pipeline.config import FORMATS, GENDERS, format_key
from pipeline.corpus import Corpus
from pipeline.grounds import (RULES, Grounds, Rule, harmonic, rate_grounds, scoring_ratios,
                              shrink_log, side)
from pipeline.metrics.player import bat_order
from tests.fixtures import HANDS, STYLES, relabel, simple_t20

#: Round numbers, so the tests don't depend on the constants the data chose.
ASSIST = Rule(k=5, gate=5, cut=1.1)
SCORING = Rule(k=4, gate=4, cut=1.05)


def wickets(**grounds) -> Grounds:
    """Grounds from ((pace runs, wickets), (spin runs, wickets))."""
    book = Grounds()
    for key, families in grounds.items():
        for fam, (runs, wkts) in zip(("pace", "spin"), families):
            book.ground(key)[fam].update(balls=600, runs=runs, wickets=wkts)
    return book


def innings(*rows, matches=4) -> Grounds:
    """Grounds from (VenueKey, year, batting, bowling, runs, balls)."""
    book = Grounds()
    for row in rows:
        book.ground(row[0])["matches"] = matches
        book.add_innings(*row)
    return book


class AssistTests(unittest.TestCase):
    def rate(self, rule=ASSIST):
        return rate_grounds("test-m", wickets(
            Turner=((300, 10), (200, 10)),      # pace 30 a wicket, spin 20: 1.5
            Seamer=((300, 10), (400, 10)),      # pace 30, spin 40: 0.75
        ), (rule, None))

    def test_index_is_shrunk_on_the_log_scale(self):
        rated = self.rate()
        # The typical ground is at sqrt(1.5 * 0.75) = 1.0607, so the two are at
        # sqrt(2) and 1/sqrt(2). Harmonic wickets 10*10/20 = 5 = k: half way.
        self.assertEqual(rated["Turner"]["assistIndex"], round(2 ** 0.25, 3))
        self.assertEqual(rated["Seamer"]["assistIndex"], round(2 ** -0.25, 3))
        self.assertEqual((rated["Turner"]["assist"], rated["Seamer"]["assist"]), ("spin", "pace"))
        self.assertEqual(rated["Turner"]["pace"], {"balls": 600, "runs": 300, "wickets": 10})

    def test_close_to_the_norm_is_even(self):
        rated = self.rate(Rule(k=5, gate=5, cut=1.3))
        self.assertEqual({g["assist"] for g in rated.values()}, {"even"})

    def test_below_the_gate_there_is_no_label_and_no_index(self):
        for g in self.rate(Rule(k=5, gate=5.1, cut=1.1)).values():
            self.assertIsNone(g["assist"])
            self.assertIsNone(g["assistIndex"])

    def test_a_ground_without_spin_wickets_is_unrated(self):
        rated = rate_grounds("test-m", wickets(A=((300, 100), (50, 0)), B=((300, 10), (300, 10))),
                             (ASSIST, None))
        self.assertIsNone(rated["A"]["assist"])
        self.assertEqual(rated["B"]["assistIndex"], 1.0)

    def test_measured_against_the_formats_own_norm(self):
        # Spin costs twice as much as pace everywhere: that is normal here, not pace-friendly.
        rated = rate_grounds("t20i-m", wickets(A=((200, 10), (400, 10)), B=((100, 5), (200, 5))),
                             (Rule(k=5, gate=2, cut=1.1), None))
        self.assertEqual({(g["assistIndex"], g["assist"]) for g in rated.values()}, {(1.0, "even")})


class ScoringTests(unittest.TestCase):
    def test_runs_against_the_typical_ground(self):
        rated = rate_grounds("odi-m", innings(
            ("Quick", 2020, "A", "B", 600, 500), ("Quick", 2020, "B", "A", 600, 500),
            ("Slow", 2020, "A", "B", 400, 500), ("Slow", 2020, "B", "A", 400, 500),
        ), (None, SCORING))
        # 1.2 and 0.8 runs a ball: sqrt(1.5) either side of the typical ground.
        # 4 matches = k: half way.
        self.assertEqual(rated["Quick"]["scoringIndex"], round(1.5 ** 0.25, 3))
        self.assertEqual(rated["Slow"]["scoringIndex"], round(1.5 ** -0.25, 3))
        self.assertEqual((rated["Quick"]["scoring"], rated["Slow"]["scoring"]), ("high", "low"))
        self.assertIsNone(rated["Quick"]["assist"])

    def test_an_old_ground_is_compared_with_its_own_years(self):
        # 4.5 an over in 2005 and 5.5 in 2023 were both par for their year. Against
        # one all-time norm of 5, the old grounds would read 0.9 and the new 1.1.
        rated = rate_grounds("odi-m", innings(
            *((f"Old {i}", 2005, "A", "B", 225, 300) for i in (1, 2)),
            *((f"New {i}", 2023, "A", "B", 275, 300) for i in (1, 2)),
        ), (None, SCORING))
        self.assertEqual({(g["scoringIndex"], g["scoring"]) for g in rated.values()},
                         {(1.0, "par")})

    def test_a_ground_is_not_judged_by_the_teams_it_hosts(self):
        # The strong side makes 180 and the weak side 90 against the same
        # visitors, at their own grounds and at one they share.
        rows = [row for _ in range(20) for row in (
            ("Strong home", 2020, "Strong", "Visitors", 180, 120),
            ("Weak home", 2020, "Weak", "Visitors", 90, 120),
            ("Shared", 2020, "Strong", "Visitors", 180, 120),
            ("Shared", 2020, "Weak", "Visitors", 90, 120))]
        rule = Rule(k=4, gate=4, cut=1.1)
        rated = rate_grounds("t20i-m", innings(*rows, matches=20), (None, rule))
        for key in ("Strong home", "Weak home", "Shared"):
            # Not exactly 1: PRIOR_INNINGS holds each side's own rate back a little.
            self.assertAlmostEqual(rated[key]["scoringIndex"], 1.0, delta=0.06)
            self.assertEqual(rated[key]["scoring"], "par")
        # By years alone the first two would be far apart (1.31 and 0.74).
        blind = rate_grounds("t20i-m", innings(
            *((key, year, "", "", runs, balls) for key, year, _b, _w, runs, balls in rows),
            matches=20), (None, rule))
        self.assertGreater(blind["Strong home"]["scoringIndex"], 1.2)
        self.assertLess(blind["Weak home"]["scoringIndex"], 0.8)

    def test_gate_is_in_matches(self):
        book = innings(("Rated", 2020, "A", "B", 200, 300), ("Few", 2020, "A", "B", 300, 300))
        book.ground("Few")["matches"] = 3
        rated = rate_grounds("odi-m", book, (None, SCORING))
        self.assertIsNotNone(rated["Rated"]["scoring"])
        self.assertIsNone(rated["Few"]["scoring"])
        self.assertIsNone(rated["Few"]["scoringIndex"])

    def test_no_play_at_all(self):
        self.assertEqual(scoring_ratios(Grounds()), {})
        self.assertEqual(scoring_ratios(innings(("Rain", 2020, "A", "B", 0, 0))), {})


class RuleTests(unittest.TestCase):
    def test_shrink_log(self):
        self.assertEqual(shrink_log(4.0, 10, 10), 2.0)
        self.assertEqual(shrink_log(0.25, 10, 10), 0.5)       # the mirror image
        self.assertEqual(shrink_log(4.0, 0, 10), 1.0)

    def test_harmonic_size_follows_the_scarcer_side(self):
        self.assertEqual(harmonic(20, 20), 10)
        self.assertLess(harmonic(1000, 5), 5)
        self.assertEqual(harmonic(1000, 0), 0)

    def test_a_label_agrees_with_the_index_shown(self):
        self.assertEqual([side(i, 1.07, "spin", "even", "pace")
                          for i in (1.07, 1.069, 1.0, 0.935, 0.934)],
                         ["spin", "even", "even", "even", "pace"])

    def test_every_format_key_has_a_rule_or_an_explicit_none(self):
        self.assertEqual(set(RULES), {format_key(f, g) for f in FORMATS for g in GENDERS})

    def test_a_format_key_without_rules_keeps_its_counts_but_no_labels(self):
        book = wickets(A=((3000, 100), (2000, 100)), B=((3000, 100), (4000, 100)))
        rated = rate_grounds("odi-w", book)
        self.assertEqual(RULES["odi-w"], (None, None))
        self.assertEqual(rated["A"], {
            "pace": {"balls": 600, "runs": 3000, "wickets": 100},
            "spin": {"balls": 600, "runs": 2000, "wickets": 100},
            "assist": None, "scoring": None, "assistIndex": None, "scoringIndex": None})

    def test_bat_order(self):
        self.assertEqual([bat_order(p) for p in range(1, 12)],
                         ["top"] * 3 + ["middle"] * 4 + ["tail"] * 4)


class SplitTests(unittest.TestCase):
    """The new splits on simple_t20: Starc (left-arm fast) 6 balls, 12 runs and
    a wicket; Zampa (leg break) 6 balls, 8 runs; both in the powerplay."""

    def setUp(self):
        raws = [relabel(simple_t20(), date=f"2023-01-0{i + 1}") for i in range(3)]
        raws[2]["info"].update(venue="Melbourne Cricket Ground", city="Melbourne")
        corpus = Corpus()
        for i, raw in enumerate(raws):
            corpus.add("t20i", str(i), raw)
        self.builder = Builder(corpus, styles=STYLES, hands=HANDS)
        for i, raw in enumerate(raws):
            self.builder.add("t20i", str(i), raw)
        self.agg = self.builder.aggregators["t20i-m"]
        self.agg.finalise()

    def test_ground_sums(self):
        book = self.builder.venues.grounds["t20i-m"]
        self.assertEqual(book.grounds["Wankhede Stadium"], {
            "matches": 2, "pace": {"balls": 12, "runs": 24, "wickets": 2},
            "spin": {"balls": 12, "runs": 16, "wickets": 0}})
        self.assertEqual(dict(book.innings), {      # innings, runs (wides included), legal balls
            (2023, "India", "Australia", "Wankhede Stadium"): [2, 40, 24],
            (2023, "India", "Australia", "Melbourne Cricket Ground"): [1, 20, 12]})

    def test_an_unmatched_bowler_counts_for_neither_side(self):
        builder = Builder(self.builder.corpus, styles={"p-starc": "lf"})
        builder.add("t20i", "0", relabel(simple_t20(), date="2023-01-01"))
        book = builder.venues.grounds["t20i-m"]
        g = book.grounds["Wankhede Stadium"]
        self.assertEqual((g["pace"]["balls"], g["spin"]["balls"]), (6, 0))
        self.assertEqual([balls for _n, _r, balls in book.innings.values()], [12])

    def test_ground_splits_leave_out_unrated_grounds(self):
        self.agg.add_ground_splits({
            "Wankhede Stadium": {"assist": "spin", "scoring": None},
            "Melbourne Cricket Ground": {"assist": None, "scoring": "low"}})
        kohli, starc = self.agg.players["p-kohli"], self.agg.players["p-starc"]
        self.assertEqual(set(kohli.bat_by_ground_assist), {"spin"})
        s = kohli.bat_by_ground_assist["spin"]
        self.assertEqual((s.balls, s.runs, s.outs, s.fours, s.sixes, s.dots),
                         (14, 22, 2, 2, 2, 8))
        self.assertEqual(kohli.bat_by_ground_scoring["low"].balls, 7)
        s = starc.bowl_by_ground_assist["spin"]
        self.assertEqual((s.balls, s.runs, s.wickets, s.wides), (12, 24, 2, 2))
        self.assertEqual(starc.bowl_by_ground_scoring["low"].runs, 12)

    def test_bowling_by_venue_order_hand_and_phase(self):
        starc = self.agg.players["p-starc"]
        self.assertEqual({k: s.balls for k, s in starc.bowl_by_venue.items()},
                         {"Wankhede Stadium": 12, "Melbourne Cricket Ground": 6})
        # Rohit opens and Kohli is number two: everything is to the top order.
        self.assertEqual({k: s.wickets for k, s in starc.bowl_by_bat_order.items()}, {"top": 3})
        self.assertEqual({k: s.balls for k, s in starc.bowl_by_hand_phase.items()},
                         {"right|powerplay": 18})


if __name__ == "__main__":
    unittest.main()
