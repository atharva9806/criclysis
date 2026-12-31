"use client";

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import type { Sheet, SheetBall } from "@/lib/replay/sheet";

type Flat = { ball: SheetBall; team: string };

/** The marks themselves. They never change, so pointing at a ball does not redraw six hundred of them. */
const Marks = memo(function Marks({ sheet }: { sheet: Sheet }) {
  const starts = sheet.innings.map((_, k) => sheet.innings.slice(0, k).reduce((n, inn) => n + inn.overs.reduce((m, o) => m + o.balls.length, 0), 0));
  return sheet.innings.map((inn, k) => {
    const first = inn.overs.map((_, j) => starts[k] + inn.overs.slice(0, j).reduce((n, o) => n + o.balls.length, 0));
    return (
      <div key={k} className={k ? "mt-4 border-t border-line pt-3" : ""}>
        <p className="sticky left-0 mb-1.5 w-max text-xs font-medium text-muted">{inn.team}</p>
        <div className="overs">
          {inn.overs.map((o, j) => (
            <div key={o.over} className="min-w-0">
              <span className="block h-4 text-center text-[0.6875rem] leading-4 text-muted">{o.over === 0 || (o.over + 1) % 5 === 0 ? o.over + 1 : ""}</span>
              {o.balls.map((b, i) => (
                <span key={i} className="ball" data-tone={b[1]} data-i={first[j] + i}>
                  {b[0]}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  });
});

/**
 * Every ball of a match on one sheet, an over to a column. Pointing at a ball,
 * tapping it, or moving along with the arrow keys says who bowled it, to whom
 * and what happened. For assistive technology the sheet is one slider over the
 * balls, so it is a single stop in the tab order.
 */
export function BallSheet({ sheet, label }: { sheet: Sheet; label: string }) {
  const balls = useMemo<Flat[]>(() => sheet.innings.flatMap((inn) => inn.overs.flatMap((o) => o.balls.map((ball) => ({ ball, team: inn.team })))), [sheet]);
  const [at, setAt] = useState(balls.length - 1);
  const grid = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);

  useEffect(() => {
    const root = grid.current;
    const el = root?.querySelector<HTMLElement>(`[data-i="${at}"]`);
    if (!root || !el) return;
    el.dataset.on = "";
    if (byKey.current) {
      // Keep the ball in view inside the sheet on phones, without moving the page.
      const [a, b] = [el.getBoundingClientRect(), root.getBoundingClientRect()];
      if (a.left < b.left + 24 || a.right > b.right - 24) root.scrollLeft += a.left - b.left - b.width / 2;
      byKey.current = false;
    }
    return () => {
      delete el.dataset.on;
    };
  }, [at]);

  const point = (e: SyntheticEvent) => {
    const i = (e.target as HTMLElement).closest<HTMLElement>("[data-i]")?.dataset.i;
    if (i !== undefined) setAt(Number(i));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 6, PageUp: -6, Home: -balls.length, End: balls.length }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    byKey.current = true;
    setAt((i) => Math.min(balls.length - 1, Math.max(0, i + step)));
  };

  const cur = balls[at];
  if (!cur) return null;
  const [, tone, over, bowler, batter, what, score] = cur.ball;
  const said = `${sheet.people[bowler]} to ${sheet.people[batter]}, ${what}`;
  return (
    <div>
      <p aria-hidden="true" className="flex min-h-11 items-start gap-3 text-sm leading-snug sm:min-h-6">
        <span className="w-9 shrink-0 text-muted">{over}</span>
        <span className="min-w-0 flex-1">
          {sheet.people[bowler]} to {sheet.people[batter]}, <span className={tone === "wicket" ? "font-semibold text-accent" : "font-semibold"}>{what}</span>
        </span>
        <span className="shrink-0 text-muted">
          {cur.team} {score}
        </span>
      </p>
      <div
        ref={grid}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={balls.length}
        aria-valuenow={at + 1}
        aria-valuetext={`${cur.team}, over ${over}: ${said}. ${score}`}
        onKeyDown={onKey}
        onPointerOver={(e) => {
          if (e.pointerType === "mouse") point(e);
        }}
        onClick={point}
        className="ball-sheet mt-3 overflow-x-auto overscroll-x-contain rounded-[3px] pb-2 pr-0.5 outline-offset-4 sm:overflow-visible"
      >
        <Marks sheet={sheet} />
      </div>
    </div>
  );
}
