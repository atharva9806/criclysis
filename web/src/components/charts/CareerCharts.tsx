"use client";

/** Charts for a whole career: a volume per year stacked by format, and one rate per format. */
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CareerYear } from "@/lib/career";
import type { Fmt } from "@/lib/contract/pipeline";
import { FORMAT_LABEL } from "@/lib/format";
import { CHART, axisTick, useReducedMotion } from "./Charts";

/**
 * One colour per format, the same in every chart here. Test and ODI stay
 * apart for colour-blind readers; the T20I green is close to both, so it is
 * also hatched wherever formats touch.
 */
const FORMAT_COLOR: Record<Fmt, string> = { test: "var(--chart-1)", odi: "var(--chart-2)", t20i: "var(--chart-3)" };
const HATCH = "repeating-linear-gradient(45deg, var(--chart-3) 0 3px, color-mix(in oklab, var(--chart-3) 45%, var(--surface)) 3px 5px)";

function FormatKey({ formats }: { formats: Fmt[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-hidden="true">
      {formats.map((f) => (
        <li key={f} className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-[2px]" style={{ background: f === "t20i" ? HATCH : FORMAT_COLOR[f] }} />
          {FORMAT_LABEL[f]}
        </li>
      ))}
    </ul>
  );
}

/** Runs or wickets per calendar year, one stack per year with Tests at the bottom. The tooltip gives the innings behind each part. */
export function YearsByFormat({ id, data, formats, unit }: { id: string; data: CareerYear[]; formats: Fmt[]; unit: string }) {
  const still = useReducedMotion();
  const hatch = `${id}-t20i`;
  return (
    <div className="flex h-full flex-col">
      <FormatKey formats={formats} />
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: -8, right: 8, top: 8, bottom: 0 }} accessibilityLayer={false}>
            <defs>
              <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="5" height="5" style={{ fill: FORMAT_COLOR.t20i }} />
                <rect width="2" height="5" style={{ fill: "var(--surface)", fillOpacity: 0.55 }} />
              </pattern>
            </defs>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="year" tick={axisTick} axisLine={false} tickLine={false} minTickGap={8} />
            <YAxis tick={axisTick} tickFormatter={(v: number) => v.toLocaleString("en-GB")} axisLine={false} tickLine={false} allowDecimals={false} width={48} />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              itemStyle={{ color: "var(--fg)" }}
              // Top of the stack first, as the eye reads the bar.
              itemSorter={(item) => -formats.indexOf(item.dataKey as Fmt)}
              labelFormatter={(year, items) => {
                const y = items?.[0]?.payload as CareerYear | undefined;
                return y ? `${year}: ${y.total.toLocaleString("en-GB")} ${unit}` : `${year}`;
              }}
              formatter={(v, _name, item) => {
                const f = item.dataKey as Fmt;
                const inns = (item.payload as CareerYear)[`${f}Innings`];
                return [`${Number(v).toLocaleString("en-GB")}${inns !== null ? ` in ${inns} innings` : ""}`, FORMAT_LABEL[f]];
              }}
              separator=": "
            />
            {formats.map((f) => (
              // The surface-coloured edge leaves a gap between the parts of a stack.
              <Bar key={f} dataKey={f} stackId="format" fill={f === "t20i" ? `url(#${hatch})` : FORMAT_COLOR[f]} stroke="var(--surface)" strokeWidth={1} maxBarSize={40} isAnimationActive={!still} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export type FormatRate = { format: Fmt; value: number | null; /** "58.50" */ text: string; /** "262 dismissals" */ sample: string };

/** The format's name with its sample underneath, so a rate from a handful of balls is never read as a settled one. */
function RateTick({ y = 0, payload, data }: { y?: number; payload?: { value: Fmt }; data: FormatRate[] }) {
  const row = data.find((d) => d.format === payload?.value);
  if (!row) return null;
  return (
    <text x={0} y={y} textAnchor="start">
      <tspan x={0} dy="-0.15em" style={{ fill: "var(--fg)", fontSize: 13, fontWeight: 600 }}>
        {FORMAT_LABEL[row.format]}
      </tspan>
      <tspan x={0} dy="1.25em" style={{ fill: "var(--muted)", fontSize: 11 }}>
        {row.sample}
      </tspan>
    </text>
  );
}

/** One rate in each format as horizontal bars from zero, each labelled with its value. */
export function RateByFormat({ data, unit }: { data: FormatRate[]; unit: string }) {
  const still = useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart layout="vertical" data={data} margin={{ left: 0, right: 64, top: 0, bottom: 0 }} accessibilityLayer={false}>
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis type="category" dataKey="format" width={104} axisLine={false} tickLine={false} interval={0} tick={<RateTick data={data} />} />
        <Tooltip
          cursor={{ fill: "var(--surface-2)" }}
          itemStyle={{ color: "var(--fg)" }}
          labelFormatter={(f) => FORMAT_LABEL[f as Fmt]}
          formatter={(_v, _name, item) => {
            const d = item.payload as FormatRate;
            return [`${d.text} ${unit}, ${d.sample}`, ""];
          }}
          separator=""
        />
        <Bar dataKey="value" barSize={16} radius={[0, 4, 4, 0]} isAnimationActive={!still}>
          {data.map((d) => (
            <Cell key={d.format} fill={FORMAT_COLOR[d.format]} />
          ))}
          <LabelList dataKey="text" position="right" style={{ fill: "var(--fg)", fontSize: 13, fontWeight: 600 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
