"""Team analysis: ``teams/index.json`` and ``teams/<teamId>.json`` (§1.7).

A team is a Cricsheet team name plus a gender, so India's men and India's
women are different teams ("india-m", "india-w"). Every figure comes from the
match rows in ``matches.json``, the ball-by-ball deliveries and the players'
innings logs; the definitions are in docs/ARCHITECTURE.md §1.10.

Two things are only known once every match has been read: which matches fall in
the recent window (it ends at the newest match in the build) and how each
ground is rated. So :class:`TeamBook` keeps a few sums per match and adds them
up in :meth:`TeamBook.files`, once over all matches and once over the recent
ones, with the same code.
"""
from __future__ import annotations

import calendar
from collections import defaultdict

from .config import BOWLING_TYPES, FORMATS, PHASES, TEAM_RECENT_MONTHS, format_key
from .grounds import ASSIST, SCORING
from .ids import team_label
from .matches import first_innings_total
from .venues import venue_type

TOP_VENUES = 40
TOP_PLAYERS = 15
RECENT = 10

#: The counts in a phase row or a bowling-type row, in this order.
COUNTS = ("innings", "balls", "runs", "wickets", "dots", "fours", "sixes")


def new_record() -> dict:
    return {"matches": 0, "won": 0, "lost": 0, "tied": 0, "drawn": 0, "noResult": 0}


def outcome_for(row: dict, team: str) -> str:
    result = row["result"]
    if result["type"] == "win":
        return "won" if result["winner"] == team else "lost"
    return {"tie": "tied", "draw": "drawn"}.get(result["type"], "noResult")


def add_outcome(record: dict, outcome: str) -> None:
    record["matches"] += 1
    record[outcome] += 1


def win_pct(won: int, decided: int) -> float | None:
    return round(100.0 * won / decided, 2) if decided else None


def finish_record(record: dict) -> dict:
    """Add winPct = 100·won/(won+lost+tied+drawn); no-results don't count."""
    decided = record["won"] + record["lost"] + record["tied"] + record["drawn"]
    return {**{k: record[k] for k in new_record()}, "winPct": win_pct(record["won"], decided)}


def months_before(date: str, months: int) -> str:
    """The same day ``months`` earlier, or that month's last day if it is
    shorter: 24 months before 2028-02-29 is 2026-02-28."""
    year, month, day = (int(x) for x in date.split("-"))
    year, month = divmod(year * 12 + month - 1 - months, 12)
    month += 1
    return f"{year:04d}-{month:02d}-{min(day, calendar.monthrange(year, month)[1]):02d}"


def _counts() -> list[int]:
    return [0] * len(COUNTS)


def _table() -> defaultdict[str, list[int]]:
    return defaultdict(_counts)


def _add_counts(into: dict[str, list[int]], rows: dict[str, list[int]]) -> None:
    for key, counts in rows.items():
        total = into[key]
        for i, n in enumerate(counts):
            total[i] += n


class MatchFigures:
    """One match's balls summed per side: by phase and by bowling type."""

    __slots__ = ("phases", "types")

    def __init__(self, deliveries, styles: dict[str, str]) -> None:
        # (side, team) -> phase or bowling type -> COUNTS
        self.phases: dict[tuple[str, str], dict[str, list[int]]] = {}
        self.types: dict[tuple[str, str], dict[str, list[int]]] = {}
        seen: set[tuple] = set()
        for d in deliveries:
            self._add_phase(d, seen)
            bowling_type = styles.get(d.bowler_id)
            if bowling_type:
                self._add_type(d, bowling_type, seen)

    @staticmethod
    def _row(tables: dict, side: str, team: str, key: str, innings: int, seen: set) -> list[int]:
        """The counts for one side's phase or type; its innings on first sight."""
        table = tables.get((side, team))
        if table is None:
            table = tables[(side, team)] = _table()
        row = table[key]
        if (side, key, innings) not in seen:
            seen.add((side, key, innings))
            row[0] += 1
        return row

    def _add_phase(self, d, seen: set) -> None:
        """Team totals, extras included (§1.10 'Phase rows')."""
        wickets = d.team_wickets if d.wickets else 0
        for side, team in (("batting", d.batting_team), ("bowling", d.bowling_team)):
            row = self._row(self.phases, side, team, d.phase, d.innings, seen)
            row[2] += d.runs_total
            row[3] += wickets
            if d.is_legal:
                row[1] += 1
                if d.runs_total == 0:
                    row[4] += 1
            if d.runs_batter == 4:
                row[5] += 1
            elif d.runs_batter == 6:
                row[6] += 1

    def _add_type(self, d, bowling_type: str, seen: set) -> None:
        """The batter's figures for the batting side, the bowler's for the
        bowling side (§1.10 'Bowling-type rows')."""
        wicket = 1 if d.wickets and d.credited_wicket is not None else 0
        four, six = d.runs_batter == 4, d.runs_batter == 6
        bat = self._row(self.types, "batting", d.batting_team, bowling_type, d.innings, seen)
        bowl = self._row(self.types, "bowling", d.bowling_team, bowling_type, d.innings, seen)
        if d.is_batter_ball:
            bat[1] += 1
            bat[4] += 1 if d.is_dot else 0
        bat[2] += d.runs_batter
        if d.is_legal:
            bowl[1] += 1
            bowl[4] += 1 if d.runs_total == 0 else 0
        bowl[2] += d.runs_batter + d.wides + d.noballs
        for row in (bat, bowl):
            row[3] += wicket
            row[5] += four
            row[6] += six

    def bowling_totals(self) -> dict[str, list[int]]:
        """Bowling type -> COUNTS over both sides: what a ground is rated from."""
        out = _table()
        for (side, _team), table in self.types.items():
            if side == "bowling":
                _add_counts(out, table)
        return out


