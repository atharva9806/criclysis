"""Biodata from infoboxes shaped like the real ones (pipeline/bio.py)."""
from __future__ import annotations

import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

from pipeline import bio, records
from pipeline.bio import Career, Played, agreed_status
from pipeline.build import build_dataset
from tests.contract import validate_dir
from tests.fixtures import simulated_matches, write_archive

PLAYER = """{{Infobox cricketer
| name = A Batter
| full_name = Anand Kumar Batter
| nickname = {{hlist|Little Master|Run Machine{{Efn|Said by [[A Friend]]|name=x}}}}
| birth_date = {{Birth date and age|1973|4|24|df=yes}}
| birth_place = [[Bombay]], India
| height = 5 ft 9 in{{Sfn|Someone|2015|p=3}}
| batting = Right-handed
| bowling = {{ubl|Right-arm [[leg break]]|Right-arm [[off break]]}}
| role = [[Batting order (cricket)|Top-order]] batter
| international_span = 1989–2013
| test_debut_date = 15 November
| test_debut_year = 1989
| test_debut_against = Pakistan
| test_cap = 187
| last_test_date = 14 November
| last_test_year = 2013
| last_test_against = West Indies
| odi_debut_date = 18 December
| odi_debut_year = 1989
| odi_debut_against = Pakistan
| club1 = [[Mumbai cricket team|Mumbai]]
| year1 = {{nowrap|1988–2013}}
| club2 = [[Yorkshire County Cricket Club|Yorkshire]]
| year2 = 1992,<br>1994
| column1 = [[Test cricket|Test]]
| matches1 = 10
}}"""

TEAM = """{{Infobox cricket team
| name = Someland
| nickname = {{plainlist|
* The Ones
* Cardiac Kids}}
| association = [[Cricket Someland]]
| test_captain = [[A Batter]]
| od_captain = B Bowler
| coach = [[C Coach (cricketer)|C Coach]] (interim)
| test_status_year = {{start date and age|1932|df=y|p=y}}
| icc_status = Full Member
| icc_member_year = 1926
| wc_apps = 13
| wc_best = {{gold1}} Champions<br>([[1983 Cricket World Cup|1983]], [[2011 Cricket World Cup|2011]])
| wt20_apps = 10
| wt20_best = {{silver2}} Runners-up ([[2014 ICC World Twenty20|2014]])
| wtc_apps = 3
| wtc_best = 8th place ([[2019–2021 World Test Championship|2021]])
}}"""


def match(event, stage, year, winner, eliminator=None, gender="male"):
    return {"event": {"name": event, "stage": stage}, "endDate": f"{year}-04-02", "gender": gender,
            "teams": [{"id": "someland-m", "name": "Someland"}, {"id": "other-m", "name": "Other"}],
            "result": {"winnerId": winner, "eliminator": eliminator}}


