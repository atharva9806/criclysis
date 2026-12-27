"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type MatchBar = {
  key: string;
  /** The match page. */
  href: string;
  value: number;
  /** Drawn on the bar: "73*". */
  text: string;
  /** Everything about the innings; the link's name and the line above the chart. */
  label: string;
  /** Not out: a hollow bar. */
  hollow?: boolean;
  /** The bowler got the batter out: a round mark over the bar. */
  mark?: boolean;
};

/** The next round number at or above n, for the top of an axis. */
export function niceTop(n: number): number {
  if (n <= 5) return Math.max(1, Math.ceil(n));
  const unit = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * unit).find((v) => v >= n && Number.isInteger(v)) ?? 10 * unit;
}

/**
 * One bar per innings, oldest on the left, and every bar is a link to its
 * match. Plain elements rather than a chart library, so the bars can be
 * tabbed to, opened in a new tab, and work without JavaScript. On narrow
 * screens a bar stays wide enough to tap (24 px), and the chart scrolls
 * sideways, starting at the newest innings.
 */
export function MatchBars({ data, color, average, hint = "Tap a bar to open that match." }: { data: MatchBar[]; color: string; average?: number | null; hint?: string }) {
  const [active, setActive] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, []);
  const shown = data.find((d) => d.key === active);
  const top = niceTop(Math.max(1, average ?? 0, ...data.map((d) => d.value)));
  const best = Math.max(...data.map((d) => d.value));
  const crowded = data.length > 24;
  return (
    <div>
      <p className="mb-3 min-h-10 text-sm leading-snug sm:min-h-5" aria-hidden="true">
        {shown ? <span className="font-medium">{shown.label}</span> : <span className="text-muted">{hint}</span>}
      </p>
      <div className="flex gap-2">
        <div className="relative h-52 w-7 shrink-0 text-right text-[11px] tabular-nums text-muted" aria-hidden="true">
          <span className="absolute right-0 top-4">{top}</span>
          {top % 2 === 0 ? <span className="absolute right-0 top-[calc(50%+0.5rem)] -translate-y-1/2">{top / 2}</span> : null}
          <span className="absolute bottom-0 right-0">0</span>
        </div>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto" onPointerLeave={() => setActive(null)}>
          <div className="relative h-52 pt-6" style={{ minWidth: data.length * 24 }}>
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 top-6 border-b border-t" style={{ borderColor: "var(--chart-grid)" }}>
              <div className="absolute inset-x-0 top-1/2 border-t" style={{ borderColor: "var(--chart-grid)" }} />
              {average != null ? <div className="absolute inset-x-0 border-t-2 border-dashed border-fg/60" style={{ bottom: `${(100 * average) / top}%` }} /> : null}
            </div>
            <ul className="relative flex h-full items-end">
              {data.map((d) => (
                <li key={d.key} className="h-full min-w-0 flex-1">
                  <Link
                    href={d.href}
                    prefetch={false}
                    aria-label={`${d.label}. Open the match.`}
                    className="group relative flex h-full flex-col items-center justify-end rounded-[3px] px-px outline-offset-[-2px] hover:bg-surface-2 sm:px-[2px]"
                    onPointerEnter={() => setActive(d.key)}
                    onFocus={() => setActive(d.key)}
                    onBlur={() => setActive(null)}
                  >
                    {d.mark ? <span className="mb-0.5 h-2 w-2 shrink-0 rounded-full border border-surface bg-negative" /> : null}
                    {!crowded || d.value === best ? <span className="mb-0.5 text-[11px] font-semibold leading-none tabular-nums">{d.text}</span> : null}
                    <span
                      className="w-full max-w-7 shrink-0 rounded-t-[3px] border-[1.5px] border-b-0 transition-opacity group-hover:opacity-80"
                      style={{ height: `${Math.max(d.value ? 1.5 : 0.75, (100 * d.value) / top)}%`, maxHeight: "100%", borderColor: color, background: d.hollow ? `color-mix(in oklab, ${color} 18%, transparent)` : color }}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
