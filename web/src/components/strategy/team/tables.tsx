/** The match plan's tables: the same figures as its charts, with the counts behind them. Server components. */
import { int, num, pct } from "@/lib/format";
import type { PhasePair, Situation, TypeBattle } from "@/lib/teamplan";
import { RecordCells, RecordHeads, TableWrap } from "@/components/data";
import { Label } from "../bits";
import { SideTag } from "./parts";
import type { PlanSide } from "./types";

export function PhaseTable({ bat, bowl, rows }: { bat: PlanSide; bowl: PlanSide; rows: PhasePair[] }) {
  return (
    <TableWrap caption={`${bat.name} batting against ${bowl.name} bowling, by phase`}>
      <thead>
        <tr>
          <th scope="col">Phase</th>
          <th scope="col">Side</th>
          <th scope="col" className="num">Inns</th>
          <th scope="col" className="num">Balls</th>
          <th scope="col" className="num">Runs</th>
          <th scope="col" className="num">Wkts</th>
          <th scope="col" className="num">Run rate</th>
          <th scope="col" className="num">Balls/wkt</th>
          <th scope="col" className="num">Dot %</th>
          <th scope="col" className="num">4s+6s %</th>
        </tr>
      </thead>
      <tbody>
        {rows.flatMap((r) =>
          (
            [
              [bat, r.bat, "batting"],
              [bowl, r.bowl, "bowling"],
            ] as const
          ).map(([side, c, does]) =>
            c ? (
              <tr key={`${r.key}-${does}`}>
                <th scope="row" className="!font-normal"><Label text={r.label} /></th>
                <td className="whitespace-nowrap"><SideTag side={side} /> {does}</td>
                <td className="num">{c.innings.toLocaleString("en-GB")}</td>
                <td className="num">{c.balls.toLocaleString("en-GB")}</td>
                <td className="num">{c.runs.toLocaleString("en-GB")}</td>
                <td className="num">{c.wickets.toLocaleString("en-GB")}</td>
                <td className="num font-semibold">{num(c.runRate)}</td>
                <td className="num">{num(c.ballsPerWicket, 1)}</td>
                <td className="num">{pct(c.dotPct)}</td>
                <td className="num">{pct(c.boundaryPct)}</td>
              </tr>
            ) : null,
          ),
        )}
      </tbody>
    </TableWrap>
  );
}

export function TypeTable({ bat, bowl, battle }: { bat: PlanSide; bowl: PlanSide; battle: TypeBattle }) {
  return (
    <TableWrap caption={`${bat.name} batting against each bowling type, and how ${bowl.name} have used it`}>
      <thead>
        <tr>
          <th scope="col">Bowling type</th>
          <th scope="col" className="num">{bat.code} balls</th>
          <th scope="col" className="num">Runs</th>
          <th scope="col" className="num">Wkts</th>
          <th scope="col" className="num">Bat avg</th>
          <th scope="col" className="num">SR</th>
          <th scope="col" className="num">Dot %</th>
          <th scope="col" className="num">{bowl.code} balls</th>
          <th scope="col" className="num">Share</th>
          <th scope="col" className="num">Wkts</th>
          <th scope="col" className="num">Bowl avg</th>
          <th scope="col" className="num">Econ</th>
          <th scope="col" className="num">Balls/wkt</th>
        </tr>
      </thead>
      <tbody>
        {battle.rows.map(({ key, label, bat: b, bowl: w }) => (
          <tr key={key}>
            <th scope="row" className="!font-normal">{label}</th>
            <td className="num">{int(b.balls)}</td>
            <td className="num">{int(b.runs)}</td>
            <td className="num">{int(b.wickets)}</td>
            <td className="num font-semibold">{num(b.average, 1)}</td>
            <td className="num">{num(b.strikeRate, 1)}</td>
            <td className="num">{pct(b.dotPct)}</td>
            <td className="num">{int(w?.balls ?? 0)}</td>
            <td className="num font-semibold">{pct(w?.share ?? 0)}</td>
            <td className="num">{int(w?.wickets ?? 0)}</td>
            <td className="num">{num(w?.average, 1)}</td>
            <td className="num">{num(w?.economy)}</td>
            <td className="num">{num(w?.strikeRate, 1)}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">All types</th>
          <td className="num">{int(battle.usual.balls)}</td>
          <td className="num">{int(battle.usual.runs)}</td>
          <td className="num">{int(battle.usual.wickets)}</td>
          <td className="num font-semibold">{num(battle.usual.average, 1)}</td>
          <td className="num">{num(battle.usual.strikeRate, 1)}</td>
          <td className="num">{pct(battle.usual.dotPct)}</td>
          <td colSpan={6} />
        </tr>
      </tbody>
    </TableWrap>
  );
}

/** Won, lost, tied, drawn and no result for both sides in each situation. */
export function RecordTable({ caption, rows, sides, minMatches }: { caption: string; rows: Situation[]; sides: [PlanSide, PlanSide]; minMatches: number }) {
  return (
    <TableWrap caption={caption}>
      <thead>
        <RecordHeads first="Situation and side" />
      </thead>
      <tbody>
        {rows.flatMap((r) =>
          [r.team, r.opponent].map((x, i) =>
            x?.matches ? (
              <tr key={`${r.key}-${i}`}>
                <th scope="row" className="!font-normal">
                  {r.label} <SideTag side={sides[i]} className="ml-1" />
                </th>
                <RecordCells r={x} minMatches={minMatches} />
              </tr>
            ) : null,
          ),
        )}
      </tbody>
    </TableWrap>
  );
}
