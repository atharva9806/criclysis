/** Server-rendered building blocks for the data pages. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { MatchRow, SplitRow } from "@/lib/contract/db";
import type { Fmt, Gender, Record5 } from "@/lib/contract/pipeline";
import { FORMAT_LABEL, date, decided, formatKeyLabel, int, num, pct, winPct } from "@/lib/format";
import { pageNav, qs } from "@/lib/params";
import { DataCredit } from "./DataCredit";
import { ScrollRegion } from "./ScrollRegion";
import { Explain } from "./Term";
import { eventLine } from "./replay/ResultCard";
import { ScoreRows } from "./broadcast/ScoreRows";
import { EmptyState, SectionHeader, SegmentedLinks } from "./ui";

export function PageHeader({
  eyebrow,
  title,
  sub,
  children,
  actions,
  back,
  credit = true,
  media,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  /** Controls shown beside the title on wide screens (e.g. the Men/Women toggle). */
  actions?: ReactNode;
  /** A link back up the hierarchy. */
  back?: { href: string; label: string };
  credit?: boolean;
  /** Shown beside the title block, e.g. a player's photo. */
  media?: ReactNode;
}) {
  const heading = (
    <>
      {eyebrow ? <p className="label mb-2">{eyebrow}</p> : null}
      <h1 className="text-title text-balance">{title}</h1>
      {sub ? <div className="mt-3 text-base leading-relaxed text-muted">{sub}</div> : null}
      {children}
      {credit ? <DataCredit className="mt-3" /> : null}
    </>
  );
  return (
    <header className="mb-8">
      {back ? (
        <Link href={back.href} className="-ml-1 mb-3 inline-flex min-h-10 items-center gap-1.5 rounded-control px-1 text-sm font-medium text-muted hover:text-fg">
          <span aria-hidden="true">←</span> {back.label}
        </Link>
      ) : null}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        {media ? (
          <div className="flex min-w-0 max-w-3xl items-start gap-4 sm:gap-6">
            {media}
            <div className="min-w-0">{heading}</div>
          </div>
        ) : (
          <div className="min-w-0 max-w-3xl">{heading}</div>
        )}
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}

export function Section({ title, sub, children, id, actions }: { title: ReactNode; sub?: ReactNode; children: ReactNode; id?: string; actions?: ReactNode }) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className="mt-14 first:mt-0">
      <SectionHeader id={headingId} title={title} sub={sub} actions={actions} />
      {children}
    </section>
  );
}

/** Men/Women in the URL (`?gender=women`; men is the default and has no param). */
export function GenderToggle({ gender, href }: { gender: Gender; href: (g: Gender) => string }) {
  return (
    <SegmentedLinks
      label="Men's or women's cricket"
      items={[
        { key: "male", href: href("male"), label: "Men", active: gender === "male" },
        { key: "female", href: href("female"), label: "Women", active: gender === "female" },
      ]}
    />
  );
}

/** The URL of `path` with the gender param set (dropped for men) and other params kept. */
export function genderHref(path: string, g: Gender, keep: Record<string, string | number | undefined | null> = {}): string {
  return `${path}${qs({ ...keep, gender: g === "female" ? "women" : undefined })}`;
}

/** The designed empty state for a gender that has no data in this build. */
export function NoGenderData({ gender, what, menHref }: { gender: Gender; what: string; menHref: string }) {
  const word = gender === "female" ? "women's" : "men's";
  return (
    <EmptyState
      title={`No ${word} ${what} in this build`}
      action={
        gender === "female" ? (
          <Link href={menHref} className="btn-secondary">
            Show men&apos;s cricket
          </Link>
        ) : null
      }
    >
      The dataset loaded here has no {word} internationals yet. They appear after the next Cricsheet refresh imports them.
    </EmptyState>
  );
}

/** Links that switch a page between formats, keeping the other params. */
export function FormatTabs({ formats, active, href, label = "Format" }: { formats: Fmt[]; active: Fmt | null; href: (f: Fmt) => string; label?: string }) {
  if (formats.length < 2) return null;
  return <SegmentedLinks label={label} items={formats.map((f) => ({ key: f, href: href(f), label: FORMAT_LABEL[f], active: f === active }))} />;
}

/**
 * A table between two rules that scrolls sideways inside its own container on narrow
 * screens, never the page. The first column (the row label) stays in view.
 */
export function TableWrap({ children, caption, sticky = true, className = "" }: { children: ReactNode; caption?: string; sticky?: boolean; className?: string }) {
  return (
    <div className={`border-y border-line bg-surface ${className}`}>
      <ScrollRegion label={caption}>
        <table className={`data-table ${sticky ? "sticky-first" : ""}`}>
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          {children}
        </table>
      </ScrollRegion>
    </div>
  );
}

