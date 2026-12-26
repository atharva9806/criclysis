// The career figures of every player, worked out twice: by the SQL behind the
// player list and leaders (src/lib/data/players.ts, fullCareers), and by the
// TypeScript behind the profiles (src/lib/career.ts). Reads any imported
// database and changes nothing:
//
//   CAREERS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/scratch \
//     npx vitest run scripts/import/careers.int.test.mjs
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { battingTotal, bowlingTotal, matchesTotal, withFullRecord } from "@/lib/career";

const DB_URL = process.env.CAREERS_TEST_DATABASE_URL;

/** Equal, or both unknown; averages from rounded averages may differ in the third decimal. */
const same = (a, b, slack = 0) => (a ?? null) === (b ?? null) || (a != null && b != null && Math.abs(a - b) <= slack);

describe.skipIf(!DB_URL)("career figures from SQL and TypeScript", () => {
  let data, pool, players;

  beforeAll(async () => {
    process.env.DATABASE_URL = DB_URL;
    data = await import("@/lib/data");
    ({ pool } = await import("@/db"));
    const { toCareerRow } = await import("@/lib/data/players");
    const { db } = await import("@/db");
    const schema = await import("@/db/schema");
    const careers = Map.groupBy(await db.select().from(schema.careerStats), (c) => c.playerId);
    players = (await db.select().from(schema.players)).map((p) => ({
      slug: p.slug, rows: withFullRecord((careers.get(p.id) ?? []).map(toCareerRow), p.record, p.gender),
    }));
  }, 60_000);
  afterAll(() => pool?.end());

  async function list(filter) {
    const rows = [];
    for (let page = 1; ; page++) {
      const r = await data.listPlayers({ ...filter, sort: "name", page, pageSize: 100 });
      rows.push(...r.rows);
      if (rows.length >= r.total || !r.rows.length) return new Map(rows.map((x) => [x.slug, x]));
    }
  }

  it.each([undefined, "test", "odi", "t20i"])("agree on every player (%s)", async (format) => {
    const listed = await list({ format });
    const wrong = [];
    let compared = 0;
    for (const { slug, rows } of players) {
      const mine = rows.filter((c) => !format || c.format === format);
      const row = listed.get(slug);
      if (!mine.length) {
        if (row) wrong.push([slug, "listed without a career"]);
        continue;
      }
      if (!row) {
        wrong.push([slug, "not listed"]);
        continue;
      }
      compared++;
      const bat = battingTotal(mine);
      const bowl = bowlingTotal(mine);
      for (const [key, sql, ts, slack] of [
        ["matches", row.matches, matchesTotal(mine)],
        ["runs", row.runs, bat?.runs], ["hundreds", row.hundreds, bat?.hundreds], ["fifties", row.fifties, bat?.fifties],
        ["highest", row.highest, bat?.highest], ["batAvg", row.batAvg, bat?.average, 0.0051], ["batSr", row.batSr, bat?.strikeRate, 0.0051],
        ["wickets", row.wickets, bowl?.wickets], ["bowlBalls", row.bowlBalls, bowl?.balls],
        ["bowlAvg", row.bowlAvg, bowl?.average, 0.011], ["econ", row.econ, bowl?.economy, 0.0101],
      ]) {
        // The list has no figure where the profile falls back on, and marks, our own matches.
        if (sql === null && (key === "bowlAvg" || key === "econ") && bowl?.partial.has(key === "econ" ? "economy" : "average")) continue;
        if (!same(sql, ts, slack)) wrong.push([slug, key, sql, ts]);
      }
    }
    expect(wrong.slice(0, 20), `${wrong.length} differences in ${compared} players`).toEqual([]);
    expect(compared).toBeGreaterThan(0);
  }, 60_000);
});
