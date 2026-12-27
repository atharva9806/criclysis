/** One batter against one bowler: who has had the better of it, every figure, and every meeting as a link to its match. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { Fmt } from "@/lib/contract/pipeline";
import { MIN_BALLS, average, best, dotPct, howOut, strikeRate, total, verdict, type Duel, type Tally, type Usual } from "@/lib/duel";
import { DASH, FORMAT_LABEL, date, int, num, pct, plural } from "@/lib/format";
import { possessive } from "@/lib/names";
import { ColHead, TableWrap } from "@/components/data";
import { MatchBars } from "@/components/charts/MatchBars";
import { Stat, StatGrid } from "@/components/ui";

/** The duel in one format only. */
export function inFormat(d: Duel | null, fmt: Fmt | undefined): Duel | null {
  if (!d || !fmt) return d;
  const formats = d.formats.filter((f) => f.format === fmt);
  return formats.length ? { formats, meetings: d.meetings.filter((m) => m.format === fmt) } : null;
}

const VERDICT = {
  batter: { sign: "\u25B2", tone: "bg-positive-soft text-positive" },
  bowler: { sign: "\u25BC", tone: "bg-negative-soft text-negative" },
  edge: { sign: "\u00B1", tone: "bg-surface-3 text-fg" },
  even: { sign: "=", tone: "bg-surface-3 text-fg" },
  few: { sign: "?", tone: "bg-warning-soft text-warning" },
} as const;

