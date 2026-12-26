#!/usr/bin/env python3
"""Evidence for the ground ratings (pipeline/grounds.py).

    python scripts/analysis/ground_ratings.py dump --out ground_innings.csv
    python scripts/analysis/ground_ratings.py report ground_innings.csv

``dump`` reads the downloaded Cricsheet archives and writes one row per
innings: where and when it was played, who batted and bowled, and the balls,
runs and wickets of the pace and the spin bowlers. ``report`` needs only that
file. It asks whether a rating worked out from one half of a ground's matches
says anything about the other half, which is what justifies (or rules out) the
constants in ``grounds.RATINGS``. The figures quoted in docs/ARCHITECTURE.md
§1.10 and on the site's method page come from here.
"""
from __future__ import annotations

import argparse
import csv
import math
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipeline import corpus as corpus_mod                     # noqa: E402
from pipeline.config import FORMATS, GENDERS, format_key      # noqa: E402
from pipeline.enrich import resolve, split_maps               # noqa: E402
from pipeline.grounds import (RULES, Grounds, Rule, assist_ratios, rate_grounds,    # noqa: E402
                              scoring_ratios, shrink_log, side)
from pipeline.matches import innings_rows                     # noqa: E402
from pipeline.sources.cricsheet import iter_raw, load_register, parse_match  # noqa: E402
from pipeline.styles import family                            # noqa: E402

FIELDS = ["fk", "match", "date", "venue", "country", "innings", "batting", "bowling",
          "runs", "balls", "wickets", "paceBalls", "paceRuns", "paceWickets",
          "spinBalls", "spinRuns", "spinWickets"]


def dump(out: Path) -> None:
    corpus = corpus_mod.scan()
    styles, _hands = split_maps(resolve(corpus, register=load_register())[0])
    with out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(FIELDS)
        for fmt in FORMATS:
            for mid, raw in iter_raw(fmt, gender=tuple(GENDERS)):
                info = raw["info"]
                venue, city = info.get("venue", ""), info.get("city")
                match, deliveries = parse_match(
                    raw, mid, fmt, venue_key=corpus.venues.key(venue, city),
                    country=corpus.venues.country(venue, city))
                rows = innings_rows(raw, match.gender)
                sums: dict[int, list[int]] = {}
                for d in deliveries:
                    fam = family(styles.get(d.bowler_id, ""))
                    if not fam:
                        continue
                    s = sums.setdefault(d.innings, [0] * 6)
                    at = 0 if fam == "pace" else 3
                    s[at] += d.is_legal
                    s[at + 1] += d.runs_batter + d.wides + d.noballs
                    s[at + 2] += d.credited_wicket is not None
                numbers = [i + 1 for i, inn in enumerate(raw.get("innings", []))
                           if not inn.get("super_over")]
                for number, inn in zip(numbers, rows):
                    bowling = next((t for t in match.teams if t != inn["team"]), "")
                    writer.writerow([
                        format_key(fmt, match.gender), mid, match.date, match.venue_key,
                        match.country, number, inn["team"], bowling,
                        inn["runs"] - inn["penaltyRuns"], inn["balls"], inn["wickets"],
                        *sums.get(number, [0] * 6)])


# ---------------------------------------------------------------------------
# The report
# ---------------------------------------------------------------------------
SPLITS = 40
SHUFFLES = 1000
#: Rules tried where RULES has none: the same format's, or men's Tests at the
#: strength that maximum likelihood gives.
TRIAL = {"test-m": (None, Rule(k=25, gate=8, cut=1.04)),
         "odi-w": RULES["odi-m"], "t20i-w": RULES["t20i-m"]}
FULL_MEMBERS = {"India", "Australia", "England", "South Africa", "Pakistan", "New Zealand",
                "West Indies", "Sri Lanka", "Bangladesh", "Zimbabwe", "Ireland", "Afghanistan"}
KNOWN = ["MA Chidambaram Stadium", "Shere Bangla National Stadium", "Galle International Stadium",
         "Eden Gardens", "Wankhede Stadium", "M Chinnaswamy Stadium", "R Premadasa Stadium",
         "Melbourne Cricket Ground", "Sydney Cricket Ground", "Brisbane Cricket Ground", "WACA",
         "Perth Stadium", "Lord's", "Headingley", "The Oval", "Trent Bridge", "Old Trafford",
         "Wanderers Stadium", "SuperSport Park", "Newlands", "Basin Reserve", "Hagley Oval",
         "Sheikh Zayed Stadium", "Sharjah Cricket Stadium", "Dubai International Cricket Stadium",
         "National Stadium|Karachi", "Gaddafi Stadium", "Kensington Oval", "Providence Stadium",
         "Nassau County International Cricket Stadium"]


