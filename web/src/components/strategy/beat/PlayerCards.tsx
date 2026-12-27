/** A side's batters or bowlers, each with the few things that matter most and a way to the whole plan. */
import Link from "next/link";
import type { Fmt } from "@/lib/contract/pipeline";
import { plural } from "@/lib/format";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";
import { LevelSign } from "../getout/marks";
import { nameHref } from "../getout/href";
import type { Card, CardStep } from "./model";

const HAND: Record<string, string> = { left: "Left-hander", right: "Right-hander" };

function Line({ s }: { s: CardStep }) {
  return (
    <li className="border-t border-line py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <span className="flex items-baseline gap-2">
        <span className="text-xs"><LevelSign level={s.tone} /></span>
        <span className="min-w-0 flex-1 font-semibold leading-snug">{s.text}</span>
      </span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 pl-5 text-xs text-muted">
        {s.here ? (
          <span>
            {s.measure}: <strong className="font-semibold text-fg">{s.here}</strong>
            {s.beside ? `, ${s.beside}` : ""}
          </span>
        ) : null}
        <span className="whitespace-nowrap">{s.clear ? <strong className="font-semibold text-fg">✓ Clear gap</strong> : "? May be luck"}</span>
      </span>
    </li>
  );
}

export function PlayerCards({ cards, kind, fmt, team, matches, typeLabel }: { cards: Card[]; kind: "out" | "face"; fmt: Fmt; team: string; matches: number; typeLabel: (type: string) => string }) {
  return (
    <>
      <ol className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 print:grid-cols-4 print:gap-2">
        {cards.map(({ player: p, short, steps, few }) => {
          const t = kind === "out" ? p.recent.bat : p.recent.bowl;
          const about = kind === "out" ? [p.position ? `No. ${p.position}` : null, p.battingHand ? HAND[p.battingHand] : null] : [p.bowlingType ? typeLabel(p.bowlingType) : null];
          const form =
            kind === "out"
              ? t.balls ? `${plural(t.runs, "run")}${t.outs ? ` at ${(t.runs / t.outs).toFixed(1)}` : ", never out"}` : "Has not batted"
              : `${plural(t.outs, "wicket")}${t.outs ? ` at ${(t.runs / t.outs).toFixed(1)}` : ""}, ${((6 * t.runs) / t.balls).toFixed(1)} an over`;
          return (
            <li key={p.slug} className="card flex min-w-0 flex-col p-4 print:break-inside-avoid print:p-2.5">
              <div className="flex items-start gap-3.5">
                <PlayerPhoto photo={p.photo} name={p.name} team={team} size="sm" credit="list" className="print:hidden" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-xl font-bold uppercase leading-[1.05] tracking-[0.01em]">{p.name}</h3>
                  <p className="mt-1 text-xs leading-snug text-muted">{about.filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-sm leading-snug">{form} <span className="text-muted">in 2 years</span></p>
                </div>
              </div>
              {steps.length ? (
                <ul className="mt-3.5 flex-1 border-t border-line pt-3">
                  {steps.map((s) => (
                    <Line key={s.id} s={s} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3.5 flex-1 border-t border-line pt-3 text-sm leading-relaxed text-muted">
                  {few ? `Too few balls in our data for a plan against ${short}.` : `Nothing stands out: ${short} has been much the same whatever the ${kind === "out" ? "bowling or ground" : "phase, batter or ground"}.`}
                </p>
              )}
              <p className="mt-3 flex items-center justify-between gap-3 text-sm print:hidden">
                <Link href={nameHref(kind, p.slug, fmt)} prefetch={false} className="link inline-flex min-h-10 items-center font-semibold">
                  The whole plan<span className="sr-only"> for {p.name}</span>&nbsp;→
                </Link>
                <span className="text-xs text-muted">Played {p.played} of the last {matches}</span>
              </p>
            </li>
          );
        })}
      </ol>
      <PhotoCredits people={cards.map((c) => c.player)} className="mt-3 print:hidden" />
    </>
  );
}