/** A quiet note in place of a table or section with nothing to show. */
export function Muted({ children }: { children: ReactNode }) {
  return <p className="rounded-card bg-surface-2 px-5 py-4 text-sm leading-relaxed text-muted">{children}</p>;
}

/** One result as a line of the sheet: when and what, both sides with their totals in batting order, the official result, and where to go next. */
export function MatchLine({ m }: { m: MatchRow }) {
  const event = eventLine(m);
  const name = `${m.team1} v ${m.team2}, ${date(m.endDate)}`;
  return (
    <article className="grid grid-cols-1 gap-x-8 gap-y-3 py-5 md:grid-cols-[8.5rem_minmax(0,1fr)_auto] lg:grid-cols-[8.5rem_minmax(0,1.3fr)_minmax(0,1fr)_auto]">
      <p className="text-sm text-muted max-md:flex max-md:gap-3">
        <time dateTime={m.endDate} className="block font-medium text-fg">
          {date(m.endDate)}
        </time>
        <span className="block">{formatKeyLabel(m.formatKey)}</span>
      </p>
      <h3>
        <ScoreRows m={m} />
      </h3>
      <div className="min-w-0 text-sm md:max-lg:col-start-2 md:max-lg:row-start-2">
        <p className="font-semibold">{m.result.text || "Result not recorded"}</p>
        <p className="mt-1 leading-relaxed text-muted">{[event || m.season, m.venue].filter(Boolean).join(" · ")}</p>
      </div>
      <p className="-my-2 flex gap-x-5 text-sm md:flex-col md:items-end md:max-lg:col-start-3 md:max-lg:row-span-2 md:max-lg:row-start-1 lg:w-32">
        <Link href={`/matches/${m.id}`} className="link inline-flex min-h-10 items-center md:min-h-8">
          Scorecard<span className="sr-only">: {name}</span>
        </Link>
        {m.hasReplay ? (
          <Link href={`/live/${m.id}`} className="link inline-flex min-h-10 items-center md:min-h-8">
            Replay<span className="sr-only">: {name}</span>
          </Link>
        ) : null}
      </p>
    </article>
  );
}

/** A whole-block link into a replay: the event, both totals and the result under one rule. */
export function ReplayCard({ m }: { m: MatchRow }) {
  const event = eventLine(m);
  return (
    <Link href={`/live/${m.id}`} className="group flex h-full flex-col border-t border-line-strong py-4 transition-colors hover:border-fg">
      <span className="text-sm text-muted">{event || formatKeyLabel(m.formatKey)}</span>
      <span className="mt-3 block">
        <span className="sr-only">
          {m.team1} v {m.team2}.
        </span>
        <ScoreRows m={m} size="lg" />
      </span>
      <span className="mt-3 block text-sm font-semibold">{m.result.text}</span>
      <span className="mt-0.5 block text-sm text-muted">
        {formatKeyLabel(m.formatKey)} · <time dateTime={m.endDate}>{date(m.endDate)}</time>
      </span>
      <span className="mt-auto inline-flex items-center gap-2 pt-4 text-sm font-medium underline decoration-control underline-offset-4 transition-colors group-hover:text-accent group-hover:decoration-accent">
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M6 4v16l14-8z" />
        </svg>
        Replay ball by ball
      </span>
    </Link>
  );
}

