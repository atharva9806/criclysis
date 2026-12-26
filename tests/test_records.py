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
        self.assertEqual(records.compare("t20i", ours(matches=126, runs=4200, hundreds=1, highest=122),
                                         figures()), ("behind", []))

    def test_conflicts(self):
        self.assertEqual(records.compare("t20i", ours(hundreds=2), figures()), ("conflict", ["hundreds"]))
        self.assertEqual(records.compare("t20i", ours(matches=126), figures())[0], "conflict")
        # One missing match cannot be worth 225 runs in a T20I.
        self.assertEqual(records.compare("t20i", ours(matches=124), figures()), ("conflict", ["runs"]))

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
        out, stats = self.run_step(self.ANSWERS)
        self.assertEqual(list(out), ["p1"])
        self.assertEqual((out["p1"]["title"], out["p1"]["revision"]), ("A Batter (cricketer)", 42))
        self.assertEqual((stats["matched"], stats["calls"]), (2, 1))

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
        self.assertEqual(list(out), ["p1"])
        with mock.patch.object(records, "resolve_records", side_effect=KeyError("x")), \
                self.assertLogs("pipeline.records", "ERROR"):
            self.assertEqual(records.records_for_build({}, {}), {})

    def test_wrong_property_or_shared_article_is_refused(self):
        with self.assertRaises(records.RecordSourceError):
            records.parse_articles(sparql([], formatter="https://example.org/$1"))
        both = {**self.ANSWERS, "sparql": sparql([("Q1", "100", "Twins"), ("Q3", "300", "Twins")])}
        out, stats = self.run_step(both)
        self.assertEqual((out, stats["matched"], stats["calls"]), ({}, 0, 0))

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