function VerdictLine({ d, batter, bowler }: { d: Duel; batter: string; bowler: string }) {
  const t = total(d);
  const v = verdict(d);
  const ahead = v.kind === "batter" ? batter : bowler;
  const look = VERDICT[(v.kind === "batter" || v.kind === "bowler") && !v.clear ? "edge" : v.kind];
  const title = v.kind === "even" ? "Honours even" : v.kind === "few" ? "Too early to say" : v.clear ? `${ahead} is on top` : `Slight edge to ${ahead}`;
  const scored = `${batter} has scored ${plural(t.runs, "run")} off ${plural(t.balls, "ball")} from ${bowler}`;
  const said = t.outs ? `${scored} and been out ${t.outs === 1 ? "once" : t.outs === 2 ? "twice" : `${t.outs} times`}.` : `${scored} without getting out.`;
  const usual = v.expected < 9.5 ? num(v.expected, 1) : int(Math.round(v.expected));
  const point = `For that many runs, both players' records point to about ${usual} ${usual === "1" || usual === "1.0" ? "dismissal" : "dismissals"}`;
  const why =
    v.kind === "few"
      ? `Below ${MIN_BALLS} balls a pair has not met enough to say who is on top.`
      : v.kind === "even"
        ? `${point}, which is close to what has happened.`
        : v.clear
          ? `${point}, so ${ahead} has come off better. A gap that big is unlikely to be luck.`
          : `${point}, so ${ahead} has come off a little better. A gap that size can easily be luck.`;
  return (
    <div className="flex gap-3.5 border-b border-line p-4 sm:p-5">
      <span aria-hidden="true" className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full font-display text-xl font-extrabold ${look.tone}`}>
        {look.sign}
      </span>
      <div className="min-w-0">
        <p className="font-display text-2xl font-bold uppercase leading-none tracking-[0.02em]">{title}</p>
        <p className="mt-1.5 text-sm leading-relaxed">
          {said} <span className="text-muted">{why}</span>
        </p>
        <details className="mt-1 text-xs leading-relaxed text-muted">
          <summary className="inline-flex min-h-8 items-center underline decoration-dotted underline-offset-[3px]">How this is worked out</summary>
          Expected dismissals are the runs scored, divided by the average the pair would be expected to have: the batter&apos;s own average times the bowler&apos;s,
          divided by the average of everyone in that format. One side has the edge when the gap to the real number is about a quarter, and is on top when chance alone
          would open such a gap less than 1 time in 10. Run-outs never count, because the bowler does not get them. This describes what has happened so far; it is no forecast.{" "}
          <Link href="/method#face-to-face" className="link">
            The full rule
          </Link>
        </details>
      </div>
    </div>
  );
}

const usualText = (u: Usual) => (
  <>
    {num(average(u))} <span className="text-muted">/ {num(strikeRate(u), 1)}</span>
  </>
);

/** One direction of the pair. */
export function DuelCard({ d, batter, bowler, heading }: { d: Duel; batter: string; bowler: string; heading?: ReactNode }) {
  const t = total(d);
  const top = best(d.meetings);
  const how = howOut(d.meetings);
  const several = d.formats.length > 1;
  // Formats with totals only: the batter has too short a record there for us to keep each innings.
  const totalsOnly = d.formats.filter((f) => !d.meetings.some((m) => m.format === f.format));
  const figures = (x: Tally) => (
    <>
      <td className="num">{int(x.innings)}</td>
      <td className="num font-semibold">{int(x.runs)}</td>
      <td className="num">{int(x.balls)}</td>
      <td className="num font-semibold">{int(x.outs)}</td>
      <td className="num">{num(average(x))}</td>
      <td className="num">{num(strikeRate(x), 1)}</td>
      <td className="num">{pct(dotPct(x), 0)}</td>
      <td className="num">{int(x.fours)}</td>
      <td className="num">{int(x.sixes)}</td>
    </>
  );
  const bars = d.meetings.map((m, i) => ({
    key: `${m.matchId}-${m.inningsNo}-${i}`,
    href: `/matches/${m.matchId}`,
    value: m.runs,
    text: String(m.runs),
    mark: Boolean(m.out),
    label: `${plural(m.runs, "run")} off ${plural(m.balls, "ball")}, ${m.out || "not out to this bowler"}. ${FORMAT_LABEL[m.format]}, ${date(m.date)}${m.venue ? `, ${m.venue}` : ""}`,
  }));
  return (
    <article className="card overflow-hidden">
      {heading ? <h3 className="border-b border-line bg-surface-2 px-4 py-3 font-display text-xl font-bold uppercase tracking-[0.02em] sm:px-5">{heading}</h3> : null}
      <VerdictLine d={d} batter={batter} bowler={bowler} />
      <div className="space-y-6 p-4 sm:p-5">
        <StatGrid className="lg:grid-cols-6">
          <Stat label="Runs" value={int(t.runs)} sample={`off ${plural(t.balls, "ball")}, in ${plural(t.innings, "innings", "innings")}`} />
          <Stat label="Dismissals" value={int(t.outs)} sample={how.length ? how.map((h) => `${h.how} ${h.count}`).join(", ") : t.outs ? "" : "not out to this bowler"} />
          <Stat label="Average" value={num(average(t))} sample="runs per dismissal" />
          <Stat label="Strike rate" value={num(strikeRate(t), 1)} sample="runs per 100 balls" />
          <Stat label="Fours / sixes" value={`${int(t.fours)} / ${int(t.sixes)}`} sample={`${pct(dotPct(t), 0)} dot balls`} />
          <Stat
            label="Best innings"
            value={top ? int(top.runs) : DASH}
            sample={
              top ? (
                <Link href={`/matches/${top.matchId}`} className="link font-normal">
                  off {plural(top.balls, "ball")}, {FORMAT_LABEL[top.format]}, {date(top.date)}
                </Link>
              ) : null
            }
          />
        </StatGrid>

        {totalsOnly.length ? (
          <p className="text-sm text-muted">
            {batter} has faced too few balls in {totalsOnly.map((f) => `${FORMAT_LABEL[f.format]}s`).join(" and ")} for us to keep each innings, so there we have only the totals.
          </p>
        ) : null}

        {d.meetings.length ? (
          <div>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h4 className="sub-title">Every meeting</h4>
              <p className="inline-flex items-center gap-1.5 text-xs text-muted">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-negative" /> {bowler} got {batter} out
              </p>
            </div>
            <p className="mb-2 text-xs text-muted">Runs off {bowler} in each innings, oldest on the left.</p>
            <MatchBars data={bars} color="var(--chart-1)" />
          </div>
        ) : null}

        <TableWrap caption={`${batter} against ${bowler} by format`}>
          <thead>
            <tr>
              <th scope="col">Format</th>
              <ColHead abbr="Inns" term="Innings" />
              <th scope="col" className="num">Runs</th>
              <th scope="col" className="num">Balls</th>
              <ColHead abbr="Outs" term="Dismissals" help="by this bowler" />
              <ColHead abbr="Ave" term="Batting average" help="runs per dismissal" />
              <ColHead abbr="SR" term="Strike rate" help="runs per 100 balls" />
              <ColHead abbr="Dot %" term="Dot-ball percentage" help="share of balls not scored from" />
              <ColHead abbr="4s" term="Fours" />
              <ColHead abbr="6s" term="Sixes" />
              <th scope="col" className="num">{possessive(batter)} usual ave / SR</th>
              <th scope="col" className="num">{bowler} usually concedes</th>
            </tr>
          </thead>
          <tbody>
            {d.formats.map((f) => (
              <tr key={f.format}>
                <th scope="row">{FORMAT_LABEL[f.format]}</th>
                {figures(f.tally)}
                <td className="num whitespace-nowrap">{usualText(f.batter)}</td>
                <td className="num whitespace-nowrap">{usualText(f.bowler)}</td>
              </tr>
            ))}
            {several ? (
              <tr className="font-semibold">
                <th scope="row">All</th>
                {figures(t)}
                <td className="num">{DASH}</td>
                <td className="num">{DASH}</td>
              </tr>
            ) : null}
          </tbody>
        </TableWrap>

        {d.meetings.length ? (
          <details className="group">
            <summary className="inline-flex min-h-9 items-center text-sm font-medium text-accent">
              <span className="group-open:hidden">Show all {plural(d.meetings.length, "innings", "innings")} as a table</span>
              <span className="hidden group-open:inline">Hide the table</span>
            </summary>
            <div className="mt-2">
              <TableWrap caption={`Every innings of ${batter} against ${bowler}`}>
                <thead>
                  <tr>
                    <th scope="col">Match</th>
                    <th scope="col">Format</th>
                    <th scope="col" className="num">Runs</th>
                    <th scope="col" className="num">Balls</th>
                    <ColHead abbr="4s" term="Fours" />
                    <ColHead abbr="6s" term="Sixes" />
                    <th scope="col">Out to {bowler}?</th>
                    <th scope="col">Venue</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.meetings].reverse().map((m, i) => (
                    <tr key={`${m.matchId}-${m.inningsNo}-${i}`}>
                      <th scope="row" className="whitespace-nowrap !font-normal">
                        <Link href={`/matches/${m.matchId}`} className="link">
                          {date(m.date)}
                        </Link>
                      </th>
                      <td>{FORMAT_LABEL[m.format]}</td>
                      <td className="num font-semibold">{int(m.runs)}</td>
                      <td className="num">{int(m.balls)}</td>
                      <td className="num">{int(m.fours)}</td>
                      <td className="num">{int(m.sixes)}</td>
                      <td className="whitespace-nowrap">{m.out || "no"}</td>
                      <td className="text-muted">{m.venue ?? DASH}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            </div>
          </details>
        ) : null}
      </div>
    </article>
  );
}
