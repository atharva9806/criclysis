"""Ground ratings (pipeline/grounds.py, ARCHITECTURE.md §1.10), by hand."""
from __future__ import annotations

import math
import unittest

from pipeline.build import Builder
from pipeline.corpus import Corpus
from pipeline.grounds import (RATINGS, Norms, Rating, harmonic, new_ground, rate_grounds,
                              shrink_log)
from pipeline.metrics.player import bat_order
from tests.fixtures import HANDS, STYLES, relabel, simple_t20

#: Round numbers, so the tests don't depend on the constants the data chose.
SPEC = Rating(assist_k=5, assist_gate=5, assist_cut=1.1,
              scoring_k=4, scoring_gate=4, scoring_cut=1.05, year_span=0)


def ground(*, matches=4, pace=(0, 0, 0), spin=(0, 0, 0), years=None) -> dict:
    """``pace`` and ``spin`` are (balls, runs, wickets); ``years`` maps a year
    to (runs, balls, wickets)."""
    g = new_ground()
    g["matches"] = matches
    for fam, (balls, runs, wickets) in (("pace", pace), ("spin", spin)):
        g[fam].update(balls=balls, runs=runs, wickets=wickets)
    for year, sums in (years or {}).items():
        g["years"][year] = list(sums)
    return g


class AssistTests(unittest.TestCase):
    def rate(self, spec=SPEC):
        # Pace 600 runs / 20 wickets and spin 600 / 20 overall: the norm is 1.
        return rate_grounds("test", {
            "Turner": ground(pace=(600, 300, 10), spin=(600, 200, 10)),   # 30 v 20: 1.5
            "Seamer": ground(pace=(600, 300, 10), spin=(600, 400, 10)),   # 30 v 40: 0.75
        }, spec)

    def test_index_is_shrunk_on_the_log_scale(self):
        rated = self.rate()
        # Harmonic wickets 10*10/20 = 5 = k, so each ratio goes half way: its root.
        self.assertEqual(rated["Turner"]["assistIndex"], round(math.sqrt(1.5), 3))
        self.assertEqual(rated["Seamer"]["assistIndex"], round(math.sqrt(0.75), 3))
        self.assertEqual((rated["Turner"]["assist"], rated["Seamer"]["assist"]), ("spin", "pace"))
        self.assertEqual(rated["Turner"]["pace"], {"balls": 600, "runs": 300, "wickets": 10})

    def test_close_to_the_norm_is_even(self):
        spec = Rating(**{**SPEC.__dict__, "assist_cut": 1.3})
        self.assertEqual({g["assist"] for g in self.rate(spec).values()}, {"even"})

    def test_below_the_gate_there_is_no_label_and_no_index(self):
        spec = Rating(**{**SPEC.__dict__, "assist_gate": 5.1})
        for g in self.rate(spec).values():
            self.assertIsNone(g["assist"])
            self.assertIsNone(g["assistIndex"])

    def test_a_ground_without_spin_wickets_is_unrated(self):
        rated = rate_grounds("test", {"A": ground(pace=(600, 300, 100)),
                                      "B": ground(pace=(60, 30, 1), spin=(60, 30, 1))}, SPEC)
        self.assertIsNone(rated["A"]["assist"])

    def test_measured_against_the_formats_own_norm(self):
        # Spin costs twice as much as pace everywhere: that is normal here, not pace-friendly.
        rated = rate_grounds("t20i", {k: ground(pace=(600, 200, 10), spin=(600, 400, 10))
                                      for k in "AB"}, SPEC)
        self.assertEqual({g["assistIndex"] for g in rated.values()}, {1.0})
        self.assertEqual({g["assist"] for g in rated.values()}, {"even"})


