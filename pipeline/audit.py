"""Fact check of a finished build: does every figure add up?

Reads the files in ``data/out`` the way the site's importer does, and works
the figures out again by another route than the one that produced them:

* arithmetic checks, which must never fail: career totals against the innings
  they are made of, the yearly records, the averages and rates, the players
  index, team records against the match list, player innings against the
  match totals, and who-faced-whom against the innings and against itself, seen
  from the batter's side and the bowler's. Nor may a career record shown from Wikipedia be lower than
  what we have counted ourselves;
* source checks, which compare Cricsheet with itself: innings totals against
  the result and the target Cricsheet states separately from the balls. A few
  matches in the source disagree with themselves; those are listed, and only
  an unusual number of them stops the import;
* the career records from Wikipedia (``records.py``), when the build has them:
  that the tables were read in full, and that there are as many as there
  should be. A changed template, or an outage with nothing cached, would
  otherwise pass as careers without hundreds.

``python -m pipeline audit`` writes the outcome into ``manifest.json``
(``quality``), which the site shows on its fact-check page.
"""
from __future__ import annotations

import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from .records import GROWING, our_figures

#: Examples kept per check, for the log and the page.
MAX_EXAMPLES = 60
#: A source check fails the build above this share of matches: that many at
#: once would be a parsing fault of ours, not slips in the source.
SOURCE_LIMIT = 0.02
#: The same for career tables on Wikipedia that lack a figure they should have.
RECORDS_LIMIT = 0.1
#: Share of the players who should have a career record (46% in December 2026).
MIN_RECORDS = 0.3
RATE_SLACK = 0.0051


class Check:
    def __init__(self, key: str, label: str, *, kind: str = "arithmetic", limit: float = 0) -> None:
        self.key, self.label, self.kind, self.limit = key, label, kind, limit
        self.checked = self.failed = 0
        self.examples: list[dict] = []

    def expect(self, ok: bool, detail: str, **where) -> None:
        self.checked += 1
        if not ok:
            self.failed += 1
            if len(self.examples) < MAX_EXAMPLES:
                self.examples.append({"detail": detail, **where})

    @property
    def passed(self) -> bool:
        return self.failed <= (max(3, self.limit * self.checked) if self.limit else 0)

    def to_json(self) -> dict:
        return {"key": self.key, "label": self.label, "kind": self.kind,
                "checked": self.checked, "failed": self.failed, "examples": self.examples}


def _read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _off(want: dict, got: dict) -> str:
    """'runs 100, but 98 from the innings' for each figure that differs."""
    return ", ".join(f"{k} {want[k]}, but {got[k]} worked out again" for k in want if want[k] != got[k])


def _close(a, b, slack: float = RATE_SLACK) -> bool:
    if a is None or b is None:
        return a is b
    return abs(a - b) <= slack


# ---------------------------------------------------------------------------
# Players
# ---------------------------------------------------------------------------
def batting_from_innings(innings: list[dict]) -> dict:
    scores = [i["r"] for i in innings]
    top = max(scores, default=0)
    return {"innings": len(innings), "runs": sum(scores), "balls": sum(i["b"] for i in innings),
            "outs": sum(1 for i in innings if i["out"]), "fours": sum(i["f4"] for i in innings),
            "sixes": sum(i["f6"] for i in innings), "highest": top,
            "hundreds": sum(1 for r in scores if r >= 100),
            "fifties": sum(1 for r in scores if 50 <= r < 100)}


def bowling_from_innings(innings: list[dict]) -> dict:
    best = min(((-i["w"], i["r"]) for i in innings), default=(0, 0))
    return {"innings": len(innings), "balls": sum(i["b"] for i in innings),
            "runs": sum(i["r"] for i in innings), "wickets": sum(i["w"] for i in innings),
            "best": (-best[0], best[1]) if best[0] else None,
            "fiveWickets": sum(1 for i in innings if i["w"] >= 5),
            "fourWickets": sum(1 for i in innings if i["w"] == 4)}


def _rates(overall: dict, batting: bool) -> dict:
    runs, balls = overall["runs"], overall["balls"]
    outs = overall["outs"] if batting else overall["wickets"]
    out = {"avg": runs / outs if outs else None}
    if batting:
        out["sr"] = 100 * runs / balls if balls else 0
    else:
        out["econ"] = 6 * runs / balls if balls else 0
        out["sr"] = balls / outs if outs else None
    return out


