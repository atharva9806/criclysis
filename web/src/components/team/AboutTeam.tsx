/** Who a team is and what it has won: biodata, world titles, finals and its most decorated players, over every format. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { Fact } from "@/lib/bio";
import type { FinalRow, TeamAbout } from "@/lib/contract/db";
import { formatKey, type Gender, type TeamBio, type Tournament } from "@/lib/contract/pipeline";
import { FORMAT_LABEL, date, formatKeyLabel, int, plural } from "@/lib/format";
import { teamMark } from "@/lib/teams/flags";
import { BioCredit } from "@/components/BioCredit";
import { FactList } from "@/components/PlayerBioSection";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { Flag } from "@/components/broadcast/Flag";
import { Section } from "@/components/data";
import { Badge } from "@/components/ui";

const FMTS = ["test", "odi", "t20i"] as const;
const FINALS_SHOWN = 8;

/** The captains, one line for each person. */
export function captainText(c: NonNullable<TeamBio["captains"]>): string {
  if (c.all) return c.all;
  const by = new Map<string, string[]>();
  for (const f of FMTS) {
    const who = c[f];
    if (who) by.set(who, [...(by.get(who) ?? []), FORMAT_LABEL[f]]);
  }
  const [only] = by;
  return by.size === 1 && only[1].length === 3 ? only[0] : [...by].map(([who, formats]) => `${who} (${formats.join(", ")})`).join("; ");
}

export function teamFacts(bio: TeamBio | null): Fact[] {
  if (!bio) return [];
  const captains = bio.captains && captainText(bio.captains);
  const all: (Fact | null)[] = [
    bio.nicknames?.length ? { key: "nicknames", label: bio.nicknames.length > 1 ? "Nicknames" : "Nickname", value: bio.nicknames.join(", ") } : null,
    captains ? { key: "captain", label: captains.includes(";") ? "Captains" : "Captain", value: captains } : null,
    bio.coach ? { key: "coach", label: "Coach", value: bio.coach } : null,
    bio.association ? { key: "association", label: "Run by", value: bio.association } : null,
    bio.iccStatus ? { key: "icc", label: "ICC status", value: bio.iccStatus, note: bio.iccSince ? `ICC member since ${bio.iccSince}` : undefined } : null,
    bio.testSince ? { key: "test", label: "First Test", value: String(bio.testSince) } : null,
  ];
  return all.filter((f) => f !== null);
}

function Trophy() {
  return (
    <svg className="shrink-0 text-accent" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.5 4.5 3.4 4.8M17 6h3c0 3-1.5 4.5-3.4 4.8M12 14v3M8.5 20h7M10 17h4v3h-4z" />
    </svg>
  );
}

const TOURNAMENTS: Tournament[] = ["World Cup", "T20 World Cup", "World Test Championship"];

function WorldTitles({ tournaments }: { tournaments: NonNullable<TeamBio["tournaments"]> }) {
  const rows = TOURNAMENTS.flatMap((t) => (tournaments[t] ? [{ t, ...tournaments[t] }] : []));
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r) => {
        const titles = r.result === "won" ? (r.years?.length ?? 0) : 0;
        return (
          <li key={r.t} className="card flex flex-col p-4 sm:p-5">
            <span className="flex items-center justify-between gap-3">
              <span className="sub-title">{r.t}</span>
              {titles ? <Trophy /> : null}
            </span>
            {titles ? (
              <span className="mt-2">
                <span className="score text-[3rem]">{titles}</span> <span className="text-sm text-muted">{titles === 1 ? "title" : "titles"}</span>
              </span>
            ) : (
              <span className="mt-3 text-lg font-semibold">
                {r.best}
                <span className="block text-sm font-normal text-muted">best finish</span>
              </span>
            )}
            {r.years?.length ? <span className="mt-1 font-semibold tabular-nums">{r.years.join(", ")}</span> : null}
            <span className="mt-auto pt-2 text-sm text-muted">Played in {plural(r.entries, "tournament")}</span>
          </li>
        );
      })}
    </ul>
  );
}

