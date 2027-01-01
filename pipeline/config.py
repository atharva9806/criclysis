"""Central configuration for the cricket analytics data pipeline."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = Path(os.environ.get("CRICKET_CACHE", ROOT / ".cache"))
RAW_DIR = CACHE_DIR / "raw"
# Generated dataset (gitignored): built by CI and loaded into Postgres by
# web/scripts/import (docs/ARCHITECTURE.md §1 is the contract for its shape).
WEB_DATA_DIR = Path(os.environ.get("CRICLYSIS_OUT", ROOT / "data" / "out"))

#: Version of the output contract in docs/ARCHITECTURE.md §1.
SCHEMA_VERSION = 2

# ---------------------------------------------------------------------------
# Formats
# ---------------------------------------------------------------------------
# Cricsheet publishes one archive per competition group. The three international
# formats are the backbone of the site; the franchise leagues are optional extras
# because they add a lot of volume for a narrower audience.
FORMATS = {
    "test": {
        "label": "Test",
        "archive": "tests_json.zip",
        "innings_limit": 4,
        "balls_per_innings": None,   # unlimited
        "white_ball": False,
    },
    "odi": {
        "label": "ODI",
        "archive": "odis_json.zip",
        "innings_limit": 2,
        "balls_per_innings": 300,
        "white_ball": True,
    },
    "t20i": {
        "label": "T20I",
        "archive": "t20s_json.zip",
        "innings_limit": 2,
        "balls_per_innings": 120,
        "white_ball": True,
    },
}

OPTIONAL_FORMATS = {
    "ipl": {"label": "IPL", "archive": "ipl_json.zip", "innings_limit": 2,
            "balls_per_innings": 120, "white_ball": True},
    "bbl": {"label": "BBL", "archive": "bbl_json.zip", "innings_limit": 2,
            "balls_per_innings": 120, "white_ball": True},
    "psl": {"label": "PSL", "archive": "psl_json.zip", "innings_limit": 2,
            "balls_per_innings": 120, "white_ball": True},
}

ALL_FORMATS = {**FORMATS, **OPTIONAL_FORMATS}

# ---------------------------------------------------------------------------
# Genders
# ---------------------------------------------------------------------------
# Cricsheet's archives hold men's and women's matches side by side, told apart
# by ``info.gender``. Everything that compares players (cohorts, models) is
# keyed by a formatKey such as "odi-w", so women are only ever compared with
# women.
GENDERS = {"male": "m", "female": "w"}


def format_key(fmt: str, gender: str) -> str:
    """'odi' + 'female' -> 'odi-w'."""
    return f"{fmt}-{GENDERS[gender]}"

# ---------------------------------------------------------------------------
# Phase definitions (over index is 0-based)
# ---------------------------------------------------------------------------
PHASES = {
    "t20i": [
        ("powerplay", 0, 6, "Powerplay (1-6)"),
        ("middle", 6, 15, "Middle (7-15)"),
        ("death", 15, 20, "Death (16-20)"),
    ],
    "odi": [
        ("powerplay", 0, 10, "Powerplay (1-10)"),
        ("middle", 10, 40, "Middle (11-40)"),
        ("death", 40, 50, "Death (41-50)"),
    ],
    # The second new ball is due after 80 overs, so it is in use from the
    # 81st over (index 80).
    "test": [
        ("new_ball", 0, 20, "New ball (1-20)"),
        ("old_ball", 20, 80, "Old ball (21-80)"),
        ("second_new", 80, 1000, "Second new ball (81+)"),
    ],
}
PHASES["ipl"] = PHASES["bbl"] = PHASES["psl"] = PHASES["t20i"]

# ---------------------------------------------------------------------------
# Bowling-style taxonomy
# ---------------------------------------------------------------------------
# Free-text styles from profile sources are normalised onto these buckets, which
# are the units the matchup engine reasons about.
BOWLING_TYPES = {
    "rf": {"label": "Right-arm fast", "family": "pace", "arm": "right", "swing": "away_to_rhb"},
    "rfm": {"label": "Right-arm fast-medium", "family": "pace", "arm": "right", "swing": "away_to_rhb"},
    "rm": {"label": "Right-arm medium", "family": "pace", "arm": "right", "swing": "away_to_rhb"},
    "lf": {"label": "Left-arm fast", "family": "pace", "arm": "left", "swing": "into_rhb"},
    "lfm": {"label": "Left-arm fast-medium", "family": "pace", "arm": "left", "swing": "into_rhb"},
    "lm": {"label": "Left-arm medium", "family": "pace", "arm": "left", "swing": "into_rhb"},
    "ob": {"label": "Off break", "family": "spin", "arm": "right", "turn": "into_rhb"},
    "lb": {"label": "Leg break", "family": "spin", "arm": "right", "turn": "away_from_rhb"},
    "sla": {"label": "Slow left-arm orthodox", "family": "spin", "arm": "left", "turn": "away_from_rhb"},
    "slc": {"label": "Left-arm wrist spin", "family": "spin", "arm": "left", "turn": "into_rhb"},
}

PACE_TYPES = [k for k, v in BOWLING_TYPES.items() if v["family"] == "pace"]
SPIN_TYPES = [k for k, v in BOWLING_TYPES.items() if v["family"] == "spin"]

# ---------------------------------------------------------------------------
# Sample-size gates
# ---------------------------------------------------------------------------
# A split is only shown, and only feeds the strengths/weaknesses engine, once it
# clears these ball counts. Cricket splits are extremely noisy below them.
@dataclass(frozen=True)
class Thresholds:
    # minimum balls for a batting split to be reported at all
    min_balls_split: int = 60
    # minimum balls for a split to be eligible as a strength/weakness claim
    min_balls_claim: int = 150
    # minimum balls faced overall to be included in a peer cohort
    min_balls_cohort: int = 600
    # minimum balls bowled for bowling splits
    min_balls_bowled_split: int = 90
    min_balls_bowled_claim: int = 240
    min_balls_bowled_cohort: int = 900
    # percentile cut-offs for labelling
    strength_pct: float = 70.0
    weakness_pct: float = 30.0
    # a claim needs to clear the cohort median by this margin to avoid noise
    min_effect: float = 0.04
    # team win percentages and venue averages are hidden below these samples
    team_min_matches: int = 5
    venue_min_innings: int = 3
    # catches are ranked from this many innings in the field, among at least
    # this many players (web/src/lib/fielding.ts repeats the first)
    min_innings_fielded: int = 50
    min_fielding_cohort: int = 20

THRESHOLDS = Thresholds()

#: A team's recent figures cover this many months up to the newest match in
#: the whole build (teams.py). Counted from the data, never from today's date.
TEAM_RECENT_MONTHS = 24

# ---------------------------------------------------------------------------
# Networking
# ---------------------------------------------------------------------------
@dataclass
class NetConfig:
    user_agent: str = os.environ.get(
        "CRICKET_UA",
        "criclysis/1.0 (open-source cricket analytics project; contact via repository issues)",
    )
    # Seconds between requests to the same host. Deliberately conservative.
    delay_seconds: float = float(os.environ.get("CRICKET_DELAY", "2.0"))
    timeout: int = 45
    max_retries: int = 4
    backoff_base: float = 2.0
    # First wait after a host answers 200 with the wrong content (an error page
    # in place of a zip); doubles each time. Longer than the backoff above,
    # because a site in that state needs minutes, not seconds, to recover.
    bad_body_wait: float = 20.0
    respect_robots: bool = os.environ.get("CRICKET_IGNORE_ROBOTS", "") != "1"

NET = NetConfig()

SOURCES = {
    "cricsheet": {
        "name": "Cricsheet",
        "base": "https://cricsheet.org",
        "licence": "ODC-By 1.0",
        "role": "Ball-by-ball match data (primary source for every split on this site)",
        "bulk": True,
    },
    "playermeta": {
        "name": "Player metadata table",
        "base": "data/player_styles.csv",
        "licence": "See docs/DATA_SOURCES.md (not Cricsheet data)",
        "role": "Bowling style, batting hand, role and country for the matchup splits",
        "bulk": True,
    },
}
