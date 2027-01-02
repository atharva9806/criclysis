/**
 * How long the CDN may keep an answer that a data refresh can change. The
 * refresh cannot clear the CDN, so the time is short: new matches and players
 * are in every answer within the hour. A miss is cheap, because the data cache
 * (lib/data/cache.ts) still has the result and the database is not asked.
 */
export const KEPT_BRIEFLY = "public, max-age=300, s-maxage=1500, stale-while-revalidate=1500";
