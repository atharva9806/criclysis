"""Career records from Wikipedia (pipeline/records.py), with every HTTP call mocked."""
from __future__ import annotations

import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from pipeline import net, records

NOW = datetime(2026, 12, 26, 6, 0, tzinfo=timezone.utc)
FORMATTER = "https://www.espncricinfo.com/ci/content/player/$1.html"

#: Shaped like a real article's lead: links, references, comments, a not-out
#: template and columns we do not use. The figures are invented.
ARTICLE = """{{Short description|Indian cricketer}}
{{Infobox cricketer
| name = A Batter
| image = A Batter at the {{nowrap|nets}}.jpg
| country = India
| columns = 4
| column1 = [[Test cricket|Test]]
| matches1 = 123
| runs1 = 9,230
| bat avg1 = 46.85
| 100s/50s1 = 30/31
| top score1 = [[List of double centuries|254]][[not out|*]]
| deliveries1 = 175
| wickets1 = 0
| bowl avg1 = –
| fivefor1 = –
| tenfor1 = –
| best bowling1 = –
| catches/stumpings1 = 121/–
| column2 = [[Twenty20 International|T20I]]<!-- updated after each series -->
| matches2 = 125
| runs2 = 4,188<ref name="x">{{cite web|url=http://example.org|title=A | B}}</ref>
| bat avg2 = 48.69
| 100s/50s2 = 1/38
| top score2 = 122{{not out}}
| deliveries2 = 152
| wickets2 = 4
| bowl avg2 = 51.00
| fivefor2 = 0
| best bowling2 = 1/13
| catches/stumpings2 = 54/&ndash;
| column3 = [[First-class cricket|FC]]
| matches3 = 155
| runs3 = 11,485
| column4 = [[List A cricket|LA]]
| matches4 = 350
| date = 25 December 2026
| source = https://www.espncricinfo.com/ ESPNcricinfo
}}
'''A Batter''' is a cricketer.
"""


def figures(**changes) -> dict:
    base = {"matches": 125, "runs": 4188, "batAvg": 48.69, "hundreds": 1, "fifties": 38,
            "highest": 122, "highestNotOut": True, "balls": 152, "wickets": 4, "bowlAvg": 51.0,
            "fiveWickets": 0, "bestWickets": 1, "bestRuns": 13, "catches": 54, "stumpings": None}
    return {**base, **changes}


def ours(**changes) -> dict:
    base = {"matches": 118, "runs": 3963, "batAvg": 47.75, "hundreds": 0, "fifties": 37,
            "highest": 94, "balls": None, "wickets": None, "bowlAvg": None, "fiveWickets": None}
    return {**base, **changes}


#: The same figures with the parameter names as most articles write them.
UNDERSCORES = ARTICLE.replace("bat avg", "bat_avg").replace("100s/50s", "100s_50s").replace(
    "top score", "top_score").replace("bowl avg", "bowl_avg").replace("fivefor", "five_for").replace(
    "best bowling", "best_bowling").replace("catches/stumpings", "catches_stumpings")


