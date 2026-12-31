import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Replay } from "@/lib/contract/pipeline";
import { ballMark, ballSheet } from "./sheet";

const replay = JSON.parse(gunzipSync(readFileSync(new URL("../../../../fixtures/data-out/replays/1384439.json.gz", import.meta.url))).toString("utf8")) as Replay;

describe("ballSheet", () => {
  const sheet = ballSheet(replay);
  it("has every ball of both innings of the 2023 World Cup final, once", () => {
    expect(sheet.innings.map((i) => i.overs.flatMap((o) => o.balls).length)).toEqual(replay.innings.map((i) => i.balls.length));
  });
  it("ends on the real totals", () => {
    expect(sheet.innings.map((i) => [i.team, i.score])).toEqual([
      ["India", "240"],
      ["Australia", "241/4"],
    ]);
    expect(sheet.innings.map((i) => i.overs.flatMap((o) => o.balls).filter((b) => b[1] === "wicket").length)).toEqual([10, 4]);
  });
});

describe("ballMark", () => {
  it("tells fours, sixes and dots apart", () => {
    expect(ballMark([0, 0, 1, 2, 4, 0, null, null, null]).tone).toBe("four");
    expect(ballMark([0, 0, 1, 2, 6, 0, null, null, null]).tone).toBe("six");
    expect(ballMark([0, 0, 1, 2, 0, 0, null, null, null]).tone).toBe("dot");
    // Four that were run are not a boundary.
    expect(ballMark([0, 0, 1, 2, 4, 0, null, null, null, null, null, 1]).tone).toBe("run");
  });
});