class PlayerBio(unittest.TestCase):
    def setUp(self):
        self.bio = records.parse_article(PLAYER)["bio"]

    def test_reads_what_is_there(self):
        self.assertEqual(self.bio, {
            "fullName": "Anand Kumar Batter", "born": "1973-04-24", "birthPlace": "Bombay, India",
            "heightCm": 175, "nicknames": ["Little Master", "Run Machine"], "role": "Top-order batter",
            "batting": "Right-handed", "bowling": "Right-arm leg break, Right-arm off break",
            "span": "1989–2013",
            "debuts": {"test": {"date": "1989-11-15", "against": "Pakistan", "cap": 187},
                       "odi": {"date": "1989-12-18", "against": "Pakistan"}},
            "last": {"test": {"date": "2013-11-14", "against": "West Indies"}},
            "clubs": [{"name": "Mumbai", "years": "1988–2013"}, {"name": "Yorkshire", "years": "1992, 1994"}]})

    def test_heights(self):
        for line, want in [("height = 165 cm", 165), ("height_m = 1.76", 176), ("height_cm = 175", 175),
                           ("height = {{height|m=1.83}}", 183), ("height = {{convert|1.8|m|ftin}}", 180),
                           ("height = {{height|ft=6|in=2}}", 188), ("height_ft = 5\n| height_in = 7", 170),
                           ("height = 6 ft", 183), ("height = 5.6 ft", None), ("height_ft = 5.6", None), ("height = tall", None), ("height = 17 cm", None)]:
            box = records.infobox("{{Infobox cricketer\n| " + line + "\n}}")
            self.assertEqual(records.player_bio(box, records.plain, records._date).get("heightCm"), want, line)

    def test_what_our_matches_contradict_is_dropped(self):
        spans = {"test": ("1989-11-15", "2013-11-14"), "odi": ("1989-12-01", "2012-03-18")}
        checked = bio.check_player_bio(self.bio, spans)
        self.assertEqual((list(checked["debuts"]), list(checked["last"])), (["test"], ["test"]))
        self.assertEqual(checked["born"], "1973-04-24")
        later = bio.check_player_bio(self.bio, {"test": ("1989-11-15", "2014-01-01")})
        self.assertNotIn("last", later)
        self.assertNotIn("born", bio.check_player_bio({**self.bio, "born": "1985-01-01"}, spans))
        self.assertNotIn("died", bio.check_player_bio({**self.bio, "died": "2000-01-01"}, spans))


    def read(self, *lines):
        return records.parse_article("{{Infobox cricketer\n| " + "\n| ".join(lines) + "\n}}")["bio"]

    def test_lists_by_any_name_of_the_template(self):
        for text in ("{{bulleted list|\n| Dash\n| Negus\n}}", "{{ubl|Dash|Negus}}", "{{Unbulleted list|Dash|Negus|class=x}}",
                     "{{Hlist|{{nowrap|Dash}}|[[Negus (title)|Negus]]}}", "{{plainlist|\n* Dash\n* Negus\n}}",
                     "{{plainlist}}\n* Dash\n* Negus\n{{endplainlist}}", "{{comma separated entries|Dash|Negus}}", "Dash<br>Negus"):
            self.assertEqual(self.read(f"nickname = {text}").get("nicknames"), ["Dash", "Negus"], text)

    def test_a_piped_link_in_a_template(self):
        self.assertEqual(self.read("club1 = {{nowrap|[[Someland Giants (league)|Someland Giants]]}}", "year1 = 2020")["clubs"],
                         [{"name": "Someland Giants", "years": "2020"}])

    def test_markup_and_empty_words_are_never_shown(self):
        keys = ("fullname", "nickname", "birthplace", "role", "batting", "bowling", "internationalspan", "club1")
        for text in ("None", "none", "N/A", "Unknown", "–", "-", "{{n/a}}", "{{ubl|None}}", "{{bulleted list|Dash", "| Dash", "Dash}}",
                     "[[Dash", "Dash]]", "{{odd|Dash}}"):
            self.assertEqual(records.player_bio(dict.fromkeys(keys, text), records.plain, records._date), {}, text)
            self.assertNotIn("tournaments", records.team_bio({"wcapps": "3", "wcbest": text}, "male", records.plain, records._date), text)

    def test_the_span_covers_every_country(self):
        first = ("country = Someland", "international_span = 2006–2009")
        for more, want in [((), "2006–2009"), (("country2 = Otherland", "international_span2 = 2009–2022"), "2006–2022"),
                           (("country2 = Otherland", "international_span2 = 2010–present"), "2006–present"),
                           (("country2 = Otherland",), None), (("country2 = Otherland", "international_span2 = since then"), None),
                           (("country2 = ICC World XI",), "2006–2009")]:
            self.assertEqual(self.read(*first, *more).get("span"), want, more)
        self.assertEqual(self.read(*first, "country2 = Otherland")["countries"], ["Someland", "Otherland"])
        self.assertNotIn("countries", self.read(*first))

    def test_years_of_a_span(self):
        for text, want in [("2006–2009", (2006, 2009)), ("2006–2009, 2012–14", (2006, 2014)), ("1999–02", (1999, 2002)),
                           ("2011–Present", (2011, None)), ("2019", (2019, 2019)), ("long ago", None)]:
            self.assertEqual(bio.span_years(text), want, text)

    def test_a_match_in_the_future_is_not_read(self):
        found = self.read("odi_debut_date = 1 May", "odi_debut_year = 2015", "last_odi_date = 1 May", "last_odi_year = 2999")
        self.assertEqual((list(found["debuts"]), "last" in found), (["odi"], False))