def check_player(player: dict, row: dict, matches: dict[str, dict], checks: dict[str, Check],
                 scored: dict, taken: dict) -> None:
    where = {"slug": player["slug"], "name": player["name"]}
    for fmt, payload in player["formats"].items():
        for kind, rebuild, bats in (("batting", batting_from_innings, True),
                                     ("bowling", bowling_from_innings, False)):
            part = payload.get(kind)
            if not part:
                continue
            overall, marks, innings = part["overall"], part["milestones"], part["innings"]
            got = rebuild(innings)
            if kind == "batting":
                want = {k: overall[k] for k in ("innings", "runs", "balls", "outs", "fours", "sixes")}
                want.update({k: marks[k] for k in ("highest", "hundreds", "fifties")})
                index = row["formats"].get(fmt, {}).get("bat") or {}
                shown = (index.get("runs"), index.get("100s"), index.get("50s"), index.get("hs"))
                listed = (want["runs"], want["hundreds"], want["fifties"], want["highest"])
            else:
                best = marks["best"]
                want = {k: overall[k] for k in ("innings", "balls", "runs", "wickets")}
                want.update(best=(best["wickets"], best["runs"]) if best and best["wickets"] else None,
                            fiveWickets=marks["fiveWickets"], fourWickets=marks["fourWickets"])
                index = row["formats"].get(fmt, {}).get("bowl") or {}
                shown = (index.get("wkts"), index.get("runs"), index.get("5w"))
                listed = (want["wickets"], want["runs"], want["fiveWickets"])
            at = {**where, "format": fmt}
            checks["career"].expect(want == got, f"{kind}: {_off(want, got)}", **at)
            checks["index"].expect(shown == listed, f"{kind}: {shown} listed, {listed} in the player file", **at)

            # Every dismissal belongs to a year, a ground and an opponent; the
            # others are exported only above a minimum of balls.
            years = part["byYear"].values()
            third = "outs" if bats else "wickets"
            want_y = {k: overall[k] for k in ("runs", "balls", third)}
            got_y = {k: sum(y[k] for y in years) for k in want_y}
            checks["years"].expect(want_y == got_y, f"{kind}: {_off(want_y, got_y)}", **at)

            # Every ball belongs to an over; a batter out at the other end is out on nobody's ball.
            want_o = {k: overall[k] for k in ("runs", "balls", "fours", "sixes", "dots") + (() if bats else ("wickets",))}
            overs = part["byOver"].values()
            got_o = {k: sum(o[k] for o in overs) for k in want_o}
            checks["overs"].expect(want_o == got_o and (not bats or sum(o["outs"] for o in overs) <= overall["outs"]),
                                   f"{kind}: {_off(want_o, got_o)}", **at)

            if bats and "byBallInOver" in part:
                want_m = {k: overall[k] for k in ("runs", "balls", "fours", "sixes", "dots")}
                for by in ("byBallInOver", "byBallsFaced", "byBallBefore"):
                    parts = part[by].values()
                    got_m = {k: sum(p[k] for p in parts) for k in want_m}
                    # A batter out at the other end is out on nobody's ball.
                    checks["moments"].expect(want_m == got_m and sum(p["outs"] for p in parts) <= overall["outs"],
                                             f"{by}: {_off(want_m, got_m)}", **at)

            if not bats and "byBatterIn" in part:
                want_m = {k: overall[k] for k in ("runs", "balls", "wickets", "fours", "sixes", "dots")}
                got_m = {k: sum(p[k] for p in part["byBatterIn"].values()) for k in want_m}
                checks["moments"].expect(want_m == got_m, f"byBatterIn: {_off(want_m, got_m)}", **at)

            rates = _rates(overall, bats)
            # A bowling strike rate is kept to one decimal, the others to two.
            bad = [k for k, v in rates.items()
                   if not _close(v, overall[k], 0.051 if k == "sr" and not bats else RATE_SLACK)]
            checks["rates"].expect(not bad, f"{kind}: " + ", ".join(
                f"{k} {overall[k]}, but {rates[k]:.3f} worked out again" if rates[k] is not None
                else f"{k} {overall[k]}, but it cannot be worked out" for k in bad), **at)

            for i in innings:
                match = matches.get(i["m"])
                ok = (match is not None and match["formatKey"] == payload.get("formatKey", match["formatKey"])
                      and i["d"] == match["startDate"] and any(t["name"] == i["vs"] for t in match["teams"]))
                checks["innings"].expect(ok, f"{kind} innings of {i['d']} v {i['vs']} does not fit "
                                             f"match {i['m']}", **at)
                if match is None:
                    continue
                # Added up per match and side: a team's batters together cannot
                # outscore it, nor its bowlers take more wickets than fell.
                if bats:
                    scored[(i["m"], i["vs"])] += i["r"]
                else:
                    taken[(i["m"], i["vs"])] += i["w"]


