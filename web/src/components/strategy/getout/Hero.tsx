/** Nobody chosen yet: one question, one big box, and a few names to start from. */
import Link from "next/link";
import type { PlayerHit } from "@/lib/contract/db";
import type { Fmt } from "@/lib/contract/pipeline";
import { searchPlayers } from "@/lib/data";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { Ground } from "@/components/broadcast/Ground";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { nameHref, type NameMode } from "./href";
import { SearchForm } from "./SearchForm";

const START: Record<NameMode, { title: string; text: string; names: string[] }> = {
  out: {
    title: "Who do you want to get out?",
    text: "Name a batter. You get the pitches, the bowling and the moments that have brought that wicket most often, from every ball in our data.",
    names: ["Steve Smith", "Virat Kohli", "Joe Root", "Babar Azam", "Smriti Mandhana", "Ellyse Perry"],
  },
  face: {
    title: "Which bowler do you have to face?",
    text: "Name a bowler. You get when to be careful, when to score, who to send in and who has done it before, from every ball in our data.",
    names: ["Jasprit Bumrah", "Mitchell Starc", "Kagiso Rabada", "Adam Zampa", "Sophie Ecclestone", "Deepti Sharma"],
  },
};

/** Only the names this database has a player for. */
async function wellKnown(names: string[]): Promise<PlayerHit[]> {
  const found = await Promise.all(names.map((n) => searchPlayers(n)));
  return found.flatMap(({ hits }, i) => hits.find((h) => h.name === names[i]) ?? []);
}

export async function Hero({ mode, fmt }: { mode: NameMode; fmt?: Fmt }) {
  const { title, text, names } = START[mode];
  const people = await wellKnown(names);
  return (
    <>
      {/* No overflow-hidden here: it would cut off the list of names under the box. */}
      <section aria-labelledby="out-hero" className="theme-dark relative isolate mt-6 rounded-panel border border-line bg-bg text-fg md:mt-8">
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden rounded-panel">
          <Ground variant="hero" id="out-ground" shift={120} />
          <div className="absolute inset-0 bg-gradient-to-r from-bg/95 via-bg/85 to-bg/60" />
        </div>
        <div className="px-4 py-9 sm:px-8 md:py-14">
          <h2 id="out-hero" className="rise font-display text-title text-balance uppercase">{title}</h2>
          <p className="rise rise-1 mt-3 max-w-xl text-base leading-relaxed text-on-inverse-muted">{text}</p>
          <SearchForm mode={mode} fmt={fmt} big />
          {people.length ? (
            <div className="rise rise-3 mt-8">
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.08em]">Or start with</h3>
              <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                {people.map((p) => (
                  <li key={p.slug}>
                    <Link href={nameHref(mode, p.slug, fmt)} prefetch={false} className="card card-link flex h-full items-center gap-2.5 p-2 lg:flex-col lg:items-start lg:p-3">
                      <PlayerPhoto photo={p.photo} name={p.name} team={p.team} size="sm" credit="list" />
                      <span className="min-w-0">
                        <span className="block font-display text-base font-bold uppercase leading-[1.05] tracking-[0.02em]">{p.name}</span>
                        <span className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                          <Flag mark={teamMark(p.team)} size="xs" /> <span className="truncate">{p.team}</span>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
      <PhotoCredits people={people} className="mt-3" />
    </>
  );
}