const OUTCOME = { won: { text: "Won", tone: "positive" }, lost: { text: "Lost", tone: "negative" }, none: { text: "No winner", tone: undefined } } as const;

function FinalRows({ rows, gender }: { rows: FinalRow[]; gender: Gender }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((f) => {
        const o = OUTCOME[f.outcome];
        return (
          <li key={f.matchIds[0]}>
            {/* A best-of-three opens at its last match. */}
            <Link href={`/matches/${f.matchIds.at(-1)}`} prefetch={false} className="grid grid-cols-[4.75rem_1fr] items-center gap-3 rounded-control py-2.5 hover:bg-surface-2">
              <span>
                <Badge tone={o.tone}>{o.text}</Badge>
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-semibold">{f.event}</span>
                <span className="block text-muted">
                  v <Flag mark={teamMark(f.opponent)} size="xs" className="mx-0.5 inline-block align-[-0.1em]" /> {f.opponent} ·{" "}
                  <span className="whitespace-nowrap">{formatKeyLabel(formatKey(f.format, gender))}</span> · <span className="whitespace-nowrap">{date(f.date)}</span>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Panel({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title">{title}</h3>
      {note ? <p className="mt-0.5 text-sm text-muted">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </div>
  );
}

export function AboutTeam({ about, name, gender, since }: { about: TeamAbout; name: string; gender: Gender; since: string | null }) {
  const { bio, finals, playerOfMatch: stars } = about;
  const facts = teamFacts(bio);
  const won = finals.filter((f) => f.outcome === "won").length;
  const has = bio?.tournaments && Object.keys(bio.tournaments).length > 0;
  if (!facts.length && !finals.length && !stars.length && !has) return null;
  const most = Math.max(1, ...stars.map((p) => p.count));
  return (
    <Section id="about" title={`About ${name}`} sub="Who runs the team, and what it has won in every format.">
      <div className="space-y-4">
        {has ? <WorldTitles tournaments={bio.tournaments!} /> : null}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {facts.length || stars.length ? (
            <div className="space-y-4">
              {facts.length ? (
                <Panel title="The team">
                  <FactList facts={facts} />
                </Panel>
              ) : null}
              {stars.length ? (
                <Panel title="Most player-of-the-match awards" note="In this team's matches in our data, every format.">
                  <ul className="space-y-3">
                    {stars.map((p) => (
                      <li key={p.slug}>
                        <Link href={`/players/${p.slug}`} prefetch={false} className="group flex items-center gap-3">
                          <PlayerPhoto photo={p.photo} name={p.name} size="xs" credit="list" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-3 text-sm">
                              <span className="font-semibold group-hover:underline">{p.name}</span>
                              <span className="font-semibold tabular-nums">
                                {int(p.count)}
                                <span className="sr-only"> awards</span>
                              </span>
                            </span>
                            <span className="mt-1.5 block h-1.5 rounded-full bg-surface-3" aria-hidden="true">
                              <span className="wipe block h-1.5 rounded-full" style={{ width: `${(100 * p.count) / most}%`, background: "var(--team-line)" }} />
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <PhotoCredits people={stars} className="mt-3" />
                </Panel>
              ) : null}
            </div>
          ) : null}
          {finals.length ? (
            <Panel
              title="Finals"
              note={`${plural(finals.length, "final")} in our data, ${won} won. Our data ${since ? `starts on ${date(since)}` : "does not go back to the first matches"}, so older finals are missing. Tap one to see the match.`}
            >
              <FinalRows rows={finals.slice(0, FINALS_SHOWN)} gender={gender} />
              {finals.length > FINALS_SHOWN ? (
                <details className="border-t border-line pt-2">
                  <summary className="link inline-flex min-h-9 items-center text-sm">Show {finals.length - FINALS_SHOWN} older</summary>
                  <FinalRows rows={finals.slice(FINALS_SHOWN)} gender={gender} />
                </details>
              ) : null}
            </Panel>
          ) : null}
        </div>
      </div>
      {bio ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          World titles and team facts from <BioCredit source={bio.source} />. Finals and player-of-the-match awards are counted from Cricsheet.
        </p>
      ) : null}
    </Section>
  );
}
