import type { MetadataRoute } from "next";

/**
 * Crawl rules (served as /robots.txt, prerendered at build).
 *
 * Every page is rendered on demand from Postgres, so each crawler request
 * costs a serverless function call and can wake the database. On the free
 * Vercel and Neon plans that is the scarce resource: in Nov 2026 crawler
 * traffic kept the database awake until Neon's monthly compute ran out, and
 * Vercel then disabled the project for exceeding its usage limits.
 *
 * Search engines may crawl the canonical pages (home, team, player and match
 * pages, /live, /method, /fact-check). Blocked for every crawler:
 * - query-string variants (sorting, filters, format and gender tabs, paging):
 *   they multiply into an unbounded URL space with no new content to index;
 * - /compare, /strategy and /search, which take any players, teams or words;
 * - /live/<match>, the interactive replays (the scorecard is /matches/<id>);
 * - /api/.
 * AI-training crawlers are blocked from the whole site.
 */
export const DISALLOWED_FOR_ALL = ["/api/", "/compare", "/strategy", "/search", "/live/", "/*?"];

export const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "CCBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "Amazonbot",
  "meta-externalagent",
  "PerplexityBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: AI_TRAINING_CRAWLERS, disallow: "/" },
      { userAgent: "*", allow: "/", disallow: DISALLOWED_FOR_ALL },
    ],
  };
}
