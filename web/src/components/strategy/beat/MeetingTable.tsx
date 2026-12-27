/** One side's batters down, the other side's bowlers across: what has happened between each pair. */
import Link from "next/link";
import type { Fmt } from "@/lib/contract/pipeline";
import { shortName } from "@/lib/names";
import { duelHref } from "@/components/player/Rivals";
import { TableWrap } from "@/components/data";
import { COLOR, LevelSign, type Level } from "../getout/marks";
import type { Cell, Grid } from "./model";

/** Orange: the bowler has the better of it, which is hard for the batter. Blue: the batter has. */
const levelOf = (c: NonNullable<Cell>): Level => (c.v.kind === "bowler" ? "hard" : c.v.kind === "batter" ? "easy" : "even");
const SAY: Record<NonNullable<Cell>["v"]["kind"], string> = { bowler: "bowler ahead", batter: "batter ahead", even: "level", few: "too few balls to say" };

export function MeetingTable({ grid, fmt, caption }: { grid: Grid; fmt: Fmt; caption: string }) {
  return (
    <TableWrap caption={caption}>
      <thead>
        <tr>
          <th scope="col">Batter</th>
          {grid.bowlers.map((b) => (
            <th key={b.slug} scope="col" className="num">{shortName(b.scorecardName)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {grid.rows.map(({ batter, cells }) => (
          <tr key={batter.slug}>
            <th scope="row" className="whitespace-nowrap">{shortName(batter.scorecardName)}</th>
            {cells.map((c, i) => {
              const bowler = grid.bowlers[i];
              if (!c) return <td key={bowler.slug} className="num text-muted"><span className="sr-only">never met</span><span aria-hidden="true">–</span></td>;
              const level = levelOf(c);
              const quiet = c.v.kind === "few";
              return (
                <td key={bowler.slug} className="num" style={level === "even" ? undefined : { boxShadow: `inset 0 -3px 0 ${COLOR[level]}` }}>
                  <Link href={duelHref(batter.slug, bowler.slug, fmt)} prefetch={false} className={`inline-flex min-h-10 flex-col items-end justify-center leading-tight hover:underline ${quiet ? "text-muted" : ""}`}>
                    <span className="whitespace-nowrap font-semibold">
                      {level === "even" ? null : <LevelSign level={level} />} {c.outs ? `${c.outs} out` : "not out"}
                      <span className="sr-only">, {SAY[c.v.kind]}{c.v.clear ? ", a clear gap" : ""},</span>
                      {c.v.clear ? <span aria-hidden="true"> ✓</span> : null}
                    </span>
                    <span className="whitespace-nowrap text-xs text-muted">{c.runs} off {c.balls}</span>
                  </Link>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
