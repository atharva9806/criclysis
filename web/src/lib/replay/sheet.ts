/**
 * A replay as a scorer's sheet: every ball of the first two innings with its
 * mark. Built on the server from the stored replay, and kept small because it
 * is sent to the browser (components/home/BallSheet.tsx).
 */
import type { Ball, Replay } from "@/lib/contract/pipeline";
import { ballLabel, buildTimeline } from "./engine";

export type MarkTone = "dot" | "run" | "four" | "six" | "wicket" | "extra";

/** A ball's scorebook mark: its text and which of the marks in globals.css (.ball) it is. */
export function ballMark(b: Ball): { text: string; tone: MarkTone; description: string } {
  const l = ballLabel(b);
  return { ...l, tone: l.tone === "boundary" ? (b[4] === 6 ? "six" : "four") : l.tone };
}

export type SheetBall = [mark: string, tone: MarkTone, label: string, bowler: number, batter: number, description: string, score: string];
export type Sheet = {
  people: string[];
  innings: { team: string; score: string; overs: { over: number; balls: SheetBall[] }[] }[];
};

export function ballSheet(replay: Replay): Sheet {
  const tl = buildTimeline(replay);
  const people: string[] = [];
  const at = new Map<number, number>();
  const person = (i: number) => {
    if (!at.has(i)) at.set(i, people.push(replay.people[i]?.name ?? "Unknown") - 1);
    return at.get(i)!;
  };
  const innings = tl.innings.slice(0, 2).map((inn) => {
    const overs: Sheet["innings"][number]["overs"] = [];
    for (const d of tl.deliveries.slice(inn.start, inn.end)) {
      if (overs.at(-1)?.over !== d.over) overs.push({ over: d.over, balls: [] });
      const m = ballMark(d.ball);
      overs.at(-1)!.balls.push([m.text, m.tone, d.label, person(d.ball[2]), person(d.ball[1]), m.description, `${d.runs}/${d.wickets}`]);
    }
    const last = tl.deliveries[inn.end - 1];
    return { team: inn.team, score: last ? `${last.runs}${last.wickets >= 10 ? "" : `/${last.wickets}`}` : "", overs };
  });
  return { people, innings };
}
