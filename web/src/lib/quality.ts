/** The fact check of a build (manifest.quality), arranged for the /fact-check page. */
import { FORMAT_KEYS, type Fmt, type FormatKey, type Quality, type QualityCoverage, type RecordStatus } from "./contract/pipeline";

/** Our names for the figures compared (pipeline/records.py, COMPARED). */
export const FIGURE_LABEL: Record<string, string> = {
  matches: "matches", runs: "runs", hundreds: "hundreds", fifties: "fifties", highest: "highest score", batAvg: "batting average",
  balls: "balls bowled", wickets: "wickets", bowlAvg: "bowling average", fiveWickets: "five-wicket hauls",
  bestWickets: "wickets in the best bowling", bestRuns: "runs in the best bowling",
};

/** What a comparison can find, in the order it is shown. */
export const RECORD_GROUPS: { key: string; label: string; statuses: RecordStatus[]; color: string; shows: string }[] = [
  { key: "agree", label: "Same figures", statuses: ["agrees"], color: "var(--chart-1)", shows: "Our figures, which are also Wikipedia's." },
  { key: "full", label: "Wikipedia has more matches", statuses: ["fuller", "only"], color: "var(--chart-3)", shows: "The full record from Wikipedia, with how many matches we have ball by ball." },
  { key: "mixed", label: "Both miss some matches", statuses: ["mixed"], color: "repeating-linear-gradient(45deg, var(--chart-3) 0 3px, color-mix(in oklab, var(--chart-3) 45%, var(--surface)) 3px 5px)", shows: "The higher of the two figures, because a career total only grows. The true total can be higher still." },
  { key: "behind", label: "Wikipedia not up to date", statuses: ["behind"], color: "var(--chart-6)", shows: "Our figures, which are newer." },
  { key: "off", label: "They disagree", statuses: ["differs", "conflict"], color: "var(--chart-2)", shows: "Our figures, which can be traced to every innings." },
  { key: "unusable", label: "Wikipedia's table is incomplete", statuses: ["unusable"], color: "var(--line-strong)", shows: "Our figures. The table is missing figures or contradicts itself." },
];

const FORMATS: Fmt[] = ["test", "odi", "t20i"];

export function recordGroups(records: NonNullable<Quality["records"]>) {
  return FORMATS.filter((f) => records.formats[f]).map((format) => {
    const counts = records.formats[format]!;
    const groups = RECORD_GROUPS.map((g) => ({ ...g, count: g.statuses.reduce((s, k) => s + (counts[k] ?? 0), 0) }));
    return { format, groups, total: groups.reduce((s, g) => s + g.count, 0) };
  });
}

export function coverageRows(coverage: NonNullable<Quality["coverage"]>): { key: FormatKey; c: QualityCoverage }[] {
  return FORMAT_KEYS.flatMap((key) => (coverage[key] ? [{ key, c: coverage[key] }] : []));
}

/** The headline counts; null when the build was not checked. */
export function totals(q: Quality | null) {
  if (!q?.checks && !q?.records) return null;
  const checks = q.checks ?? [];
  const rows = q.records ? recordGroups(q.records) : [];
  return {
    checked: checks.reduce((s, c) => s + c.checked, 0),
    wrongSums: checks.filter((c) => c.kind === "arithmetic").reduce((s, c) => s + c.failed, 0),
    players: q.records?.players ?? 0,
    careers: rows.reduce((s, r) => s + r.total, 0),
    disagree: rows.reduce((s, r) => s + r.groups.filter((g) => g.key === "off").reduce((n, g) => n + g.count, 0), 0),
  };
}