class _TeamFormat:
    """One team's sums in one format, over whichever matches are added."""

    def __init__(self) -> None:
        self.record = new_record()
        self.by_year: dict[str, dict] = defaultdict(new_record)
        self.h2h: dict[str, dict] = {}
        self.venue_type: dict[str, dict] = {k: new_record()
                                            for k in ("home", "away", "neutral", "unknown")}
        self.bat_first_chase = {"battingFirst": new_record(), "chasing": new_record()}
        self.toss = {"won": new_record(), "lost": new_record()}
        self.decisions = {"bat": new_record(), "field": new_record()}
        self.venues: dict[str, dict] = {}
        self.phases = {"batting": _table(), "bowling": _table()}
        self.types = {"batting": _table(), "bowling": _table()}
        self.ground_assist = {k: new_record() for k in ASSIST}
        self.ground_scoring = {k: new_record() for k in SCORING}
        # Completed first innings: [n, runs], made batting first and conceded.
        self.first_innings = {"scored": [0, 0], "conceded": [0, 0]}
        self.matches: list[tuple[str, str]] = []      # (endDate, id)
        self.first = ""
        self.last = ""

    def add(self, row: dict, side: int, figures: MatchFigures, rating: dict | None) -> None:
        """Add one match, seen from ``row["teams"][side]``."""
        teams = row["teams"]
        name = teams[side]["name"]
        opponent = teams[1 - side] if len(teams) == 2 else None
        batting_first = row["innings"][0]["team"] if row["innings"] else None
        first_total = first_innings_total(row)
        outcome = outcome_for(row, name)
        add_outcome(self.record, outcome)
        add_outcome(self.by_year[row["startDate"][:4]], outcome)
        add_outcome(self.venue_type[venue_type(name, opponent["name"] if opponent else "",
                                               row["country"])], outcome)
        if opponent:
            h2h = self.h2h.setdefault(opponent["id"], {
                "opponent": opponent["name"], "last": ("", ""), **new_record()})
            add_outcome(h2h, outcome)
            h2h["last"] = max(h2h["last"], (row["endDate"], row["id"]))
        if batting_first:
            key = "battingFirst" if batting_first == name else "chasing"
            add_outcome(self.bat_first_chase[key], outcome)
        toss = row["toss"]
        if toss["winner"]:
            add_outcome(self.toss["won" if toss["winner"] == name else "lost"], outcome)
            if toss["winner"] == name and toss["decision"] in self.decisions:
                add_outcome(self.decisions[toss["decision"]], outcome)

        venue = self.venues.setdefault(row["venueKey"], {
            "record": new_record(), "firstN": 0, "firstRuns": 0})
        add_outcome(venue["record"], outcome)
        if first_total is not None:
            if batting_first == name:
                venue["firstN"] += 1
                venue["firstRuns"] += first_total
            made = self.first_innings["scored" if batting_first == name else "conceded"]
            made[0] += 1
            made[1] += first_total
        if rating:
            if rating["assist"]:
                add_outcome(self.ground_assist[rating["assist"]], outcome)
            if rating["scoring"]:
                add_outcome(self.ground_scoring[rating["scoring"]], outcome)

        for which in ("batting", "bowling"):
            _add_counts(self.phases[which], figures.phases.get((which, name), {}))
            _add_counts(self.types[which], figures.types.get((which, name), {}))

        self.matches.append((row["endDate"], row["id"]))
        if not self.first or row["startDate"] < self.first:
            self.first = row["startDate"]
        self.last = max(self.last, row["endDate"])


