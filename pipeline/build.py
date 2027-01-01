"""Build the dataset: every file in docs/ARCHITECTURE.md §1.2 except the
win-probability models (``winprob``) and the replays (``replays``).

One streaming pass over the archives feeds four books at once:

* an :class:`Aggregator` per formatKey (players, cohorts),
* the match rows (``matches.json``),
* the ground book (``venues.json``),
* the team book (``teams/``).

A cheaper pass before it (:func:`corpus.scan`) settles what needs the whole
corpus: VenueKeys and which player names are ambiguous.
"""
from __future__ import annotations

import logging
import os
import subprocess
import time
from collections import Counter, defaultdict
from pathlib import Path

from . import corpus as corpus_mod
from .aggregate import Aggregator
from .bio import Career, Played, check_player_bios, check_team_bio, editions_played, finals_played
from .config import (BOWLING_TYPES, FORMATS, GENDERS, PHASES, ROOT, SCHEMA_VERSION,
                     SOURCES, THRESHOLDS, format_key)
from .enrich import resolve, split_maps
from .export import _gender_of, export_players, write_json
from .fingerprint import fingerprint, generated_at
from .matches import build_match_row, sort_key
from .names import display_name
from .records import NOTHING, Found, log_tally, records_for_build
from .replay import featured_ranks
from .sources.cricsheet import archive_path, iter_raw, load_register, parse_match
from .teams import TeamBook
from .venues import NO_HOME, TEAM_HOME, VenueBook

log = logging.getLogger(__name__)

T = THRESHOLDS

#: formatKey order used for every keyed object in the output.
FORMAT_KEYS = [format_key(fmt, g) for g in GENDERS for fmt in FORMATS]


def git_sha7() -> str:
    """The commit being built, for manifest.buildId ('local' if unknown)."""
    sha = os.environ.get("GITHUB_SHA", "")
    if not sha:
        try:
            sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True,
                                 text=True, timeout=10, check=True).stdout.strip()
        except (OSError, subprocess.SubprocessError):
            sha = ""
    return sha[:7] or "local"


