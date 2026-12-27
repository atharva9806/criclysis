"""The committed fixtures conform to the output contract (ARCHITECTURE.md §1).

Other streams build and test against ``fixtures/data-out``, so it must match
§1 exactly. Regenerate it with ``python -m pipeline fixtures --out
fixtures/data-out`` (needs the Cricsheet archives).
"""
from __future__ import annotations

import unittest
from pathlib import Path

from pipeline.replay import verify_replays
from tests.contract import validate_dir

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures" / "data-out"


class FixtureContractTests(unittest.TestCase):
    def test_fixtures_exist(self):
        self.assertTrue((FIXTURES / "manifest.json").exists(),
                        "run `python -m pipeline fixtures --out fixtures/data-out`")

    def test_every_file_conforms(self):
        errors = validate_dir(FIXTURES)
        self.assertEqual(errors[:20], [], f"{len(errors)} contract violations")

    def test_replays_agree_with_the_rest_of_the_fixture(self):
        errors, counts = verify_replays(FIXTURES)
        self.assertEqual(counts["replays"], 110)
        self.assertEqual(errors, [])

    def test_fixture_is_small(self):
        size = sum(p.stat().st_size for p in FIXTURES.rglob("*") if p.is_file())
        # It is committed: 110 matches, every player and team in them, whom each
        # player has faced, and every player by the over of the innings.
        self.assertLess(size, 4_700_000)

    def test_fixture_is_live_data(self):
        import json
        manifest = json.loads((FIXTURES / "manifest.json").read_text())
        self.assertEqual(manifest["provenance"]["dataset"], "live")


if __name__ == "__main__":
    unittest.main()