def check_fielding(player: dict, check: Check) -> None:
    """A bowler's caught-and-bowled wickets are the same catches counted from
    the bowling, and nobody fields in more innings than their matches had."""
    for fmt, payload in player["formats"].items():
        f = payload.get("fielding")
        if f is None:       # a build from before fielding
            continue
        at = {"slug": player["slug"], "name": player["name"], "format": fmt}
        per_match = 2 if fmt == "test" else 1
        check.expect(f["innings"] <= per_match * payload["matches"],
                     f"{f['innings']} innings in the field in {payload['matches']} matches", **at)
        if "bowling" in payload:
            want = payload["bowling"]["wicketKinds"].get("caught and bowled", 0)
            check.expect(f["caughtBowled"] == want,
                         f"{f['caughtBowled']} caught and bowled, but {want} in the bowling", **at)
        held = f["catches"] + f["stumpings"]
        check.expect(f["caughtBowled"] <= f["catches"] and f["most"] <= held,
                     f"{held} catches and stumpings, but {f['most']} of them in one innings", **at)


#: A duel's totals, in this order: innings, runs, balls, dots, fours, sixes, wickets.
DUEL = ("innings", "runs", "balls", "dots", "fours", "sixes", "wickets")


def check_duels(player: dict, check: Check, seen: dict) -> None:
    """The bowlers a batter faced in an innings account for all of its balls and
    runs, and only the bowler named in the scorecard has the wicket."""
    where = {"slug": player["slug"], "name": player["name"]}
    for fmt, payload in player["formats"].items():
        at = {**where, "format": fmt}
        duels = payload["duels"]
        met: dict[tuple, list[int]] = defaultdict(lambda: [0, 0, 0, 0])
        outs: dict[tuple, list[tuple[str, str]]] = defaultdict(list)
        for bowler, meetings in duels["faced"].items():
            total = [len(meetings), *(sum(m[i] for m in meetings) for i in range(2, 7)),
                     sum(1 for m in meetings if m[7])]
            seen[(payload["formatKey"], player["id"], bowler)]["faced"] = total
            for mid, no, runs, balls, _dots, fours, sixes, how in meetings:
                met[(mid, no)] = [a + b for a, b in zip(met[(mid, no)], (runs, balls, fours, sixes))]
                if how:
                    outs[(mid, no)].append((bowler, how))
        for batter, total in duels["bowledTo"].items():
            seen[(payload["formatKey"], batter, player["id"])]["bowledTo"] = total
        for i in payload.get("batting", {}).get("innings", ()):
            key = (i["m"], i["inn"])
            want, got = [i["r"], i["b"], i["f4"], i["f6"]], met.get(key, [0, 0, 0, 0])
            check.expect(want == got, f"innings of {i['d']}: runs, balls, fours and sixes {want}, "
                                      f"but {got} from the bowlers faced", **at)
            dismissed = [(i["byId"], i["how"])] if i["byId"] else []
            check.expect(outs.get(key, []) == dismissed, f"innings of {i['d']}: out to {dismissed}, "
                                                         f"but {outs.get(key, [])} from the bowlers faced", **at)
        if "bowling" in payload:
            want_w = payload["bowling"]["overall"]["wickets"]
            got_w = sum(t[6] for t in duels["bowledTo"].values())
            check.expect(want_w == got_w, f"{want_w} wickets, but {got_w} from the batters bowled to", **at)


def check_both_sides(seen: dict, exported: set, check: Check) -> None:
    """A duel reads the same in the batter's file and the bowler's. ``exported``
    holds (formatKey, person) for each player with a file in that format."""
    for (fk, batter, bowler), sides in seen.items():
        if (fk, batter) in exported and (fk, bowler) in exported:
            a, b = sides.get("faced"), sides.get("bowledTo")
            check.expect(a == b, f"{batter} v {bowler}: {dict(zip(DUEL, a or ()))} for the batter, "
                                 f"{dict(zip(DUEL, b or ()))} for the bowler", format=fk)


def check_record(player: dict, check: Check) -> None:
    for fmt, r in player.get("record", {}).get("formats", {}).items():
        due = []
        if r["runs"]:
            due += ["hundreds", "fifties", "highest"]
        if r["wickets"]:
            due += ["bowlAvg", "fiveWickets", "bestWickets"]
        # Left out on purpose where ours is higher (records.settle).
        kept = {"bestWickets" if k == "bestRuns" else k for k in r.get("differs", ())}
        missing = [k for k in due if r[k] is None and k not in kept]
        if due:
            check.expect(not missing, f"no {', '.join(missing)}", slug=player["slug"],
                         name=player["name"], format=fmt)


