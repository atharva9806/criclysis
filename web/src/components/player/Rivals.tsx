/**
 * The opponents a player has met most, by balls: the bowlers they faced and
 * the batters they bowled to. Every row opens the two players' face to face.
 */
import Link from "next/link";
import type { Rival, Rivals as RivalRows } from "@/lib/data/duels";
import type { Discipline } from "@/lib/career";
import type { Fmt } from "@/lib/contract/pipeline";
import { MIN_BALLS, average, dotPct, strikeRate } from "@/lib/duel";
import { FORMAT_LABEL, int, num, pct, plural } from "@/lib/format";
import { qs } from "@/lib/params";
import { teamMark } from "@/lib/teams/flags";
import { Flag } from "@/components/broadcast/Flag";
import { ColHead, Section, TableWrap } from "@/components/data";
import { PhotoCredits, PlayerPhoto } from "@/components/PlayerPhoto";

const SHOWN = 6;

export const duelHref = (slug: string, rival: string, fmt?: Fmt) => `/compare${qs({ a: slug, b: rival, f: fmt })}#face-to-face`;

function RivalCard({ slug, who, r, side, most }: { slug: string; who: string; r: Rival; side: "bowler" | "batter"; most: number }) {
  const { runs, balls, outs } = r.tally;
  return (
    <li>
      <Link href={duelHref(slug, r.slug)} prefetch={false} className="card card-link flex h-full items-center gap-3.5 p-3">
        <PlayerPhoto photo={r.photo} name={r.name} team={r.team} size="sm" credit="list" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-tight">{r.name}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            {r.team ? <Flag mark={teamMark(r.team)} size="xs" /> : null}
            {r.formats.map((f) => FORMAT_LABEL[f]).join(", ")}
          </span>
          <span className="sr-only">{`: ${side === "bowler" ? `${who} scored` : "scored"} ${plural(runs, "run")} off ${plural(balls, "ball")}, out ${plural(outs, "time")}. See the face to face.`}</span>
          <span className="mt-2 block h-1.5 rounded-full bg-surface-3" aria-hidden="true">
            <span className="wipe block h-1.5 rounded-full" style={{ width: `${(100 * balls) / most}%`, background: "var(--team-line)" }} />
          </span>
          <span className="mt-1 block text-xs text-muted" aria-hidden="true">
            {plural(balls, "ball")}
          </span>
        </span>
        <span className="flex shrink-0 gap-4 text-right" aria-hidden="true">
          <span>
            <span className="score block text-2xl">{int(runs)}</span>
            <span className="text-xs text-muted">runs</span>
          </span>
          <span>
            <span className="score block text-2xl">{int(outs)}</span>
            <span className="text-xs text-muted">{outs === 1 ? "wicket" : "wickets"}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Every format added up, the player's main discipline first. A side of the game the player hardly takes part in is left out. */
export function RivalsSection({ slug, who, rivals, lead }: { slug: string; who: string; rivals: RivalRows; lead: Discipline | null }) {
  const faced = { side: "bowler" as const, rows: rivals.bowlers, title: `Bowlers ${who} has faced most`, note: `Runs ${who} scored off them, and how often they got ${who} out.` };
  const bowled = { side: "batter" as const, rows: rivals.batters, title: `Batters ${who} has bowled to most`, note: `Runs they scored off ${who}, and how often ${who} got them out.` };
  const [first, second] = (lead === "bowling" ? [bowled, faced] : [faced, bowled]).filter((l) => l.rows.length);
  if (!first) return null;
  const lists = second && second.rows[0].tally.balls >= MIN_BALLS ? [first, second] : [first];
  const shown = lists.map((l) => ({ ...l, rows: l.rows.slice(0, lists.length > 1 ? SHOWN : 2 * SHOWN) }));
  return (
    <Section id="rivals" title="Face to face" sub="The opponents met most, in every format, by balls. Tap one to see every meeting and who has had the better of it.">
      <div className={`grid grid-cols-1 gap-8 lg:gap-6 ${lists.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {shown.map((l) => (
          <div key={l.side}>
            <h3 className="sub-title">{l.title}</h3>
            <p className="mb-3 mt-0.5 text-sm text-muted">{l.note}</p>
            <ul className={`grid grid-cols-1 gap-2.5 ${lists.length > 1 ? "" : "lg:grid-cols-2 lg:gap-x-6"}`}>
              {l.rows.map((r) => (
                <RivalCard key={r.slug} slug={slug} who={who} r={r} side={l.side} most={Math.max(...l.rows.map((x) => x.tally.balls))} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <PhotoCredits people={shown.flatMap((l) => l.rows)} className="mt-2" />
    </Section>
  );
}

/** The same opponents in one format, with every figure. */
export function RivalTable({ slug, fmt, rows, side, caption }: { slug: string; fmt: Fmt; rows: Rival[]; side: "bowler" | "batter"; caption: string }) {
  return (
    <TableWrap caption={caption}>
      <thead>
        <tr>
          <th scope="col">{side === "bowler" ? "Bowler" : "Batter"}</th>
          <ColHead abbr="Inns" term="Innings" help="innings in which they met" />
          <th scope="col" className="num">Balls</th>
          <th scope="col" className="num">Runs</th>
          <ColHead abbr="Wkts" term="Wickets" help="times the bowler got the batter out" />
          <ColHead abbr="Ave" term="Average" help="runs per wicket" />
          <ColHead abbr="SR" term="Strike rate" help="runs per 100 balls" />
          <ColHead abbr="Dot %" term="Dot-ball percentage" help="share of balls not scored from" />
          <ColHead abbr="4s" term="Fours" />
          <ColHead abbr="6s" term="Sixes" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.slug}>
            <th scope="row">
              <Link href={duelHref(slug, r.slug, fmt)} prefetch={false} className="link-quiet inline-flex items-center gap-2">
                {r.team ? <Flag mark={teamMark(r.team)} size="xs" /> : null}
                {r.name}
              </Link>
            </th>
            <td className="num">{int(r.tally.innings)}</td>
            <td className="num">{int(r.tally.balls)}</td>
            <td className="num font-semibold">{int(r.tally.runs)}</td>
            <td className="num font-semibold">{int(r.tally.outs)}</td>
            <td className="num">{num(average(r.tally))}</td>
            <td className="num">{num(strikeRate(r.tally))}</td>
            <td className="num">{pct(dotPct(r.tally))}</td>
            <td className="num">{int(r.tally.fours)}</td>
            <td className="num">{int(r.tally.sixes)}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
