import Link from "next/link";
import { getDatasetMeta } from "@/lib/data";
import { fmtParam, str, type SearchParams } from "@/lib/params";
import { PageHeader } from "@/components/data";
import { PlayerMode } from "@/components/strategy/PlayerMode";
import { TeamMode } from "@/components/strategy/TeamMode";

export default async function StrategyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const mode = str(sp.mode) === "team" ? "team" : "player";
  const fmt = fmtParam(sp.f);
  const meta = await getDatasetMeta();

  return (
    <div className="page">
      <PageHeader
        eyebrow="Strategy"
        title="Game plans from the record."
        // With a plan on the page, the plan comes first; its own "How this plan is made" says the same.
        sub={(mode === "player" ? str(sp.p) : str(sp.team) && str(sp.opp)) ? undefined : "Every line below is something a player or team has actually done in past matches, with how many balls or matches it rests on. Nothing here is a prediction."}
      />
      <nav className="segmented" aria-label="Mode">
        <Link href="/strategy?mode=player" aria-current={mode === "player" ? "true" : undefined}>Plan for a player</Link>
        <Link href="/strategy?mode=team" aria-current={mode === "team" ? "true" : undefined}>Plan for a match</Link>
      </nav>
      {mode === "player" ? <PlayerMode p={str(sp.p)} fmt={fmt} meta={meta} /> : <TeamMode team={str(sp.team)} opp={str(sp.opp)} fmt={fmt} period={str(sp.period) === "all" ? "all" : "recent"} meta={meta} />}
    </div>
  );
}
