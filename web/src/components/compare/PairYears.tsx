"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART, axisTick, useReducedMotion } from "../charts/Charts";

export type PairYear = { year: number; a: number | null; b: number | null; aInnings: number | null; bInnings: number | null };

/** Runs or wickets per calendar year, one line per player. A year without an innings leaves a gap. */
export function PairYears({ data, names, unit }: { data: PairYear[]; names: { a: string; b: string }; unit: string }) {
  const still = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ left: -8, right: 12, top: 8, bottom: 0 }} accessibilityLayer={false}>
        <CartesianGrid stroke={CHART.grid} vertical={false} />
        <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} minTickGap={12} />
        <YAxis tick={axisTick} tickFormatter={(v: number) => v.toLocaleString("en-GB")} axisLine={false} tickLine={false} allowDecimals={false} width={48} />
        <Tooltip
          cursor={{ stroke: CHART.ref }}
          itemStyle={{ color: "var(--fg)" }}
          formatter={(v, name, item) => {
            const y = item.payload as PairYear;
            const innings = item.dataKey === "a" ? y.aInnings : y.bInnings;
            return [`${Number(v).toLocaleString("en-GB")} ${unit}${innings === null ? "" : ` in ${innings} innings`}`, String(name)];
          }}
          separator=": "
        />
        {(["a", "b"] as const).map((s, i) => (
          <Line key={s} dataKey={s} name={names[s]} stroke={CHART.series[i]} strokeWidth={2} dot={{ r: 3, fill: CHART.series[i], strokeWidth: 0 }} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={!still} connectNulls={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
