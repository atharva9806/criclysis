/** "Plan for a player" on /strategy: the search form, the banner and the plan. */
import Link from "next/link";
import type { CareerRow, PlayerDossier, PlayerHeader, PlayerHit, SplitRow } from "@/lib/contract/db";
import type { FormatKey } from "@/lib/contract/pipeline";
import { buildPlayerDossier, getPlayerHeader, searchPlayers, type getDatasetMeta } from "@/lib/data";
import { fmtOfKey } from "@/lib/data/rows";
import { formatKeyLabel, int, splitLabel, type LabelContext } from "@/lib/format";
import { possessive, shortName } from "@/lib/names";
import { qs, type fmtParam } from "@/lib/params";
import { withFullRecord, type FullCareerRow } from "@/lib/career";
import { bannerStats, mainSide, planSide, type PlanContext } from "@/lib/plan";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { TeamBand } from "@/components/broadcast/TeamBand";
import { FormatTabs, Muted, Select } from "@/components/data";
import { PlayerPhoto } from "@/components/PlayerPhoto";
import { Term } from "@/components/Term";
import PlayerPlan from "./PlayerPlan";

/** Who the plan is for: the photo, the name, the format switch and a line of career numbers, on the team's colours. */
function PlanBanner({ player, name, formatKey, careers, career, side, weakest }: { player: PlayerHeader; name: string; formatKey: FormatKey; careers: CareerRow[]; career: CareerRow | null; side: "batting" | "bowling"; weakest: string[] }) {
  const team = player.teams.join(", ") || player.country;
  const mark = teamMark(player.teams[0] ?? player.country ?? null);
  const f = fmtOfKey(formatKey);
  const shown: FullCareerRow | null = career && (withFullRecord([career], player.record, player.gender).find((c) => c.formatKey === formatKey) ?? null);
  return (
    <div className="mt-6 overflow-hidden rounded-panel md:mt-8">
      <TeamBand mark={mark} label={`${name}, ${team ?? "team not recorded"}`}>
        <div className="flex items-start gap-4 sm:gap-7">
          <PlayerPhoto photo={player.photo} name={name} team={team} size="lg" tone="inherit" avatar={{ background: mark.deep, color: mark.on }} className="rise [&_img]:border-transparent" />
          <div className="min-w-0 flex-1">
            <p className="rise flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-sm font-bold uppercase tracking-[0.08em]">
              <Flag mark={mark} size="md" />
              <span>{team ?? "Team not recorded"}</span>
              <span aria-hidden="true">·</span>
              <span>{formatKeyLabel(formatKey)}</span>
            </p>
            <h2 className="rise rise-1 mt-2 font-display text-title text-balance break-words uppercase">{name}</h2>
            <p className="rise rise-2 mt-2 text-sm">
              <Link href={`/players/${player.slug}${qs({ f })}`} className="font-semibold underline underline-offset-4">
                Full profile <span aria-hidden="true">→</span>
              </Link>
            </p>
          </div>
        </div>
        {weakest.length ? (
          <div className="rise rise-2 mt-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em]">Weakest when {side}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-x-8 gap-y-1 font-display text-[1.625rem] font-extrabold uppercase leading-[1.05] sm:text-[2rem]">
              {weakest.map((x) => (
                <li key={x}>
                  <span aria-hidden="true" className="mr-2 text-[0.6em]">▼</span>
                  {x}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <dl className="rise rise-2 mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-10">
          {bannerStats(shown, side).map((x) => (
            <div key={x.label}>
              <dt className="font-display text-xs font-semibold uppercase tracking-[0.08em]">{x.label}</dt>
              <dd className="score mt-1 text-[2rem]">{x.value}</dd>
            </div>
          ))}
        </dl>
        {career && shown?.partial?.size ? (
          <p className="mt-3 max-w-prose text-sm">
            Career totals as on the profile, which credits their source. The plan itself is made from the {int(career.matches)} of these {int(shown.matches)} matches with ball-by-ball data.
          </p>
        ) : null}
        {careers.length > 1 ? (
          <div className="rise rise-3 theme-dark mt-6">
            <FormatTabs formats={careers.map((c) => c.format)} active={f} href={(x) => `/strategy${qs({ mode: "player", p: player.slug, f: x })}`} label="Format of this plan" />
          </div>
        ) : null}
      </TeamBand>
    </div>
  );
}

export async function PlayerMode({ p, fmt, meta }: { p?: string; fmt?: ReturnType<typeof fmtParam>; meta: Awaited<ReturnType<typeof getDatasetMeta>> }) {
  let slug = p;
  let suggestions: PlayerHit[] = [];
  let loose = false;
  let dossier = slug ? await buildPlayerDossier(slug, fmt) : null;
  if (slug && !dossier) {
    // The form sends the name it showed, so a player of exactly that name comes before others it is part of.
    const typed = slug.trim().toLowerCase();
    const found = await searchPlayers(slug);
    const exact = found.hits.filter((h) => h.name.toLowerCase() === typed);
    const one = exact.length === 1 ? exact[0] : found.hits.length === 1 && !found.loose ? found.hits[0] : null;
    if (one) {
      slug = one.slug;
      dossier = await buildPlayerDossier(slug, fmt);
    } else ({ hits: suggestions, loose } = found);
  }

  return (
    <>
      <form method="get" action="/strategy" className="card mt-6 grid grid-cols-2 items-end gap-3 p-4 md:flex md:flex-wrap">
        <input type="hidden" name="mode" value="player" />
        <label className="field col-span-2 min-w-56 flex-1">
          Player
          <input name="p" defaultValue={dossier ? dossier.player.name : (slug ?? "")} placeholder="Name, e.g. Virat Kohli" className="input" />
        </label>
        <Select name="f" label="Format" value={fmt} options={[["", "Main format"], ["test", "Test"], ["odi", "ODI"], ["t20i", "T20I"]]} />
        <button type="submit" className="btn-primary">Show the plan</button>
      </form>

      {!slug ? (
        <div className="mt-6"><Muted>Pick a player to see where to attack them and where to be careful, based on their record.</Muted></div>
      ) : !dossier ? (
        <div className="mt-6">
          {suggestions.length ? (
            <div className="card p-5 text-sm">
              <p className="text-muted">{loose ? `No player is called “${slug}”. Did you mean:` : "Which one?"}</p>
              <ul className="mt-1 space-y-1">
                {suggestions.map((r) => (
                  <li key={r.slug}>
                    <Link className="link" href={`/strategy${qs({ mode: "player", p: r.slug, f: fmt })}`}>{r.name}</Link>{" "}
                    <span className="text-muted">{r.team}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Muted>No player matches “{slug}”.</Muted>
          )}
        </div>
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
      <PlanBanner player={player} name={title} formatKey={dossier.formatKey} careers={header?.careers ?? []} career={career} side={start} weakest={weakest} />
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
