/** Everything a search finds, grouped. The header's box leads here on Enter, and without JavaScript. */
import type { Metadata } from "next";
import Link from "next/link";
import { searchSite } from "@/lib/data";
import { str, type SearchParams } from "@/lib/params";
import { HIT_LABEL, type SearchHit } from "@/lib/search";
import { flagSrc } from "@/lib/teams/flags";
import { Muted, PageHeader } from "@/components/data";
import { PhotoCredits } from "@/components/PlayerPhoto";
import { HitRow } from "@/components/SearchHits";
import { SiteSearch } from "@/components/SiteSearch";

export const metadata: Metadata = { title: "Search · Criclysis" };

const EXAMPLES = ["Virat Kohli", "India v Australia", "World Cup final 2023", "Lord's", "Women's Ashes", "Beat a team"];

export default async function SearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const q = (str((await searchParams).q) ?? "").trim().slice(0, 80);
  const { hits, loose } = q.length > 1 ? await searchSite(q.toLowerCase(), true) : { hits: [], loose: false };
  const groups = hits.reduce<SearchHit[][]>((all, h) => (all.at(-1)?.[0].kind === h.kind ? (all.at(-1)!.push(h), all) : [...all, [h]]), []);
  return (
    <div className="page">
      <PageHeader eyebrow="Search" title={q ? `Results for “${q}”` : "Find a player, a team or a match."} />
      <div className="relative z-10 max-w-2xl">
        <SiteSearch variant="big" />
      </div>
      {q ? null : (
        <div className="mt-6">
          <h2 className="label">For example</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((x) => (
              <li key={x}>
                <Link href={`/search?q=${encodeURIComponent(x)}`} prefetch={false} className="chip min-h-10 hover:border-fg/60">{x}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {q && !hits.length ? (
        <div className="mt-8"><Muted>Nothing found for “{q}”. Try a surname, a country, a ground, or two teams such as “India v Australia”.</Muted></div>
      ) : null}
      {loose ? <p className="mt-8 text-sm font-semibold">Nothing is spelt exactly like that. The closest:</p> : null}
      {groups.map((g) => (
        <section key={g[0].kind} aria-labelledby={`found-${g[0].kind}`} className="mt-9">
          <h2 id={`found-${g[0].kind}`} className="section-title">{HIT_LABEL[g[0].kind]}</h2>
          <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {g.map((h) => (
              <li key={h.key} className="min-w-0">
                <Link href={h.href} prefetch={false} className="card card-link block p-3">
                  <HitRow h={h} flagAt={flagSrc} />
                </Link>
              </li>
            ))}
          </ul>
          {g[0].kind === "player" ? <PhotoCredits people={g.map((h) => ({ name: h.title, photo: h.photo ?? null }))} className="mt-2" /> : null}
        </section>
      ))}
    </div>
  );
}
