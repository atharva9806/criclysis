/** "Face a bowler" on /strategy: the search, the banner, the plan for the batting side and the figures behind it. */
import Link from "next/link";
import type { ReactNode } from "react";
import type { FaceRecord } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { getFace, getPlayerHeader, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { withFullRecord } from "@/lib/career";
import { FACE_BALLS, FACE_WICKETS, ballsPerWicket, bowlingAverage, economy } from "@/lib/face";
import { FORMAT_LABEL, formatKeyLabel, int, num, plural, type LabelContext } from "@/lib/format";
import { possessive } from "@/lib/names";
import { Section } from "@/components/data";
import { Term } from "@/components/Term";
import { EmptyState } from "@/components/ui";
import { PlanBanner } from "../PlanBanner";
import { Suggestions, findPlayer } from "../find";
import { Hero } from "../getout/Hero";
import { WicketKinds } from "../getout/HowOut";
import { StepList, planNote } from "../getout/PlanSteps";
import { SearchForm } from "../getout/SearchForm";
import { faceHref, outHref } from "../getout/href";
import { AverageBoard, isRanked } from "./AverageBoard";
import { Masters } from "./Masters";
import { StageBoard } from "./StageBoard";
import { faceView, type FaceView } from "./model";

type Meta = Awaited<ReturnType<typeof getDatasetMeta>>;

export async function FaceMode({ p, fmt, meta }: { p?: string; fmt?: Fmt; meta: Meta }) {
  const { found, query, suggestions, loose } = await findPlayer(p, (slug) => getFace(slug, fmt));
  if (!query) return <Hero mode="face" fmt={fmt} />;
  return (
    <>
      <SearchForm mode="face" fmt={fmt} value={found?.player.name ?? query} />
      {found ? <Plan record={found} asked={fmt} meta={meta} /> : <Suggestions query={query} hits={suggestions} loose={loose} href={(slug) => faceHref(slug, fmt)} />}
    </>
  );
}

async function Plan({ record, asked, meta }: { record: FaceRecord; asked?: Fmt; meta: Meta }) {
  const { player, formatKey, career } = record;
  const fmt = fmtOfKey(formatKey);
  const labels: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases: meta?.phases[fmt] ?? [] };
  const v = faceView(record, labels);
  const photos = await Promise.all(record.masters.map((h) => getPlayerHeader(h.slug)));
  const masters = record.masters.map((h, i) => ({ ...h, photo: photos[i]?.player.photo ?? null }));
  const full = career && withFullRecord([career], player.record, player.gender).find((c) => c.formatKey === formatKey);
  const others = record.careers.filter((c) => c.bowlBalls && c.formatKey !== formatKey);
  const swapped = asked && asked !== fmt ? `${player.name} has no ${FORMAT_LABEL[asked]} record in our data, so this is the ${formatKeyLabel(formatKey)} plan.` : null;
  const type = record.bowling?.bowlingType ? labels.bowlingTypes[record.bowling.bowlingType]?.label : null;
  const switches = (
    <>
      {others.map((c) => (
        <Link key={c.format} href={faceHref(player.slug, c.format)} className="btn-secondary">
          Plan for {FORMAT_LABEL[c.format]}s
        </Link>
      ))}
      <Link href={outHref(player.slug, fmt)} className="btn-secondary">How to get {v?.name ?? player.name} out</Link>
    </>
  );
  return (
    <>
      <PlanBanner
        player={player}
        title={`Face ${player.name}`}
        formatKey={formatKey}
        formats={record.careers.filter((c) => c.bowlBalls || c.formatKey === formatKey).map((c) => c.format)}
        mode="face"
        list={{ title: "Bowls", items: type ? [type] : [] }}
        marked={false}
        stats={
          v
            ? [
                { label: "Average", value: num(bowlingAverage(v.usual), 1) },
                { label: "Runs an over", value: num(economy(v.usual), 1) },
                { label: "Balls per wicket", value: num(ballsPerWicket(v.usual), 0) },
                { label: "Wickets", value: int(v.usual.outs) },
              ]
            : [{ label: "Matches", value: int(career?.matches) }]
        }
        note={[swapped, v?.enough && v.family === "all" ? `We do not know whether ${v.name} bowls pace or spin, so this plan compares ${v.name} with all bowlers.` : null, v && full && full.partial?.size ? `Counted from the ${int(career?.matches)} of ${int(full.matches)} matches we have ball by ball, so the figures can differ from the profile.` : null].filter(Boolean).join(" ") || null}
      />
      {!v || !v.usual.balls ? (
        <EmptyState className="mt-6" title="No bowling to plan against" action={switches}>
          {player.name} has not bowled in {formatKeyLabel(formatKey).replace(/^[MW]/, (c) => c.toLowerCase())}s in our data, or too little to keep.
        </EmptyState>
      ) : !v.enough ? (
        <EmptyState className="mt-6" title="Too little bowling for a plan" action={switches}>
          {v.name} has bowled {plural(v.usual.balls, "ball")} {v.inFormat} in our data and taken {plural(v.usual.outs, "wicket")}. A plan needs at least {FACE_BALLS} balls and {FACE_WICKETS} wickets; below that, one good or bad day would decide it.
        </EmptyState>
      ) : (
        <Sections v={v} masters={masters} slug={player.slug} fmt={fmt} />
      )}
    </>
  );
}

