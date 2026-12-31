import Link from "next/link";
import { Suspense } from "react";
import { formatKey, type Fmt, type FormatKey, type Gender } from "@/lib/contract/pipeline";
import { getDatasetMeta, getLastChecked, getLatestResults, getLeaderCards, listReplayable, type LeaderCard } from "@/lib/data";
import { FORMAT_LABEL, date, dateTimeUtc, formatKeyLabel, int } from "@/lib/format";
import { fmtParam, genderParam, type SearchParams } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { FormatTabs, GenderToggle, MatchGrid, NoGenderData, ReplayGrid, Section, genderHref } from "@/components/data";
import { CardGridSkeleton, SectionSkeleton } from "@/components/Loading";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { Flag } from "@/components/broadcast/Flag";
import { SiteSearch } from "@/components/SiteSearch";
import { FinalSheet } from "@/components/home/FinalSheet";
import { PlayerCard } from "@/components/broadcast/PlayerCard";
import { EmptyState } from "@/components/ui";

const FMT_ORDER: Fmt[] = ["test", "odi", "t20i"];

/** The side they have represented most often in this format; the data layer puts it first. */
const team = (p: LeaderCard) => p.teams[0] ?? p.country ?? null;

/** The leading run scorers and wicket takers, alternating, each player once. */
async function PlayerStrip({ fk, fmt }: { fk: FormatKey; fmt: Fmt }) {
  const [runs, wickets] = await Promise.all([getLeaderCards(fk, "runs", 6), getLeaderCards(fk, "wickets", 6)]);
  const seen = new Set<string>();
  const cards: { p: LeaderCard; kind: "runs" | "wickets"; rank: number }[] = [];
  for (let i = 0; i < 6; i++) {
    for (const [list, kind] of [
      [runs, "runs"],
      [wickets, "wickets"],
    ] as const) {
      const p = list[i];
      if (p && !seen.has(p.slug)) {
        seen.add(p.slug);
        cards.push({ p, kind, rank: i + 1 });
      }
    }
  }
  if (!cards.length) return <EmptyState title="No players in this format yet" />;
  return (
    <ul className="snap-strip -mx-4 scroll-px-4 px-4 sm:-mx-6 sm:scroll-px-6 sm:px-6" aria-label={`Leading ${FORMAT_LABEL[fmt]} players`}>
      {cards.map(({ p, kind, rank }) => (
        <li key={p.slug} className="flex">
          <PlayerCard
            href={`/players/${p.slug}?f=${fmt}`}
            name={p.name}
            team={team(p)}
            photo={p.photo}
            value={int(p.value)}
            unit={kind === "runs" ? "runs" : "wickets"}
            sample={p.innings === null ? `in ${int(p.matches)} matches` : `in ${int(p.innings)} ${kind === "runs" ? "innings" : "innings bowled"}`}
            tag={`No. ${rank} for ${kind}`}
          />
        </li>
      ))}
    </ul>
  );
}

