/**
 * A player in the field: catches, stumpings and run-outs, and how often next
 * to others who do the same job. What the data cannot say is said here too.
 */
import Link from "next/link";
import type { CSSProperties } from "react";
import type { FieldingRow } from "@/lib/contract/db";
import type { CareerRecord, Gender } from "@/lib/contract/pipeline";
import { MIN_INNINGS_FIELDED, counted, fieldingTotal, jobOf, perInnings, verdict, wholeCareer, type WholeCareer } from "@/lib/fielding";
import { DASH, FORMAT_LABEL, genderWord, int, num, plural } from "@/lib/format";
import { ColHead, Muted, Section, TableWrap } from "@/components/data";
import { ordinal } from "@/components/numbers";
import { Stat, StatGrid } from "@/components/ui";

const rate = (n: number, d: number) => (d ? num(n / d) : DASH);

function Ranking({ r, gender, both }: { r: FieldingRow; gender: Gender; both: boolean }) {
  const name = FORMAT_LABEL[r.format];
  const what = r.keeper ? "catches and stumpings" : "catches";
  const peers = `${genderWord(gender).toLowerCase()}'s ${name} ${r.keeper ? "wicketkeepers" : "fielders"}`;
  const v = verdict(r);
  return (
    <li className="card p-4 sm:p-5">
      <h3 className="flex items-baseline justify-between gap-3 text-base font-semibold">
        {name}
        <span className="text-xs font-normal text-muted">{plural(r.innings, "innings", "innings")} in the field</span>
      </h3>
      {r.rank && v ? (
        <>
          <p className="mt-2 text-sm">
            {v === "more" ? `Takes more ${what} than most` : v === "fewer" ? `Takes fewer ${what} than most` : `Takes about as many ${what} as most`}
          </p>
          <div className="relative mt-3 h-2 rounded-full bg-surface-3" aria-hidden="true">
            <div className="h-2 rounded-full" style={{ width: `${r.rank.percentile}%`, background: "var(--team-line)" }} />
            <span className="absolute -inset-y-1 left-1/2 w-px bg-fg" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            {ordinal(r.rank.percentile)} percentile of {int(r.rank.players)} {peers}. {num(perInnings(r))} an innings; the middle one takes {num(r.rank.median)}.
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">
          {both && r.stumpings
            ? "Not ranked: has kept wicket at times, and the data does not say when."
            : r.innings < MIN_INNINGS_FIELDED
              ? `Too early to rank: that takes ${MIN_INNINGS_FIELDED} innings in the field.`
              : `Not ranked: too few ${peers} to compare with.`}
        </p>
      )}
    </li>
  );
}

function Whole({ rows, record, keeper }: { rows: WholeCareer[]; record: CareerRecord; keeper: boolean }) {
  return (
    <p className="mt-4 text-sm text-muted">
      Whole career, with the matches we do not have ball by ball:{" "}
      {rows
        .map((w) => `${plural(w.catches, "catch", "catches")}${keeper && w.stumpings ? ` and ${plural(w.stumpings, "stumping")}` : ""} in ${w.matches === null ? "" : `${int(w.matches)} `}${FORMAT_LABEL[w.format]}s`)
        .join("; ")}
      . From{" "}
      <a href={record.url} className="link">
        {record.title} on Wikipedia
      </a>{" "}
      (
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
        CC BY-SA 4.0
      </a>
      ).
    </p>
  );
}

/** `rows` is null until a refresh has stored catches and stumpings. */
export function FieldingSection({ rows, role, record, gender, who }: { rows: FieldingRow[] | null; role: string | null; record: CareerRecord | null; gender: Gender; who: string }) {
  const job = jobOf(role, rows ?? []);
  const keeper = job === "keeper";
  const whole = wholeCareer(record, rows ?? []);
  const t = fieldingTotal(rows ?? []);
  const stumped = keeper || t.stumpings > 0;
  const sample = `in ${plural(t.matches, "match", "matches")}`;
  return (
    <Section
      id="fielding"
      title={keeper ? "Wicketkeeping" : "Fielding"}
      sub={`Every ${keeper ? "catch, stumping" : "catch"} and run-out that the scorecards credit to ${who}, in the matches we have ball by ball.`}
    >
      {rows?.length ? (
        <>
          <div style={{ "--tile-accent": "var(--team-line)" } as CSSProperties}>
            <StatGrid>
              {keeper ? <Stat label="Dismissals" value={int(t.catches + t.stumpings)} sample={`Catches and stumpings ${sample}`} /> : null}
              <Stat label="Catches" value={int(t.catches)} sample={t.caughtBowled ? `${int(t.caughtBowled)} off ${who}'s own bowling` : sample} />
              {stumped ? <Stat label="Stumpings" value={int(t.stumpings)} sample={sample} /> : null}
              <Stat label={keeper ? "Dismissals per match" : "Catches per match"} value={rate(t.catches + (keeper ? t.stumpings : 0), t.matches)} sample={`Over ${plural(t.matches, "match", "matches")}`} />
              {keeper ? null : <Stat label="Run-outs" value={int(t.runOuts)} sample="Named in, alone or with others" />}
              {keeper ? null : <Stat label="Most in an innings" value={int(t.most)} sample={stumped ? "Catches and stumpings" : "Catches"} />}
            </StatGrid>
          </div>
          <ul className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
            {rows.map((r) => (
              <Ranking key={r.format} r={r} gender={gender} both={job === "both"} />
            ))}
          </ul>
          <div className="mt-6">
            <TableWrap caption={keeper ? "Wicketkeeping by format" : "Fielding by format"}>
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <ColHead abbr="Mat" term="Matches" />
                  <ColHead abbr="Inns" term="Innings in the field" />
                  <ColHead abbr="Ct" term="Catches" help="caught and bowled included" />
                  {stumped ? <ColHead abbr="St" term="Stumpings" /> : null}
                  <ColHead abbr="Per match" term={keeper ? "Dismissals per match" : "Catches per match"} />
                  <ColHead abbr="Run-outs" term="Run-outs" help="named in, alone or with others" />
                  <ColHead abbr="Most" term="Most in an innings" help="catches and stumpings" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.format}>
                    <th scope="row">{FORMAT_LABEL[r.format]}</th>
                    <td className="num">{int(r.matches)}</td>
                    <td className="num">{int(r.innings)}</td>
                    <td className="num font-semibold">{int(r.catches)}</td>
                    {stumped ? <td className="num">{int(r.stumpings)}</td> : null}
                    <td className="num">{rate(keeper ? r.catches + r.stumpings : counted(r), r.matches)}</td>
                    <td className="num">{int(r.runOuts)}</td>
                    <td className="num">{int(r.most)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        </>
      ) : (
        <Muted>{rows ? `No fielding record: ${who} has no format with enough cricket in our data.` : "Catches and stumpings are not in the data yet. They come with the next refresh."}</Muted>
      )}
      {whole.length && record ? <Whole rows={whole} record={record} keeper={stumped || whole.some((w) => w.stumpings)} /> : null}
      <p className="mt-4 text-sm text-muted">
        {keeper ? "" : "Someone who stands in the slips gets more chances than someone on the boundary. "}The data has no dropped catches, runs saved or fielding positions, so this counts what was taken, not what was missed.{" "}
        <Link href="/method#fielding" className="link">
          How this is counted
        </Link>
      </p>
    </Section>
  );
}
