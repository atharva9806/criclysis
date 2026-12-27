/** Who a player is: personal facts, the international career, teams and awards, with where each comes from. */
import type { ReactNode } from "react";
import { awardText, careerFacts, personFacts, playerOfMatch, type Fact } from "@/lib/bio";
import type { PlayerHeader } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { BioCredit } from "./BioCredit";
import { Section } from "./data";

export function FactList({ facts, className = "" }: { facts: Fact[]; className?: string }) {
  return (
    <dl className={`divide-y divide-line ${className}`}>
      {facts.map((f) => (
        <div key={f.key} className="grid grid-cols-[8.5rem_1fr] gap-3 py-2 text-sm first:pt-0 last:pb-0">
          <dt className="text-muted">{f.label}</dt>
          <dd className="min-w-0 font-medium">
            {f.value}
            {f.note ? <span className="font-normal text-muted"> · {f.note}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card p-4 sm:p-5">
      <h3 className="sub-title mb-3">{title}</h3>
      {children}
    </div>
  );
}

export function PlayerBioSection({
  player,
  styles,
  playerOfMatch: counts,
  today,
}: {
  player: PlayerHeader;
  styles: { batting: string | null; bowling: string | null };
  playerOfMatch: Partial<Record<Fmt, number>>;
  today: string;
}) {
  const bio = player.bio;
  const person = personFacts(player, styles, today);
  const career = careerFacts(player);
  const pom = playerOfMatch(counts);
  const awards = bio?.awards ?? [];
  const clubs = bio?.clubs ?? [];
  if (!person.length && !career.length && !pom) return null;
  return (
    <Section id="biodata" title="Biodata" sub={bio ? undefined : `We found no Wikipedia article to read ${player.name}'s biodata from, so only what our own data has is shown.`}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {person.length ? (
          <Panel title="The player">
            <FactList facts={person} />
          </Panel>
        ) : null}
        {career.length ? (
          <Panel title="Debuts and latest matches">
            <FactList facts={career} />
          </Panel>
        ) : null}
        {pom || awards.length ? (
          <Panel title="Awards">
            {pom ? (
              <p className="flex items-center gap-4 rounded-control bg-surface-2 p-3">
                <span className="score text-[2.75rem]" style={{ color: "var(--accent)" }}>
                  {pom.total}
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold">Player of the match</span>
                  <span className="text-muted">{pom.text}, in the matches in our data</span>
                </span>
              </p>
            ) : null}
            {awards.length ? (
              <ul className={`space-y-1.5 text-sm ${pom ? "mt-4" : ""}`}>
                {awards.map((a) => (
                  <li key={a.name} className="flex gap-2.5">
                    <svg className="mt-0.5 shrink-0 text-accent" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.5 4.5 3.4 4.8M17 6h3c0 3-1.5 4.5-3.4 4.8M12 14v3M8.5 20h7M10 17h4v3h-4z" />
                    </svg>
                    {awardText(a)}
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
        ) : null}
        {clubs.length ? (
          <Panel title="Domestic and league teams">
            <ul className={`grid gap-x-6 gap-y-1.5 text-sm ${clubs.length > 5 ? "sm:grid-cols-2" : ""}`}>
              {clubs.map((c, i) => (
                <li key={`${c.name}-${i}`} className="flex items-baseline justify-between gap-3 border-b border-line pb-1.5">
                  <span className="font-medium">{c.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{c.years}</span>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
      {bio ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Biodata from <BioCredit source={bio.source} />. Dates that disagree with our match data are left out. Player-of-the-match awards are counted from Cricsheet
          {awards.length ? (
            <>
              ; the other awards are from{" "}
              <a href="https://www.wikidata.org/" className="link">
                Wikidata
              </a>{" "}
              (CC0)
            </>
          ) : null}
          .
        </p>
      ) : null}
    </Section>
  );
}