function Leaders({ title, rows, unit, sampleUnit, fmt }: { title: string; rows: LeaderCard[]; unit: string; sampleUnit: string; fmt: Fmt }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div>
      <h3 className="border-b border-fg/70 pb-2.5 text-base font-semibold">{title}</h3>
      {rows.length ? (
        <ol className="divide-y divide-line">
          {rows.map((r, i) => (
            <li key={r.slug} className="relative grid grid-cols-[1.25rem_2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 py-3">
              <span className="text-sm text-muted">{i + 1}</span>
              <PlayerPhoto photo={r.photo} name={r.name} team={team(r)} size="xs" credit="list" />
              <div className="min-w-0">
                <Link href={`/players/${r.slug}?f=${fmt}`} className="link-quiet block text-[0.9375rem] font-semibold leading-tight after:absolute after:inset-0 after:content-['']">
                  {r.name}
                </Link>
                <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted">
                  <Flag mark={teamMark(team(r))} size="xs" />
                  <span className="truncate">{team(r) ?? "Team not recorded"}</span>
                </span>
              </div>
              <span className="text-right">
                <span className="score block text-xl">{int(r.value)}</span>
                <span className="mt-1 block whitespace-nowrap text-xs text-muted">
                  {unit} · {r.innings === null ? `${int(r.matches)} matches` : `${int(r.innings)} ${sampleUnit}`}
                </span>
              </span>
              {/* The rule under each line doubles as the bar: how far it is inked is the total against the leader's. */}
              <span aria-hidden="true" className="absolute -bottom-px left-0 z-[1] h-px bg-fg" style={{ width: `${(100 * r.value) / max}%` }} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-5 text-sm text-muted">No players in this format yet.</p>
      )}
      <PhotoCredits people={rows} className="pt-2" />
    </div>
  );
}

async function FeaturedReplays({ gender }: { gender: Gender }) {
  const featured = await listReplayable({ featured: true, gender, limit: 6 });
  if (featured.length) return <ReplayGrid matches={featured} />;
  const recent = await listReplayable({ gender, limit: 6 });
  if (recent.length) return <ReplayGrid matches={recent} />;
  return <NoGenderData gender={gender} what="replays" menHref="/" />;
}

async function LatestResults({ gender }: { gender: Gender }) {
  const latest = await getLatestResults({ gender, limit: 6 });
  return (
    <>
      <MatchGrid matches={latest} empty={<NoGenderData gender={gender} what="results" menHref="/" />} />
      {latest.length ? (
        <p className="mt-4">
          <Link href={genderHref("/matches", gender)} className="btn-secondary">
            Every match <span aria-hidden="true">→</span>
          </Link>
        </p>
      ) : null}
    </>
  );
}

async function LeaderBoards({ fk, fmt }: { fk: FormatKey; fmt: Fmt }) {
  const [runs, wickets] = await Promise.all([getLeaderCards(fk, "runs", 8), getLeaderCards(fk, "wickets", 8)]);
  return (
    <div className="grid grid-cols-1 gap-x-12 gap-y-10 md:grid-cols-2">
      <Leaders title={`Most runs, ${FORMAT_LABEL[fmt]}`} rows={runs} unit="runs" sampleUnit="inns" fmt={fmt} />
      <Leaders title={`Most wickets, ${FORMAT_LABEL[fmt]}`} rows={wickets} unit="wkts" sampleUnit="inns bowled" fmt={fmt} />
    </div>
  );
}

const ENTRIES = [
  { href: "/teams", gendered: true, title: "Teams", body: "Records in every format, head to head, venues, the toss and scoring by phase." },
  { href: "/players", gendered: true, title: "Players", body: "Career records, and strengths and weaknesses measured against comparable players." },
  { href: "/live", gendered: true, title: "Live and replays", body: "Results from Cricsheet, checked every 6 hours, and real matches replayed ball by ball." },
  { href: "/method", gendered: false, title: "Method", body: "Where the data comes from, the sample thresholds, and how the win model is validated." },
];

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const gender = genderParam(sp.gender ?? sp.g) ?? "male";
  const [meta, checkedAt] = await Promise.all([getDatasetMeta(), getLastChecked()]);
  const all = Object.values(meta?.formats ?? {});
  const mine = all.filter((f) => f.gender === gender).sort((a, b) => FMT_ORDER.indexOf(a.format) - FMT_ORDER.indexOf(b.format));
  const fmts = mine.map((f) => f.format);
  const wanted = fmtParam(sp.f);
  const fmt = wanted && fmts.includes(wanted) ? wanted : fmts.includes("odi") ? "odi" : (fmts[0] ?? null);
  const fk = fmt ? formatKey(fmt, gender) : null;
  const word = gender === "female" ? "Women's" : "Men's";
  const totals = { matches: mine.reduce((s, f) => s + f.matches, 0), deliveries: mine.reduce((s, f) => s + f.deliveries, 0) };
  const href = (g: Gender) => genderHref("/", g, { f: fmt && g === gender ? fmt : undefined });
  const fmtHref = (f: Fmt) => genderHref("/", gender, { f });

  return (
    <>
      <section aria-labelledby="hero-title" className="relative z-10 border-b border-line bg-surface">
        <div className="mx-auto grid max-w-page grid-cols-1 gap-x-14 gap-y-10 px-4 pb-10 pt-8 sm:px-6 md:pb-14 md:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="flex min-w-0 flex-col">
            <h1 id="hero-title" className="max-w-[12ch] text-display text-balance">
              Every international, ball by ball
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-lg sm:leading-relaxed">
              Team records, player strengths and weaknesses against comparable players, every result, and replays of real matches, all from
              Cricsheet&apos;s open ball-by-ball records. Nothing is simulated or estimated by hand.
            </p>
            <div className="relative z-20 mt-7 max-w-lg">
              <SiteSearch variant="big" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link href={genderHref("/players", gender)} className="btn-primary">
                Explore players
              </Link>
              <Link href={genderHref("/live", gender)} className="btn-secondary">
                Watch a replay
              </Link>
            </div>
            <div className="mt-10 max-w-lg lg:mt-auto lg:pt-12">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {meta ? (
                  <p className="text-sm text-muted">
                    Data up to{" "}
                    <time dateTime={meta.dataAsOf} className="font-medium text-fg">
                      {date(meta.dataAsOf)}
                    </time>
                    {checkedAt ? (
                      <span className="block text-xs">
                        Last checked <time dateTime={checkedAt}>{dateTimeUtc(checkedAt)}</time>
                      </span>
                    ) : null}
                  </p>
                ) : (
                  <p className="text-sm text-muted">No dataset has been imported yet.</p>
                )}
                <GenderToggle gender={gender} href={href} />
              </div>
              {meta && !mine.length ? (
                <p className="mt-3 text-sm leading-relaxed text-muted">No {word.toLowerCase()} internationals in this build. Cricsheet is checked for new matches every 6 hours.</p>
              ) : meta ? (
                <>
                  <dl className="mt-4 grid grid-cols-2 gap-x-6 border-t border-line-strong pt-3">
                    <div>
                      <dt className="label">{word} matches</dt>
                      <dd className="score mt-2 text-stat">{int(totals.matches)}</dd>
                      <dd className="mt-2 text-xs text-muted">{mine.map((f) => `${int(f.matches)} ${FORMAT_LABEL[f.format]}s`).join(", ")}</dd>
                    </div>
                    <div>
                      <dt className="label">Deliveries</dt>
                      <dd className="score mt-2 text-stat">{int(totals.deliveries)}</dd>
                      <dd className="mt-2 text-xs text-muted">
                        Refreshed from Cricsheet every 6 hours (
                        <a href="https://opendatacommons.org/licenses/by/1-0/" className="link">
                          ODC-By 1.0
                        </a>
                        )
                      </dd>
                    </div>
                  </dl>
                </>
              ) : null}
            </div>
          </div>
          <Suspense key={gender} fallback={<SectionSkeleton label="Loading the ball-by-ball sheet" height="h-[34rem]" />}>
            <FinalSheet gender={gender} />
          </Suspense>
        </div>
      </section>

      <div className="page">
        {meta && !mine.length ? (
          <NoGenderData gender={gender} what="matches" menHref="/" />
        ) : (
          <>
            <Section
              id="leaders"
              title="Leaders"
              sub={fk ? `${formatKeyLabel(fk)} career totals, with the matches or innings behind each. Where our ball-by-ball data does not have every match, the total is the full record on Wikipedia, as each profile shows.` : undefined}
              actions={fmt ? <FormatTabs formats={fmts} active={fmt} href={fmtHref} label="Format for the leaders" /> : null}
            >
              {fk && fmt ? (
                <Suspense key={fk} fallback={<SectionSkeleton label="Loading leaders" height="h-96" />}>
                  <LeaderBoards fk={fk} fmt={fmt} />
                </Suspense>
              ) : (
                <NoGenderData gender={gender} what="players" menHref="/" />
              )}
            </Section>

            <Section
              id="players"
              title="Leading players"
              sub={fk ? `The top ${FORMAT_LABEL[fmt!]} run scorers and wicket takers, with the matches or innings behind each total.` : undefined}
              actions={fmt ? <FormatTabs formats={fmts} active={fmt} href={fmtHref} label="Format for the players" /> : null}
            >
              {fk && fmt ? (
                <Suspense key={fk} fallback={<CardGridSkeleton label="Loading players" count={3} height="h-80" />}>
                  <PlayerStrip fk={fk} fmt={fmt} />
                </Suspense>
              ) : (
                <NoGenderData gender={gender} what="players" menHref="/" />
              )}
            </Section>

            <Section id="featured" title="Featured replays" sub="Real finals, replayed ball by ball with win probability, projected and par scores where the model applies.">
              <Suspense key={gender} fallback={<CardGridSkeleton label="Loading replays" count={3} height="h-56" />}>
                <FeaturedReplays gender={gender} />
              </Suspense>
            </Section>

            <Section id="latest" title="Latest results" sub={meta ? `From the latest Cricsheet import; matches up to ${date(meta.dataAsOf)}.` : undefined}>
              <Suspense key={gender} fallback={<CardGridSkeleton label="Loading results" />}>
                <LatestResults gender={gender} />
              </Suspense>
            </Section>

            <Section id="coverage" title="Coverage" sub="Ball-by-ball records start in the early 2000s for most teams, so earlier careers are only partly covered.">
              {mine.length ? (
                <ul className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-3">
                  {mine.map((f) => (
                    <li key={f.formatKey} className="tile">
                      <p className="label">{formatKeyLabel(f.formatKey)}</p>
                      <p className="mt-2">
                        <span className="score text-stat">{int(f.matches)}</span> <span className="text-sm text-muted">matches</span>
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        {int(f.players)} players · {int(f.deliveries)} deliveries
                      </p>
                      <p className="text-sm text-muted">
                        <time dateTime={f.firstDate}>{date(f.firstDate)}</time> to <time dateTime={f.lastDate}>{date(f.lastDate)}</time>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : meta ? (
                <NoGenderData gender={gender} what="matches" menHref="/" />
              ) : (
                <EmptyState title="No data has been imported yet">Coverage appears after the first Cricsheet import.</EmptyState>
              )}
            </Section>
          </>
        )}

        <section aria-labelledby="explore-title" className="mt-14">
          <h2 id="explore-title" className="section-title mb-4">
            Explore
          </h2>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {ENTRIES.map((e) => (
              <li key={e.href}>
                <Link href={e.gendered ? genderHref(e.href, gender) : e.href} className="group flex h-full flex-col border-t border-line-strong py-4 transition-colors hover:border-fg">
                  <span className="text-base font-semibold underline-offset-4 group-hover:underline">{e.title}</span>
                  <span className="mt-1.5 text-sm leading-relaxed text-muted">{e.body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
