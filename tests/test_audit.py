"""The fact check of a finished build (pipeline/audit.py)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from pipeline import records
from pipeline.audit import Check, audit, audit_build, check_match, coverage, expected_margin
from pipeline.build import build_dataset
from tests.contract import validate_dir
from tests.fixtures import simulated_matches, write_archive


def match(fmt="odi", winner="A", by=None, innings=(), **result) -> dict:
    return {"id": "1", "format": fmt, "startDate": "2024-01-01", "scheduledOvers": 50,
            "result": {"type": "win" if winner else "noResult", "winner": winner, "by": by or {},
                       "method": None, "text": "", **result},
            "innings": [{"team": t, "runs": r, "wickets": w,
                         "target": {"runs": target, "overs": 50} if target else None}
                        for t, r, w, target in innings]}


class Results(unittest.TestCase):
    def outcome(self, m) -> tuple[int, int]:
        results, targets = (Check(k, "", kind="source", limit=0.02) for k in ("results", "targets"))
        check_match(m, results, targets)
        return results.failed, targets.failed

    def test_margins(self):
        runs = match(by={"runs": 10}, innings=[("A", 250, 8, None), ("B", 240, 10, 251)])
        self.assertEqual((expected_margin(runs), self.outcome(runs)), (("runs", 10), (0, 0)))
        chase = match(winner="B", by={"wickets": 6}, innings=[("A", 250, 8, None), ("B", 251, 4, 251)])
        self.assertEqual((expected_margin(chase), self.outcome(chase)), (("wickets", 6), (0, 0)))
        big = match("test", by={"innings": 1, "runs": 50},
                    innings=[("B", 200, 10, None), ("A", 500, 8, None), ("B", 250, 10, None)])
        self.assertEqual((expected_margin(big), self.outcome(big)), (("innings", 50), (0, 0)))
        fourth = match("test", by={"wickets": 7}, innings=[
            ("B", 200, 10, None), ("A", 300, 10, None), ("B", 200, 10, None), ("A", 101, 3, None)])
        self.assertEqual((expected_margin(fourth), self.outcome(fourth)), (("wickets", 7), (0, 0)))

    def test_disagreements_are_found(self):
        self.assertEqual(self.outcome(match(by={"runs": 11}, innings=[
            ("A", 250, 8, None), ("B", 240, 10, 252)])), (1, 1))
        self.assertEqual(self.outcome(match(winner="B", by={"wickets": 9}, innings=[
            ("A", 250, 8, None), ("B", 251, 4, 251)])), (1, 0))

    def test_rain_rules_and_short_sides_are_not_judged(self):
        self.assertIsNone(expected_margin(match(by={"runs": 11}, method="D/L", innings=[
            ("A", 250, 8, None), ("B", 200, 10, 212)])))
        # One batter absent injured: five fell and only four were left.
        self.assertEqual(self.outcome(match(winner="B", by={"wickets": 4}, innings=[
            ("A", 250, 8, None), ("B", 251, 5, 251)])), (0, 0))

    def test_source_checks_allow_a_few_slips(self):
        check = Check("x", "", kind="source", limit=0.02)
        for i in range(1000):
            check.expect(i >= 20, "off")
        self.assertTrue(check.passed)
        for _ in range(5):
            check.expect(False, "off")
        self.assertFalse(check.passed)
        strict = Check("y", "")
        strict.expect(True, "")
        self.assertTrue(strict.passed)
        strict.expect(False, "off")
        self.assertFalse(strict.passed)

    def test_coverage_counts_the_missing_numbers(self):
        rows = {str(n): {"formatKey": "t20i-m", "matchTypeNumber": n, "startDate": f"2024-01-{n:02d}"}
                for n in (3, 4, 7)}
        rows["x"] = {"formatKey": "t20i-m", "matchTypeNumber": None, "startDate": "2024-01-09"}
        self.assertEqual(coverage(rows)["t20i-m"], {
            "held": 3, "official": 5, "firstNumber": 3, "lastNumber": 7,
            "firstDate": "2024-01-03", "lastDate": "2024-01-07", "unnumbered": 1})


class WholeBuild(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(cls.tmp.name)
        write_archive(root / "t20.zip", simulated_matches("t20i", 60))
        cls.out = root / "out"
        figures = {"matches": 5000, "runs": 90000, "batAvg": 45.0, "hundreds": 60, "fifties": 200,
                   "highest": 200, "highestNotOut": False, "balls": 10000, "wickets": 900,
                   "bowlAvg": 20.0, "fiveWickets": 9, "bestWickets": 6, "bestRuns": 10,
                   "catches": 10, "stumpings": None}
        found = {}

        def fake(last_played, _register, **_kwargs):
            pid = sorted(last_played)[0]
            found.update({pid: {"title": "X Y", "revision": 1, "asOf": None,
                                "fetched": "2026-12-26T00:00:00+00:00", "formats": {"t20i": figures}}})
            return records.Found(found, {}, {}, {}, {})
        with mock.patch("pipeline.build.records_for_build", fake):
            build_dataset(cls.out, formats=("t20i",), archives={"t20i": root / "t20.zip"},
                          register={}, records=True)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_a_good_build_passes_and_keeps_the_contract(self):
        checks = audit_build(self.out)
        self.assertEqual([c.key for c in checks if c.failed], [])
        self.assertTrue(all(c.checked for c in checks if c.key not in ("results", "targets")))
        self.assertEqual(validate_dir(self.out, replays=False, winprob=False)[:5], [])
        quality = json.loads((self.out / "manifest.json").read_text())["quality"]
        self.assertEqual(sorted(quality), ["checkedAt", "checks", "coverage", "records"])
        self.assertEqual(quality["records"]["players"], 1)

    def test_a_tampered_figure_is_found(self):
        path = next(p for p in sorted((self.out / "players").glob("*.json"))
                    if "batting" in json.loads(p.read_text())["formats"]["t20i"])
        good = path.read_text()
        self.addCleanup(path.write_text, good)
        payload = json.loads(good)
        payload["formats"]["t20i"]["batting"]["overall"]["runs"] += 1
        path.write_text(json.dumps(payload))
        failed = {c.key for c in audit(self.out)[0] if not c.passed}
        self.assertLessEqual({"career", "years", "index"}, failed)

    def test_a_tampered_match_up_is_found(self):
        path = next(p for p in sorted((self.out / "players").glob("*.json"))
                    if json.loads(p.read_text())["formats"]["t20i"]["duels"]["faced"])
        good = path.read_text()
        self.addCleanup(path.write_text, good)
        payload = json.loads(good)
        next(iter(payload["formats"]["t20i"]["duels"]["faced"].values()))[0][2] += 1
        path.write_text(json.dumps(payload))
        self.assertEqual({c.key for c in audit(self.out)[0] if not c.passed}, {"duels"})

    def test_an_absurd_record_is_not_shown(self):
        self.assertTrue(records.problems("t20i", {
            "matches": 5000, "runs": 90000, "batAvg": 45.0, "hundreds": 60, "fifties": 200, "highest": 20,
            "balls": None, "wickets": None, "bestWickets": None, "fiveWickets": None}))


if __name__ == "__main__":
    unittest.main()
