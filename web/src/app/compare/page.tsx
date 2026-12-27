import type { Metadata } from "next";
import Link from "next/link";
import { playerStyles } from "@/lib/styles";
import { leadDiscipline, withFullRecord } from "@/lib/career";
import type { PlayerHit, PlayerSummary } from "@/lib/contract/db";
import { formatKey, type Fmt } from "@/lib/contract/pipeline";
import { getCareerYears, getDatasetMeta, getFaceToFace, getLeaders, getPlayerBreakdown, getPlayerSummary, searchPlayers, type FaceToFace } from "@/lib/data";
import { total } from "@/lib/duel";
import { FORMAT_LABEL, genderWord, int } from "@/lib/format";
import { shortName } from "@/lib/names";
import { fmtParam, qs, str, type SearchParams } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { Muted, PageHeader, Section } from "@/components/data";
import { PlayerPhoto } from "@/components/PlayerPhoto";
import { PlayerSearch } from "@/components/PlayerSearch";
import { Flag } from "@/components/broadcast/Flag";
import { SegmentedLinks } from "@/components/ui";
import { DuelCard, inFormat } from "@/components/compare/FaceToFace";
import { BioSection, DisciplineSection, PercentileSection, type Compared } from "@/components/compare/Sections";
import { PAIR, type Names } from "@/components/compare/Versus";

export const metadata: Metadata = { title: "Compare players · Criclysis" };

type Side = { query: string | undefined; summary: PlayerSummary | null; suggestions: PlayerHit[]; loose: boolean };

const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();

/** A URL value is a player's id, or a name typed in the form. A name counts only when it can mean one player. */
async function resolve(value: string | undefined, id: string | undefined): Promise<Side> {
  const none = { suggestions: [], loose: false };
  if (!value) return { query: value, summary: null, ...none };
  // The form sends the id behind the name it showed, so an untouched name keeps its player.
  if (id) {
    const summary = await getPlayerSummary(id);
    if (summary && plain(summary.player.name) === plain(value)) return { query: value, summary, ...none };
  }
  const direct = /\s/.test(value) ? null : await getPlayerSummary(value);
  if (direct) return { query: value, summary: direct, ...none };
  const { hits, loose } = await searchPlayers(value);
  const exact = hits.filter((h) => plain(h.name) === plain(value));
  const one = exact.length === 1 ? exact[0] : hits.length === 1 && !loose ? hits[0] : null;
  return one ? { query: value, summary: await getPlayerSummary(one.slug), ...none } : { query: value, summary: null, suggestions: hits.slice(0, 8), loose };
}

const teamOf = (p: PlayerSummary["player"]) => p.teams[0] ?? p.country;

/** Surnames, or full names when the surnames are the same. */
function namesOf(a: PlayerSummary["player"], b: PlayerSummary["player"]): Names {
  const [x, y] = [shortName(a.scorecardName), shortName(b.scorecardName)];
  return x === y ? { a: a.name, b: b.name } : { a: x, b: y };
}

/** The format for the percentiles when every format is shown: the one both have played most. */
function commonFormat(a: PlayerSummary, b: PlayerSummary): Fmt | null {
  const balls = (s: PlayerSummary, f: Fmt) => s.careers.filter((c) => c.format === f).reduce((n, c) => n + (c.balls ?? 0) + (c.bowlBalls ?? 0), 0);
  const both = (["test", "odi", "t20i"] as const).map((f) => ({ f, n: Math.min(balls(a, f), balls(b, f)) })).filter((x) => x.n > 0);
  return both.sort((x, y) => y.n - x.n)[0]?.f ?? null;
}

function Corner({ s, side }: { s: PlayerSummary; side: "a" | "b" }) {
  const p = s.player;
  const mark = teamMark(teamOf(p));
  return (
    <div className={`relative flex min-w-0 flex-col items-center gap-3 px-3 pb-5 pt-6 text-center sm:gap-6 sm:px-8 sm:py-8 ${side === "a" ? "sm:flex-row sm:text-left" : "sm:flex-row-reverse sm:text-right"}`} style={{ background: `linear-gradient(${side === "a" ? "105deg" : "255deg"}, ${mark.primary}, ${mark.deep})`, color: mark.on }}>
      <PlayerPhoto photo={p.photo} name={p.name} team={teamOf(p)} size="lg" tone="inherit" credit="compact" avatar={{ background: mark.deep, color: mark.on }} className="max-sm:!w-24 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] [&_img]:border-transparent" />
      <div className="min-w-0">
        <p className={`flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-[0.08em] sm:text-sm ${side === "a" ? "sm:justify-start" : "sm:justify-end"}`}>
          <Flag mark={mark} size="sm" />
          {teamOf(p) ?? "Team not recorded"}
        </p>
        <h2 className="mt-1.5 text-balance break-words font-display text-2xl font-extrabold uppercase leading-none sm:text-4xl">
          <Link href={`/players/${p.slug}`} className="underline-offset-4 hover:underline">
            {p.name}
          </Link>
        </h2>
        <p className="mt-2 text-xs font-medium sm:text-sm">{[genderWord(p.gender), p.role].filter(Boolean).join(" · ")}</p>
      </div>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1.5" style={{ background: PAIR[side] }} />
    </div>
  );
}

