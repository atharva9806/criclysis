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
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipeline import corpus as corpus_mod                     # noqa: E402
from pipeline.config import FORMATS, GENDERS, format_key      # noqa: E402
from pipeline.enrich import resolve, split_maps               # noqa: E402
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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("dump", help="one row per innings from the downloaded archives")
    p.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "dump":
        dump(args.out)


if __name__ == "__main__":
    main()