def row(start, number, *teams, end=None, fmt="t20i", gender="male", event=None):
    return {"format": fmt, "gender": gender, "startDate": start, "endDate": end or start, "matchTypeNumber": number,
            "teams": [{"id": f"{t.lower()}-{gender[0]}", "name": t} for t in teams], "event": {"name": event, "stage": None}}


class AgainstOurMatches(unittest.TestCase):
    """The biodata of everyone, checked in the build (check_player_bios)."""

    #: The matches we hold: number 14 is missing, and so is everything before 10.
    ROWS = [row("2010-01-01", 10, "Someland", "Otherland"), row("2010-02-01", 11, "Someland", "Farland"),
            row("2010-03-01", 12, "Otherland", "Farland"), row("2010-04-01", 13, "Someland", "Otherland"),
            row("2010-06-01", 15, "Someland", "Farland"), row("2010-07-01", 16, "Someland", "Otherland"),
            row("2010-08-01", 40, "Someland", "Otherland", end="2010-08-05", fmt="test")]

    def career(self, *days, side="Someland", fmt="t20i", matches=None, as_of=None, more=None, **kwargs):
        played = [Played(m["startDate"], m["endDate"], side, next(t["name"] for t in m["teams"] if t["name"] != side))
                  for m in self.ROWS if m["format"] == fmt and m["startDate"] in days]
        record = {"asOf": as_of, "formats": {fmt: {"matches": matches}}}
        return Career("male", {fmt: played, **(more or {})}, record, **kwargs)

    def checked(self, given, career):
        return bio.check_player_bios({"p": given}, {"p": career}, self.ROWS)

    def debut(self, day, against, career, fmt="t20i"):
        return self.checked({"debuts": {fmt: {"date": day, "against": against}}}, career)[0]["p"].get("debuts", {}).get(fmt)

    def last(self, day, against, career, fmt="t20i"):
        return self.checked({"last": {fmt: {"date": day, "against": against}}}, career)[0]["p"].get("last", {}).get(fmt)

    def test_our_opponent_and_first_day_stand(self):
        found = self.debut("2010-02-01", "Otherland", self.career("2010-02-01", "2010-06-01"))
        self.assertEqual(found, {"date": "2010-02-01", "against": "Farland"})
        found = self.last("2010-08-05", "Someland", self.career("2010-08-01", fmt="test"), fmt="test")
        self.assertEqual(found, {"date": "2010-08-01", "against": "Otherland"})

    def test_two_matches_on_one_day(self):
        twice = {"t20i": [Played("2010-02-01", "2010-02-01", "Someland", x) for x in ("Farland", "Otherland")]}
        self.assertEqual(self.debut("2010-02-01", "Otherland", self.career(more=twice))["against"], "Otherland")
        self.assertEqual(self.debut("2010-02-01", "Nowhere", self.career(more=twice))["against"], "")

    def test_an_opponent_is_never_the_own_side(self):
        for name in ("Someland", "Someland women"):
            self.assertEqual(self.debut("2009-05-05", name, self.career("2010-01-01")), {"date": "2009-05-05", "against": ""})

    def test_a_date_from_before_our_matches_stands(self):
        found = self.debut("2009-05-05", "Farland", self.career("2010-01-01", matches=9))
        self.assertEqual(found, {"date": "2009-05-05", "against": "Farland"})

    def test_a_match_of_the_side_without_the_player(self):
        self.assertIsNone(self.debut("2010-01-01", "Otherland", self.career("2010-02-01")))
        self.assertIsNone(self.last("2010-07-01", "Otherland", self.career("2010-02-01")))
        # Another country of theirs may have had it.
        both = self.career("2010-02-01", more={"odi": [Played("2010-05-05", "2010-05-05", "Farland", "Otherland")]})
        self.assertIsNotNone(self.last("2010-07-01", "Otherland", both))

    def test_a_day_on_which_no_match_is_missing(self):
        career = self.career("2010-06-01")
        self.assertIsNone(self.debut("2010-03-15", "Farland", career))         # 12 and 13 are both here
        self.assertIsNotNone(self.debut("2010-05-01", "Farland", career))      # 14 is not

    def test_as_many_matches_as_the_article_counts(self):
        days = "2010-06-01", "2010-07-01"
        self.assertIsNone(self.debut("2010-05-01", "Farland", self.career(*days, matches=2)))
        self.assertIsNotNone(self.debut("2010-05-01", "Farland", self.career(*days, matches=3)))
        # The article counted when we had one: there was another by then. A count below ours is out of date.
        self.assertIsNotNone(self.debut("2010-05-01", "Farland", self.career(*days, matches=2, as_of="2010-06-15")))
        self.assertIsNotNone(self.debut("2010-05-01", "Farland", self.career(*days, matches=1)))

    def test_a_last_match_newer_than_our_data_stands(self):
        self.assertIsNotNone(self.last("2010-07-09", "Farland", self.career("2010-06-01", "2010-07-01", matches=2)))

    def test_a_debut_after_and_a_last_match_before_one_of_ours(self):
        career = self.career("2010-01-01", "2010-02-01", "2010-06-01")
        self.assertIsNone(self.debut("2010-02-01", "Farland", career))
        self.assertIsNone(self.last("2010-02-01", "Farland", career))

    def test_a_span_that_leaves_out_a_year_of_ours(self):
        career = self.career("2010-02-01", more={"odi": [Played("2014-05-05", "2014-05-05", "Someland", "Farland")]})
        for span, kept in [("2009–2014", True), ("2010–present", True), ("2010–2013", False), ("2011–2015", False), ("then", False)]:
            self.assertEqual("span" in self.checked({"span": span}, career)[0]["p"], kept, span)

    def test_a_style_at_odds_with_ours_is_left_to_ours(self):
        given = {"batting": "Right-handed", "bowling": "Right-arm medium, Right-arm off break"}
        for hand, style, kept in [("right", "rm", ["batting", "bowling"]), ("left", "ob", ["bowling"]), ("", "", ["batting", "bowling"]),
                                  ("right", "rf", ["batting", "bowling"]), ("right", "lm", ["batting"]), ("left", "sla", [])]:
            self.assertEqual(list(self.checked(given, self.career("2010-01-01", hand=hand, style=style))[0]["p"]), kept, (hand, style))

    def test_what_was_done_is_counted(self):
        given = {"span": "2001–2002", "countries": ["Someland"], "debuts": {"t20i": {"date": "2010-02-01", "against": "Otherland", "cap": 5}},
                 "last": {"t20i": {"date": "2010-03-15", "against": "Farland"}}}
        found, counts = self.checked(given, self.career("2010-02-01"))
        self.assertEqual(found, {"p": {"debuts": {"t20i": {"date": "2010-02-01", "against": "Farland", "cap": 5}}}})
        self.assertEqual(counts, {"span left out": 1, "last match left out": 1, "opponent put right": 1})