function FaceToFaceSection({ f, a, b, names, fmt }: { f: FaceToFace; a: PlayerSummary; b: PlayerSummary; names: Names; fmt?: Fmt }) {
  const duels = [
    { d: inFormat(f.aBatting, fmt), batter: names.a, bowler: names.b },
    { d: inFormat(f.bBatting, fmt), batter: names.b, bowler: names.a },
  ].flatMap((x) => (x.d ? [{ ...x, d: x.d }] : [])).sort((x, y) => total(y.d).balls - total(x.d).balls);
  const elsewhere = !duels.length && Boolean(f.aBatting || f.bBatting);
  const shared = a.player.teams.find((t) => b.player.teams.includes(t));
  const why = !f.ready
    ? "The meetings between two players arrive with the next data refresh."
    : a.player.gender !== b.player.gender
      ? "Men's and women's internationals are separate, so these two have never met in one."
      : elsewhere
        ? `They have not met in ${FORMAT_LABEL[fmt!]}s, but they have in another format.`
        : shared
          ? `${names.a} and ${names.b} have both played for ${shared}, and we have no record of either bowling to the other in an international.`
          : `We have no record of either bowling to the other in ${fmt ? `a ${FORMAT_LABEL[fmt]}` : "an international"}. A few balls between two players who both hardly played ${fmt ? "the" : "a"} format would not be kept.`;
  return (
    <Section id="face-to-face" title="Face to face" sub={duels.length ? "Only the balls one of them bowled to the other. Runs are off the bat." : undefined}>
      {duels.length ? (
        <div className="space-y-4">
          {duels.map((x, i) =>
            i === 0 ? (
              <DuelCard key={x.batter} {...x} heading={`${x.batter} batting, ${x.bowler} bowling`} />
            ) : (
              <details key={x.batter} className="group">
                <summary className="card flex min-h-12 items-center justify-between gap-3 px-4 py-3 font-display text-lg font-bold uppercase tracking-[0.02em] sm:px-5">
                  <span>
                    The other way round: {x.batter} batting, {x.bowler} bowling{" "}
                    <span className="font-sans text-sm font-normal normal-case tracking-normal text-muted">
                      {int(total(x.d).runs)} runs, {int(total(x.d).balls)} balls, out {int(total(x.d).outs)}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
                    ⌄
                  </span>
                </summary>
                <div className="mt-2">
                  <DuelCard {...x} />
                </div>
              </details>
            ),
          )}
        </div>
      ) : (
        <Muted>
          {why}
          {elsewhere ? (
            <>
              {" "}
              <Link href={`/compare${qs({ a: a.player.slug, b: b.player.slug })}#face-to-face`} className="link">
                Show every format
              </Link>
            </>
          ) : null}
        </Muted>
      )}
    </Section>
  );
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const fmt = fmtParam(sp.f);
  let a = str(sp.a);
  let b = str(sp.b);
  if (!a && !b) {
    // A starting pair: the two leading run scorers in men's ODIs in this build.
    const top = await getLeaders(formatKey(fmt ?? "odi", "male"), "runs", 2);
    a = top[0]?.slug;
    b = top[1]?.slug;
  }
  const [A, B] = await Promise.all([resolve(a, str(sp.aid)), resolve(b, str(sp.bid))]);
  const same = A.summary && B.summary && A.summary.player.slug === B.summary.player.slug;
  const both = A.summary && B.summary && !same ? { a: A.summary, b: B.summary } : null;
  const link = (v: { a?: string; b?: string; f?: Fmt }) => `/compare${qs({ a: v.a ?? A.summary?.player.slug ?? A.query, b: v.b ?? B.summary?.player.slug ?? B.query, f: "f" in v ? v.f : fmt })}`;

  const picker = (s: Side, side: "a" | "b") => (
    <div className="min-w-0 flex-1">
      <label className="field">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px]" style={{ background: PAIR[side] }} />
          {side === "a" ? "First player" : "Second player"}
        </span>
        <PlayerSearch key={s.summary?.player.slug ?? s.query ?? side} name={side} defaultValue={s.summary?.player.name ?? s.query ?? ""} href={decodeURIComponent(link({ [side]: "{slug}" }))} />
      </label>
      {s.summary ? <input type="hidden" name={`${side}id`} value={s.summary.player.slug} /> : null}
      {!s.summary && s.query ? (
        <div className="mt-3 text-sm" role="status">
          {s.suggestions.length ? (
            <>
              <p className="text-muted">{s.loose ? `No player is called “${s.query}”. Did you mean:` : "Which one?"}</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {s.suggestions.map((h) => (
                  <li key={h.slug}>
                    <Link className="btn-secondary !min-h-9 px-3" href={link({ [side]: h.slug })}>
                      {h.name} <span className="font-normal text-muted">{h.team}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted">No player matches “{s.query}”.</p>
          )}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="page">
      <PageHeader eyebrow="Compare" title="Two players, side by side." sub="How they have done against each other, and how their careers compare." />
      <form method="get" action="/compare" aria-label="Choose two players" className="card relative z-10 flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-start">
        {picker(A, "a")}
        {picker(B, "b")}
        {fmt ? <input type="hidden" name="f" value={fmt} /> : null}
        <button type="submit" className="btn-primary md:mt-[1.35rem]">
          Compare
        </button>
      </form>
      {both ? (
        <Comparison {...both} fmt={fmt} />
      ) : (
        <div className="mt-8">
          <Muted>{same ? "That is the same player twice. Choose a different second player." : "Choose two players to compare. Start typing a name, for example Joe Root, and pick the player from the list."}</Muted>
        </div>
      )}
    </div>
  );
}

async function Comparison({ a, b, fmt }: { a: PlayerSummary; b: PlayerSummary; fmt?: Fmt }) {
  const [slugA, slugB] = [a.player.slug, b.player.slug];
  const rank = fmt ?? commonFormat(a, b);
  const [face, breakA, breakB, yearsA, yearsB, rankA, rankB, meta] = await Promise.all([
    getFaceToFace(slugA, slugB),
    getPlayerBreakdown(slugA),
    getPlayerBreakdown(slugB),
    getCareerYears(slugA),
    getCareerYears(slugB),
    rank ? getPlayerSummary(slugA, rank) : null,
    rank ? getPlayerSummary(slugB, rank) : null,
    getDatasetMeta(),
  ]);
  const empty = { splits: [], dismissals: [], playerOfMatch: {} };
  const names = namesOf(a.player, b.player);
  const A: Compared = { player: a.player, careers: withFullRecord(a.careers, a.player.record, a.player.gender), breakdown: breakA ?? empty, years: yearsA };
  const B: Compared = { player: b.player, careers: withFullRecord(b.careers, b.player.record, b.player.gender), breakdown: breakB ?? empty, years: yearsB };
  const formats = (["test", "odi", "t20i"] as const).filter((f) => [A, B].some((c) => c.careers.some((r) => r.format === f)));
  const bowlers = [A, B].every((c) => leadDiscipline(c.player.role, c.careers) === "bowling");
  const ctx = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: [] };
  // A summary falls back to the player's main format when it has nothing in the one asked for.
  const ranked = (s: PlayerSummary | null) => (s && rank && s.formatKey?.startsWith(`${rank}-`) ? s.profile : []);
  const styles = { a: playerStyles(a.player, ctx.bowlingTypes), b: playerStyles(b.player, ctx.bowlingTypes) };
  const href = (f?: Fmt) => `/compare${qs({ a: slugA, b: slugB, f })}`;
  const disciplines = bowlers ? (["bowling", "batting"] as const) : (["batting", "bowling"] as const);

  return (
    <>
      <div className="relative mt-6 grid grid-cols-2 overflow-hidden rounded-panel shadow-card">
        <Corner s={a} side="a" />
        <Corner s={b} side="b" />
        <span aria-hidden="true" className="absolute left-1/2 top-[4.5rem] grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-line-strong bg-surface font-display text-lg font-extrabold text-fg shadow-pop sm:top-1/2 sm:h-14 sm:w-14 sm:text-2xl">
          V
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <SegmentedLinks label="Format" items={[{ key: "all", href: href(), label: "All", active: !fmt }, ...formats.map((f) => ({ key: f, href: href(f), label: FORMAT_LABEL[f], active: fmt === f }))]} />
        <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {[["face-to-face", "Face to face"], ...disciplines.map((d) => [d, d === "batting" ? "Batting" : "Bowling"]), ...(rank ? [["percentiles", "Percentiles"]] : []), ["biodata", "Who they are"]].map(([id, label]) => (
            <a key={id} href={`#${id}`} className="link">
              {label}
            </a>
          ))}
        </nav>
      </div>

      <div className="mt-8">
        <FaceToFaceSection f={face} a={a} b={b} names={names} fmt={fmt} />
        {disciplines.map((d) => (
          <DisciplineSection key={d} d={d} a={A} b={B} names={names} fmt={fmt} ctx={ctx} />
        ))}
        {rank ? <PercentileSection a={ranked(rankA)} b={ranked(rankB)} names={names} fmt={rank} sameCohort={a.player.gender === b.player.gender} /> : null}
        <BioSection a={A} b={B} names={names} styles={styles} today={new Date().toISOString().slice(0, 10)} />
      </div>
    </>
  );
}