class Builder:
    """Feeds matches into every book; then writes the files."""

    def __init__(self, corpus, *, styles: dict | None = None, hands: dict | None = None) -> None:
        """``styles`` and ``hands`` map person ids to bowling type and batting hand."""
        self.corpus = corpus
        self.styles = styles or {}
        self.hands = hands or {}
        self.aggregators: dict[str, Aggregator] = {}
        self.matches: list[dict] = []
        self.venues = VenueBook(corpus.venues)
        self.teams = TeamBook(self.styles)
        # Person ids the corpus files under both genders. A person has one
        # gender, so only one of their records can be exported; where each
        # side played is kept for the warning that says which.
        self.dual_gender = {pid for pid, genders in corpus.id_genders.items() if len(genders) > 1}
        self.appearances: dict[str, list[tuple[str, str, str, str, str]]] = defaultdict(list)
        # (gender, person id) -> format -> their matches, for the biodata.
        self.played: dict[tuple[str, str], dict[str, list[Played]]] = defaultdict(lambda: defaultdict(list))

    def aggregator(self, fmt: str, gender: str) -> Aggregator:
        fk = format_key(fmt, gender)
        agg = self.aggregators.get(fk)
        if agg is None:
            agg = Aggregator(fmt, styles=self.styles, hands=self.hands, gender=gender)
            self.aggregators[fk] = agg
        return agg

    def add(self, fmt: str, match_id: str, raw: dict) -> None:
        info = raw.get("info", {})
        gender = info.get("gender", "male")
        venues = self.corpus.venues
        key = venues.key(info.get("venue", ""), info.get("city"))
        match, deliveries = parse_match(raw, match_id, fmt, venue_key=key,
                                        country=venues.country(info.get("venue", ""),
                                                               info.get("city")))
        self.aggregator(fmt, gender).add_match(match, deliveries)
        row = build_match_row(raw, match_id, fmt, venue_key=key, country=match.country)
        self._note_appearances(fmt, match, deliveries, row)
        self.matches.append(row)
        figures = self.teams.add(row, deliveries)
        self.venues.add(row, figures.bowling_totals())

    def _note_appearances(self, fmt: str, match, deliveries, row: dict) -> None:
        """Who was in each side, from the XIs and the deliveries. For the persons
        filed under both genders also as (gender, format, match id, name, team)."""
        seen: dict[str, tuple[str, str]] = {}
        for team, squad in match.players.items():
            for name in squad:
                if pid := match.registry.get(name):
                    seen.setdefault(pid, (name, team))
        for d in deliveries:
            for pid, name, team in ((d.batter_id, d.batter, d.batting_team),
                                    (d.non_striker_id, d.non_striker, d.batting_team),
                                    (d.bowler_id, d.bowler, d.bowling_team)):
                if pid and pid not in seen:
                    seen[pid] = (name, team)
        for pid, (name, team) in seen.items():
            against = next((t["name"] for t in row["teams"] if t["name"] != team), "")
            self.played[match.gender, pid][fmt].append(Played(row["startDate"], row["endDate"], team, against))
            if pid in self.dual_gender:
                self.appearances[pid].append((match.gender, fmt, match.match_id, name, team))

    def _warn_unplaced(self) -> None:
        """Name the grounds without a country and the teams without a home, whose
        matches drop out of every home, away and country figure (venues.py)."""
        grounds = Counter(row["venueKey"] for row in self.matches if not row["country"])
        if grounds:
            log.warning("venues: %d of %d matches have no country; add the ground or its city to "
                        "pipeline/venues.py: %s", sum(grounds.values()), len(self.matches),
                        "; ".join(f"{key or 'no ground given'} ({n})" for key, n in grounds.most_common(20)))
        teams = Counter(t["name"] for row in self.matches for t in row["teams"]
                        if t["name"] not in TEAM_HOME and t["name"] not in NO_HOME)
        if teams:
            log.warning("venues: no home country for %s; add it to TEAM_HOME in pipeline/venues.py",
                        ", ".join(f"{name} ({n} matches)" for name, n in teams.most_common(20)))

    def _warn_dual_gender(self, index: list[dict]) -> None:
        """Name each person filed under both genders, with where each side
        played, so a refresh log explains the record that export kept."""
        kept = {row["id"]: row["gender"] for row in index}
        for pid in sorted(self.appearances):
            sides: dict[str, list[tuple[str, str, str, str]]] = defaultdict(list)
            for gender, fmt, mid, name, team in self.appearances[pid]:
                sides[gender].append((fmt, mid, name, team))
            if len(sides) < 2:
                continue
            parts = []
            for gender in sorted(sides):
                rows = sides[gender]
                names = " / ".join(sorted({name for _f, _m, name, _t in rows}))
                teams = ", ".join(sorted({team for _f, _m, _n, team in rows if team}))
                by_fmt = []
                for fmt in FORMATS:
                    mids = sorted((mid for f, mid, _n, _t in rows if f == fmt),
                                  key=lambda m: (len(m), m))
                    if mids:
                        more = f" and {len(mids) - 10} more" if len(mids) > 10 else ""
                        by_fmt.append(f"{fmt} {', '.join(mids[:10])}{more}")
                balls = sum(r.bat_overall.balls + r.bowl_overall.balls
                            for agg in self.aggregators.values() if agg.gender == gender
                            for r in [agg.players.get(pid)] if r is not None)
                parts.append(f"{gender} as {names} ({teams}): {len(rows)} "
                             f"match{'es' if len(rows) != 1 else ''} ({'; '.join(by_fmt)}), "
                             f"{balls} balls faced or bowled")
            outcome = (f"players.json keeps the {kept[pid]} record (export keeps the side with "
                       "more balls)" if pid in kept else
                       "neither side reaches the export gates, so players.json has neither")
            log.warning("person %s is filed under both genders: %s. Only one record can be "
                        "exported: %s.", pid, "; and ".join(parts), outcome)

    def _show_known_names(self, metadata: dict, names: dict[str, str]) -> None:
        """The name each player is shown by, the same in every format."""
        latest: dict[str, tuple[str, str]] = {}
        for agg in self.aggregators.values():
            for pid, seen in agg.names.items():
                latest[pid] = max(latest.get(pid, seen), seen)
        known = {pid: display_name(name, full=metadata.get(pid, {}).get("fullName") or "",
                                   known=names.get(pid) or "")
                 for pid, (_date, name) in latest.items()}
        for agg in self.aggregators.values():
            agg.known_as = known
        for row in self.matches:
            row["playerOfMatch"] = [{**p, "name": known.get(p["id"], p["name"])}
                                    for p in row["playerOfMatch"]]

    def careers(self, wikipedia: Found) -> dict[str, Career]:
        """What we hold on each player with biodata, to check it with."""
        out = {}
        for pid in wikipedia.bios:
            gender = _gender_of(pid, {fk: (agg, agg.players[pid]) for fk, agg in self.aggregators.items()
                                      if pid in agg.players})
            out[pid] = Career(gender, self.played[gender, pid], wikipedia.records.get(pid),
                              self.hands.get(pid, ""), self.styles.get(pid, ""))
        return out

    # ------------------------------------------------------------------
    def person_ids(self) -> set[str]:
        """The players export will write: a batting or bowling record in some format."""
        return {pid for agg in self.aggregators.values() for pid, r in agg.players.items()
                if r.has_batting() or r.has_bowling()}

    def last_played(self) -> dict[str, str]:
        """Person id -> date of their latest innings, for the players export will write."""
        out: dict[str, str] = {}
        for agg in self.aggregators.values():
            for pid, r in agg.players.items():
                out[pid] = max(out.get(pid, ""), r.career_span()[1])
        return {pid: out[pid] for pid in self.person_ids()}

    def sides(self) -> dict[str, tuple[str, str]]:
        """Team id -> name and gender, for every side that has played."""
        return {t["id"]: (t["name"], row["gender"]) for row in self.matches for t in row["teams"]}

    def write(self, out_dir: Path, *, metadata: dict, provenance: dict, fingerprint_payload: dict,
              generated: str, build_id: str, pretty: bool = False,
              photos: dict[str, dict] | None = None,
              wikipedia: Found = NOTHING) -> dict:
        out_dir.mkdir(parents=True, exist_ok=True)
        self.aggregators = {fk: self.aggregators[fk] for fk in FORMAT_KEYS
                            if fk in self.aggregators}
        ratings = self.venues.ratings()
        self._show_known_names(metadata, wikipedia.names)
        for fk, agg in self.aggregators.items():
            agg.finalise()
            agg.add_ground_splits(ratings.get(fk, {}))

        bios, counts = check_player_bios(wikipedia.bios, self.careers(wikipedia), self.matches)
        if bios:
            log.info("biodata: of %d players, %s", len(bios),
                     ", ".join(f"{n} {what}" for what, n in sorted(counts.items())) or "nothing left out")
        for key, ours in (("batting", self.hands), ("bowling", self.styles)):
            if odd := [f"{bio['source']['title']} ({bio[key]} / {ours.get(pid, '')})"
                       for pid, bio in wikipedia.bios.items() if key in bio and key not in bios[pid]]:
                log.info("biodata: our playing style differs from the article's, %s: %s", key, "; ".join(odd))
        players = export_players(self.aggregators, metadata, out_dir, pretty=pretty, photos=photos,
                                 records=wikipedia.records, bios=bios)
        self._warn_dual_gender(players["index"])
        self._warn_unplaced()

        ranks = featured_ranks((row["id"], row["startDate"], row["event"]) for row in self.matches)
        for row in self.matches:
            row["featuredRank"] = ranks.get(row["id"])
        self.matches.sort(key=sort_key, reverse=True)
        write_json(out_dir / "matches.json",
                   {"schemaVersion": SCHEMA_VERSION, "matches": self.matches}, pretty=pretty)

        write_json(out_dir / "venues.json", self.venues.to_json(FORMAT_KEYS), pretty=pretty)

        teams_dir = out_dir / "teams"
        teams_dir.mkdir(parents=True, exist_ok=True)
        for stale in teams_dir.glob("*.json"):
            stale.unlink()
        index, files = self.teams.files(self.aggregators, players["slugs"], self.venues)
        write_json(teams_dir / "index.json", index, pretty=pretty)
        finals, editions = finals_played(self.matches), editions_played(self.matches)
        for tid, payload in files.items():
            if tid in wikipedia.teams:
                payload["bio"], wrong = check_team_bio(wikipedia.teams[tid], tid, payload["gender"],
                                                       finals, editions)
                for text in wrong:
                    log.info("biodata: %s, %s", tid, text)
            write_json(teams_dir / f"{tid}.json", payload, pretty=pretty)

        write_json(out_dir / "fingerprint.json", fingerprint_payload, pretty=True)
        manifest = self.manifest(player_count=len(players["index"]), provenance=provenance,
                                 fingerprint_payload=fingerprint_payload,
                                 generated=generated, build_id=build_id)
        if wikipedia.records:
            # The rest of `quality` is added by the audit (audit.py).
            manifest["quality"] = {"records": players["tally"].to_json()}
            log_tally(players["tally"])
        write_json(out_dir / "manifest.json", manifest, pretty=True)
        return {"players": len(players["index"]), "matches": len(self.matches),
                "teams": len(files), "venues": len(self.venues.stats),
                "playerFileBytes": players["bytes"]}

    def manifest(self, *, player_count: int, provenance: dict, fingerprint_payload: dict,
                 generated: str, build_id: str) -> dict:
        formats = {}
        for fk, agg in self.aggregators.items():
            spec = FORMATS[agg.fmt]
            summary = agg.summary()
            formats[fk] = {
                "formatKey": fk, "format": agg.fmt, "gender": agg.gender,
                "label": spec["label"], "archive": spec["archive"],
                "innings_limit": spec["innings_limit"],
                "balls_per_innings": spec["balls_per_innings"],
                "white_ball": spec["white_ball"],
                **{k: summary[k] for k in ("matches", "deliveries", "players", "venues",
                                           "bowlersMissingStyle", "firstDate", "lastDate")},
            }
        return {
            "schemaVersion": SCHEMA_VERSION,
            "buildId": build_id,
            "generated": generated,
            "fingerprint": fingerprint_payload["combined"],
            "playerCount": player_count,
            "matchCount": len(self.matches),
            "formats": formats,
            "phases": {fmt: [{"key": k, "from": s, "to": e, "label": lbl}
                             for k, s, e, lbl in PHASES[fmt]] for fmt in FORMATS},
            "bowlingTypes": BOWLING_TYPES,
            "thresholds": {
                "minBallsSplit": T.min_balls_split,
                "minBallsClaim": T.min_balls_claim,
                "minBallsCohort": T.min_balls_cohort,
                "minBallsBowledSplit": T.min_balls_bowled_split,
                "minBallsBowledClaim": T.min_balls_bowled_claim,
                "minBallsBowledCohort": T.min_balls_bowled_cohort,
                "strengthPercentile": T.strength_pct,
                "weaknessPercentile": T.weakness_pct,
                "teamMinMatches": T.team_min_matches,
                "venueMinInnings": T.venue_min_innings,
            },
            "sources": SOURCES,
            "provenance": provenance,
        }