export function ReplayGrid({ matches, cols = 3 }: { matches: MatchRow[]; cols?: 3 | 4 }) {
  return (
    <ul className={`grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 ${cols === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
      {matches.map((m) => (
        <li key={m.id}>
          <ReplayCard m={m} />
        </li>
      ))}
    </ul>
  );
}

export function MatchGrid({ matches, empty }: { matches: MatchRow[]; empty: ReactNode }) {
  if (!matches.length) return typeof empty === "string" ? <Muted>{empty}</Muted> : <>{empty}</>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {matches.map((m) => (
        <li key={m.id}>
          <MatchLine m={m} />
        </li>
      ))}
    </ul>
  );
}

/** A number column headed by its scorecard abbreviation. Screen readers get the full term; tapping it shows the term with any explanation. */
export function ColHead({ abbr, term, help }: { abbr: string; term: string; help?: string }) {
  return (
    <th scope="col" className="num">
      <Explain term={term} meaning={help}>
        <span aria-hidden="true">{abbr}</span>
        <span className="sr-only">{term}</span>
      </Explain>
    </th>
  );
}

/** Splits for one dimension, with the derived rates from lib/metrics.ts and the balls behind each row. */
export function SplitTable({
  rows,
  label = (r) => r.label ?? r.subject,
  subjectHeader,
  empty,
  caption,
}: {
  rows: SplitRow[];
  label?: (r: SplitRow) => ReactNode;
  subjectHeader: string;
  empty: string;
  caption?: string;
}) {
  if (!rows.length) return <Muted>{empty}</Muted>;
  const bowling = rows[0].discipline === "bowling";
  return (
    <TableWrap caption={caption ?? subjectHeader}>
      <thead>
        <tr>
          <th scope="col">{subjectHeader}</th>
          <th scope="col" className="num">Balls</th>
          <th scope="col" className="num">Runs</th>
          {bowling ? <ColHead abbr="Wkts" term="Wickets" /> : <ColHead abbr="Outs" term="Dismissals" />}
          <ColHead abbr="Ave" term={bowling ? "Bowling average" : "Batting average"} help={bowling ? "runs per wicket" : "runs per dismissal"} />
          {bowling ? <ColHead abbr="Econ" term="Economy rate" help="runs per over" /> : null}
          <ColHead abbr="SR" term={bowling ? "Bowling strike rate" : "Strike rate"} help={bowling ? "balls per wicket" : "runs per 100 balls"} />
          <ColHead abbr="Dot %" term="Dot-ball percentage" help="share of balls not scored from" />
          <ColHead abbr="Bdry %" term="Boundary percentage" help="share of balls hit for four or six" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.dimension}|${r.subject}`}>
            <th scope="row">{label(r)}</th>
            <td className="num">{int(r.balls)}</td>
            <td className="num">{int(r.runs)}</td>
            <td className="num">{int(bowling ? r.wickets : r.outs)}</td>
            <td className="num">{num(r.average)}</td>
            {bowling ? <td className="num">{num(r.economy)}</td> : null}
            <td className="num">{num(r.strikeRate, bowling ? 1 : 2)}</td>
            <td className="num">{pct(r.dotPct)}</td>
            <td className="num">{pct(r.boundaryPct)}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

/** W/L/T/D/NR cells; the win percentage is hidden below the team threshold of decided matches (§4.4). */
export function RecordCells({ r, minMatches }: { r: Record5; minMatches: number }) {
  const hidden = decided(r) < minMatches;
  return (
    <>
      <td className="num">{int(r.matches)}</td>
      <td className="num">{int(r.won)}</td>
      <td className="num">{int(r.lost)}</td>
      <td className="num">{int(r.tied)}</td>
      <td className="num">{int(r.drawn)}</td>
      <td className="num">{int(r.noResult)}</td>
      <td className="num font-semibold" title={hidden ? `Shown from ${minMatches} decided matches` : undefined}>
        {winPct(r, minMatches)}
        {hidden && r.matches ? <span className="sr-only"> (fewer than {minMatches} decided matches)</span> : null}
      </td>
    </>
  );
}

export function RecordHeads({ first }: { first: string }) {
  return (
    <tr>
      <th scope="col">{first || <span className="sr-only">Split</span>}</th>
      <th scope="col" className="num">Mat</th>
      <th scope="col" className="num">Won</th>
      <th scope="col" className="num">Lost</th>
      <th scope="col" className="num">Tied</th>
      <th scope="col" className="num">Drawn</th>
      <th scope="col" className="num">NR</th>
      <th scope="col" className="num">Win %</th>
    </tr>
  );
}

export function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (p: number) => string }) {
  const nav = pageNav(page, pageSize, total);
  if (nav.pages <= 1 && !nav.pastEnd) return null;
  return (
    <nav className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pages">
      {nav.prev ? (
        <Link className="btn-secondary" href={href(nav.prev)} rel="prev">
          <span aria-hidden="true">←</span> {nav.pastEnd ? "Last page" : "Previous"}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted" aria-current="page">
        {nav.pastEnd ? `Page ${page} is past the end (${nav.pages} ${nav.pages === 1 ? "page" : "pages"})` : `Page ${page} of ${nav.pages}`}
      </span>
      {nav.next ? (
        <Link className="btn-secondary" href={href(nav.next)} rel="next">
          Next <span aria-hidden="true">→</span>
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** A labelled select for GET filter forms (works without JavaScript). */
export function Select({ name, label, value, options, className = "" }: { name: string; label: string; value: string | undefined; options: [string, string][]; className?: string }) {
  return (
    <label className={`field ${className}`}>
      {label}
      <select name={name} defaultValue={value ?? ""} className="input pr-8">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A filter bar: a GET form that wraps on narrow screens. */
export function FilterForm({ action, children, label }: { action: string; children: ReactNode; label: string }) {
  return (
    <form method="get" action={action} aria-label={label} className="grid grid-cols-2 items-end gap-3 border-y border-line py-4 md:flex md:flex-wrap">
      {children}
      <button type="submit" className="btn-primary col-span-2 md:col-span-1">
        Apply filters
      </button>
    </form>
  );
}