class Caps(unittest.TestCase):
    def test_a_shared_cap_is_nobodys(self):
        self.assertEqual(bio.caps_in_order([("2001-01-01", 1), ("2002-01-01", 2), ("2002-01-01", 2), ("2003-01-01", 3)]), {1, 3})

    def test_the_largest_set_in_order(self):
        caps = [("2001-01-01", 10), ("2002-01-01", 184), ("2003-01-01", 12), ("2004-01-01", 13), ("2005-01-01", 14)]
        self.assertEqual(bio.caps_in_order(caps), {10, 12, 13, 14})
        self.assertEqual(bio.caps_in_order([]), set())

    def test_debuts_on_one_day_in_any_order(self):
        self.assertEqual(bio.caps_in_order([("2001-01-01", 3), ("2001-01-01", 1), ("2001-01-01", 2), ("2002-01-01", 4)]), {1, 2, 3, 4})

    def test_neither_of_two_where_nothing_says_which(self):
        self.assertEqual(bio.caps_in_order([("2001-01-01", 1), ("2002-01-01", 12), ("2003-01-01", 11), ("2004-01-01", 20)]), {1, 20})

    def shown(self, **given):
        """name=(cap, day, its side, more sides ...) -> the caps shown."""
        played = lambda day, side: Played(day, day, side, "Farland")      # noqa: E731
        bios = {name: {"debuts": {"odi": {"date": g[1], "against": "Farland", "cap": g[0]}}} for name, g in given.items()}
        careers = {name: Career("male", {"odi": [played(day, side) for day, side in g[2]], "t20i": [played(day, side) for day, side in g[3]]})
                   for name, g in given.items()}
        found = bio.check_player_bios(bios, careers, [])[0]
        return {name: b["debuts"]["odi"].get("cap") for name, b in found.items()}

    def test_each_country_counts_its_own(self):
        found = self.shown(a=(50, "2001-01-01", [("2001-01-01", "Someland")], []), b=(51, "2002-01-01", [("2002-01-01", "Someland")], []),
                           c=(7, "2003-01-01", [("2003-01-01", "Otherland")], []))
        self.assertEqual(found, {"a": 50, "b": 51, "c": 7})

    def test_a_player_of_two_countries(self):
        one, other = ("2001-01-01", "Someland"), ("2005-01-01", "Otherland")
        self.assertEqual(self.shown(a=(50, "2001-01-01", [one, other], [])), {"a": None})
        self.assertEqual(self.shown(a=(50, "2001-01-01", [one], [other])), {"a": 50})           # ODIs for the first only
        self.assertEqual(self.shown(a=(50, "2000-01-01", [one], [other])), {"a": None})         # a debut we do not hold
        self.assertEqual(self.shown(a=(50, "2001-01-01", [("2001-01-01", "World XI")], [one])), {"a": None})