def load(path: Path) -> dict[str, list[dict]]:
    """formatKey -> matches in date order, each with its innings rows."""
    out: dict[str, dict[str, dict]] = defaultdict(dict)
    with path.open(encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if not r["venue"]:
                continue
            m = out[r["fk"]].setdefault(r["match"], {"date": r["date"], "venue": r["venue"],
                                                     "innings": []})
            m["innings"].append({k: r[k] if k in ("batting", "bowling") else int(r[k])
                                 for k in FIELDS[6:]})
    return {fk: sorted(ms.values(), key=lambda m: m["date"]) for fk, ms in out.items()}


def book_of(matches, *, teams: bool = True) -> Grounds:
    """The build's sums. Without ``teams`` every side has one name, so the
    scoring norm is the year's alone."""
    book = Grounds()
    for m in matches:
        g = book.ground(m["venue"])
        g["matches"] += any(i["balls"] for i in m["innings"])
        for i in m["innings"]:
            book.add_innings(m["venue"], int(m["date"][:4]), i["batting"] if teams else "",
                             i["bowling"] if teams else "", i["runs"], i["balls"])
            for fam in ("pace", "spin"):
                for k in ("balls", "runs", "wickets"):
                    g[fam][k] += i[fam + k.capitalize()]
    return book


def runs_per_wicket_ratios(matches) -> dict[str, tuple[float, float]]:
    """Tests score by runs per wicket: scoring_ratios with wickets for balls."""
    return scoring_ratios(book_of([{**m, "innings": [{**i, "balls": i["wickets"]}
                                                     for i in m["innings"]]} for m in matches]))


def halves(matches, rng: random.Random | None):
    """Each ground's matches cut in two: at random, or earlier and later."""
    by_ground = defaultdict(list)
    for m in matches:
        by_ground[m["venue"]].append(m)
    first, second = [], []
    for ms in by_ground.values():
        cut = (len(ms) + 1) // 2
        if rng:
            ms = rng.sample(ms, len(ms))
            cut = len(ms) // 2 + (rng.randrange(2) if len(ms) % 2 else 0)
        first += ms[:cut]
        second += ms[cut:]
    return first, second


def labels(ratios, rule: Rule) -> dict[str, int]:
    """1, 0 or -1 for each ground that clears the gate."""
    return {v: side(round(shrink_log(r, n, rule.k), 3), rule.cut, 1, 0, -1)
            for v, (r, n) in ratios.items() if n >= rule.gate}


def gap(marked: dict[str, int], other, swap=None) -> float | None:
    """How far apart the two labels are in the other half: the ratio of their
    pooled ratios. ``swap`` relabels the grounds of the other half."""
    sums = {1: [0.0, 0.0], -1: [0.0, 0.0]}
    for v, mark in marked.items():
        r_n = other.get(swap.get(v, v) if swap else v)
        if mark and r_n:
            sums[mark][0] += math.log(r_n[0]) * r_n[1]
            sums[mark][1] += r_n[1]
    if not (sums[1][1] and sums[-1][1]):
        return None
    return math.exp(sums[1][0] / sums[1][1] - sums[-1][0] / sums[-1][1])


def evaluate(matches, ratios_of, rule: Rule, seed: int = 1) -> str:
    """One line: labels from one half against the other half's play."""
    rng = random.Random(seed)
    everything = labels(ratios_of(matches), rule)

    def score(pairs):
        gaps = [g for g in (gap(m, o) for m, o in pairs) if g]
        right = total = 0
        for marked, other in pairs:
            for v, mark in marked.items():
                if mark and v in other:
                    total += 1
                    right += (other[v][0] > 1) == (mark > 0)
        if not gaps:
            return None
        mean = math.exp(sum(math.log(g) for g in gaps) / len(gaps))
        # Chance: hand each ground another ground's second half.
        beaten = tried = 0
        names = sorted({v for m, _o in pairs for v in m})
        for _ in range(SHUFFLES):
            swap = dict(zip(names, rng.sample(names, len(names))))
            by_luck = [g for g in (gap(m, o, swap) for m, o in pairs) if g]
            if by_luck:
                tried += 1
                beaten += math.exp(sum(math.log(g) for g in by_luck) / len(by_luck)) >= mean
        return mean, right, total, beaten / tried if tried else float("nan")

    def pair(rng_or_none):
        a, b = halves(matches, rng_or_none)
        return labels(ratios_of(a), rule), ratios_of(b)

    parts = []
    for name, pairs in (("random halves", [pair(rng) for _ in range(SPLITS)]),
                        ("earlier -> later", [pair(None)])):
        s = score(pairs)
        n = Counter(mark for m, _o in pairs for mark in m.values())
        size = f"{n[1] / len(pairs):.1f} v {n[-1] / len(pairs):.1f} grounds"
        parts.append(f"{name}: {size}, " + ("cannot be tested" if s is None else
                     f"gap x{s[0]:.3f}, right side {s[1] / s[2]:.0%} ({s[1] / len(pairs):.1f} of "
                     f"{s[2] / len(pairs):.1f}), p={s[3]:.3f}"))
    n = Counter(everything.values())
    return "\n      ".join([*parts, f"all matches: {n[1]} / {n[0]} / {n[-1]} of "
                                    f"{sum(n.values())} grounds past the gate"])


def report(path: Path) -> None:
    data = load(path)
    for fk in RULES:
        matches = data.get(fk, [])
        print(f"\n== {fk}: {len(matches)} matches, {len({m['venue'] for m in matches})} grounds")
        assist, scoring = RULES[fk]
        for name, rule, trial, ratios_of in (
                ("assist (spin / even / pace)", assist, TRIAL.get(fk, (None, None))[0],
                 lambda ms: assist_ratios(book_of(ms).grounds)),
                ("scoring (high / par / low)", scoring, TRIAL.get(fk, (None, None))[1],
                 runs_per_wicket_ratios if fk.startswith("test")
                 else lambda ms: scoring_ratios(book_of(ms)))):
            used = rule or trial
            if used is None:
                print(f"  {name}: not rated, too few matches to test")
                continue
            print(f"  {name}{'' if rule else ' NOT RATED, tried with'} k={used.k:g} "
                  f"gate={used.gate:g} cut={used.cut:g}\n      "
                  + evaluate(matches, ratios_of, used))

    print("\n== Why the scoring norm knows the teams: labels at grounds where most matches are"
          "\n   between full members, by years alone and by years and teams")
    for fk in ("odi-m", "t20i-m", "t20i-w"):
        rule = RULES[fk][1]
        full = Counter()
        for m in data[fk]:
            full[m["venue"]] += 1 if all({i["batting"], i["bowling"]} <= FULL_MEMBERS
                                         for i in m["innings"]) else -1
        for name, teams in (("years", False), ("years and teams", True)):
            marks = labels(scoring_ratios(book_of(data[fk], teams=teams)), rule)
            n = Counter(mark for v, mark in marks.items() if full[v] > 0)
            print(f"  {fk} {name}: high {n[1]}, par {n[0]}, low {n[-1]}")

    print("\n== Well-known grounds: assist index and label (harmonic wickets), "
          "scoring index and label (matches)")
    rated = {fk: rate_grounds(fk, book_of(data[fk])) for fk in RULES if fk in data}
    for key in KNOWN:
        cells = []
        for fk, grounds in rated.items():
            g = grounds.get(key)
            if g and (g["assist"] or g["scoring"]):
                p, s = g["pace"]["wickets"], g["spin"]["wickets"]
                cells.append(f"{fk} {g['assistIndex']} {g['assist']} ({p * s / (p + s):.0f}) "
                             f"{g['scoringIndex']} {g['scoring']}")
        print(f"  {key}: " + (" | ".join(cells) or "not rated"))
    for fk, grounds in rated.items():
        for index in ("assistIndex", "scoringIndex"):
            order = sorted((g[index], v) for v, g in grounds.items() if g[index])
            if order:
                print(f"  {fk} {index} lowest {order[:8]}\n    highest {order[:-9:-1]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("dump", help="one row per innings from the downloaded archives")
    p.add_argument("--out", type=Path, required=True)
    p = sub.add_parser("report", help="how well ratings predict matches they have not seen")
    p.add_argument("csv", type=Path)
    args = parser.parse_args()
    if args.command == "dump":
        dump(args.out)
    else:
        report(args.csv)


if __name__ == "__main__":
    main()