function Sections({ v, masters, slug, fmt }: { v: FaceView; masters: Parameters<typeof Masters>[0]["rows"]; slug: string; fmt: Fmt }) {
  const { name, inFormat } = v;
  const board = (views: FaceView["hands"], columns: string, fold?: number) => <AverageBoard views={views} name={name} usual={v.usual} group={v.family} columns={columns} fold={fold} />;
  const parts: { id: string; label: string; show: boolean; node: ReactNode }[] = [
    {
      id: "when",
      label: "When",
      show: v.stages.length > 0,
      node: (
        <Section
          id="when"
          title="When to score and when to be careful"
          sub={`Blue with ▲ marks a phase in which ${name} goes for more runs than expected, orange with ▼ one with fewer. A phase is marked only when luck alone would seldom open the gap. Tap a column for its figures.${v.usual.balls < 300 ? ` ${name} has bowled too few balls to show more than this.` : ""}`}
        >
          <StageBoard stages={v.stages} name={name} family={v.family} />
        </Section>
      ),
    },
    {
      id: "hand",
      label: "Who should face",
      show: v.hands.some(isRanked),
      node: (
        <Section id="hand" title={`Who has coped best with ${name}`} sub="Ranked by how much more each wicket has cost than expected, so the order can differ from the averages. Tap a row for the figures behind it.">
          {board(v.hands, "md:grid-cols-2")}
        </Section>
      ),
    },
    {
      id: "how",
      label: "How wickets come",
      show: v.how.length > 0,
      node: (
        <Section id="how" title={`How ${name} takes wickets`} sub={`Every wicket ${inFormat}. Run-outs are not the bowler's.`}>
          <WicketKinds
            how={v.how}
            straight={v.straight}
            name={name}
            group={v.family}
            unit="wicket"
            split={{ rows: v.byHand, title: "Right- and left-handers", sub: "How the wickets came, each hand on its own.", note: "Caught includes caught and bowled." }}
          />
        </Section>
      ),
    },
    {
      id: "masters",
      label: "Who has done it",
      show: masters.length > 0,
      node: (
        <Section id="masters" title="Who has done it" sub={`The batters with the best record against ${name} ${inFormat}, from those who faced 60 balls or more. Tap one to see every meeting.`}>
          <Masters rows={masters} slug={slug} fmt={fmt} />
        </Section>
      ),
    },
    {
      id: "grounds",
      label: "Grounds",
      show: v.grounds.some(isRanked),
      node: (
        <Section
          id="grounds"
          title={`Where ${name} is easier to face`}
          sub={
            <>
              Ranked by how much more each wicket has cost than expected. Grounds are rated from what has happened there in past matches, not from pitch reports.{" "}
              <Link href="/method#grounds" className="link">How grounds are rated</Link>
            </>
          }
        >
          {board(v.grounds, "md:grid-cols-2")}
        </Section>
      ),
    },
    {
      id: "where",
      label: "Countries and opponents",
      show: v.places.some(isRanked),
      node: (
        <Section id="where" title="Countries and opponents" sub="Ranked by how much more each wicket has cost than expected, best for the batting side first.">
          {board(v.places, "md:grid-cols-2 lg:grid-cols-3", 3)}
        </Section>
      ),
    },
  ].filter((p) => p.show);
  return (
    <>
      <StepList steps={v.steps} note={planNote(v.steps, name, "face")} none={`${name} has been about as good at every stage, against both hands and on every kind of ground as the rest of the record suggests. The figures are all below.`} />
      <nav aria-label="On this page" className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {parts.map((x) => (
            <li key={x.id}>
              <a href={`#${x.id}`} className="chip min-h-10 hover:border-fg/60 hover:bg-surface-2">{x.label}</a>
            </li>
          ))}
        </ul>
      </nav>
      {parts.map((p) => (
        <div key={p.id} className="mt-12">{p.node}</div>
      ))}
      <details className="card mt-12 p-5 text-sm leading-relaxed">
        <summary className="font-semibold">How this is worked out</summary>
        <div className="mt-3 max-w-3xl space-y-3 text-muted">
          <p>
            Everything here has already happened: it is counted from every ball {name} has bowled {inFormat} in our data, over the whole career. It is not a prediction, and a weakness from years ago counts as much as a recent one.
          </p>
          <p>
            <strong className="text-fg">What to expect.</strong> Every bowler goes for more runs at the death. So each part is compared with what {v.family === "all" ? "all" : "similar"} bowlers do there, scaled to {possessive(name)} own <Term id="economy">economy rate</Term> and wickets. What is left over is special to {name}.
          </p>
          <p>
            <strong className="text-fg">Clear gap or luck.</strong> A gap is called clear only when luck alone would put one like it there less than 1 time in 10; a longer list asks for a wider gap. For runs we also allow for good and bad days: from one innings to the next they swing about twice as much as the balls alone would make them. Parts with fewer than {FACE_BALLS} balls are not judged.
          </p>
          <p>
            <strong className="text-fg">What we left out.</strong> We tested whether some bowlers strike more in a certain phase, over of a spell or ball of the over. They differ there only as much as luck would make them, so the plan never says so.
          </p>
          <p>
            Our data records the result of each ball, not where it pitched or how fast it was.{" "}
            <Link href="/method#face-bowler" className="link">More on the method</Link>
          </p>
        </div>
      </details>
    </>
  );
}
