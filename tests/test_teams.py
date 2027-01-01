"""Team analysis (ARCHITECTURE.md §1.7 and the definitions in §1.10)."""
from __future__ import annotations

import unittest

from pipeline.build import Builder
from pipeline.corpus import Corpus
from pipeline.matches import build_match_row
from pipeline.teams import TeamBook, finish_record, months_before, new_record
from pipeline.venues import VenueBook, venue_type
from tests.fixtures import STYLES, relabel, simple_t20


def match(outcome: dict, *, date: str, venue="Wankhede Stadium", city="Mumbai",
          toss=("Australia", "field")) -> dict:
    raw = relabel(simple_t20(), date=date)
    raw["info"].update(outcome=outcome, venue=venue, city=city,
                       toss={"winner": toss[0], "decision": toss[1]})
    return raw


def build(matches) -> dict:
    corpus = Corpus()
    for i, raw in enumerate(matches):
        corpus.add("t20i", str(i), raw)
    builder = Builder(corpus, styles=STYLES)
    for i, raw in enumerate(matches):
        builder.add("t20i", str(i), raw)
    for agg in builder.aggregators.values():
        agg.finalise()
    _index, files = builder.teams.files(builder.aggregators, {}, builder.venues)
    return files


class RecordTests(unittest.TestCase):
    def test_win_pct_counts_ties_and_draws_but_not_no_results(self):
        record = {**new_record(), "matches": 6, "won": 2, "lost": 1, "tied": 1, "drawn": 0,
                  "noResult": 2}
        self.assertEqual(finish_record(record)["winPct"], 50.0)
        self.assertIsNone(finish_record({**new_record(), "matches": 1, "noResult": 1})["winPct"])


class VenueTypeTests(unittest.TestCase):
    def test_home_away_neutral(self):
        self.assertEqual(venue_type("India", "Australia", "India"), "home")
        self.assertEqual(venue_type("Australia", "India", "India"), "away")
        self.assertEqual(venue_type("India", "Australia", "United Arab Emirates"), "neutral")

    def test_a_home_can_span_countries(self):
        self.assertEqual(venue_type("England", "India", "Wales"), "home")
        self.assertEqual(venue_type("India", "England", "Wales"), "away")

    def test_never_guessed(self):
        self.assertEqual(venue_type("India", "Australia", ""), "unknown")
        # A side without a home: one picked from several countries.
        self.assertEqual(venue_type("Asia XI", "Africa XI", "India"), "unknown")
        # Outside India and the opponent's home unknown: away or neutral?
        self.assertEqual(venue_type("India", "Asia XI", "England"), "unknown")


class TeamFileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = build([
            match({"winner": "Australia", "by": {"wickets": 8}}, date="2023-01-01"),
            match({"winner": "India", "by": {"runs": 5}}, date="2023-02-01",
                  toss=("India", "bat")),
            match({"result": "tie", "eliminator": "India"}, date="2024-03-01",
                  venue="Melbourne Cricket Ground", city="Melbourne"),
            match({"result": "no result"}, date="2024-04-01",
                  venue="Dubai International Cricket Stadium", city="Dubai"),
        ])
        cls.india = cls.files["india-m"]["formats"]["t20i"]
        cls.australia = cls.files["australia-m"]["formats"]["t20i"]

    def test_record(self):
        self.assertEqual(self.india["record"], {"matches": 4, "won": 1, "lost": 1, "tied": 1,
                                                "drawn": 0, "noResult": 1, "winPct": 33.33})
        self.assertEqual(self.australia["record"]["won"], 1)
        self.assertEqual([y["year"] for y in self.india["byYear"]], ["2023", "2024"])
        self.assertEqual(self.files["india-m"]["label"], "India")

    def test_head_to_head(self):
        h2h = self.india["headToHead"]
        self.assertEqual(len(h2h), 1)
        self.assertEqual((h2h[0]["opponentId"], h2h[0]["matches"], h2h[0]["lastMatchId"],
                          h2h[0]["lastDate"]), ("australia-m", 4, "3", "2024-04-01"))

    def test_venue_type(self):
        vt = self.india["venueType"]
        self.assertEqual((vt["home"]["matches"], vt["away"]["matches"],
                          vt["neutral"]["matches"]), (2, 1, 1))
        self.assertEqual(self.australia["venueType"]["home"]["matches"], 1)

    def test_batting_first_and_chasing(self):
        # India bat first in every fixture match.
        self.assertEqual(self.india["batFirstChase"]["battingFirst"]["matches"], 4)
        self.assertEqual(self.australia["batFirstChase"]["chasing"]["matches"], 4)

    def test_toss(self):
        toss = self.india["toss"]
        self.assertEqual((toss["won"], toss["lost"]), (1, 3))
        self.assertEqual(toss["winPctWonToss"], 100.0)
        self.assertEqual(toss["decisions"]["bat"]["matches"], 1)
        self.assertEqual(self.australia["toss"]["decisions"]["field"]["matches"], 3)

    def test_venues(self):
        venues = {v["venueKey"]: v for v in self.india["venues"]}
        wankhede = venues["Wankhede Stadium"]
        self.assertEqual((wankhede["record"]["matches"], wankhede["city"], wankhede["country"]),
                         (2, "Mumbai", "India"))
        # Two overs out of twenty: no first innings ran its course.
        self.assertEqual(wankhede["firstInnings"], {"n": 0, "avg": None})
        self.assertEqual(wankhede["teamFirstInnings"], {"n": 0, "avg": None})

    def test_phase_totals_include_extras(self):
        (bat,) = self.india["phases"]["batting"]
        # Per match: 20 runs incl. a wide, 12 legal balls, 1 wicket, 5 dots, 2 fours, 1 six.
        self.assertEqual(bat, {"phase": "powerplay", "label": "Powerplay (1-6)", "innings": 4,
                               "balls": 48, "runs": 80, "wickets": 4, "dots": 20,
                               "fours": 8, "sixes": 4})
        (bowl,) = self.australia["phases"]["bowling"]
        self.assertEqual({k: bowl[k] for k in ("balls", "runs", "wickets")},
                         {"balls": 48, "runs": 80, "wickets": 4})
        self.assertEqual(self.india["phases"]["bowling"], [])

    def test_top_players_are_this_teams_only(self):
        batters = self.india["topBatters"]
        self.assertEqual([b["name"] for b in batters], ["V Kohli", "RG Sharma"])
        self.assertEqual((batters[0]["runs"], batters[0]["innings"], batters[0]["outs"],
                          batters[0]["highest"], batters[0]["slug"]), (44, 4, 4, 11, None))
        self.assertEqual(self.india["topBowlers"], [])
        bowlers = self.australia["topBowlers"]
        self.assertEqual(bowlers[0]["name"], "MA Starc")
        self.assertEqual((bowlers[0]["wickets"], bowlers[0]["runsConceded"], bowlers[0]["balls"]),
                         (4, 48, 24))
        self.assertEqual(self.australia["topBatters"], [])

    def test_recent_matches_newest_first(self):
        self.assertEqual(self.india["recentMatchIds"], ["3", "2", "1", "0"])

    def test_womens_team_is_separate(self):
        women = relabel(match({"winner": "India", "by": {"runs": 1}}, date="2024-05-01"),
                        gender="female",
                        players={n: (n + " (W)", f"{i:08x}") for i, n in enumerate(
                            ["RG Sharma", "V Kohli", "MA Starc", "A Zampa"])})
        files = build([match({"winner": "India", "by": {"runs": 1}}, date="2024-05-01"), women])
        self.assertEqual(set(files), {"india-m", "australia-m", "india-w", "australia-w"})
        self.assertEqual(files["india-w"]["label"], "India Women")
        self.assertEqual(files["india-w"]["formats"]["t20i"]["formatKey"], "t20i-w")
        self.assertEqual(files["india-w"]["formats"]["t20i"]["record"]["matches"], 1)

    def test_batting_against_and_bowling_with_each_type(self):
        # Per match, Starc (lf): 4 0 1 6 wide 0 out; Zampa (lb): 2 1 0 4 0 1.
        row = {"innings": 4, "balls": 24, "fours": 4}
        self.assertEqual(self.india["battingVsType"], [
            {**row, "type": "lf", "runs": 44, "wickets": 4, "dots": 12, "sixes": 4},
            {**row, "type": "lb", "runs": 32, "wickets": 0, "dots": 8, "sixes": 0}])
        # The bowler is also charged with the wide.
        self.assertEqual(self.australia["bowlingByType"], [
            {**row, "type": "lf", "runs": 48, "wickets": 4, "dots": 12, "sixes": 4},
            {**row, "type": "lb", "runs": 32, "wickets": 0, "dots": 8, "sixes": 0}])
        self.assertEqual(self.australia["battingVsType"], [])
        self.assertEqual(self.india["bowlingByType"], [])