class ReadInfobox(unittest.TestCase):
    def test_every_spelling_of_a_parameter_is_read(self):
        self.assertIn("100s_50s2 = 1/38", UNDERSCORES)
        self.assertEqual(records.parse_article(UNDERSCORES), records.parse_article(ARTICLE))

    def test_one_parameter_given_twice(self):
        for extra, want in [("| runs2 = 4,188", 4188), ("| runs_2 = ", 4188), ("| runs_2 = 4,190", None)]:
            twice = ARTICLE.replace("| wickets2", extra + "\n| wickets2")
            self.assertEqual(records.parse_article(twice)["formats"]["t20i"]["runs"], want, extra)

    def test_reads_international_columns_only(self):
        parsed = records.parse_article(ARTICLE)
        self.assertEqual(parsed["asOf"], "2026-12-25")
        self.assertEqual(sorted(parsed["formats"]), ["t20i", "test"])
        self.assertEqual(parsed["formats"]["t20i"], figures())
        test = parsed["formats"]["test"]
        self.assertEqual((test["matches"], test["runs"], test["highest"], test["highestNotOut"]),
                         (123, 9230, 254, True))
        self.assertEqual((test["wickets"], test["fiveWickets"], test["bestWickets"]), (0, None, None))

    def test_no_bowling_average_without_a_wicket(self):
        for written in ("0", "0.00", "–", ""):
            article = ARTICLE.replace("| bowl avg1 = –", f"| bowl avg1 = {written}")
            self.assertIsNone(records.parse_article(article)["formats"]["test"]["bowlAvg"], written)

    def test_womens_and_long_column_names(self):
        for name, fmt in [("[[Women's Test cricket|WTest]]", "test"), ("WODI", "odi"),
                          ("[[Women's One Day International|WODI]]", "odi"), ("WT20I", "t20i"),
                          ("[[One Day International]]s", "odi"), ("Tests", "test"),
                          ("[[Twenty20 International]]", "t20i"), ("Test cricket", "test")]:
            self.assertEqual(records._format_of(records.plain(name)), fmt, name)
        for name in ("FC", "[[List A cricket|LA]]", "T20", "WBBL", "[[Twenty20|T20]]", ""):
            self.assertIsNone(records._format_of(records.plain(name)), name)

    def test_unknown_template_leaves_only_that_value_unread(self):
        parsed = records.parse_article(ARTICLE.replace("| runs2 = 4,188", "| runs2 = {{odd|4188}}"))
        self.assertIsNone(parsed["formats"]["t20i"]["runs"])
        self.assertEqual(parsed["formats"]["t20i"]["matches"], 125)

    def test_no_single_infobox_means_no_record(self):
        self.assertIsNone(records.parse_article("'''A Batter''' is a cricketer."))
        self.assertIsNone(records.parse_article(ARTICLE + ARTICLE))
        self.assertIsNone(records.parse_article("{{Infobox cricketer\n| matches1 = 1"))
        self.assertIsNone(records.parse_article("{{Infobox cricketer season\n| matches1 = 1}}"))

    def test_the_picture_of_the_infobox(self):
        for value, want in {
            "Joe Root 2023.jpg": "Joe Root 2023.jpg",
            "File:Joe Root 2023.JPG": "Joe Root 2023.JPG",
            "[[File:Joe Root (cropped).jpeg|thumb|Root in 2023]]": "Joe Root (cropped).jpeg",
            "Joe_Root.png <!-- keep -->": "Joe_Root.png",
            "{{CSS image crop|Image = Crowd.jpg|bSize = 500}}": None,  # part of a bigger picture
            "": None, "none": None, "Joe Root.svg": None,
        }.items():
            self.assertEqual(records.image_file(value), want, value)
        self.assertIsNone(records.parse_article(ARTICLE)["image"])
        self.assertEqual(records.parse_article(ARTICLE.replace("A Batter at the {{nowrap|nets}}.jpg", "Batter.jpg"))["image"], "Batter.jpg")

    def test_the_same_format_twice_is_skipped(self):
        parsed = records.parse_article(ARTICLE.replace("[[First-class cricket|FC]]", "Test"))
        self.assertEqual(sorted(parsed["formats"]), ["t20i"])

    def test_dates(self):
        for text, want in [("25 December 2026", "2026-12-25"), ("December 25, 2026", "2026-12-25"),
                           ("{{date|2026-12-25}}", "2026-12-25"), ("{{start date|2026|12|5}}", "2026-12-05"),
                           ("5 Sept 2025", "2025-09-05"), ("2025", None), ("", None),
                           ("31 February 2025", None)]:
            self.assertEqual(records._date(text), want, text)


