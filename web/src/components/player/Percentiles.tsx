/** Where a player ranks among comparable players, batting and bowling apart: a chart and a table for each. */
import type { ProfileAxisRow } from "@/lib/contract/db";
import type { Discipline } from "@/lib/career";
import { capitalise, int, num } from "@/lib/format";
import { adjustedNote, axisTerm } from "@/lib/terms";
import { ChartFrame, PercentileRadar } from "@/components/charts/Charts";
import { TableWrap } from "@/components/data";
import { ordinal } from "@/components/numbers";

export const percentileTableId = (d: Discipline) => `percentiles-${d}`;

/** The groups that have measures, the player's main discipline first. */
export function byDiscipline(axes: ProfileAxisRow[], lead: Discipline | null): { d: Discipline; axes: ProfileAxisRow[] }[] {
  const order: Discipline[] = lead === "bowling" ? ["bowling", "batting"] : ["batting", "bowling"];
  return order.map((d) => ({ d, axes: axes.filter((a) => a.discipline === d) })).filter((g) => g.axes.length);
}

/** A radar needs three spokes; with fewer measures, bars. */
export function PercentileCard({ d, axes, name, color }: { d: Discipline; axes: ProfileAxisRow[]; name: string; color: string }) {
  return (
    <div className="card flex flex-col p-4 sm:p-5">
      <h3 className="sub-title">{capitalise(d)} percentiles</h3>
      <p className="mt-0.5 text-xs text-muted">Against players with a comparable number of balls {d === "batting" ? "faced" : "bowled"}.</p>
      {axes.length > 2 ? (
        <ChartFrame
          label={`Radar chart of ${name}'s ${d} percentiles: ${axes.map((a) => `${axisTerm(a).term} ${ordinal(a.percentile)}`).join(", ")}.`}
          tableId={percentileTableId(d)}
          className="h-72 sm:h-80"
        >
          <PercentileRadar data={axes.map((a) => ({ label: axisTerm(a).term, percentile: a.percentile }))} colors={[color]} />
        </ChartFrame>
      ) : (
        <ul className="mt-4 space-y-3">
          {axes.map((a) => (
            <li key={a.axis} className="text-sm">
              <span className="flex items-baseline justify-between gap-3">
                <span>{axisTerm(a).term}</span>
                <span className="font-semibold tabular-nums">{ordinal(a.percentile)}</span>
              </span>
              <span className="mt-1 block h-2 rounded-full bg-surface-3" aria-hidden="true">
                <span className="block h-2 rounded-full" style={{ width: `${a.percentile}%`, background: color }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PercentileTable({ d, axes, format }: { d: Discipline; axes: ProfileAxisRow[]; format: string }) {
  const note = adjustedNote(d, axes);
  return (
    <div id={percentileTableId(d)} tabIndex={-1}>
      <h3 className="sub-title mb-3">{capitalise(d)}</h3>
      <TableWrap caption={`${format} ${d} percentiles`}>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col" className="num">Value</th>
            <th scope="col" className="num">Percentile</th>
            <th scope="col" className="num">Balls</th>
          </tr>
        </thead>
        <tbody>
          {axes.map((a) => (
            <tr key={a.axis}>
              <th scope="row" className="!font-normal">
                <span className="font-medium">{axisTerm(a).term}</span> <span className="text-xs text-muted">{axisTerm(a).help}</span>
              </th>
              <td className="num">{num(a.value)}</td>
              <td className="num font-semibold">{num(a.percentile, 0)}</td>
              <td className="num">{int(a.balls)}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
    </div>
  );
}
