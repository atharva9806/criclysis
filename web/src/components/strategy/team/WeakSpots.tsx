/** The opponent's leading players, each with their most unusual weakness and a link to their own plan. */
import Link from "next/link";
import type { Fmt } from "@/lib/contract/pipeline";
import { plural } from "@/lib/format";
import { possessive, shortName } from "@/lib/names";
import { qs } from "@/lib/params";
import { signedPct } from "@/lib/plan";
import type { WeakSpot } from "@/lib/teamplan";
import { Label, TONE } from "../bits";

function Spot({ s, w, f, max, team }: { s: WeakSpot; w: NonNullable<WeakSpot["weakness"]>; f: Fmt; max: number; team: string }) {
  return (
    <li className="border-t border-line px-4 py-3.5 first:border-t-0 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">
            {s.slug ? (
              <Link href={`/players/${s.slug}${qs({ f })}`} className="link-quiet">{s.name}</Link>
            ) : (
              s.name
            )}{" "}
            <span className="text-xs font-normal text-muted">{s.record}</span>
          </p>
          <p className="mt-1 text-sm leading-snug">
            <span aria-hidden="true" className="mr-1.5" style={{ color: TONE.attack }}>▼</span>
            <Label text={w.situation} />
          </p>
        </div>
        {w.change !== null ? <p className="score shrink-0 text-2xl">{signedPct(w.change)}</p> : null}
      </div>
      {w.change !== null ? (
        <span aria-hidden="true" className="mt-2 block h-2">
          <span className="wipe block h-full min-w-1 rounded-r-[4px]" style={{ width: `${(100 * Math.abs(w.change)) / max}%`, background: TONE.attack }} />
        </span>
      ) : null}
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 pt-1 text-xs leading-relaxed text-muted">
          {w.measure} {w.here}
          {w.usual ? `, ${w.usual} overall` : ""} · {plural(w.balls, "ball")}
          {w.bowlers.length ? <span className="block text-fg">{possessive(team)} bowlers of this type: {w.bowlers.join(", ")}</span> : null}
        </p>
        {s.slug ? (
          <Link href={`/strategy${qs({ mode: "player", p: s.slug, f })}`} className="link inline-flex min-h-10 shrink-0 items-center text-sm">
            {possessive(shortName(s.name))} plan
          </Link>
        ) : null}
      </div>
    </li>
  );
}

export function WeakSpots({ spots, f, team }: { spots: { batters: WeakSpot[]; bowlers: WeakSpot[] }; f: Fmt; team: string }) {
  const max = Math.max(...[...spots.batters, ...spots.bowlers].map((s) => Math.abs(s.weakness?.change ?? 0)), 1);
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {(
        [
          ["Batters", spots.batters],
          ["Bowlers", spots.bowlers],
        ] as const
      ).map(([title, list]) => {
        const clear = list.filter((s) => !s.weakness);
        return (
          <section key={title} className="card h-fit overflow-hidden">
            <h4 className="sub-title border-b border-line px-4 py-4 sm:px-5">{title}</h4>
            {clear.length < list.length ? <ul>{list.map((s) => (s.weakness ? <Spot key={s.id} s={s} w={s.weakness} f={f} max={max} team={team} /> : null))}</ul> : null}
            {clear.length ? (
              <p className="border-t border-line px-4 py-3.5 text-sm leading-relaxed text-muted first:border-t-0 sm:px-5">
                No weakness stands out in the record of {clear.map((s) => s.name).join(", ")}.
              </p>
            ) : null}
            {!list.length ? <p className="px-4 py-4 text-sm text-muted sm:px-5">No player records in this period.</p> : null}
          </section>
        );
      })}
    </div>
  );
}
