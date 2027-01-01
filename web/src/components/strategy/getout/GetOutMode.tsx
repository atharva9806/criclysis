/** "Get a player out" on /strategy: the search, the banner, the plan and the figures behind it. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { GetOutRecord } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { getGetOut, getPlayerHeader, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { FORMAT_LABEL, formatKeyLabel, int, num, plural, type LabelContext } from "@/lib/format";
import { average, ballsPerOut, firstTwenty } from "@/lib/getout";
import { GLOSSARY, type TermKey } from "@/lib/glossary";
import { possessive } from "@/lib/names";
import { withFullRecord } from "@/lib/career";
import { Section } from "@/components/data";
import { Term } from "@/components/Term";
import { EmptyState } from "@/components/ui";
import { PlanBanner } from "../PlanBanner";
import { Suggestions, findPlayer } from "../find";
import { Hero } from "./Hero";
import { HowOut } from "./HowOut";
import { Hunters } from "./Hunters";
import { LadderBoard } from "./LadderBoard";
import { MomentChart } from "./MomentChart";
import { PlanSteps } from "./PlanSteps";
import { SearchForm } from "./SearchForm";
import { outHref } from "./href";
import { inSentence, getOutView, type GetOutView, type MomentView } from "./model";

type Meta = Awaited<ReturnType<typeof getDatasetMeta>>;

export async function GetOutMode({ p, fmt, meta }: { p?: string; fmt?: Fmt; meta: Meta }) {
  const { found, query, suggestions, loose } = await findPlayer(p, (slug) => getGetOut(slug, fmt));
  if (!query) return <Hero mode="out" fmt={fmt} />;
  return (
    <>
      <SearchForm mode="out" fmt={fmt} value={found?.player.name ?? query} />
      {found ? <Plan record={found} asked={fmt} meta={meta} /> : <Suggestions query={query} hits={suggestions} loose={loose} href={(slug) => outHref(slug, fmt)} />}
    </>
  );
}

/** Where wickets come most often in one chart, in words. `early` when the plan says to attack in the first 20 balls. */
export function headline(m: MomentView, early = false): string {
  const own = (100 * m.usual.outs) / m.usual.balls;
  if (m.luckOnly) {
    const by = m.id === "ballInOver" ? "from one ball of the over to another" : "by what happened the ball before";
    return `Nothing to plan around. We tested this across batters, and ${by} they differ only as much as luck would make them, so no column is marked.`;
  }
  const top = m.items.filter((x) => x.clear).sort((a, b) => b.chance - a.chance)[0];
  if (!top && early && m.id === "ballsFaced") {
    const first = firstTwenty(m.items, m.usual);
    return `The first 20 balls together bring wickets more often: ${((100 * first.outs) / first.balls).toFixed(1)} per 100 balls against ${own.toFixed(1)} overall. No single column stands out on its own.`;
  }
  if (!top) return `Nothing stands out: no column is above the usual ${own.toFixed(1)} wickets per 100 balls by more than luck can explain.`;
  const theirs = m.typicalUsual;
  const same = top.typical !== null && theirs !== null && top.typical >= (110 * theirs.outs) / theirs.balls;
  return `Wickets come most often here: ${inSentence(top.label)}, ${top.chance.toFixed(1)} per 100 balls against ${own.toFixed(1)} overall.${same ? " The same is true of similar batters." : ""}`;
}

