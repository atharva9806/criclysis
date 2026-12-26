import { describe, expect, it } from "vitest";
import robots, { AI_TRAINING_CRAWLERS } from "./robots";

type Rule = { userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[] };

const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** The group for a user agent: an exact name match, else "*". */
function group(agent: string): Rule {
  const { rules } = robots();
  const all: Rule[] = Array.isArray(rules) ? rules : [rules];
  return all.find((r) => list(r.userAgent).some((a) => a.toLowerCase() === agent.toLowerCase()))
    ?? all.find((r) => list(r.userAgent).includes("*"))!;
}

/** Path pattern match as Google applies it: a prefix match where "*" matches any run of characters. */
function matches(pattern: string, path: string): boolean {
  const re = pattern.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${re}`).test(path);
}

/** Longest matching rule wins; on a tie, allow wins (RFC 9309). */
function allowed(agent: string, path: string): boolean {
  const g = group(agent);
  const best = (ps: string[]) => Math.max(-1, ...ps.filter((p) => matches(p, path)).map((p) => p.length));
  const a = best(list(g.allow));
  const d = best(list(g.disallow));
  return d < 0 || a >= d;
}

describe("robots.txt", () => {
  it("lets search engines crawl the canonical pages", () => {
    for (const path of ["/", "/teams", "/teams/india-m", "/teams/india-m/vs/australia-m", "/players", "/players/v-kohli-ba607b88", "/matches", "/matches/1384439", "/live", "/method", "/fact-check"]) {
      expect(allowed("Googlebot", path), path).toBe(true);
    }
  });

  it("keeps crawlers out of query-string variants, pair pages, replays and the API", () => {
    for (const path of [
      "/players?sort=runs&role=batter&page=3",
      "/players/v-kohli-ba607b88?f=test",
      "/teams/india-m?f=t20i",
      "/matches?year=2019&page=2",
      "/?gender=women",
      "/compare",
      "/compare?a=v-kohli-ba607b88&f=odi",
      "/strategy?mode=player&p=v-kohli-ba607b88",
      "/live/1384439",
      "/api/players",
      "/api/health",
    ]) {
      expect(allowed("Googlebot", path), path).toBe(false);
    }
  });

  it("blocks AI-training crawlers from the whole site", () => {
    for (const bot of AI_TRAINING_CRAWLERS) {
      expect(allowed(bot, "/"), bot).toBe(false);
      expect(allowed(bot, "/players/v-kohli-ba607b88"), bot).toBe(false);
    }
  });
});
