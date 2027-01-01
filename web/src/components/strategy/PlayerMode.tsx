/** "Plan for a player" on /strategy: the search form, the banner and the plan. */
import Link from "next/link";
import type { PlayerDossier, SplitRow } from "@/lib/contract/db";
import { buildPlayerDossier, getPlayerHeader, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { formatKeyLabel, int, splitLabel, type LabelContext } from "@/lib/format";
import { possessive, shortName } from "@/lib/names";
import { qs, type fmtParam } from "@/lib/params";
import { withFullRecord, type FullCareerRow } from "@/lib/career";
import { bannerStats, mainSide, planSide, type PlanContext } from "@/lib/plan";
import { Muted, Select } from "@/components/data";
import { Term } from "@/components/Term";
import { PlanBanner } from "./PlanBanner";
import { Suggestions, findPlayer } from "./find";
import PlayerPlan from "./PlayerPlan";

export async function PlayerMode({ p, fmt, meta }: { p?: string; fmt?: ReturnType<typeof fmtParam>; meta: Awaited<ReturnType<typeof getDatasetMeta>> }) {
  const { found: dossier, query, suggestions, loose } = await findPlayer(p, (slug) => buildPlayerDossier(slug, fmt));

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="player" />
        <label className="field col-span-2 min-w-56 flex-1">
          Player
          <input name="p" defaultValue={dossier ? dossier.player.name : (query ?? "")} placeholder="Name, e.g. Virat Kohli" className="input" />
        </label>
        <Select name="f" label="Format" value={fmt} options={[["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary">Show the plan</button>
      </form>

      {!query ? (
        <div className="mt-6"><Muted>Pick a player to see where to attack them and where to be careful, based on their record.</Muted></div>
      ) : !dossier ? (
        <Suggestions query={query} hits={suggestions} loose={loose} href={(slug) => `/strategy${qs({ mode: "player", p: slug, f: fmt })}`} />
      ) : (
        <Plan dossier={dossier} meta={meta} />
      )}
    </>
  );
}

async function Plan({ dossier, meta }: { dossier: PlayerDossier; meta: Awaited<ReturnType<typeof getDatasetMeta>> }) {
  const { player, career } = dossier;
  const header = await getPlayerHeader(player.slug);
  const phases = meta?.phases[fmtOfKey(dossier.formatKey)] ?? [];
  const labels: LabelContext = { bowlingTypes: meta?.bowlingTypes ?? {}, phases };
  const name = shortName(player.scorecardName);
  const title = player.name;
  const ctx: PlanContext = {
    name,
    label: (r: SplitRow) => splitLabel(r.dimension, r.subject, r.label, labels),
    phaseOrder: phases.map((x) => x.key),
    gates: { batting: meta?.thresholds.minBallsClaim ?? 150, bowling: meta?.thresholds.minBallsBowledClaim ?? 240 },
  };
  const batting = planSide(dossier, "batting", ctx);
  const bowling = planSide(dossier, "bowling", ctx);
  const sides = [batting, bowling].filter((s) => s !== null);
  const start = mainSide(career, batting, bowling);
  const shown: FullCareerRow | null = career && (withFullRecord([career], player.record, player.gender).find((c) => c.formatKey === dossier.formatKey) ?? null);
  const weakest = (sides.find((s) => s.discipline === start)?.weakSpots ?? []).flatMap((s) => s.weakest?.situation.replace(/\s*\((overs|numbers) .*\)$/, "") ?? []);
  const inFormat = `in ${formatKeyLabel(dossier.formatKey).replace(/^[MW]/, (c) => c.toLowerCase())}s`;
  const missing = !sides.length
    ? `${title} has not batted or bowled enough ${inFormat} for a plan yet.`
    : dossier.batting && !batting
      ? `${name} has not faced enough balls ${inFormat} for a batting plan.`
      : dossier.bowling && !bowling
        ? `${name} has not bowled enough ${inFormat} for a bowling plan.`
        : null;

  return (
    <>
      <PlanBanner
        player={player}
        title={title}
        formatKey={dossier.formatKey}
        formats={(header?.careers ?? []).map((c) => c.format)}
        mode="player"
        list={{ title: `Weakest when ${start}`, items: weakest }}
        stats={bannerStats(shown, start)}
        note={
          career && shown?.partial?.size
            ? `Career totals as on the profile, which credits their source. The plan itself is made from the ${int(career.matches)} of these ${int(shown.matches)} matches with ball-by-ball data.`
            : null
        }
      />
      {sides.length ? (
        <PlayerPlan
          key={`${player.slug}-${dossier.formatKey}`}
          sides={sides}
          start={start}
          name={name}
          fullTitle={title}
          inFormat={inFormat}
        />
      ) : null}
      {missing ? <div className="mt-6"><Muted>{missing}</Muted></div> : null}
      {sides.length ? (
        <details className="card mt-12 p-5 text-sm leading-relaxed">
          <summary className="font-semibold">How this plan is made</summary>
          <div className="mt-3 max-w-3xl space-y-3 text-muted">
            <p>
              A strength or weakness is listed only when {name} does much better or much worse there than {possessive(name)} own overall figure, by
              more than most comparable players do, and with enough balls behind it. Every number comes from past matches. None of it is a
              prediction.
            </p>
            <p>
              “Where {name} is weakest” leads with the listed weakness that is most unusual for the balls behind it. When nothing is listed, it
              looks at the average in {possessive(name)} own record: {ctx.gates.batting} balls or more when batting, {ctx.gates.bowling} when bowling, with smaller
              samples pulled towards the overall figure, and only a gap so wide that chance alone would give it about one time in twenty. If nothing
              passes, it says there is no clear weak spot. It leaves out any situation that cuts both ways, such as one where a batter scores faster
              but also gets out more, and grounds that favour neither side.
            </p>
            <p>
              Against a type of bowling or in a phase, the <Term id="battingAverage">batting average</Term> counts only the times {name} got out
              while facing the ball, because a run-out at the other end is not that bowler&apos;s doing. By ground, country and opponent it counts
              every dismissal.
            </p>
            <p>
              The data says nothing about the pitch, or about the line and length of a ball, so neither does this plan.{" "}
              <Link href="/method" className="link">More on the method</Link>
            </p>
          </div>
        </details>
      ) : null}
    </>
  );
}
