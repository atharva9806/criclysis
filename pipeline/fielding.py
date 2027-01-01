"""How a player's catching compares with others who do the same job.

Cricsheet names who took each catch, stumping and run-out. It does not record
dropped catches, runs saved, where anyone stood or who kept wicket, so this is
a count of what the scorecards credit, not a rating of fielding skill.

Players are ranked per innings in the field, because a Test side can be out
there twice: keepers by catches and stumpings, everyone else by catches. The
two are never ranked together: a keeper is next to the bat for every ball.
"""
from __future__ import annotations

from .config import THRESHOLDS
from .metrics.player import FieldingRecord
from .stats import median, percentile_of

T = THRESHOLDS


def is_keeper(role: str, record: FieldingRecord) -> bool | None:
    """True for a wicketkeeper, False for a fielder, None for someone who has
    done both jobs.

    The listed role decides. Only a keeper can stump, so a stumping makes a
    keeper of a player with no listed role; one listed as something else has
    kept at times, and nobody can say which catches were taken with the gloves.
    """
    if role.lower().startswith("wicketkeeper"):
        return True
    if not record.stumpings:
        return False
    return None if role else True


def _rate(record: FieldingRecord, keeper: bool) -> float:
    return (record.dismissals if keeper else record.catches) / record.innings


class FieldingCohort:
    """Everyone in one formatKey with enough innings in the field, by job."""

    def __init__(self, players: dict, metadata: dict) -> None:
        self.roles = {pid: metadata.get(pid, {}).get("role", "") for pid in players}
        rates: dict[bool, list[float]] = {True: [], False: []}
        for pid, player in players.items():
            keeper = is_keeper(self.roles[pid], player.fielding)
            if keeper is not None and player.fielding.innings >= T.min_innings_fielded:
                rates[keeper].append(_rate(player.fielding, keeper))
        self.rates = {job: sorted(values) for job, values in rates.items()}

    def payload(self, player_id: str, record: FieldingRecord) -> dict:
        """FormatPayload.fielding (docs/ARCHITECTURE.md §1.4)."""
        keeper = is_keeper(self.roles.get(player_id, ""), record)
        out = {
            "innings": record.innings, "catches": record.catches,
            "caughtBowled": record.caught_bowled, "stumpings": record.stumpings,
            "runOuts": record.run_outs, "most": record.most,
            "keeper": keeper is True, "rank": None,
        }
        if keeper is not None and record.innings >= T.min_innings_fielded:
            rates = self.rates[keeper]
            if len(rates) >= T.min_fielding_cohort:
                out["rank"] = {
                    "percentile": round(percentile_of(rates, _rate(record, keeper)), 1),
                    "median": round(median(rates), 3), "players": len(rates),
                }
        return out
