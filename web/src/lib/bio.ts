/** The facts of a player's biodata, in the order a scorecard annual gives them. */
import { yearsBetween } from "./compare";
import type { PlayerHeader } from "./contract/db";
import type { Fmt } from "./contract/pipeline";
import { FORMAT_LABEL, date, plural } from "./format";

export type Fact = { key: string; label: string; value: string; note?: string };

/** "Top order Batter" -> "Top order batter"; abbreviations keep their capitals. */
export function sentence(text: string): string {
  const words = text.split(/(?=[\s-])/).map((w, i) => (i && /^[\s-]?[A-Z][a-z]/.test(w) ? w.toLowerCase() : w));
  const out = words.join("");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** 175 -> "175 cm (5 ft 9 in)". */
export function height(cm: number): string {
  const inches = Math.round(cm / 2.54);
  return `${cm} cm (${Math.floor(inches / 12)} ft ${inches % 12} in)`;
}

const FMTS: Fmt[] = ["test", "odi", "t20i"];

/** The words for a birth or death, and the age between two: from a year alone there is no day to show, and an age could be one out. */
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}/.test(d);
const day = (d: string) => (isDay(d) ? date(d) : d);
const age = (from: string, to: string) => (isDay(from) && isDay(to) ? yearsBetween(from, to) : null);

/** The player's full name: the article's, or Cricsheet's unless that is only initials ("JO Holder"). */
export function fullName(player: Pick<PlayerHeader, "bio" | "fullName">): string | null {
  return player.bio?.fullName ?? (player.fullName && !/^[A-Z]{1,5} /.test(player.fullName) ? player.fullName : null);
}

/** Who the player is. `styles` are our own hand and bowling type, used where the article gives none; `today` is an ISO date. */
export function personFacts(player: PlayerHeader, styles: { batting: string | null; bowling: string | null }, today: string): Fact[] {
  const b = player.bio;
  const born = b?.born ?? player.born;
  const name = fullName(player);
  const years = born ? age(born, b?.died ?? today) : null;
  const facts: (Fact | null)[] = [
    name ? { key: "fullName", label: "Full name", value: name } : null,
    born ? { key: "born", label: "Born", value: day(born), note: b?.died || years === null ? undefined : `${years} years old` } : null,
    b?.birthPlace ? { key: "birthPlace", label: "Birthplace", value: b.birthPlace } : null,
    b?.died ? { key: "died", label: "Died", value: day(b.died), note: years === null ? undefined : `aged ${years}` } : null,
    b?.heightCm ? { key: "height", label: "Height", value: height(b.heightCm) } : null,
    b?.nicknames?.length ? { key: "nicknames", label: b.nicknames.length > 1 ? "Nicknames" : "Nickname", value: b.nicknames.join(", ") } : null,
    b?.role || player.role ? { key: "role", label: "Role", value: sentence((b?.role ?? player.role)!) } : null,
    b?.batting || styles.batting ? { key: "batting", label: "Batting", value: sentence((b?.batting ?? styles.batting)!) } : null,
    b?.bowling || styles.bowling ? { key: "bowling", label: "Bowling", value: sentence((b?.bowling ?? styles.bowling)!) } : null,
  ];
  return facts.filter((f): f is Fact => f !== null);
}

/** The international career: when it ran, and the first and last match in each format. */
export function careerFacts(player: PlayerHeader): Fact[] {
  const b = player.bio;
  const facts: Fact[] = [];
  if (b?.span) facts.push({ key: "span", label: "International career", value: b.span });
  for (const f of FMTS) {
    const d = b?.debuts?.[f];
    if (d) facts.push({ key: `debut-${f}`, label: `${FORMAT_LABEL[f]} debut`, value: date(d.date), note: [d.against ? `v ${d.against}` : null, d.cap ? `cap ${d.cap}` : null].filter(Boolean).join(", ") || undefined });
  }
  for (const f of FMTS) {
    const l = b?.last?.[f];
    if (l) facts.push({ key: `last-${f}`, label: `Latest ${FORMAT_LABEL[f]}`, value: date(l.date), note: l.against ? `v ${l.against}` : undefined });
  }
  return facts;
}

/** "69 times: 21 in Tests, 45 in ODIs and 16 in T20Is"; null when never. */
export function playerOfMatch(counts: Partial<Record<Fmt, number>>): { total: number; text: string } | null {
  const by = FMTS.flatMap((f) => (counts[f] ? [`${counts[f]} in ${FORMAT_LABEL[f]}s`] : []));
  const total = FMTS.reduce((n, f) => n + (counts[f] ?? 0), 0);
  if (!total) return null;
  return { total, text: `${plural(total, "time")}: ${by.length > 1 ? `${by.slice(0, -1).join(", ")} and ${by[by.length - 1]}` : by[0]}` };
}

/** "Wisden Cricketer of the Year (1997)". */
export const awardText = (a: { name: string; years: number[] }): string => (a.years.length ? `${a.name} (${a.years.join(", ")})` : a.name);
