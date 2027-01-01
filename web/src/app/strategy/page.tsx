import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getDatasetMeta, getPlayerHeader } from "@/lib/data";
import { fmtParam, str, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/data";
import { SectionSkeleton } from "@/components/Loading";
import { GetOutMode } from "@/components/strategy/getout/GetOutMode";
import { BeatMode } from "@/components/strategy/beat/BeatMode";
import { FaceMode } from "@/components/strategy/face/FaceMode";
import { PlayerMode } from "@/components/strategy/PlayerMode";
import { findPlayer } from "@/components/strategy/find";
import { TeamMode } from "@/components/strategy/TeamMode";
import { planTitle, type PlanMode } from "@/components/strategy/title";
import { findTeam } from "../teams/lookup";

const modeOf = (asked: string | undefined): PlanMode => (asked === "team" || asked === "out" || asked === "face" || asked === "beat" ? asked : "player");

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const mode = modeOf(str(sp.mode));
  const ofTeams = mode === "beat" || mode === "team";
  const [player, team, opp] = await Promise.all([
    ofTeams ? null : findPlayer(str(sp.p), getPlayerHeader),
    mode === "team" && str(sp.team) ? findTeam(str(sp.team)!) : null,
    ofTeams && str(sp.opp) ? findTeam(str(sp.opp)!) : null,
  ]);
  return {
    title: `${planTitle(str(sp.mode) ? mode : null, { player: player?.found?.player.name, team: team?.label, opp: opp?.label })} · Criclysis`,
    description: "Game plans from past matches: how to get a batter out, face a bowler or beat a team, with the balls or matches behind every line.",
  };
}

export default async function StrategyPage({ searchParams }: Props) {
  const sp = await searchParams;
  const mode = modeOf(str(sp.mode));
  const fmt = fmtParam(sp.f);
  const meta = await getDatasetMeta();

  return (
    <div className="page">
      <PageHeader
        title="Game plans from the record"
        // With a plan on the page, the plan comes first; its own "How this plan is made" says the same.
        sub={(mode === "team" ? str(sp.team) && str(sp.opp) : mode === "beat" ? str(sp.opp) : str(sp.p)) ? undefined : "Every line below is something a player or team has actually done in past matches, with how many balls or matches it rests on. Nothing here is a prediction."}
      />
      <nav className="segmented print:hidden max-sm:grid max-sm:grid-cols-2 max-sm:text-center max-sm:[&>a]:px-1.5 max-sm:[&>a]:leading-tight" aria-label="Mode">
        <Link href="/strategy?mode=player" aria-current={mode === "player" ? "true" : undefined}>Plan for a player</Link>
        <Link href="/strategy?mode=out" aria-current={mode === "out" ? "true" : undefined}>Get a player out</Link>
        <Link href="/strategy?mode=face" aria-current={mode === "face" ? "true" : undefined}>Face a bowler</Link>
        <Link href="/strategy?mode=beat" aria-current={mode === "beat" ? "true" : undefined}>Beat a team</Link>
        <Link href="/strategy?mode=team" aria-current={mode === "team" ? "true" : undefined}>Plan for a match</Link>
      </nav>
      {mode === "out" ? (
        // Not streamed, and no loading.tsx beside this page: a streamed plan would stay hidden without JavaScript.
        <GetOutMode p={str(sp.p)} fmt={fmt} meta={meta} />
      ) : mode === "beat" ? (
        <BeatMode opp={str(sp.opp)} team={str(sp.team)} fmt={fmt} period={str(sp.period) === "all" ? "all" : "recent"} meta={meta} />
      ) : mode === "face" ? (
        <FaceMode p={str(sp.p)} fmt={fmt} meta={meta} />
      ) : (
        <Suspense fallback={<div className="mt-6"><SectionSkeleton label="Loading the plan" height="h-96" /></div>}>
          {mode === "player" ? (
            <PlayerMode p={str(sp.p)} fmt={fmt} meta={meta} />
          ) : (
            <TeamMode team={str(sp.team)} opp={str(sp.opp)} fmt={fmt} period={str(sp.period) === "all" ? "all" : "recent"} meta={meta} />
          )}
        </Suspense>
      )}
    </div>
  );
}