class OwnConsistency(unittest.TestCase):
    def test_good_figures(self):
        self.assertEqual(records.problems("t20i", figures()), [])
        for fmt, parsed in records.parse_article(ARTICLE)["formats"].items():
            self.assertEqual(records.problems(fmt, parsed), [])

    def test_bad_figures(self):
        for change, word in [({"matches": None}, "match count"), ({"runs": None, "wickets": None}, "run count"),
                             ({"runs": 41880}, "dismissals"), ({"hundreds": 0}, "highest score and hundreds"),
                             ({"hundreds": 101}, "than the runs allow"), ({"batAvg": 4.869}, "dismissals"),
                             ({"wickets": 0}, "best bowling above"), ({"fiveWickets": 1}, "five-wicket"),
                             ({"balls": 99999}, "balls bowled"), ({"highest": 5000}, "run total")]:
            found = records.problems("t20i", figures(**change))
            self.assertTrue(any(word in f for f in found), (change, found))

    def test_a_bowler_who_never_batted(self):
        dash = {k: None for k in ("runs", "batAvg", "hundreds", "fifties", "highest")}
        self.assertEqual(records.problems("t20i", figures(**dash)), [])
        self.assertEqual(records.problems("t20i", figures(**{**dash, "hundreds": 0, "fifties": 0, "highest": 0})), [])

    def test_dismissals_from_the_average(self):
        self.assertEqual(records.outs_from_average(9230, 46.85), 197)
        self.assertEqual(records.outs_from_average(4188, 48.69), 86)
        self.assertIsNone(records.outs_from_average(0, 0.0))
        self.assertIsNone(records.outs_from_average(4188, None))


class CompareWithOurs(unittest.TestCase):
    def test_more_matches_and_nothing_lower_is_fuller(self):
        self.assertEqual(records.compare("t20i", ours(), figures()), ("fuller", []))

    def test_same_matches(self):
        same = ours(**{k: v for k, v in figures().items() if k in records.COMPARED})
        self.assertEqual(records.compare("t20i", same, figures()), ("agrees", []))
        self.assertEqual(records.compare("t20i", {**same, "batAvg": 48.7}, figures()), ("agrees", []))
        self.assertEqual(records.compare("t20i", {**same, "runs": 4187}, figures()), ("differs", ["runs"]))

    def test_an_article_not_yet_updated_is_behind(self):
        self.assertEqual(records.compare("t20i", ours(matches=126, runs=4200, hundreds=1, fifties=38, highest=122),
                                         figures()), ("behind", []))

    def test_conflicts(self):
        self.assertEqual(records.compare("t20i", ours(hundreds=2), figures()), ("conflict", ["hundreds"]))
        self.assertEqual(records.compare("t20i", ours(matches=126), figures())[0], "conflict")
        # One missing match cannot be worth 225 runs in a T20I.
        self.assertEqual(records.compare("t20i", ours(matches=124), figures()), ("conflict", ["runs"]))

    def test_fifties_and_best_bowling_count_too(self):
        self.assertEqual(records.compare("t20i", ours(fifties=39), figures()), ("conflict", ["fifties"]))
        self.assertEqual(records.compare("t20i", ours(bestWickets=1, bestRuns=9), figures()), ("conflict", ["bestRuns"]))
        self.assertEqual(records.compare("t20i", ours(bestWickets=1, bestRuns=15), figures()), ("fuller", []))

    def test_player_block_and_tally(self):
        record = {"title": "A Batter (cricketer)", "revision": 7, "asOf": "2026-12-25",
                  "fetched": "2026-12-26T06:00:00+00:00",
                  "formats": {"t20i": figures(), "odi": figures(matches=None), "test": figures()}}
        payload = {"matches": 125, "batting": {
            "overall": {"runs": 4180, "avg": 48.6}, "milestones": {"hundreds": 1, "fifties": 38, "highest": 122}}}
        block = records.check_player(record, {"t20i": payload})
        self.assertEqual({f: e["status"] for f, e in block["formats"].items()},
                         {"t20i": "differs", "odi": "unusable", "test": "only"})
        self.assertEqual(block["formats"]["t20i"]["differs"], ["runs", "batAvg"])
        self.assertEqual(block["formats"]["t20i"]["outs"], 86)
        self.assertEqual(block["url"], "https://en.wikipedia.org/wiki/A_Batter_(cricketer)")
        tally = records.Tally()
        tally.add({"slug": "a-batter", "name": "A Batter", "gender": "male"}, block, {"t20i": payload})
        out = tally.to_json()
        self.assertEqual(out["formats"]["t20i"], {"differs": 1})
        self.assertEqual(out["disagreements"][0]["figures"]["runs"], [4180, 4188])


