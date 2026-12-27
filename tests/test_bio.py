"""Biodata from infoboxes shaped like the real ones (pipeline/bio.py)."""
from __future__ import annotations

import unittest

from pipeline import bio, records
from pipeline.bio import agreed_status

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
        checked, wrong = bio.check_team_bio(self.bio, "someland-m", "male", finals)
        self.assertEqual(checked["tournaments"]["World Cup"]["years"], [1983, 2019])
        self.assertEqual(checked["tournaments"]["T20 World Cup"],
                         {"entries": 10, "best": "Champions", "result": "won", "years": [2016]})
        self.assertEqual(len(wrong), 2)
        same, wrong = bio.check_team_bio(self.bio, "someland-m", "male", {})
        self.assertEqual((same, wrong), (self.bio, []))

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