def check_floor(player: dict, check: Check) -> None:
    """A career only grows: no total laid over ours may be lower than ours.
    (Balls bowled may: they come with the wickets, from the source with more.)"""
    for fmt, r in player.get("record", {}).get("formats", {}).items():
        if r["status"] not in ("fuller", "mixed"):
            continue
        ours = our_figures(player["formats"][fmt])
        low = [f"{name} {r[k]} below our {ours[k]}" for k, name in GROWING.items()
               if k != "balls" and r[k] is not None and ours[k] is not None and r[k] < ours[k]]
        check.expect(not low, ", ".join(low), slug=player["slug"], name=player["name"], format=fmt)


def missing_records(manifest: dict, players: int) -> str | None:
    """Why the career records cannot be the whole set, for a build that asked for them."""
    asked = any(s["id"] == "wikipedia" for s in manifest["provenance"]["sources"])
    found = manifest.get("quality", {}).get("records", {}).get("players", 0)
    if asked and found < MIN_RECORDS * players:
        return f"only {found} of {players} players have a career record from Wikipedia"
    return None


def check_sides(matches: dict[str, dict], scored: dict, taken: dict, check: Check) -> None:
    for (mid, vs), runs in sorted(scored.items()):
        total = sum(i["runs"] for i in matches[mid]["innings"] if i["team"] != vs)
        check.expect(runs <= total, f"batters against {vs} made {runs} of a total of {total}", match=mid)
    for (mid, vs), wickets in sorted(taken.items()):
        fell = sum(i["wickets"] for i in matches[mid]["innings"] if i["team"] == vs)
        check.expect(wickets <= fell, f"bowlers took {wickets} of the {fell} {vs} wickets", match=mid)


# ---------------------------------------------------------------------------
# Matches and teams
# ---------------------------------------------------------------------------
def expected_margin(match: dict) -> tuple[str, int] | None:
    """The margin the innings totals imply, as Cricsheet states it, or None
    when totals alone cannot say (rain rules, awards, super overs, fewer than
    two sides batted)."""
    result, innings = match["result"], match["innings"]
    winner = result["winner"]
    if result["type"] != "win" or not winner or result["method"] or len(innings) < 2:
        return None
    totals: Counter = Counter()
    for i in innings:
        totals[i["team"]] += i["runs"]
    others = [t for t in totals if t != winner]
    if len(others) != 1 or winner not in totals:
        return None
    lead = totals[winner] - totals[others[0]]
    batted = Counter(i["team"] for i in innings)
    if match["format"] == "test" and batted[winner] == 1 and batted[others[0]] == 2 \
            and innings[-1]["team"] == others[0]:
        return "innings", lead
    if innings[-1]["team"] == winner:
        return "wickets", 10 - innings[-1]["wickets"]
    return "runs", lead


def check_match(match: dict, results: Check, targets: Check) -> None:
    margin = expected_margin(match)
    by = match["result"]["by"]
    if margin and by:
        kind, value = margin
        stated = ("innings", by.get("runs", 0)) if by.get("innings") else \
            ("runs", by["runs"]) if "runs" in by else ("wickets", by.get("wickets"))
        ok = stated == margin
        if kind == "wickets" and stated[0] == "wickets" and stated[1] is not None:
            # A side can bat short (a player injured or absent), which leaves
            # fewer wickets in hand than ten less those that fell.
            ok = 0 <= value - stated[1] <= 2
        results.expect(ok, f"{match['result']['text']}, but the totals say by {value} "
                           f"{'runs and an innings' if kind == 'innings' else kind}",
                       match=match["id"], date=match["startDate"])
    if match["result"]["type"] == "tie" and not match["result"]["method"] and len(match["innings"]) == 2:
        a, b = (i["runs"] for i in match["innings"])
        results.expect(a == b, f"tied, but the totals are {a} and {b}", match=match["id"],
                       date=match["startDate"])
    if match["format"] != "test" and not match["result"]["method"] and len(match["innings"]) == 2:
        first, second = match["innings"]
        if second["target"] and second["target"]["overs"] == match["scheduledOvers"]:
            want = second["target"]["runs"]
            targets.expect(want == first["runs"] + 1, f"target {want}, but the first innings made "
                           f"{first['runs']}", match=match["id"], date=match["startDate"])