def bare(**known) -> dict:
    return {**dict.fromkeys(("matches", *records.FIGURES)), **known}


class EachHasMatchesTheOtherLacks(unittest.TestCase):
    """Real cases of December 2026."""

    def settled(self, fmt, ours_, theirs) -> dict | None:
        self.assertIn(records.compare(fmt, ours_, theirs)[0], ("differs", "conflict"))
        out = records.settle(fmt, ours_, theirs)
        return out and {k: v for k, v in out.items() if v is not None}

    def test_an_old_article_with_matches_we_lack(self):
        # Shanto: two hundreds against Afghanistan, which Cricsheet withholds; four Tests since the article.
        self.assertEqual(self.settled(
            "test", bare(matches=47, runs=2546, batAvg=29.6, hundreds=7, fifties=6, highest=163),
            bare(matches=43, runs=2663, batAvg=33.71, hundreds=9, fifties=5, highest=163)),
            {"matches": 47, "runs": 2663, "batAvg": 33.71, "hundreds": 9, "highest": 163})

    def test_as_many_matches_but_not_the_same_ones(self):
        # Kerr's 232 not out is not in Cricsheet.
        self.assertEqual(self.settled(
            "odi", bare(matches=90, runs=2519, batAvg=38.75, hundreds=4, fifties=13, highest=179,
                        balls=4550, wickets=120, bowlAvg=29.5, fiveWickets=2, bestWickets=7, bestRuns=34),
            bare(matches=90, runs=2659, batAvg=43.59, hundreds=5, fifties=11, highest=232,
                 balls=4531, wickets=126, bowlAvg=27.15, fiveWickets=3, bestWickets=5, bestRuns=17)),
            {"matches": 90, "runs": 2659, "batAvg": 43.59, "hundreds": 5, "highest": 232,
             "balls": 4531, "wickets": 126, "bowlAvg": 27.15, "fiveWickets": 3})

    def test_one_figure_left_behind(self):
        # Perry: the article has 50 more ODIs, but not the latest highest score.
        self.assertEqual(self.settled("odi", bare(matches=115, runs=3300, batAvg=50.0, hundreds=3, highest=115),
                                      bare(matches=165, runs=4504, batAvg=49.49, hundreds=3, highest=112)),
                         {"matches": 165, "runs": 4504, "batAvg": 49.49, "hundreds": 3})

    def test_a_highest_score_from_a_match_we_lack(self):
        self.assertEqual(self.settled("odi", bare(matches=74, runs=1900, batAvg=30.0, hundreds=0, highest=60),
                                      bare(matches=52, runs=1301, batAvg=30.95, hundreds=0, highest=94)),
                         {"matches": 74, "highest": 94})

    def test_the_same_matches_with_a_mistake_keep_ours(self):
        # Paranavitana made two Test hundreds, not five; Vinay Kumar took 38 wickets, not 48.
        self.assertIsNone(self.settled("test", bare(matches=32, runs=1792, batAvg=32.58, hundreds=2),
                                       bare(matches=32, runs=1792, batAvg=32.58, hundreds=5)))
        self.assertIsNone(self.settled("odi", bare(matches=31, balls=1436, wickets=38, bowlAvg=37.45),
                                       bare(matches=31, balls=1436, wickets=48, bowlAvg=30.44)))

    def test_more_matches_with_lower_figures_raise_only_the_match_count(self):
        # The article counted the latest match, but its totals are older than ours.
        self.assertEqual(self.settled("odi", bare(matches=72, runs=409, balls=3315, wickets=100),
                                      bare(matches=73, runs=350, balls=2950, wickets=86)), {"matches": 73})

    def test_nothing_higher_keeps_ours(self):
        self.assertIsNone(self.settled("odi", bare(matches=73, runs=409, balls=3315, wickets=100),
                                       bare(matches=73, runs=350, balls=2950, wickets=86)))

    def test_an_absurd_gap_keeps_ours(self):
        self.assertIsNone(self.settled("t20i", bare(matches=50, runs=900, batAvg=25.0),
                                       bare(matches=51, runs=9000, batAvg=25.0)))

    def test_block_keeps_both(self):
        record = {"title": "A Batter", "revision": 7, "asOf": None, "fetched": "2026-12-26T06:00:00+00:00",
                  "formats": {"t20i": figures()}}
        payload = {"matches": 118, "batting": {"overall": {"runs": 3963, "avg": 52.14},
                                               "milestones": {"hundreds": 0, "fifties": 37, "highest": 130}}}
        entry = records.check_player(record, {"t20i": payload})["formats"]["t20i"]
        self.assertEqual((entry["status"], entry["runs"], entry["outs"], entry["highest"], entry["differs"], entry["theirs"]),
                         ("mixed", 4188, 86, None, ["highest"], {"matches": 125, "highest": 122}))
        tally = records.Tally()
        tally.add({"slug": "a", "name": "A", "gender": "male"}, records.check_player(record, {"t20i": payload}), {"t20i": payload})
        self.assertEqual(tally.to_json()["disagreements"][0]["figures"], {"highest": [130, 122]})


