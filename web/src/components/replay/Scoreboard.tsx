"use client";

import type { ReactNode } from "react";
import type { Replay } from "@/lib/contract/pipeline";
import { currentPartnership, outcomeOf, type InningsCard, type MatchState, type Timeline } from "@/lib/replay/engine";
import { Flag } from "../broadcast/Flag";
import Counter from "../reactbits/Counter";
import { fixed, plural } from "./format";
import { useMark } from "./marks";

function Batter({ name, row, striker }: { name: string; row?: { runs: number; balls: number }; striker: boolean }) {
  return (
    <li className="flex items-baseline justify-between gap-3">
      <span className="truncate">
        {name}
        {striker && (
          <>
            <span aria-hidden="true" className="ml-1">
              *
            </span>
            <span className="sr-only"> (on strike)</span>
          </>
        )}
      </span>
      <span className="shrink-0 tabular-nums">
        <span className="score text-xl">{row?.runs ?? 0}</span>
        <span className="text-muted"> ({row?.balls ?? 0})</span>
      </span>
    </li>
  );
}

/** A plate turning: short, no overshoot, no blur, and still on load. */
const ROLL = { fontSize: "1em", duration: 0.35, bounce: 0, stagger: 0, fade: 0.08, motionBlur: false, intro: false } as const;

/** One figure of the lower strip. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-2.5 sm:px-5">
      <dt className="label">{label}</dt>
      <dd className="score mt-1 text-2xl">{children}</dd>
    </div>
  );
}

function PrevFlag({ team }: { team: string }) {
  return <Flag mark={useMark(team)} size="xs" />;
}

/**
 * The scoreboard: the batting side, runs and wickets, overs, and the chase
 * figures. The runs and wickets roll over like the plates on a ground's
 * scoreboard (Counter); under reduced motion they just change.
 */
export default function Scoreboard({ replay, timeline, state, card }: { replay: Replay; timeline: Timeline; state: MatchState; card?: InningsCard }) {
  const people = replay.people;
  const name = (i: number | null) => (i == null ? "" : people[i]?.name ?? "");
  const row = (i: number | null) => card?.batting.find((b) => b.person === i);
  const bowler = card?.bowling.find((b) => b.person === state.bowler);
  const partnership = currentPartnership(card);
  const nextInnings = timeline.innings[state.innings + 1];
  const allOut = state.wickets >= 10;
  const outcome = state.matchComplete ? outcomeOf(replay) : null;
  const limited = state.ballsLeft != null || state.target != null;
  const bat = useMark(state.battingTeam);
  const bowl = useMark(state.bowlingTeam);

  return (
    <section aria-labelledby="scoreboard-title" className="overflow-hidden rounded-card border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 sm:px-5">
        <span className="label">
          Innings {state.innings + 1}
          {state.phase && limited ? ` · ${state.phase.label}` : ""}
        </span>
        {state.previous.length ? (
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {state.previous.map((p, i) => (
              <span key={`${p.team}-${i}`} className="inline-flex items-center gap-1.5 tabular-nums">
                <PrevFlag team={p.team} />
                <span className="text-fg">{p.team}</span> {p.runs}
                {p.wickets < 10 ? `/${p.wickets}` : ""} ({p.overs} ov)
              </span>
            ))}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pb-5 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 id="scoreboard-title" className="flex items-center gap-2.5 text-base font-semibold">
            <Flag mark={bat} size="md" />
            {state.battingTeam}
          </h2>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="score inline-flex items-baseline text-score">
              <Counter {...ROLL} value={state.runs} />
              {allOut ? null : (
                <span className="inline-flex items-baseline text-muted">
                  /<Counter {...ROLL} value={state.wickets} />
                </span>
              )}
            </span>
            <span className="score text-xl text-muted">
              {allOut ? "all out · " : ""}
              {state.overs} <span className="text-base">ov</span>
            </span>
          </p>
        </div>
        <p className="flex items-center gap-2 text-sm text-muted">
          v <Flag mark={bowl} size="sm" />
          <span className="font-medium text-fg">{state.bowlingTeam}</span>
          <span className="sr-only">, bowling</span>
        </p>
      </div>

      <dl className={`grid grid-cols-2 border-t border-line ${state.target != null ? "sm:grid-cols-4" : "sm:grid-cols-2"} [&>div]:border-line max-sm:[&>div:nth-child(even)]:border-l max-sm:[&>div:nth-child(n+3)]:border-t sm:[&>div+div]:border-l`}>
        <Cell label="Run rate">{fixed(state.runRate)}</Cell>
        {state.target != null ? (
          <>
            <Cell label="Target">{state.target}</Cell>
            <Cell label="Required rate">{fixed(state.requiredRate)}</Cell>
            <Cell label="To win">
              {state.need && !state.inningsComplete ? (
                <>
                  {state.need}
                  {state.ballsLeft != null ? <span className="ml-1 text-sm font-normal text-muted">off {state.ballsLeft}</span> : null}
                </>
              ) : (
                "–"
              )}
            </Cell>
          </>
        ) : state.ballsLeft != null ? (
          <Cell label="Balls left">{state.ballsLeft}</Cell>
        ) : null}
      </dl>

      {outcome ? (
        <p className="border-t border-line bg-surface-2 px-4 py-3 text-base font-semibold sm:px-5" role="status">
          {outcome.text}
        </p>
      ) : state.inningsComplete ? (
        <p className="border-t border-line bg-surface-2 px-4 py-3 text-sm sm:px-5">
          <span className="text-base font-semibold">Innings break.</span>{" "}
          {nextInnings?.target != null
            ? `${nextInnings.team} need ${nextInnings.target} to win${nextInnings.ballLimit ? ` from ${plural(nextInnings.ballLimit, "ball")}` : ""}.`
            : nextInnings
              ? `${nextInnings.team} bat next.`
              : ""}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 border-t border-line px-4 py-4 text-sm sm:grid-cols-2 sm:px-5">
          <div>
            <p className="label">Batting</p>
            <ul className="mt-1.5 space-y-1">
              {state.striker != null && <Batter name={name(state.striker)} row={row(state.striker)} striker />}
              {state.nonStriker != null && <Batter name={name(state.nonStriker)} row={row(state.nonStriker)} striker={false} />}
            </ul>
            {partnership && (
              <p className="mt-2 text-xs text-muted tabular-nums">
                Partnership {partnership.runs} ({partnership.balls})
              </p>
            )}
          </div>
          <div>
            <p className="label">Bowling</p>
            <p className="mt-1.5 flex items-baseline justify-between gap-3">
              <span className="truncate">{name(state.bowler)}</span>
              <span className="shrink-0">
                <span aria-hidden="true" className="score text-xl">
                  {bowler ? `${bowler.overs}-${bowler.maidens}-${bowler.runs}-${bowler.wickets}` : "0-0-0-0"}
                </span>
                <span className="sr-only">
                  {bowler ? `${bowler.overs} overs, ${bowler.maidens} maidens, ${bowler.runs} runs, ${bowler.wickets} wickets` : "No balls bowled yet"}
                </span>
              </span>
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
