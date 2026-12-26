"""How each ground has played: pace or spin, high- or low-scoring.

Cricsheet records nothing about pitches, so nothing here describes one. A
ground is rated from what happened on it, in one formatKey at a time (men's
Tests, women's T20Is, ...), against what is normal for that formatKey:

assistIndex    (pace average / spin average) at the ground, divided by the
               same ratio over every ground. Above 1, spin has done better
               there against pace than it usually does.
scoringIndex   how freely runs came. Limited overs: runs scored, divided by
               the runs the same balls would have brought at the scoring rate
               of the years they were bowled in, because rates have risen and
               an old ground must not look low-scoring for that alone. Tests:
               runs per wicket against the runs per wicket of the same years.

Both are shrunk towards 1 on the log scale (`shrink_log`), and a ground gets a
label only above a sample gate. The constants in ``RATINGS`` were chosen on
the full corpus by scripts/analysis/ground_ratings.py; docs/ARCHITECTURE.md
§1.10 records the evidence.
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass

ASSIST = ("pace", "spin", "even")
SCORING = ("high", "par", "low")


@dataclass(frozen=True)
class Rating:
    """The constants behind one format's ratings."""
    # Assist. The sample is the harmonic size of the two wicket counts,
    # Wp*Ws/(Wp+Ws), because the variance of log(pace avg / spin avg) goes
    # with 1/Wp + 1/Ws; at `assist_k` of it the ground's own figure and the
    # norm weigh the same.
    assist_k: float
    assist_gate: float
    assist_cut: float            # label when the index is beyond cut or 1/cut
    # Scoring. The sample is matches: runs within a match rise and fall together.
    scoring_k: float
    scoring_gate: int
    scoring_cut: float
    # The scoring norm for a year is taken over this many years either side.
    year_span: int = 1


RATINGS: dict[str, Rating] = {
    "test": Rating(assist_k=30, assist_gate=20, assist_cut=1.10,
                   scoring_k=4, scoring_gate=5, scoring_cut=1.07),
    "odi": Rating(assist_k=30, assist_gate=20, assist_cut=1.10,
                  scoring_k=4, scoring_gate=8, scoring_cut=1.05),
    "t20i": Rating(assist_k=30, assist_gate=20, assist_cut=1.10,
                   scoring_k=4, scoring_gate=8, scoring_cut=1.05),
}


def new_family() -> dict:
    return {"balls": 0, "runs": 0, "wickets": 0}


def new_ground() -> dict:
    """The sums a ground is rated from, in one formatKey.

    ``years`` holds {year: [runs, balls, wickets]} for every innings there.
    """
    return {"matches": 0, "pace": new_family(), "spin": new_family(),
            "years": defaultdict(lambda: [0, 0, 0])}


def shrink_log(ratio: float, n: float, k: float) -> float:
    """Pull a ratio towards 1 on the log scale; at n = k it goes half way."""
    return math.exp(math.log(ratio) * n / (n + k))


def harmonic(a: float, b: float) -> float:
    return a * b / (a + b) if a and b else 0.0


def assist_ratio(ground: dict) -> float | None:
    """Pace average over spin average, or None while either has no wicket."""
    pace, spin = ground["pace"], ground["spin"]
    if not (pace["wickets"] and spin["wickets"] and pace["runs"] and spin["runs"]):
        return None
    return (pace["runs"] / pace["wickets"]) / (spin["runs"] / spin["wickets"])


class Norms:
    """What is normal in one formatKey, summed over its grounds."""

    def __init__(self, fmt: str, grounds, year_span: int = 1) -> None:
        self.fmt = fmt
        self.span = year_span
        total = new_ground()
        for g in grounds:
            for fam in ("pace", "spin"):
                for k, v in g[fam].items():
                    total[fam][k] += v
            for year, sums in g["years"].items():
                for i, v in enumerate(sums):
                    total["years"][year][i] += v
        self.assist = assist_ratio(total)
        self.years = total["years"]
        self._rate: dict[str, float | None] = {}

    def rate(self, year: str) -> float | None:
        """Runs per wicket (Tests) or per ball (limited overs) around a year."""
        if year not in self._rate:
            runs = per = 0
            for y in range(int(year) - self.span, int(year) + self.span + 1):
                r, b, w = self.years.get(str(y), (0, 0, 0))
                runs += r
                per += w if self.fmt == "test" else b
            self._rate[year] = runs / per if per and runs else None
        return self._rate[year]

    def expected_runs(self, ground: dict) -> float:
        """The runs this ground's own wickets (Tests) or balls (limited
        overs) would have brought at the norm of the years they fell in."""
        out = 0.0
        for year, (_r, balls, wickets) in ground["years"].items():
            rate = self.rate(year)
            if rate is not None:
                out += rate * (wickets if self.fmt == "test" else balls)
        return out


def label_assist(index: float, cut: float) -> str:
    return "spin" if index >= cut else "pace" if index <= 1 / cut else "even"


def label_scoring(index: float, cut: float) -> str:
    return "high" if index >= cut else "low" if index <= 1 / cut else "par"


def rate_ground(ground: dict, norms: Norms, spec: Rating) -> dict:
    """A GroundRating (§1.5). An index below its gate is null, like its label."""
    assist_index = scoring_index = None
    ratio = assist_ratio(ground)
    n = harmonic(ground["pace"]["wickets"], ground["spin"]["wickets"])
    if ratio is not None and norms.assist and n >= spec.assist_gate:
        assist_index = shrink_log(ratio / norms.assist, n, spec.assist_k)
    runs = sum(sums[0] for sums in ground["years"].values())
    expected = norms.expected_runs(ground)
    if runs and expected and ground["matches"] >= spec.scoring_gate:
        scoring_index = shrink_log(runs / expected, ground["matches"], spec.scoring_k)
    return {
        "pace": dict(ground["pace"]), "spin": dict(ground["spin"]),
        "assist": label_assist(assist_index, spec.assist_cut) if assist_index else None,
        "scoring": label_scoring(scoring_index, spec.scoring_cut) if scoring_index else None,
        "assistIndex": round(assist_index, 3) if assist_index else None,
        "scoringIndex": round(scoring_index, 3) if scoring_index else None,
    }


def rate_grounds(fmt: str, grounds: dict[str, dict], spec: Rating | None = None) -> dict[str, dict]:
    """{VenueKey: GroundRating} for every ground of one formatKey."""
    spec = spec or RATINGS[fmt]
    norms = Norms(fmt, grounds.values(), spec.year_span)
    return {key: rate_ground(g, norms, spec) for key, g in grounds.items()}