class InTheBuild(unittest.TestCase):
    def test_a_last_match_without_batting_or_bowling(self):
        matches = simulated_matches("t20i", 60)
        info = matches[-1][1]["info"]
        name = "R Hollis"        # in the side for the last match, and never at the crease or bowling in it
        side = next(team for team, squad in info["players"].items() if name in squad)
        pid, day = info["registry"]["people"][name], info["dates"][0]
        source = {"title": "R Hollis", "url": "https://en.wikipedia.org/wiki/R_Hollis", "revision": 1, "checked": "2026-12-26"}
        given = {"source": source, "last": {"t20i": {"date": day, "against": side}}, "countries": [side, "Elsewhere"]}
        with tempfile.TemporaryDirectory() as tmp:
            write_archive(Path(tmp) / "t20.zip", matches)
            with mock.patch("pipeline.build.records_for_build", lambda *_a, **_k: records.Found({}, {}, {pid: given}, {}, {})):
                build_dataset(Path(tmp) / "out", formats=("t20i",), archives={"t20i": Path(tmp) / "t20.zip"}, register={}, records=True)
            path, = (Path(tmp) / "out" / "players").glob(f"*{pid[:8]}.json")
            player = json.loads(path.read_text())
            self.assertEqual(validate_dir(Path(tmp) / "out", replays=False, winprob=False)[:5], [])
        innings = {i["d"] for part in ("batting", "bowling") for i in player["formats"]["t20i"].get(part, {}).get("innings", [])}
        self.assertNotIn(day, innings)
        against = next(team for team in info["teams"] if team != side)
        self.assertEqual(player["bio"], {"source": source, "last": {"t20i": {"date": day, "against": against}}})