def sparql(rows: list[tuple[str, str, str]], formatter: str = FORMATTER) -> dict:
    return {"results": {"bindings": [{"formatter": {"value": formatter}}] + [
        {"item": {"value": f"http://www.wikidata.org/entity/{qid}"}, "id": {"value": cid},
         "article": {"value": records.article_url(title)}} for qid, cid, title in rows]}}


def pages(*items: tuple[str, str], **extra) -> dict:
    return {"query": {**extra, "pages": [
        {"title": t, "revisions": [{"revid": 42, "slots": {"main": {"content": text}}}]}
        for t, text in items]}}


class WholeStep(unittest.TestCase):
    REGISTER = {"100": "p1", "200": "p2", "300": "p3"}
    PLAYED = {"p1": "2026-12-20", "p2": "2010-01-01", "p3": "2026-12-20"}

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cache = Path(tmp.name) / "records.json"
        self.asked: list[str] = []

    def run_step(self, answers, now=NOW, **kwargs):
        def get(url, **_kw):
            self.asked.append(url)
            answer = answers["sparql" if "sparql" in url else "api"]
            if isinstance(answer, Exception):
                raise answer
            return json.dumps(answer)
        with mock.patch.object(net, "get", get):
            return records.resolve_records(self.PLAYED, self.REGISTER, cache_file=self.cache,
                                           now=now, **kwargs)

    ANSWERS = {"sparql": sparql([("Q1", "100", "A Batter"), ("Q2", "200", "Old Hand"), ("Q9", "999", "X")]),
               "api": pages(("A Batter (cricketer)", ARTICLE), ("Old Hand", "no infobox"),
                            redirects=[{"from": "A Batter", "to": "A Batter (cricketer)"}])}

    def test_matches_by_id_and_follows_redirects(self):
        found, stats = self.run_step(self.ANSWERS)
        out = found.records
        self.assertEqual(list(out), ["p1"])
        self.assertEqual((out["p1"]["title"], out["p1"]["revision"]), ("A Batter (cricketer)", 42))
        self.assertEqual((stats["matched"], stats["calls"]), (2, 1))
        self.assertEqual(found.names, {"p1": "A Batter", "p2": "Old Hand"})

    def test_a_player_without_an_article_goes_by_the_wikidata_name(self):
        rows = sparql([("Q1", "100", "A Batter (cricketer, born 1990)")])
        rows["results"]["bindings"].append({"item": {"value": "http://www.wikidata.org/entity/Q3"},
                                            "id": {"value": "300"}, "label": {"value": "Only Labelled"}})
        found, stats = self.run_step({**self.ANSWERS, "sparql": rows})
        self.assertEqual(found.names, {"p1": "A Batter", "p3": "Only Labelled"})
        self.assertEqual((stats["matched"], stats["calls"]), (1, 1))
        self.assertNotIn("p3", found.records)

    def test_active_players_are_asked_again_sooner(self):
        self.run_step(self.ANSWERS)
        self.asked.clear()
        self.run_step(self.ANSWERS, now=NOW + timedelta(hours=6))
        self.assertEqual(self.asked, [])
        self.run_step(self.ANSWERS, now=NOW + timedelta(hours=24))
        self.assertEqual(len(self.asked), 1)
        self.assertIn("A+Batter", self.asked[0])
        self.assertNotIn("Old+Hand", self.asked[0])

    def test_an_outage_uses_the_cache_and_never_raises(self):
        self.run_step(self.ANSWERS)
        down = net.FetchError("down")
        with self.assertLogs("pipeline.records", "WARNING"):
            out, _ = self.run_step({"sparql": down, "api": down}, now=NOW + timedelta(days=30))
        self.assertEqual(list(out.records), ["p1"])
        with mock.patch.object(records, "resolve_records", side_effect=KeyError("x")), \
                self.assertLogs("pipeline.records", "ERROR"):
            self.assertEqual(records.records_for_build({}, {}), records.NOTHING)

    def test_a_failed_awards_query_is_tried_again_at_the_next_build(self):
        given = {"Q1": [{"name": "Player of the Year", "years": [2018]}]}
        real = records._sparql
        down = [True]

        def ask(query):
            if query != records.AWARDS_QUERY:
                return real(query)
            self.asked.append("awards")
            if down[0]:
                raise net.FetchError("timed out")
            return {}
        with mock.patch.object(records, "_sparql", ask), mock.patch.object(records, "parse_awards", lambda _p: given):
            self.run_step(self.ANSWERS)
            down[0] = False
            self.run_step(self.ANSWERS, now=NOW + timedelta(hours=6))
            self.run_step(self.ANSWERS, now=NOW + timedelta(hours=12))
        self.assertEqual(self.asked.count("awards"), 2)
        self.assertEqual(records.load_cache(self.cache)["wikidata"]["awards"], given)

    def test_wrong_property_or_shared_article_is_refused(self):
        with self.assertRaises(records.RecordSourceError):
            records.parse_articles(sparql([], formatter="https://example.org/$1"))
        both = {**self.ANSWERS, "sparql": sparql([("Q1", "100", "Twins"), ("Q3", "300", "Twins")])}
        out, stats = self.run_step(both)
        self.assertEqual((out.records, stats["matched"], stats["calls"]), ({}, 0, 0))

    def test_api_error_is_a_failed_call(self):
        with self.assertRaises(records.RecordSourceError):
            records.parse_pages({"error": {"code": "maxlag"}}, ["A"])

    def test_batches_stay_within_the_limits(self):
        many = [f"A fairly long article title number {i} (cricketer, born 19{i % 90 + 10})" for i in range(230)]
        got = records.batches(many)
        self.assertEqual([t for b in got for t in b], many)
        self.assertTrue(all(len(b) <= records.BATCH and
                            len(records.api_url(b)) <= records.MAX_URL_LENGTH for b in got))

    def test_the_api_is_exempt_from_robots_but_articles_are_not(self):
        self.assertTrue(net.robots_exempt(records.api_url(["A"])))
        self.assertFalse(net.robots_exempt("https://en.wikipedia.org/wiki/A"))


if __name__ == "__main__":
    unittest.main()