function MomentTable({ m }: { m: MomentView }) {
  const theirs = m.items.some((x) => x.typical !== null);
  return (
    <details className="group mt-3">
      <summary className="inline-flex min-h-9 items-center text-sm font-medium text-fg underline decoration-control underline-offset-4">
        <span className="group-open:hidden">View as table</span>
        <span className="hidden group-open:inline">Hide table</span>
      </summary>
      <table className="mt-1 w-full text-left text-xs sm:text-sm">
        <caption className="sr-only">{m.title}: wickets per 100 balls</caption>
        <thead>
          <tr className="align-bottom text-xs text-muted">
            <th scope="col" className="py-1 font-medium">{m.axis}</th>
            <th scope="col" className="py-1 pl-2 text-right font-medium">Balls</th>
            <th scope="col" className="py-1 pl-2 text-right font-medium">Dismissals</th>
            <th scope="col" className="py-1 pl-2 text-right font-medium">Wickets per 100 balls</th>
            {theirs ? <th scope="col" className="py-1 pl-2 text-right font-medium">Similar batters</th> : null}
          </tr>
        </thead>
        <tbody>
          {m.items.map((x) => (
            <tr key={x.key} className="border-t border-line">
              <th scope="row" className="py-1.5 pr-1 text-left font-medium leading-tight">{x.label}</th>
              <td className="py-1.5 pl-2 text-right">{int(x.balls)}</td>
              <td className="py-1.5 pl-2 text-right">{int(x.outs)}</td>
              <td className="py-1.5 pl-2 text-right font-semibold">{x.chance.toFixed(1)}</td>
              {theirs ? <td className="py-1.5 pl-2 text-right">{num(x.typical, 1)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const ORDER_NOTE = "A row with few dismissals is ranked closer to the usual, so the order can differ from the averages.";

const LABELS: Record<string, { keys: TermKey[]; rest: { term: string; meaning: string } }> = {
  groundAssist: { keys: ["paceFriendly", "spinFriendly"], rest: { term: "A ground that favours neither", meaning: "Neither has done clearly better there than usual, or there is too little cricket to tell." } },
  groundScoring: { keys: ["highScoring", "lowScoring"], rest: { term: "Average-scoring ground", meaning: "In between the two." } },
};

/** Beside a ladder that stands alone: what its labels mean. */
function GroundLabels({ id }: { id: string }) {
  return (
    <div className="card h-fit p-4 sm:p-5">
      <h3 className="sub-title">What the labels mean</h3>
      <dl className="mt-3 space-y-3 text-sm leading-relaxed">
        {[...LABELS[id].keys.map((k) => GLOSSARY[k]), LABELS[id].rest].map((x) => (
          <div key={x.term}>
            <dt className="font-semibold">{x.term}</dt>
            <dd className="text-muted">{x.meaning}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function JumpTo({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="mt-6">
      <ul className="flex flex-wrap gap-2">
        {items.map((x) => (
          <li key={x.id}>
            <a href={`#${x.id}`} className="chip min-h-10 hover:border-fg/60 hover:bg-surface-2">
              {x.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function OtherFormats({ record }: { record: GetOutRecord }) {
  const others = record.careers.filter((c) => c.balls && c.formatKey !== record.formatKey);
  return others.length ? (
    <>
      {others.map((c) => (
        <Link key={c.format} href={outHref(record.player.slug, c.format)} className="btn-secondary">
          Plan for {FORMAT_LABEL[c.format]}s
        </Link>
      ))}
    </>
  ) : null;
}

async function Plan({ record, asked, meta }: { record: GetOutRecord; asked?: Fmt; meta: Meta }) {
  const { player, formatKey, career } = record;
  const fmt = fmtOfKey(formatKey);
  const labels: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: meta?.phases[fmt] ?? [] };
  const v = getOutView(record, labels);
  const photos = await Promise.all(record.hunters.map((h) => getPlayerHeader(h.slug)));
  const hunters = record.hunters.map((h, i) => ({ ...h, photo: photos[i]?.player.photo ?? null }));
  const every = v && career ? { balls: career.balls ?? 0, runs: career.runs ?? 0, outs: career.outs ?? 0 } : null;
  const full = career && withFullRecord([career], player.record, player.gender).find((c) => c.formatKey === formatKey);
  const hardest = (v?.steps ?? []).flatMap((s) => (s.id !== "avoid" && s.rung ? inSentence(s.rung.label) : []));
  const swapped = asked && asked !== fmt ? `${player.name} has no ${FORMAT_LABEL[asked]} record in our data, so this is the ${formatKeyLabel(formatKey)} plan.` : null;

  return (
    <>
      <PlanBanner
        player={player}
        title={`Get ${player.name} out`}
        formatKey={formatKey}
        formats={record.careers.filter((c) => c.balls || c.formatKey === formatKey).map((c) => c.format)}
        mode="out"
        list={{ title: `Hard for ${v?.name ?? player.name} so far`, items: v?.enough ? hardest : [] }}
        stats={
          every
            ? [
                { label: "Average", value: num(average(every), 1) },
                { label: "Balls per wicket", value: num(ballsPerOut(every), 0) },
                { label: "Dismissals", value: int(every.outs) },
                { label: "Matches", value: int(career?.matches) },
              ]
            : [{ label: "Matches", value: int(career?.matches) }]
        }
        note={
          [swapped, v && full && full.partial?.size ? `Counted from the ${int(career?.matches)} of ${int(full.matches)} matches we have ball by ball, so the figures can differ from the profile.` : null].filter(Boolean).join(" ") || null
        }
      />
      {!v || !v.usual.balls ? (
        <EmptyState className="mt-6" title="No batting to plan against" action={<OtherFormats record={record} />}>
          {player.name} has not faced a ball {v ? v.inFormat : `in ${formatKeyLabel(formatKey).replace(/^[MW]/, (c) => c.toLowerCase())}s`} in our data.
        </EmptyState>
      ) : !v.enough ? (
        <EmptyState className="mt-6" title="Too little batting for a plan" action={<OtherFormats record={record} />}>
          {v.name} has faced {plural(v.usual.balls, "ball")} {v.inFormat} in our data and {v.usual.outs ? `been out ${plural(v.usual.outs, "time")}` : "never been out"}. A plan needs at least 60 balls and 5 dismissals; below that, one good or bad day would decide it.
        </EmptyState>
      ) : (
        <Sections v={v} hunters={hunters} slug={player.slug} fmt={fmt} labels={labels} />
      )}
    </>
  );
}

function Sections({ v, hunters, slug, fmt, labels }: { v: GetOutView; hunters: Parameters<typeof Hunters>[0]["rows"]; slug: string; fmt: Fmt; labels: LabelContext }) {
  const { name, inFormat } = v;
  const similar = v.moments.some((m) => m.items.some((x) => x.typical !== null));
  const parts: { id: string; label: string; show: boolean; node: ReactNode }[] = [
    {
      id: "pitches",
      label: "Pitches",
      show: true,
      node: (
        <Section
          id="pitches"
          title={`Which pitches are hard for ${name}`}
          sub={
            <>
              Hardest first. Grounds are rated from what has happened there in past matches, not from pitch reports.{" "}
              <Link href="/method#grounds" className="link">How grounds are rated</Link>
            </>
          }
        >
          {v.grounds.length ? (
            <LadderBoard ladders={v.grounds} name={name} group={v.group} columns={v.grounds.length > 1 ? "md:grid-cols-2" : "md:grid-cols-[1.6fr_1fr]"}>
              {v.grounds.length === 1 ? <GroundLabels id={v.grounds[0].id} /> : null}
            </LadderBoard>
          ) : (
            <p className="card p-5 text-sm leading-relaxed">
              No ground {name} has batted on {inFormat} for long enough is rated. A ground gets a rating only where past results clearly tell it apart from others.
            </p>
          )}
        </Section>
      ),
    },
    {
      id: "bowling",
      label: "Bowling",
      show: v.bowling.length > 0,
      node: (
        <Section id="bowling" title={`Which bowling is hard for ${name}`} sub={`Hardest first. ${ORDER_NOTE} Tap a row for the figures behind it.`}>
          <LadderBoard ladders={v.bowling} name={name} group={v.group} columns={v.bowling.length > 1 ? "md:grid-cols-[1fr_1.6fr]" : ""} />
        </Section>
      ),
    },
    {
      id: "when",
      label: "When",
      show: v.moments.length > 0,
      node: (
        <Section
          id="when"
          title="When the wicket comes"
          sub={
            <>
              Each column is how many of every 100 balls got {name} out: taller is better for the bowling side. The dashed line is {possessive(name)} usual
              {similar ? ", the diamond is similar batters at the same stage" : ""}. Orange with ▼ marks a stage where wickets come more often than luck would explain. Tap a column for its figures.
              {v.usual.balls < 300 ? ` ${name} has faced too few balls to show more than this.` : ""}
            </>
          }
        >
          <div className={`grid grid-cols-1 gap-4 ${v.moments.length > 1 ? "md:grid-cols-2" : "max-w-2xl"}`}>
            {v.moments.map((m) => (
              <MomentChart key={m.id} m={m} name={name} headline={headline(m, v.steps.some((s) => s.id === "when" && s.clear))} table={<MomentTable m={m} />} />
            ))}
          </div>
        </Section>
      ),
    },
    {
      id: "how",
      label: "How",
      show: v.how.length > 0,
      node: (
        <Section id="how" title="How the wickets come" sub={`Every way ${name} has been out ${inFormat}, run-outs included.`}>
          <HowOut v={v} />
        </Section>
      ),
    },
    {
      id: "who",
      label: "Who",
      show: hunters.length > 0,
      node: (
        <Section id="who" title="Who has done it" sub={`The bowlers with the most wickets against ${name} ${inFormat}. Tap one to see every meeting.`}>
          <Hunters rows={hunters} slug={slug} name={name} fmt={fmt} usual={v.usual} typeLabel={(t) => labels.bowlingTypes[t]?.label ?? t} />
        </Section>
      ),
    },
    {
      id: "where",
      label: "Where and against whom",
      show: v.places.length > 0,
      node: (
        <Section id="where" title="Countries and opponents" sub={`Hardest first. ${ORDER_NOTE}`}>
          <LadderBoard ladders={v.places} name={name} group={v.group} fold={3} columns={v.places.length > 2 ? "md:grid-cols-2 lg:grid-cols-3" : "md:grid-cols-2"} />
        </Section>
      ),
    },
  ].filter((p) => p.show);

  return (
    <>
      <PlanSteps steps={v.steps} name={name} inFormat={inFormat} />
      <JumpTo items={parts} />
      {parts.map((p) => (
        <div key={p.id} className="mt-12">{p.node}</div>
      ))}
      <Method v={v} />
    </>
  );
}

function Method({ v }: { v: GetOutView }) {
  return (
    <details className="card mt-12 p-5 text-sm leading-relaxed">
      <summary className="font-semibold">How this is worked out</summary>
      <div className="mt-3 max-w-3xl space-y-3 text-muted">
        <p>
          Everything here has already happened: it is counted from every ball {v.name} has faced {v.inFormat} in our data, over the whole career. It is not a prediction, and a weakness from years ago counts as much as a recent one.
        </p>
        <p>
          <strong className="text-fg">Hard or easy.</strong> A row is hard when the <Term id="battingAverage">batting average</Term> there is at least 10% below {possessive(v.name)} own, and easy when it is at least 10% above. Before that, a row with few dismissals is pulled towards the usual, so a handful of cheap wickets does not beat a long record. Rows with fewer than 60 balls or 5 dismissals are not ranked.
        </p>
        <p>
          <strong className="text-fg">Clear gap or luck.</strong> In any list, something has to come first. A gap is called clear only when luck alone would put one like it at that end of it less than 1 time in 10, so a longer list asks for a wider gap. A single bowler is never called clear, because two players seldom meet for long enough.
        </p>
        <p>
          <strong className="text-fg">Which dismissals count.</strong> For a type of bowling or a stage of the innings, only the times {v.name} got out while facing. For grounds, countries and opponents, every dismissal, a run-out at the other end included. Each is set against an overall figure counted the same way, so the two overall figures can differ a little.
        </p>
        <p>
          Our data records the result of each ball, not where it pitched, so there is nothing here about where to land it.{" "}
          <Link href="/method#get-out" className="link">More on the method</Link>
        </p>
      </div>
    </details>
  );
}