class TeamBio(unittest.TestCase):
    def setUp(self):
        self.bio = records.parse_team_article("Someland national cricket team", TEAM, "Someland", "male")

    def test_reads_what_is_there(self):
        self.assertEqual(self.bio, {
            "nicknames": ["The Ones", "Cardiac Kids"], "association": "Cricket Someland",
            "captains": {"test": "A Batter", "odi": "B Bowler"}, "coach": "C Coach (interim)",
            "iccStatus": "Full member", "iccSince": 1926, "testSince": 1932,
            "tournaments": {
                "World Cup": {"entries": 13, "best": "Champions", "result": "won", "years": [1983, 2011]},
                "T20 World Cup": {"entries": 10, "best": "Runners-up", "result": "final", "years": [2014]},
                "World Test Championship": {"entries": 3, "best": "8th place"}}})

    def read(self, **fields):
        text = "{{Infobox cricket team\n" + "\n".join(f"| {k} = {v}" for k, v in fields.items()) + "\n}}"
        return records.parse_team_article("Someland national cricket team", text, "Someland", "male")

    def test_a_promoted_side_has_its_present_status(self):
        side = self.read(icc_status="Associate Member", icc_member_year="1965", icc_status2="[[Members|Full Member]]",
                         icc_member_year2="1981", icc_status3="", icc_member_year3="")
        self.assertEqual((side["iccStatus"], side["iccSince"]), ("Full member", 1981))
        side = self.read(icc_status="Affiliate", icc_member_year="2000", icc_status2="Associate Member with ODI status",
                         icc_member_year2="2014")
        self.assertEqual((side["iccStatus"], side["iccSince"]), ("Associate member with ODI status", 2014))

    def test_an_outdated_status_is_left_out(self):
        def shown(**given):
            sides = {tid.replace("_", "-"): {"coach": "C", "iccStatus": f"{kind} member", "iccSince": 1990} for tid, kind in given.items()}
            return {tid: bio.get("iccStatus") for tid, bio in agreed_status(sides).items()}
        self.assertEqual(shown(a_m="Full", a_w="Full"), {"a-m": "Full member", "a-w": "Full member"})
        self.assertEqual(shown(a_m="Full", a_w="Associate"), {"a-m": "Full member", "a-w": None})
        self.assertEqual(shown(a_m="Affiliate", a_w="Associate"), {"a-m": None, "a-w": "Associate member"})
        self.assertEqual(shown(a_w="Associate", b_m="Full"), {"a-w": "Associate member", "b-m": "Full member"})
        self.assertNotIn("iccSince", agreed_status({"a-m": {"iccStatus": "Affiliate member", "iccSince": 2001}})["a-m"])

    def test_captains_named_in_one_field(self):
        def captains(text):
            return (self.read(captain=text, coach="C Coach") or {}).get("captains")
        self.assertEqual(captains("[[A Batter]]<ref>x</ref>"), {"all": "A Batter"})
        self.assertEqual(captains("A Batter (2024)"), {"all": "A Batter"})
        self.assertEqual(captains("[[A Batter]] (ODI)<br>B Bowler (T20)"), {"odi": "A Batter", "t20i": "B Bowler"})
        self.assertIsNone(captains("A Batter, B Bowler"))

    def test_an_edition_over_two_years(self):
        for text in ("Champions ([[2021 World Test Championship final|2019–21]])", "Champions (2019–2021)"):
            side = self.read(wtc_apps="4", wtc_best=text)
            self.assertEqual(side["tournaments"]["World Test Championship"]["years"], [2021])

    def test_another_article_is_refused(self):
        for title, name, gender in [("Someland women's national cricket team", "Someland", "male"),
                                    ("Someland national cricket team", "Someland", "female"),
                                    ("Cricket in Someland", "Someland", "male"),
                                    ("Someland national cricket team", "Otherland", "male")]:
            self.assertIsNone(records.parse_team_article(title, TEAM, name, gender), title)

    def test_titles_are_checked_against_our_finals(self):
        finals = bio.finals_played([
            match("ICC Cricket World Cup", "Final", 2011, "other-m"),
            match("World Cup", "Final", 2019, None, eliminator="Someland"),
            match("World T20", "Final", 2016, "someland-m"),
            match("ICC Cricket World Cup Qualifier", "Final", 2018, "someland-m"),
            match("World Cup", "Semi Final", 2023, "someland-m")])
        checked, wrong = bio.check_team_bio(self.bio, "someland-m", "male", finals, Counter())
        self.assertEqual(checked["tournaments"]["World Cup"]["years"], [1983, 2019])
        self.assertEqual(checked["tournaments"]["T20 World Cup"],
                         {"entries": 10, "best": "Champions", "result": "won", "years": [2016]})
        self.assertEqual(len(wrong), 2)
        same, wrong = bio.check_team_bio(self.bio, "someland-m", "male", {}, Counter())
        self.assertEqual((same, wrong), (self.bio, []))

    def test_a_count_of_tournaments_behind_our_matches_is_left_out(self):
        days = [f"{year}-{day}" for year in range(2004, 2024, 2) for day in ("03-01", "04-15")]
        editions = bio.editions_played(
            [row(day, None, "Someland", "Otherland", event="ICC World Twenty20") for day in days]
            + [row("2003-03-01", None, "Someland", "Otherland", event="ICC World Twenty20 Qualifier"),
               row("2003-03-01", None, "Someland", "Otherland", event="World Cup", fmt="odi")])
        self.assertEqual(editions["T20 World Cup", "male", "someland-m"], 10)
        self.assertEqual(editions["World Cup", "male", "someland-m"], 1)
        same, wrong = bio.check_team_bio(self.bio, "someland-m", "male", {}, editions)       # the article says 10 too
        self.assertEqual((same, wrong), (self.bio, []))
        editions["T20 World Cup", "male", "someland-m"] += 1
        checked, wrong = bio.check_team_bio(self.bio, "someland-m", "male", {}, editions)
        self.assertEqual(checked["tournaments"]["T20 World Cup"], {"best": "Runners-up", "result": "final", "years": [2014]})
        self.assertEqual((checked["tournaments"]["World Cup"]["entries"], len(wrong)), (13, 1))

    def test_article_names(self):
        self.assertEqual(bio.team_article("India", "female"), "India women's national cricket team")
        self.assertEqual(bio.team_article("United States of America", "male"), "United States national cricket team")
        self.assertIsNone(bio.team_article("ICC World XI", "male"))


class Awards(unittest.TestCase):
    def test_grouped_by_name_with_years(self):
        def row(award, when=None):
            r = {"item": {"value": "http://www.wikidata.org/entity/Q1"}, "award": {"value": award}}
            return {**r, "when": {"value": when}} if when else r
        payload = {"results": {"bindings": [row("Padma Shri", "2017-01-01T00:00:00Z"), row("Some Prize"),
                                            row("Best Cricketer", "2018-01-01T00:00:00Z"),
                                            row("Best Cricketer", "2012-01-01T00:00:00Z")]}}
        self.assertEqual(records.parse_awards(payload), {"Q1": [
            {"name": "Best Cricketer", "years": [2012, 2018]}, {"name": "Padma Shri", "years": [2017]},
            {"name": "Some Prize", "years": []}]})


if __name__ == "__main__":
    unittest.main()
