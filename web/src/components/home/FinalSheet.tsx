/**
 * The hero's sheet: every ball of a real final, from its stored replay. The
 * match is the first ODI final in the pipeline's curated list (the longest
 * sheet that still fits a screen), or its first T20I final;
 * with no curated final, the latest limited-overs match with a replay.
 */
import Link from "next/link";
import type { Gender } from "@/lib/contract/pipeline";
import { getReplay, listReplayable } from "@/lib/data";
import { date } from "@/lib/format";
import { ballSheet } from "@/lib/replay/sheet";
import { ScoreRows } from "../broadcast/ScoreRows";
import { eventLine } from "../replay/ResultCard";
import { BallSheet } from "./BallSheet";

export async function FinalSheet({ gender }: { gender: Gender }) {
  const featured = await listReplayable({ featured: true, gender, limit: 12 });
  const pick = (from: typeof featured) => from.find((x) => x.format === "odi") ?? from.find((x) => x.format === "t20i");
  const m = pick(featured) ?? pick(await listReplayable({ gender, limit: 24 }));
  const replay = m ? await getReplay(m.id) : null;
  if (!m || !replay) return null;
  const sheet = ballSheet(replay);
  if (!sheet.innings.some((i) => i.overs.length)) return null;
  const name = eventLine(m) || `${m.team1} v ${m.team2}`;
  return (
    <section aria-labelledby="sheet-title" className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-fg/70 pb-2.5">
        <h2 id="sheet-title" className="text-base font-semibold">
          {name}
        </h2>
        <p className="text-sm text-muted">
          <time dateTime={m.endDate}>{date(m.endDate)}</time>
        </p>
      </div>
      <div className="grid gap-x-8 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <ScoreRows m={m} size="lg" />
        <div className="mt-3 sm:mt-0 sm:text-right">
          <p className="text-sm font-semibold">{m.result.text}</p>
          <Link href={`/live/${m.id}`} className="link inline-flex min-h-10 items-center text-sm">
            Replay this match
          </Link>
        </div>
      </div>
      <div className="pt-3">
        <BallSheet sheet={sheet} label={`Every ball of ${m.team1} v ${m.team2}, ${name}`} />
      </div>
    </section>
  );
}
