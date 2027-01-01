"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ordinal } from "../numbers";

/**
 * Chart colours are CSS variables from app/globals.css, so every chart
 * follows the light or dark theme without re-rendering.
 */
export const CHART = {
  series: ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"],
  grid: "var(--chart-grid)",
  axis: "var(--chart-axis)",
  ref: "var(--chart-ref)",
  surface: "var(--surface)",
  fg: "var(--fg)",
  accent: "var(--accent)",
} as const;

export const axisTick = { fontSize: 11, fill: CHART.axis };

/** Whether a media query matches; `onServer` until the page is in the browser. */
function useMedia(query: string, onServer: boolean): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => onServer,
  );
}

/** True when the user asks for reduced motion; charts then skip their entry animation. Server render: no animation. */
export const useReducedMotion = (): boolean => useMedia("(prefers-reduced-motion: reduce)", true);

/**
 * The accessible frame every chart sits in: an image with a name, and a
 * link to the table with the same values ("view as table").
 */
export function ChartFrame({
  label,
  tableId,
  table,
  children,
  className = "h-64",
}: {
  label: string;
  /** The id of a table elsewhere on the page with the same values. */
  tableId?: string;
  /** Or the table itself, behind a "View as table" disclosure. */
  table?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className="m-0">
      <div role="img" aria-label={label} className={className}>
        {children}
      </div>
      {tableId ? (
        <figcaption className="mt-2 text-right text-xs">
          <a href={`#${tableId}`} className="link">
            View as table
          </a>
        </figcaption>
      ) : null}
      {table ? (
        <details className="group mt-3">
          <summary className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-fg underline decoration-control underline-offset-4">
            <span className="group-open:hidden">View as table</span>
            <span className="hidden group-open:inline">Hide table</span>
          </summary>
          <div className="mt-2">{table}</div>
        </details>
      ) : null}
    </figure>
  );
}

/** A label in two lines when it is long, so that it still fits beside the web on a phone. */
export function twoLines(label: string): string[] {
  if (label.length < 10 || !label.includes(" ")) return [label];
  const words = label.split(" ");
  const longest = (n: number) => Math.max(words.slice(0, n).join(" ").length, words.slice(n).join(" ").length);
  const cut = words.slice(1).reduce((best, _, i) => (longest(i + 1) < longest(best) ? i + 1 : best), 1);
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}

function RadarLabel({ x = 0, y = 0, cy = 0, textAnchor = "middle", payload }: { x?: number | string; y?: number | string; cy?: number | string; textAnchor?: "start" | "middle" | "end" | "inherit"; payload?: { value?: unknown } }) {
  const lines = twoLines(String(payload?.value ?? ""));
  const dy = Number(y) - Number(cy);
  // Away from the web: up at the top, down at the bottom, centred at the sides.
  const first = textAnchor === "middle" ? (dy < 0 ? -(lines.length - 1) : 0) : 0.35 - (lines.length - 1) / 2;
  return (
    <text x={x} y={y} textAnchor={textAnchor} fontSize={axisTick.fontSize} fill={CHART.fg}>
      {lines.map((l, i) => (
        <tspan key={l} x={x} dy={`${i ? 1.1 : first * 1.1}em`}>
          {l}
        </tspan>
      ))}
    </text>
  );
}

/** Percentiles against the cohort (0-100), one spoke per measure; one polygon per series. With two, the caller names them in a key. */
export function PercentileRadar({
  data,
  series = [{ key: "percentile", name: "Percentile" }],
  colors = CHART.series,
}: {
  data: Record<string, string | number>[];
  series?: { key: string; name: string }[];
  /** One colour per series; defaults to the Okabe-Ito chart tokens. */
  colors?: readonly string[];
}) {
  const still = useReducedMotion();
  const narrow = useMedia("(max-width: 40rem)", false); // room for the labels on a phone
  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart data={data} outerRadius={narrow ? "58%" : "72%"} accessibilityLayer={false}>
        <PolarGrid stroke={CHART.grid} />
        <PolarAngleAxis dataKey="label" tick={RadarLabel} />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        {series.map((s, i) => (
          <Radar
            key={s.key}
            name={s.name}
            dataKey={s.key}
            stroke={colors[i % colors.length]}
            fill={colors[i % colors.length]}
            fillOpacity={series.length > 1 ? 0.12 : 0.2}
            strokeWidth={2}
            isAnimationActive={!still}
          />
        ))}
        <Tooltip formatter={(v, name) => [`${ordinal(Number(v))} percentile`, series.length > 1 ? String(name) : ""]} separator={series.length > 1 ? ": " : ""} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

/** One bar per calendar year (runs or wickets), with the innings behind each in the tooltip. */
export function YearBars({ data, unit, color = CHART.series[0] }: { data: { year: number; value: number; innings: number | null }[]; unit: string; color?: string }) {
  const still = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: -12, right: 8, top: 8, bottom: 0 }} accessibilityLayer={false}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} minTickGap={8} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} width={44} />
        <Tooltip
          cursor={{ fill: "var(--surface-2)" }}
          formatter={(v, _n, item) => {
            const inns = (item?.payload as { innings?: number | null } | undefined)?.innings;
            return [`${Number(v).toLocaleString("en-GB")} ${unit}${inns != null ? ` in ${inns} innings` : ""}`, ""];
          }}
          separator=""
        />
        <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={!still} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export type ResultYear = { year: string | number; won: number; lost: number; other: number; matches: number };

/** Results per calendar year as stacked bars (won, lost, other); counts, not rates, so a thin year never looks precise. */
export function ResultsByYear({ data, colors }: { data: ResultYear[]; colors?: { won: string; lost: string; other: string } }) {
  const still = useReducedMotion();
  const c = colors ?? { won: "var(--chart-3)", lost: "var(--chart-2)", other: "var(--chart-6)" };
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8, bottom: 0 }} accessibilityLayer={false}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} minTickGap={6} />
        <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} width={40} />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} />
        <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
        <Bar dataKey="won" name="Won" stackId="r" fill={c.won} isAnimationActive={!still} maxBarSize={40} />
        <Bar dataKey="lost" name="Lost" stackId="r" fill={c.lost} isAnimationActive={!still} maxBarSize={40} />
        <Bar dataKey="other" name="Tied, drawn or no result" stackId="r" fill={c.other} radius={[3, 3, 0, 0]} isAnimationActive={!still} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}
