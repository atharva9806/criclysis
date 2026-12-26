"use client";

import { Term } from "@/components/Term";
import { possessive } from "@/lib/names";
import type { Aspect, Spot, WeakSpot } from "@/lib/weakspots";
import { ICON, Label, PLAIN, TONE, show } from "./bits";

type Discipline = "batting" | "bowling";

const TITLE: Record<Discipline, Record<Aspect, { title: string; what: string }>> = {
  batting: {
    kind: { title: "The ball", what: "type of bowling and phase" },
    ground: { title: "The ground", what: "how it has played" },
    country: { title: "The country", what: "" },
  },
  bowling: {
    kind: { title: "The batter", what: "hand, batting order and phase" },
    ground: { title: "The ground", what: "how it has played" },
    country: { title: "The country", what: "" },
  },
};

const PATHS: Record<Aspect, React.ReactNode> = {
  // A cricket ball with its seam, a ground with its pitch, a map pin.
  kind: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 4.2c3 4.6 3 11 0 15.6M15.5 4.2c-3 4.6-3 11 0 15.6" />
    </>
  ),
  ground: (
    <>
      <ellipse cx="12" cy="12" rx="10" ry="7.5" />
      <path d="M10.5 8.5h3v7h-3z" />
    </>
  ),
  country: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.2" />
    </>
  ),
};

function Bar({ label, v, text, max, color, strong = false }: { label: React.ReactNode; v: number; text: string; max: number; color: string; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1">
      <dt className={`min-w-0 text-sm leading-snug ${strong ? "font-semibold" : "text-muted"}`}>{label}</dt>
      <dd className={`score ${strong ? "text-[2rem]" : "text-xl"}`}>{text}</dd>
      <dd aria-hidden="true" className="col-span-2 h-2.5">
        <div className="wipe h-full min-w-1 rounded-r-[4px]" style={{ width: `${(100 * v) / max}%`, background: color }} />
      </dd>
    </div>
  );
}

const balls = (s: Spot) => `${s.balls.toLocaleString("en-GB")}\u00a0balls`;
const Sample = ({ of }: { of: Spot }) => <span className="block text-xs">{balls(of)}</span>;

function Card({ s, name, discipline }: { s: WeakSpot; name: string; discipline: Discipline }) {
  const { title, what } = TITLE[discipline][s.aspect];
  const m = s.metric;
  const who = discipline === "batting" ? "batters" : "bowlers";
  const w = s.weakest;
  const charted = w || s.lowest || s.strongest;
  const bracket = w ? /^(.*?)\s*\(([^)]+)\)$/.exec(w.situation) : null;
  const max = Math.max(w?.value ?? s.lowest?.value ?? 0, m.overall ?? 0, s.strongest?.value ?? 0, 0.01);
  return (
    <article className={`card relative flex flex-col overflow-hidden p-5 ${charted ? "" : "self-start"}`}>
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: w ? TONE.attack : PLAIN }} />
      <h3 className="flex items-center gap-2.5">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-muted">
          {PATHS[s.aspect]}
        </svg>
        <span className="sub-title whitespace-nowrap">{title}</span>
        {what ? <span className="min-w-0 text-xs leading-tight text-muted">{what}</span> : null}
      </h3>
      {w ? (
        <>
          <p className="mt-4 font-display text-[2rem] font-extrabold uppercase leading-[0.98]">
            <span aria-hidden="true" className="mr-2 text-[0.7em]" style={{ color: TONE.attack }}>
              {ICON.attack}
            </span>
            <span className="sr-only">Weakest: </span>
            {bracket ? bracket[1] : w.situation}
            {bracket ? <span className="mt-1 block font-sans text-sm font-normal normal-case text-muted">{bracket[2]}</span> : null}
          </p>
          <p className="mt-2 text-base font-medium leading-snug">{w.summary}</p>
        </>
      ) : (
        <>
          <p className="mt-4 font-display text-2xl font-bold uppercase leading-none">No clear weak spot</p>
          <p className="mt-2 text-sm leading-relaxed">{s.none}</p>
        </>
      )}
      {charted ? (
        <>
          <p className="mt-4 text-sm text-muted">
            <Term id={m.term} />
            {m.higherIsBetter ? "" : ", lower is better"}
          </p>
          <dl className="mt-2 space-y-3">
            {w ? <Bar label={<>Here <span className="font-normal text-muted">· {balls(w)}</span></>} v={w.value} text={show(w.value, m)} max={max} color={TONE.attack} strong /> : null}
            {s.lowest ? <Bar label={<>Weakest so far: <span className="text-fg"><Label text={s.lowest.label} /></span> <Sample of={s.lowest} /></>} v={s.lowest.value} text={show(s.lowest.value, m)} max={max} color={PLAIN} /> : null}
            {m.overall !== null ? <Bar label={`${name} overall`} v={m.overall} text={show(m.overall, m)} max={max} color={PLAIN} /> : null}
            {s.strongest ? (
              <Bar
                label={
                  <>
                    <span aria-hidden="true" style={{ color: TONE.avoid }}>
                      {ICON.avoid}
                    </span>{" "}
                    Strongest: <span className="text-fg"><Label text={s.strongest.label} /></span> <Sample of={s.strongest} />
                  </>
                }
                v={s.strongest.value}
                text={show(s.strongest.value, m)}
                max={max}
                color={TONE.avoid}
              />
            ) : null}
          </dl>
        </>
      ) : null}
      {w ? (
        <div className="mt-auto space-y-1.5 pt-4 text-xs leading-relaxed text-muted">
          {s.also.length ? (
            <p>
              Also weaker: {s.also.map((a) => `${a.label} ${show(a.value, m)} (${balls(a)})`).join("; ")}.
            </p>
          ) : null}
          {s.bigger ? (
            <p>
              Further from the overall figure, but it doesn’t stand out among comparable {who}: {s.bigger.label} {show(s.bigger.value, m)} ({balls(s.bigger)}).
            </p>
          ) : null}
          <p>{w.confidence ? `Stands out among comparable ${who} · ${w.confidence} confidence` : `Clear on ${possessive(name)} own record, not compared with other ${who}`}</p>
        </div>
      ) : s.lowest ? (
        <p className="mt-auto pt-4 text-xs leading-relaxed text-muted">Worse there so far, but not by enough to call it a weak spot.</p>
      ) : null}
    </article>
  );
}

/** Where the player is weakest: one card each for the ball (or the batter), the ground and the country. */
export function PlayerWeakSpots({ spots, name, discipline, sub }: { spots: WeakSpot[]; name: string; discipline: Discipline; sub: string }) {
  if (!spots.length) return null;
  return (
    <section aria-labelledby={`${discipline}-weak`} className="mt-8">
      <h2 id={`${discipline}-weak`} className="section-title">
        Where {name} is weakest
      </h2>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted">{sub}</p>
      <div className={`mt-4 grid grid-cols-1 gap-4 ${spots.length > 2 ? "lg:grid-cols-3 md:max-lg:[&>:last-child]:col-span-2" : ""} ${spots.length > 1 ? "md:grid-cols-2" : ""}`}>
        {spots.map((s) => (
          <Card key={s.aspect} s={s} name={name} discipline={discipline} />
        ))}
      </div>
    </section>
  );
}