class ScoringTests(unittest.TestCase):
    def test_an_old_ground_is_compared_with_its_own_years(self):
        # 4.5 an over in 2005 and 5.5 in 2023 were both par for their year.
        # Against one all-time norm of 5, they would read 0.9 and 1.1.
        rated = rate_grounds("odi", {
            "Old": ground(years={"2005": (450, 600, 10)}),
            "New": ground(years={"2023": (550, 600, 10)}),
        }, SPEC)
        self.assertEqual([rated[k]["scoringIndex"] for k in ("Old", "New")], [1.0, 1.0])
        self.assertEqual([rated[k]["scoring"] for k in ("Old", "New")], ["par", "par"])

    def test_limited_overs_uses_the_rate_and_tests_the_average(self):
        grounds = {
            # The same 1000 balls: quick runs for more wickets, slow for fewer.
            "Quick": ground(years={"2020": (1200, 1000, 40)}),
            "Slow": ground(years={"2020": (800, 1000, 10)}),
        }
        odi, test = rate_grounds("odi", grounds, SPEC), rate_grounds("test", grounds, SPEC)
        # Limited overs: 1200 and 800 against 1000 expected; 4 matches = k: half way.
        self.assertEqual(odi["Quick"]["scoringIndex"], round(math.sqrt(1.2), 3))
        self.assertEqual(odi["Slow"]["scoringIndex"], round(math.sqrt(0.8), 3))
        self.assertEqual((odi["Quick"]["scoring"], odi["Slow"]["scoring"]), ("high", "low"))
        # Tests: 40 a wicket is normal (2000 / 50), so 30 is low and 80 is high.
        self.assertEqual(test["Quick"]["scoringIndex"], round(math.sqrt(0.75), 3))
        self.assertEqual(test["Slow"]["scoringIndex"], round(math.sqrt(2), 3))
        self.assertEqual((test["Quick"]["scoring"], test["Slow"]["scoring"]), ("low", "high"))

    def test_gate_is_in_matches(self):
        years = {"2020": (1200, 1000, 40)}
        rated = rate_grounds("odi", {"Rated": ground(matches=4, years=years),
                                     "Few": ground(matches=3, years=years)}, SPEC)
        self.assertIsNotNone(rated["Rated"]["scoring"])
        self.assertIsNone(rated["Few"]["scoring"])
        self.assertIsNone(rated["Few"]["scoringIndex"])

    def test_the_norm_covers_the_years_either_side(self):
        grounds = [ground(years={"2004": (400, 600, 1), "2005": (500, 600, 1),
                                 "2006": (600, 600, 1), "2007": (6000, 600, 1)})]
        self.assertAlmostEqual(Norms("odi", grounds, 1).rate("2005"), 1500 / 1800)
        self.assertAlmostEqual(Norms("odi", grounds, 0).rate("2005"), 500 / 600)
        self.assertIsNone(Norms("odi", grounds, 0).rate("1999"))


class MathsTests(unittest.TestCase):
    def test_shrink_log(self):
        self.assertEqual(shrink_log(4.0, 10, 10), 2.0)
        self.assertEqual(shrink_log(0.25, 10, 10), 0.5)       # the mirror image
        self.assertEqual(shrink_log(4.0, 0, 10), 1.0)

    def test_harmonic_size_follows_the_scarcer_side(self):
        self.assertEqual(harmonic(20, 20), 10)
        self.assertLess(harmonic(1000, 5), 5)
        self.assertEqual(harmonic(1000, 0), 0)

    def test_every_format_has_constants(self):
        self.assertEqual(set(RATINGS), {"test", "odi", "t20i"})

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
        g = self.builder.venues.grounds["t20i-m"]["Wankhede Stadium"]
        self.assertEqual(g["matches"], 2)
        self.assertEqual(g["pace"], {"balls": 12, "runs": 24, "wickets": 2})
        self.assertEqual(g["spin"], {"balls": 12, "runs": 16, "wickets": 0})
        self.assertEqual(dict(g["years"]), {"2023": [40, 24, 2]})      # wide included

    def test_an_unmatched_bowler_counts_for_neither_side(self):
        builder = Builder(self.builder.corpus, styles={"p-starc": "lf"})
        builder.add("t20i", "0", relabel(simple_t20(), date="2023-01-01"))
        g = builder.venues.grounds["t20i-m"]["Wankhede Stadium"]
        self.assertEqual((g["pace"]["balls"], g["spin"]["balls"]), (6, 0))
        self.assertEqual(g["years"]["2023"][1], 12)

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
