/** Finding the player a plan is for, from a slug or from whatever was typed. */
import Link from "next/link";
import type { PlayerHit } from "@/lib/contract/db";
import { searchPlayers } from "@/lib/data";
import { Muted } from "@/components/data";

export type Search<T> = {
  found: T | null;
  /** What was asked for; undefined when nothing was. */
  query: string | undefined;
  suggestions: PlayerHit[];
  /** The suggestions only have a similar name. */
  loose: boolean;
};

/** `load` by slug, then by the one player of that name; otherwise the players it may have meant. */
export async function findPlayer<T>(query: string | undefined, load: (slug: string) => Promise<T | null>): Promise<Search<T>> {
  const none = { query, suggestions: [], loose: false };
  if (!query) return { ...none, found: null };
  const direct = await load(query);
  if (direct) return { ...none, found: direct };
  // The form sends the name it showed, so a player of exactly that name comes before others it is part of.
  const typed = query.trim().toLowerCase();
  const { hits, loose } = await searchPlayers(query);
  const exact = hits.filter((h) => h.name.toLowerCase() === typed);
  const one = exact.length === 1 ? exact[0] : hits.length === 1 && !loose ? hits[0] : null;
  const found = one && (await load(one.slug));
  return found ? { ...none, found } : { found: null, query, suggestions: hits, loose };
}

export function Suggestions({ query, hits, loose, href }: { query: string; hits: PlayerHit[]; loose: boolean; href: (slug: string) => string }) {
  return (
    <div className="mt-6">
      {hits.length ? (
        <div className="card p-5 text-sm">
          <p className="text-muted">{loose ? `No player is called “${query}”. Did you mean:` : "Which one?"}</p>
          <ul className="mt-1 space-y-1">
            {hits.map((r) => (
              <li key={r.slug}>
                <Link className="link inline-block py-1" href={href(r.slug)}>{r.name}</Link>{" "}
                <span className="text-muted">{[r.team, r.gender === "female" ? "Women" : null].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Muted>No player matches “{query}”.</Muted>
      )}
    </div>
  );
}