def archive_paths(formats, archives: dict[str, Path] | None = None) -> dict[str, Path]:
    return {fmt: (archives or {}).get(fmt) or archive_path(fmt) for fmt in formats}


def build_dataset(out_dir: Path, *, formats=tuple(FORMATS), genders=tuple(GENDERS),
                  archives: dict[str, Path] | None = None, styles_file: Path | None = None,
                  limit_matches: int | None = None, only_ids: set[str] | None = None,
                  corpus=None, extra_sources: list[dict] | None = None,
                  sha: str | None = None, pretty: bool = False,
                  register: dict[str, str] | None = None, photos: bool = False,
                  records: bool = False) -> dict:
    """Build every players/matches/teams/venues file into ``out_dir``.

    ``register`` maps ESPNcricinfo ids to Cricsheet ids; by default it is
    Cricsheet's people register if `fetch` downloaded it, else empty.
    ``photos`` adds player photos from Wikimedia Commons (``photos.py``) and
    ``records`` full career records from Wikipedia (``records.py``), the
    build's only network access; both fall back to their cache, or to none,
    and never fail the build.
    """
    started = time.time()
    paths = archive_paths(formats, archives)
    for fmt, path in paths.items():
        if not path.exists():
            raise FileNotFoundError(
                f"{path} not found - run `python -m pipeline fetch --formats {fmt}` first")
    if corpus is None:
        # Scan every archive, whatever is being built, so VenueKeys and
        # name ambiguity match the other commands; when the caller names the
        # archives, those are the corpus.
        scan_paths = archives if archives else archive_paths(FORMATS)
        corpus = corpus_mod.scan(formats=tuple(scan_paths), archives=scan_paths)

    # Metadata by person id, over the whole corpus (both genders).
    register = load_register() if register is None else register
    metadata, stats = resolve(corpus, extra_file=styles_file, register=register)
    styles, hands = split_maps(metadata)
    log.info("styles: %s", stats)

    builder = Builder(corpus, styles=styles, hands=hands)
    for fmt in formats:
        log.info("building %s (%s)", fmt, ", ".join(genders))
        count = 0
        for match_id, raw in iter_raw(fmt, limit=limit_matches, gender=genders, path=paths[fmt]):
            if only_ids is not None and match_id not in only_ids:
                continue
            builder.add(fmt, match_id, raw)
            count += 1
            if count % 1000 == 0:
                log.info("  %s: %d matches", fmt, count)

    # Before the photos: an infobox also names the picture it shows.
    wikipedia, wikipedia_source = NOTHING, []
    if records:
        wikipedia = records_for_build(builder.last_played(), register, teams=builder.sides())
        wikipedia_source = [{
            "id": "wikipedia", "used": bool(wikipedia.records),
            "note": f"Career records of {len(wikipedia.records)} players and biodata of "
                    f"{len(wikipedia.bios)} players and {len(wikipedia.teams)} teams from their English "
                    "Wikipedia infoboxes (CC BY-SA 4.0), found through Wikidata's ESPNcricinfo player id "
                    "(P2697) and compared with the ball-by-ball figures; shown only where they "
                    "cover more matches and contradict nothing"}]

    photo_map: dict[str, dict] = {}
    photo_sources: list[dict] = []
    if photos:
        from .photos import photos_for_build
        photo_map, _photo_stats = photos_for_build(builder.person_ids(), register, portraits=wikipedia.images)
        photo_sources = [{
            "id": "wikimedia", "used": bool(photo_map),
            "note": f"Photos of {len(photo_map)} players from Wikimedia Commons, found through "
                    "Wikidata's ESPNcricinfo player id (P2697) and Cricsheet's people register; "
                    "only CC0, public domain, CC BY, CC BY-SA and GODL-India images, each credited with its "
                    "author and licence"}]

    provenance = {
        "sources": [
            {"id": "cricsheet", "used": True,
             "note": "Ball-by-ball data for every split on the site (ODC-By 1.0)"},
            {"id": "playermeta", "used": bool(styles),
             "note": "Bowling styles and batting hands from data/player_styles.csv "
                     "and data/styles.csv, joined by Cricsheet id"
                     + (" through Cricsheet's people register" if register else "")
                     + ", or by name only where the name is unique, on one row, "
                       "and the row's country is a team the player played for"},
            *photo_sources,
            *wikipedia_source,
            *(extra_sources or []),
        ],
        "enrichment": stats,
        "dataset": "live",
        "identity": {"ambiguousNames": len(corpus.ambiguous_names()),
                     "stylesSkippedAmbiguous": stats["rejectedAmbiguousName"],
                     "resolvedById": stats["resolvedById"],
                     "resolvedByName": stats["resolvedByName"],
                     "rejected": stats["rejected"]},
    }
    fp = fingerprint({p.name: p for p in paths.values()})
    generated = generated_at(list(paths.values()))
    build_id = f"{generated}-{sha or git_sha7()}"
    summary = builder.write(out_dir, metadata=metadata, provenance=provenance,
                            fingerprint_payload=fp, generated=generated,
                            build_id=build_id, pretty=pretty, photos=photo_map,
                            wikipedia=wikipedia)
    for agg in builder.aggregators.values():
        log.info("  %s", agg.summary())
    log.info("wrote %s to %s in %.1fs", summary, out_dir, time.time() - started)
    return summary
