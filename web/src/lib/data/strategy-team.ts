import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { players, traits } from "@/db/schema";
import type { H2HRow, MatchupPlan, MatchupSide, PlanPeriod, TeamPage } from "@/lib/contract/db";
import type { Fmt, FormatKey, PersonId } from "@/lib/contract/pipeline";
import { cached } from "./cache";
import { getHeadToHead, getTeam } from "./teams";
import { fmtOfKey, toTraitRow } from "./rows";

/** How many of a side's leading batters and bowlers the plan lists. */
const LEADING = 8;

function toSide(t: TeamPage, period: PlanPeriod): MatchupSide {
  const { id, name, label } = t.team;
  const base = { id, name, label, form: t.recent };
  const { recent, ...all } = t.detail;
  const from = period === "recent" ? recent : { ...all, record: t.record, from: t.span.first ?? "", to: t.span.last ?? "" };
  if (!from) return { ...base, figures: null };
  return {
    ...base,
    figures: {
      record: from.record,
      first: from.from,
      last: from.to,
      headToHead: from.headToHead,
      venueType: from.venueType,
      batFirstChase: from.batFirstChase,
      toss: from.toss,
      phases: from.phases,
      topBatters: from.topBatters,
      // All of them, so a bowling type can be matched to the bowlers who bowl it.
      topBowlers: from.topBowlers,
      battingVsType: from.battingVsType,
      bowlingByType: from.bowlingByType,
      groundAssist: from.groundAssist,
      groundScoring: from.groundScoring,
      firstInnings: from.firstInnings,
    },
  };
}

/** Each player's bowling type and most unusual weakness per discipline, in one query. */
async function loadPeople(ids: PersonId[], fk: FormatKey): Promise<MatchupPlan["people"]> {
  if (!ids.length) return {};
  const rows = await db
    .select({ id: players.sourceId, bowlingType: players.bowlingType, trait: traits })
    .from(players)
    .leftJoin(traits, and(eq(traits.playerId, players.id), eq(traits.formatKey, fk), eq(traits.kind, "weakness")))
    .where(inArray(players.sourceId, ids));
  const out: MatchupPlan["people"] = {};
  for (const { id, bowlingType, trait } of rows) {
    const p = (out[id] ??= { bowlingType: bowlingType || null, weakness: {} });
    if (!trait) continue;
    const kept = p.weakness[trait.discipline];
    if (!kept || trait.rank < kept.rank) p.weakness[trait.discipline] = toTraitRow(trait);
  }
  return out;
}

/**
 * A fixture plan from both sides' stored summaries, for the last two years or
 * for all time. Nothing is computed here: lib/teamplan.ts works out the rates
 * and picks the findings. `period` falls back to "all" when the build has no
 * recent figures yet.
 */
async function loadMatchupPlan(teamId: string, oppId: string, fmt: Fmt, wanted: PlanPeriod): Promise<MatchupPlan | null> {
  const [team, opp, h2h] = await Promise.all([getTeam(teamId, fmt), getTeam(oppId, fmt), getHeadToHead(teamId, oppId, fmt)]);
  // getTeam falls back to a team's most-played format. A plan is built only
  // when both teams have the requested format (and the same gender), so every
  // section, the head to head and every link use that one formatKey.
  if (!team || !opp || fmtOfKey(team.formatKey) !== fmt || team.formatKey !== opp.formatKey || h2h.formatKey !== team.formatKey) return null;
  const fk = team.formatKey;
  const hasRecent = team.detail.recent !== undefined && opp.detail.recent !== undefined;
  const period = hasRecent ? wanted : "all";
  const span = team.detail.recent ?? opp.detail.recent ?? null;

  const sides = { team: toSide(team, period), opponent: toSide(opp, period) };
  const meetingsIn = (rows: H2HRow[] | undefined) => rows?.find((h) => h.opponentId === oppId) ?? null;

  // Every listed player, plus all leading bowlers for the bowling-type match-ups.
  const ids = Object.values(sides).flatMap((s) => [...(s.figures?.topBatters.slice(0, LEADING) ?? []), ...(s.figures?.topBowlers ?? [])].map((p) => p.playerId));
  return {
    formatKey: fk,
    period,
    hasRecent,
    window: hasRecent && span ? { months: span.months, from: span.from, to: span.to } : null,
    ...sides,
    headToHead: { recent: meetingsIn(team.detail.recent?.headToHead), all: h2h.summary },
    meetings: h2h.matches.slice(0, 6),
    people: await loadPeople([...new Set(ids)], fk),
  };
}

export const buildMatchupPlan = cached("buildMatchupPlan", loadMatchupPlan);