def check_team(team: dict, by_team: dict[tuple, list[dict]], check: Check) -> None:
    for fmt, payload in team["formats"].items():
        rows = by_team.get((team["id"], payload["formatKey"]), [])
        count: Counter = Counter()
        for m in rows:
            kind = m["result"]["type"]
            count["won" if kind == "win" and m["result"]["winnerId"] == team["id"] else
                  "lost" if kind == "win" else
                  {"tie": "tied", "draw": "drawn"}.get(kind, "noResult")] += 1
        got = {"matches": len(rows), **{k: count[k] for k in ("won", "lost", "tied", "drawn", "noResult")}}
        want = {k: payload["record"][k] for k in got}
        check.expect(want == got, _off(want, got), team=team["id"], format=fmt)


def coverage(matches: dict[str, dict]) -> dict[str, dict]:
    """How many official matches the data holds, per formatKey.

    Cricsheet gives most matches their official number (men's T20I no. 3752),
    so the numbers missing between the first and the latest one held are
    matches the data does not have.
    """
    by_key: dict[str, dict[int, str]] = defaultdict(dict)
    unnumbered: Counter = Counter()
    for m in matches.values():
        number = m.get("matchTypeNumber")
        if isinstance(number, int) and number > 0:
            by_key[m["formatKey"]][number] = m["startDate"]
        else:
            unnumbered[m["formatKey"]] += 1
    out = {}
    for fk, held in sorted(by_key.items()):
        first, last = min(held), max(held)
        out[fk] = {"held": len(held), "official": last - first + 1, "firstNumber": first,
                   "lastNumber": last, "firstDate": held[first], "lastDate": held[last],
                   "unnumbered": unnumbered[fk]}
    return out


# ---------------------------------------------------------------------------
# The whole check
# ---------------------------------------------------------------------------
def audit(root: Path) -> tuple[list[Check], dict[str, dict]]:
    checks = {c.key: c for c in (
        Check("career", "Career totals equal the sum of the innings"),
        Check("years", "Career totals equal the sum of the years"),
        Check("overs", "Career totals equal the sum of the overs of the innings"),
        Check("moments", "The balls of an over, of an innings and after each kind of ball add up to the career"),
        Check("rates", "Averages, strike rates and economy rates follow from the totals"),
        Check("index", "Player lists show the same figures as the profiles"),
        Check("innings", "Every innings belongs to a match on that date against that team"),
        Check("sides", "Players' runs and wickets fit within their match totals"),
        Check("duels", "Batter against bowler: the balls, runs and wickets add up to the innings"),
        Check("fielding", "Catches fit the bowling figures and the innings in the field"),
        Check("teams", "Team records equal a recount of the match list"),
        Check("floor", "No career record is lower than our own count"),
        Check("results", "Match totals agree with the stated result", kind="source", limit=SOURCE_LIMIT),
        Check("targets", "The target is one more than the first innings", kind="source",
              limit=SOURCE_LIMIT),
        Check("records", "Career tables on Wikipedia were read in full", kind="records",
              limit=RECORDS_LIMIT),
    )}
    matches = {m["id"]: m for m in _read(root / "matches.json")["matches"]}
    scored: dict = defaultdict(int)
    taken: dict = defaultdict(int)
    duels: dict = defaultdict(dict)
    exported: set = set()
    for row in _read(root / "players.json")["players"]:
        player = _read(root / "players" / f"{row['slug']}.json")
        check_player(player, row, matches, checks, scored, taken)
        check_duels(player, checks["duels"], duels)
        check_fielding(player, checks["fielding"])
        exported.update((f["formatKey"], player["id"]) for f in player["formats"].values())
        check_record(player, checks["records"])
        check_floor(player, checks["floor"])
    check_sides(matches, scored, taken, checks["sides"])
    check_both_sides(duels, exported, checks["duels"])
    by_team: dict[tuple, list[dict]] = defaultdict(list)
    for match in matches.values():
        for team in match["teams"]:
            by_team[(team["id"], match["formatKey"])].append(match)
    for team in _read(root / "teams" / "index.json")["teams"]:
        check_team(_read(root / "teams" / f"{team['id']}.json"), by_team, checks["teams"])
    for match in matches.values():
        check_match(match, checks["results"], checks["targets"])
    return list(checks.values()), coverage(matches)


def audit_build(root: Path, now: datetime | None = None) -> list[Check]:
    """Run every check and store the outcome in the build's manifest."""
    from .export import write_json
    checks, held = audit(root)
    manifest = _read(root / "manifest.json")
    manifest["quality"] = {
        **manifest.get("quality", {}),
        "checkedAt": (now or datetime.now(timezone.utc)).isoformat(timespec="seconds"),
        "checks": [c.to_json() for c in checks],
        "coverage": held,
    }
    write_json(root / "manifest.json", manifest, pretty=True)
    return checks
