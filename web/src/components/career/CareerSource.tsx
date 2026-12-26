/**
 * Where a career's figures come from and what the fact check found: one bar
 * per format with the share of the career we have ball by ball, and in words
 * whether our figures match the player's record on Wikipedia. Sits above the
 * figures it is about, with the credit Wikipedia's licence asks for.
 */
import Link from "next/link";
import type { CareerCover } from "@/lib/career";
import type { CareerRow } from "@/lib/contract/db";
import type { CareerRecord, Fmt, Gender } from "@/lib/contract/pipeline";
import { FORMAT_LABEL, date, int, plural } from "@/lib/format";
import { FIGURE_LABEL } from "@/lib/quality";

const PLURAL: Record<Fmt, string> = { test: "Tests", odi: "ODIs", t20i: "T20Is" };
const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

type Row = { format: Fmt; held: number; matches: number; icon: "ok" | "full" | "mixed" | "note"; text: string };

function rows(cover: CareerCover, careers: CareerRow[]): Row[] {
  const out: Row[] = [];
  for (const format of ["test", "odi", "t20i"] as const) {
    const held = careers.find((c) => c.format === format)?.matches ?? 0;
    const full = cover.full.find((f) => f.format === format);
    const mixed = cover.mixed.find((f) => f.format === format);
    const off = cover.disagree.find((f) => f.format === format);
    const name = PLURAL[format];
    if (full) {
      out.push({
        format, held: full.held, matches: full.matches, icon: "full",
        text: full.held ? `Full record of ${int(full.matches)} ${name}. ${int(full.held)} of them are in our ball-by-ball data.` : `Full record of ${plural(full.matches, FORMAT_LABEL[format])}. Too few balls in our data to keep a record of our own.`,
      });
    } else if (mixed) {
      out.push({
        format, held, matches: mixed.matches, icon: "mixed",
        text: `Our data has ${int(held)} ${name} and Wikipedia counts ${int(mixed.theirs)}, but each misses some. The higher figures are shown, so the true totals can be higher still.`,
      });
    } else if (off) {
      const figures = list(off.figures.map((f) => FIGURE_LABEL[f] ?? f));
      out.push({ format, held, matches: held, icon: "note", text: `Our ${int(held)} ${name} are shown. Wikipedia gives a different figure for ${figures || "this format"}${off.matches[0] === off.matches[1] ? "" : ` over ${int(off.matches[1])}`}.` });
    } else if (cover.agree.includes(format)) {
      out.push({ format, held, matches: held, icon: "ok", text: `All ${int(held)} ${name} are in our data, and the figures match Wikipedia's.` });
    } else if (cover.behind.includes(format)) {
      out.push({ format, held, matches: held, icon: "ok", text: `Our ${int(held)} ${name} are shown. The Wikipedia article is not up to date yet.` });
    } else if (held) {
      out.push({ format, held, matches: held, icon: "note", text: `Our ${int(held)} ${name} are shown. No career record to compare with.` });
    }
  }
  return out;
}

const ICON = { ok: { sign: "\u2713", cls: "bg-positive-soft text-positive" }, full: { sign: "+", cls: "bg-accent-soft text-accent" }, mixed: { sign: "\u2265", cls: "bg-accent-soft text-accent" }, note: { sign: "!", cls: "bg-warning-soft text-warning" } } as const;

export function CareerSource({ who, record, cover, careers, gender }: { who: string; record: CareerRecord | null; cover: CareerCover; careers: CareerRow[]; gender: Gender }) {
  if (!record) {
    return (
      <p className="mb-6 text-sm text-muted">
        Only matches with ball-by-ball data are counted, so totals can be lower than {who}&apos;s official record. We found no career record to compare them with.
      </p>
    );
  }
  const items = rows(cover, careers);
  const full = cover.full.length + cover.mixed.length > 0;
  return (
    <div className="card mb-6 p-4 sm:p-5">
      <h3 className="sub-title">Fact check</h3>
      <ul className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
        {items.map((r) => (
          <li key={r.format} className="flex min-w-0 gap-3">
            <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-bold ${ICON[r.icon].cls}`}>
              {ICON[r.icon].sign}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                {FORMAT_LABEL[r.format]}
                <span className="text-xs font-normal tabular-nums text-muted">
                  {int(r.held)} of {r.icon === "mixed" ? "at least " : ""}
                  {int(r.matches)} ball by ball
                </span>
              </p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                <div className="wipe h-2 rounded-full" style={{ width: `${r.matches ? (100 * r.held) / r.matches : 0}%`, background: "var(--team-line)" }} />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
        {cover.mixed.length ? "Figures we lack come from " : full ? "Full records come from " : "Compared with "}
        <a href={record.url} className="link">
          {record.title} on Wikipedia
        </a>{" "}
        (
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
          CC BY-SA 4.0
        </a>
        ){record.asOf ? `, figures as of ${date(record.asOf)}` : ""}, read on {date(record.checked)}.{" "}
        {full ? (
          <>
            Figures marked {"\u2020"}, and everything on strengths, weaknesses and strategy, cover only the ball-by-ball matches.{" "}
            {gender === "male"
              ? "Cricsheet, our source, leaves out every men's match involving Afghanistan and has no ball-by-ball data for many older matches. "
              : "Cricsheet, our source, has no ball-by-ball data for many older matches. "}
          </>
        ) : null}
        <Link href="/fact-check" className="link">
          How we check the data
        </Link>
      </p>
    </div>
  );
}

export default CareerSource;
