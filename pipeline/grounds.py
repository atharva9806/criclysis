"""How each ground has played: pace or spin, high- or low-scoring.

Cricsheet records nothing about pitches, so nothing here describes one. A
ground is rated from what happened on it, in one formatKey at a time (men's
Tests, women's T20Is, ...), against what is normal for that formatKey:

assistIndex    (pace average / spin average) at the ground, against the same
               ratio at the typical ground. Above 1, spin has done better
               there against pace than it usually does.
scoringIndex   the runs scored there, against the runs the same teams would
               usually have made from as many balls in those years. Rates have
               risen, so an old ground must not look low-scoring for its age;
               and most T20I grounds host either strong or weak sides, so a
               ground must not look high-scoring for the company it keeps.

Both are shrunk towards 1 on the log scale (:func:`shrink_log`), and a ground
gets an index and a label only above a sample gate. Whether a formatKey gets
ratings at all, and the constants, were settled on the full corpus by asking
if a rating from one half of a ground's matches predicts the other half:
scripts/analysis/ground_ratings.py, with the results in docs/ARCHITECTURE.md
§1.10.
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass

ASSIST = ("pace", "spin", "even")
SCORING = ("high", "par", "low")


@dataclass(frozen=True)
class Rule:
    """How one index becomes a rating.

    At a sample of ``k`` the ground's own figure and the norm weigh the same;
    below ``gate`` there is no rating; at ``cut`` times the norm or more (or
    1/``cut`` or less) the label takes a side.
    """
    k: float
    gate: float
    cut: float


# The assist sample is the harmonic size of the two wicket counts,
# Wp*Ws/(Wp+Ws), because the variance of log(pace avg / spin avg) goes with
# 1/Wp + 1/Ws: 30 pace and 60 spin wickets count as 20. The scoring sample is
# matches, because the runs within a match rise and fall together.
#
#: formatKey -> (assist rule, scoring rule). None: labels there did not
#: predict a ground's other matches, or there are too few matches to tell, so
#: none are given.
RULES: dict[str, tuple[Rule | None, Rule | None]] = {
    "test-m": (Rule(k=75, gate=20, cut=1.07), None),
    "odi-m": (Rule(k=110, gate=20, cut=1.07), Rule(k=20, gate=8, cut=1.04)),
    "t20i-m": (Rule(k=110, gate=20, cut=1.07), Rule(k=4, gate=8, cut=1.04)),
    "test-w": (None, None),
    "odi-w": (None, None),
    "t20i-w": (None, Rule(k=4, gate=8, cut=1.04)),
}

#: The scoring norm of a year is taken over this many years either side.
YEAR_SPAN = 1
#: Team and ground effects are fitted as if each also had this many innings at
#: the norm, so a side with two matches does not swing a ground.
PRIOR_INNINGS = 5
#: By 100 rounds no index is more than 0.002 from its limit (full corpus).
FIT_ROUNDS = 100


def new_family() -> dict:
    return {"balls": 0, "runs": 0, "wickets": 0}


class Grounds:
    """What the ratings of one formatKey are worked out from."""

    def __init__(self) -> None:
        #: VenueKey -> {"matches", "pace", "spin"}; matches in which a ball was bowled
        self.grounds: dict[str, dict] = {}
        #: (year, batting team, bowling team, VenueKey) -> [innings, runs, balls]
        self.innings: dict[tuple[int, str, str, str], list[int]] = defaultdict(lambda: [0, 0, 0])

    def ground(self, key: str) -> dict:
        if key not in self.grounds:
            self.grounds[key] = {"matches": 0, "pace": new_family(), "spin": new_family()}
        return self.grounds[key]

    def add_innings(self, key: str, year: int, batting: str, bowling: str,
                    runs: int, balls: int) -> None:
        cell = self.innings[(year, batting, bowling, key)]
        cell[0] += 1
        cell[1] += runs
        cell[2] += balls


def shrink_log(ratio: float, n: float, k: float) -> float:
    """Pull a ratio towards 1 on the log scale; at n = k it goes half way."""
    return math.exp(math.log(ratio) * n / (n + k))


def harmonic(a: float, b: float) -> float:
    return a * b / (a + b) if a and b else 0.0


def _against_typical(sized: dict[str, tuple[float, float]]) -> dict[str, tuple[float, float]]:
    """{key: (ratio, sample)} with each ratio over the typical one, which is
    their geometric mean weighted by sample."""
    total = sum(n for _r, n in sized.values())
    if not total:
        return {}
    typical = math.exp(sum(math.log(r) * n for r, n in sized.values()) / total)
    return {key: (r / typical, n) for key, (r, n) in sized.items()}


def assist_ratios(grounds: dict[str, dict]) -> dict[str, tuple[float, float]]:
    """VenueKey -> (pace average / spin average against the typical ground's,
    harmonic wickets), for grounds where both have taken a wicket."""
    out = {}
    for key, g in grounds.items():
        pace, spin = g["pace"], g["spin"]
        if pace["wickets"] and spin["wickets"] and pace["runs"] and spin["runs"]:
            out[key] = ((pace["runs"] / pace["wickets"]) / (spin["runs"] / spin["wickets"]),
                        harmonic(pace["wickets"], spin["wickets"]))
    return _against_typical(out)


def scoring_ratios(book: Grounds) -> dict[str, tuple[float, float]]:
    """VenueKey -> (runs against what the same teams usually make from as many
    balls in those years, against the typical ground's; matches).

    Runs an over are taken as the product of a rate for the year, one factor
    for the batting side, one for the bowling side and one for the ground, all
    fitted together by going round them in turn (iterative proportional
    fitting). The fitted ground factor only keeps the others honest: what is
    returned is the ground's own runs over the rest of the product.
    """
    cells = [(*key, runs, balls) for key, (_n, runs, balls) in sorted(book.innings.items())
             if balls]
    total = sum(c[4] for c in cells)
    if not total:
        return {}
    prior = PRIOR_INNINGS * total / sum(n for n, _r, balls in book.innings.values() if balls)
    rate: dict[int, float] = dict.fromkeys({c[0] for c in cells}, total / sum(c[5] for c in cells))
    # batting side, bowling side, ground
    factors: list[dict[str, float]] = [dict.fromkeys({c[i] for c in cells}, 1.0) for i in (1, 2, 3)]
    for _ in range(FIT_ROUNDS):
        bat, bowl, at = factors
        got, due = defaultdict(float), defaultdict(float)
        for year, b, w, g, runs, balls in cells:
            got[year] += runs
            due[year] += balls * bat[b] * bowl[w] * at[g]
        for year in rate:
            near = range(year - YEAR_SPAN, year + YEAR_SPAN + 1)
            rate[year] = sum(got[y] for y in near if y in rate) / \
                sum(due[y] for y in near if y in rate)
        for which, factor in enumerate(factors):
            one, two = (f for i, f in enumerate(factors) if i != which)
            i_one, i_two = (i + 1 for i in range(3) if i != which)
            got, due = defaultdict(float), defaultdict(float)
            for c in cells:
                got[c[which + 1]] += c[4]
                due[c[which + 1]] += c[5] * rate[c[0]] * one[c[i_one]] * two[c[i_two]]
            for key in factor:
                factor[key] = (got[key] + prior) / (due[key] + prior)
    bat, bowl, _at = factors
    got, due = defaultdict(float), defaultdict(float)
    for year, b, w, g, runs, balls in cells:
        got[g] += runs
        due[g] += balls * rate[year] * bat[b] * bowl[w]
    return _against_typical({g: (got[g] / due[g], book.grounds[g]["matches"])
                             for g in got if got[g]})


def side(index: float, cut: float, above: str, level: str, below: str) -> str:
    return above if index >= cut else below if index * cut <= 1 else level


def _rate(ratio: tuple[float, float] | None, rule: Rule | None,
          names: tuple[str, str, str]) -> tuple[float | None, str | None]:
    if ratio is None or rule is None or ratio[1] < rule.gate:
        return None, None
    index = round(shrink_log(*ratio, rule.k), 3)
    return index, side(index, rule.cut, *names)


def rate_grounds(fk: str, book: Grounds,
                 rules: tuple[Rule | None, Rule | None] | None = None) -> dict[str, dict]:
    """{VenueKey: GroundRating (§1.5)} for one formatKey. An index is null
    exactly when its label is: below the gate, or without a rule."""
    assist_rule, scoring_rule = rules or RULES[fk]
    assist = assist_ratios(book.grounds) if assist_rule else {}
    scoring = scoring_ratios(book) if scoring_rule else {}
    out = {}
    for key, g in book.grounds.items():
        assist_index, assist_label = _rate(assist.get(key), assist_rule, ("spin", "even", "pace"))
        scoring_index, scoring_label = _rate(scoring.get(key), scoring_rule,
                                             ("high", "par", "low"))
        out[key] = {
            "pace": dict(g["pace"]), "spin": dict(g["spin"]),
            "assist": assist_label, "scoring": scoring_label,
            "assistIndex": assist_index, "scoringIndex": scoring_index,
        }
    return out