class TeamBook:
    """Every team's record. Feed it the matches, then ask for the files."""

    def __init__(self, styles: dict[str, str] | None = None) -> None:
        """``styles`` maps person ids to bowling types."""
        self.styles = styles or {}
        self.entries: list[tuple[dict, MatchFigures]] = []

    def add(self, row: dict, deliveries=()) -> MatchFigures:
        """Add one matches.json row and the match's parsed deliveries."""
        figures = MatchFigures(deliveries, self.styles)
        self.entries.append((row, figures))
        return figures

    def window(self) -> tuple[str, str]:
        """(from, to) of the recent window: it ends on the newest start date
        in the build and opens TEAM_RECENT_MONTHS earlier, both included."""
        to = max((row["startDate"] for row, _f in self.entries), default="")
        return (months_before(to, TEAM_RECENT_MONTHS), to) if to else ("", "")

    def _sum(self, ratings: dict, since: str = "") -> dict[str, dict]:
        """team id -> {"name", "gender", "formats": {format: _TeamFormat}} over
        the matches that started on or after ``since``."""
        teams: dict[str, dict] = {}
        for row, figures in self.entries:
            if row["startDate"] < since:
                continue
            rating = ratings.get(row["formatKey"], {}).get(row["venueKey"])
            for side, team in enumerate(row["teams"]):
                entry = teams.setdefault(team["id"], {
                    "name": team["name"], "gender": row["gender"], "formats": {}})
                tf = entry["formats"].get(row["format"])
                if tf is None:
                    tf = entry["formats"][row["format"]] = _TeamFormat()
                tf.add(row, side, figures, rating)
        return teams

    # ------------------------------------------------------------------
    @staticmethod
    def _innings_by_team(aggregator) -> dict[str, tuple[dict, dict]]:
        """team -> (person id -> batting innings, person id -> bowling innings)."""
        out: dict[str, tuple[dict, dict]] = defaultdict(
            lambda: (defaultdict(list), defaultdict(list)))
        for pid, record in (aggregator.players.items() if aggregator else ()):
            for which, innings in enumerate((record.bat_innings, record.bowl_innings)):
                for i in innings:
                    out[i.team][which][pid].append(i)
        return out

    @staticmethod
    def _players(innings: tuple[dict, dict], aggregator, slugs: dict[str, str],
                 since: str = "") -> tuple[list, list]:
        """(top batters, top bowlers) of one team, over innings since a date."""
        batters, bowlers = [], []
        for pid, every in innings[0].items():
            bat = [i for i in every if i.date >= since] if since else every
            if bat:
                batters.append({
                    "playerId": pid, "name": aggregator.players[pid].name, "slug": slugs.get(pid),
                    "innings": len(bat), "runs": sum(i.runs for i in bat),
                    "balls": sum(i.balls for i in bat), "outs": sum(1 for i in bat if i.out),
                    "hundreds": sum(1 for i in bat if i.runs >= 100),
                    "fifties": sum(1 for i in bat if 50 <= i.runs < 100),
                    "highest": max(i.runs for i in bat),
                })
        for pid, every in innings[1].items():
            bowl = [i for i in every if i.date >= since] if since else every
            if bowl:
                bowlers.append({
                    "playerId": pid, "name": aggregator.players[pid].name, "slug": slugs.get(pid),
                    "innings": len(bowl), "balls": sum(i.balls for i in bowl),
                    "runsConceded": sum(i.runs for i in bowl),
                    "wickets": sum(i.wickets for i in bowl),
                    "fiveWickets": sum(1 for i in bowl if i.wickets >= 5),
                })
        batters.sort(key=lambda r: (-r["runs"], r["balls"], r["playerId"]))
        bowlers.sort(key=lambda r: (-r["wickets"], r["runsConceded"], r["playerId"]))
        return batters[:TOP_PLAYERS], bowlers[:TOP_PLAYERS]

    @staticmethod
    def _sections(fmt: str, tf: _TeamFormat, top: tuple[list, list]) -> dict:
        """TeamSections: what a team file has both all-time and recent."""
        h2h = sorted(tf.h2h.items(), key=lambda kv: (-kv[1]["matches"], kv[0]))
        toss_won, toss_lost = tf.toss["won"], tf.toss["lost"]
        labels = {k: lbl for k, _s, _e, lbl in PHASES[fmt]}

        def rows(table: dict, key_name: str, order, extra=lambda key: {}) -> list[dict]:
            return [{key_name: key, **extra(key), **dict(zip(COUNTS, table[key]))}
                    for key in order if key in table]

        return {
            "headToHead": [
                {"opponentId": opp_id, "opponent": h["opponent"],
                 "lastMatchId": h["last"][1], "lastDate": h["last"][0], **finish_record(h)}
                for opp_id, h in h2h],
            "venueType": {k: finish_record(r) for k, r in tf.venue_type.items()},
            "batFirstChase": {k: finish_record(r) for k, r in tf.bat_first_chase.items()},
            "toss": {
                "won": toss_won["matches"], "lost": toss_lost["matches"],
                "winPctWonToss": finish_record(toss_won)["winPct"],
                "winPctLostToss": finish_record(toss_lost)["winPct"],
                "decisions": {k: finish_record(r) for k, r in tf.decisions.items()},
            },
            "phases": {side: rows(tf.phases[side], "phase", labels, lambda p: {"label": labels[p]})
                       for side in ("batting", "bowling")},
            "topBatters": top[0],
            "topBowlers": top[1],
            "battingVsType": rows(tf.types["batting"], "type", BOWLING_TYPES),
            "bowlingByType": rows(tf.types["bowling"], "type", BOWLING_TYPES),
            "groundAssist": {k: finish_record(r) for k, r in tf.ground_assist.items()},
            "groundScoring": {k: finish_record(r) for k, r in tf.ground_scoring.items()},
            "firstInnings": {k: {"n": n, "avg": round(runs / n, 1) if n else None}
                             for k, (n, runs) in tf.first_innings.items()},
        }

    def _format_payload(self, name: str, gender: str, fmt: str, tf: _TeamFormat,
                        recent: _TeamFormat | None, window: tuple[str, str], innings,
                        aggregator, slugs: dict, venue_book) -> dict:
        fk = format_key(fmt, gender)
        venues = sorted(tf.venues.items(), key=lambda kv: (-kv[1]["record"]["matches"], kv[0]))
        since, to = window
        return {
            "formatKey": fk,
            "span": {"first": tf.first, "last": tf.last},
            "record": finish_record(tf.record),
            "byYear": [{"year": y, **finish_record(r)} for y, r in sorted(tf.by_year.items())],
            **self._sections(fmt, tf, self._players(innings, aggregator, slugs)),
            "venues": [{
                "venueKey": key,
                "name": key.partition("|")[0],
                "city": venue_book.index.city(key) if venue_book else "",
                "country": venue_book.country(key) if venue_book else "",
                "firstInnings": venue_book.first_innings(key, fk) if venue_book
                else {"n": 0, "avg": None},
                "teamFirstInnings": {"n": v["firstN"],
                                     "avg": round(v["firstRuns"] / v["firstN"], 1)
                                     if v["firstN"] else None},
                "record": finish_record(v["record"]),
            } for key, v in venues[:TOP_VENUES]],
            "recentMatchIds": [mid for _d, mid in sorted(tf.matches, reverse=True)[:RECENT]],
            "recent": {
                "months": TEAM_RECENT_MONTHS, "from": since, "to": to,
                "record": finish_record(recent.record),
                **self._sections(fmt, recent, self._players(innings, aggregator, slugs, since)),
            } if recent else None,
        }

    def files(self, aggregators: dict | None = None, slugs: dict | None = None,
              venue_book=None) -> tuple[dict, dict[str, dict]]:
        """(teams/index.json, {team id: teams/<id>.json}).

        ``aggregators`` (by formatKey) supply the top batters and bowlers,
        ``slugs`` (by person id) their pages, ``venue_book`` the ground context
        and ratings.
        """
        ratings = venue_book.ratings() if venue_book else {}
        window = self.window()
        teams = self._sum(ratings)
        recent = self._sum(ratings, window[0])
        aggregators = aggregators or {}
        innings = {fk: self._innings_by_team(agg) for fk, agg in aggregators.items()}
        index = []
        files: dict[str, dict] = {}
        for tid in sorted(teams):
            entry = teams[tid]
            name, gender = entry["name"], entry["gender"]
            formats = {}
            for fmt in FORMATS:
                if fmt not in entry["formats"]:
                    continue
                fk = format_key(fmt, gender)
                formats[fmt] = self._format_payload(
                    name, gender, fmt, entry["formats"][fmt],
                    recent.get(tid, {}).get("formats", {}).get(fmt), window,
                    innings.get(fk, {}).get(name, ({}, {})), aggregators.get(fk),
                    slugs or {}, venue_book)
            label = team_label(name, gender)
            files[tid] = {"schemaVersion": 2, "id": tid, "name": name,
                          "gender": gender, "label": label, "formats": formats}
            index.append({
                "id": tid, "name": name, "gender": gender, "label": label,
                "formats": {fmt: {**p["record"], "first": p["span"]["first"],
                                  "last": p["span"]["last"]}
                            for fmt, p in formats.items()},
            })
        return {"schemaVersion": 2, "teams": index}, files