class RecentWindowTests(unittest.TestCase):
    """`recent`: 24 months back from the newest start date in the build."""

    def test_months_before(self):
        self.assertEqual(months_before("2026-12-10", 24), "2024-12-10")
        self.assertEqual(months_before("2026-03-31", 1), "2026-02-28")
        self.assertEqual(months_before("2028-02-29", 24), "2026-02-28")
        self.assertEqual(months_before("2026-01-15", 1), "2025-12-15")

    @classmethod
    def setUpClass(cls):
        win = {"winner": "India", "by": {"runs": 5}}
        loss = {"winner": "Australia", "by": {"wickets": 8}}
        spanning = match(win, date="2022-02-28")
        spanning["info"]["dates"] = ["2022-02-28", "2022-03-01"]
        ghana = relabel(match(win, date="2020-01-01"), teams={"Australia": "Ghana"})
        kenya = relabel(match(win, date="2024-03-01"),
                        teams={"India": "Kenya", "Australia": "Uganda"})
        cls.files = build([
            match(loss, date="2021-05-01"),     # before the window
            spanning,                           # starts the day before it opens
            match(loss, date="2022-03-01"),     # its first day
            match(win, date="2023-06-01", toss=("India", "bat")),
            ghana,
            kenya,                              # the newest match: other teams'
        ])
        cls.india = cls.files["india-m"]["formats"]["t20i"]

    def test_a_match_belongs_by_its_start_date(self):
        recent = self.india["recent"]
        self.assertEqual((recent["months"], recent["from"], recent["to"]),
                         (24, "2022-03-01", "2024-03-01"))
        self.assertEqual((recent["record"]["matches"], recent["record"]["won"],
                          recent["record"]["winPct"]), (2, 1, 50.0))
        self.assertEqual(self.india["record"]["matches"], 5)

    def test_every_section_is_from_the_window(self):
        recent = self.india["recent"]
        (h2h,) = recent["headToHead"]
        self.assertEqual((h2h["opponentId"], h2h["matches"], h2h["lastDate"]),
                         ("australia-m", 2, "2023-06-01"))
        self.assertEqual(recent["venueType"]["home"]["matches"], 2)
        self.assertEqual(recent["batFirstChase"]["battingFirst"]["matches"], 2)
        self.assertEqual((recent["toss"]["won"], recent["toss"]["lost"]), (1, 1))
        self.assertEqual(recent["phases"]["batting"][0]["runs"], 40)
        self.assertEqual([(r["type"], r["balls"]) for r in recent["battingVsType"]],
                         [("lf", 12), ("lb", 12)])
        self.assertEqual([(b["name"], b["innings"], b["runs"]) for b in recent["topBatters"]],
                         [("V Kohli", 2, 22), ("RG Sharma", 2, 16)])
        self.assertEqual(self.india["topBatters"][0]["innings"], 5)

    def test_no_matches_in_the_window(self):
        self.assertIsNone(self.files["ghana-m"]["formats"]["t20i"]["recent"])


class GroundRecordTests(unittest.TestCase):
    """Records by how the ground plays, and completed first innings."""

    def test_records_and_first_innings(self):
        results = [("Turner", "India", 180, 120, 5), ("Turner", "Australia", 150, 118, 10),
                   ("Turner", "India", 90, 60, 3), ("Plain", "Australia", 200, 120, 2)]
        teams, venues = TeamBook(), VenueBook(Corpus().venues)
        for i, (ground, winner, runs, balls, wickets) in enumerate(results):
            raw = match({"winner": winner, "by": {"runs": 5}}, date=f"2024-01-0{i + 1}")
            row = build_match_row(raw, str(i), "t20i", venue_key=ground, country="India")
            row["innings"][0].update(runs=runs, balls=balls, wickets=wickets)
            venues.add(row, teams.add(row).bowling_totals())
        venues._ratings = {"t20i-m": {"Turner": {"assist": "spin", "scoring": "low"},
                                      "Plain": {"assist": None, "scoring": None}}}
        _index, files = teams.files(venue_book=venues)
        india = files["india-m"]["formats"]["t20i"]
        spin = india["groundAssist"]["spin"]
        self.assertEqual((spin["matches"], spin["won"], spin["lost"], spin["winPct"]),
                         (3, 2, 1, 66.67))
        self.assertEqual(india["groundScoring"]["low"], spin)
        # The unrated ground is in no row.
        self.assertEqual(sum(r["matches"] for r in india["groundAssist"].values()), 3)
        self.assertEqual(sum(r["matches"] for r in india["groundScoring"].values()), 3)
        # Bowled out or all 120 balls; the 60-ball innings was cut short.
        first = {"n": 3, "avg": 176.7}
        self.assertEqual(india["firstInnings"], {"scored": first, "conceded": {"n": 0, "avg": None}})
        self.assertEqual(files["australia-m"]["formats"]["t20i"]["firstInnings"],
                         {"scored": {"n": 0, "avg": None}, "conceded": first})
        self.assertEqual(india["recent"]["firstInnings"], india["firstInnings"])


if __name__ == "__main__":
    unittest.main()
