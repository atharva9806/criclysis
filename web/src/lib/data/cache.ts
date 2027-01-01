import { unstable_cache } from "next/cache";

/** Every data function is tagged with this; POST /api/revalidate invalidates it after an import. */
export const DATASET_TAG = "dataset";
/** Only the "Last checked" time, so a refresh that finds nothing new leaves every other cache alone. */
export const CHECK_TAG = "source-check";
const ONE_DAY = 86400;
/**
 * Raise this whenever a cached result gains, loses or renames a field. A
 * hosted cache outlives a deployment, so without it the new site would read
 * what the old one stored, for up to a day.
 */
const SHAPE = 7;

/**
 * Wrap a data function in Next's data cache (docs/ARCHITECTURE.md §3.5).
 * Results must be JSON-serialisable: the cache stores them as JSON. Outside
 * the Next runtime (vitest, scripts) the function runs uncached, because
 * unstable_cache needs Next's incremental cache.
 */
export function cached<A extends unknown[], R>(key: string, fn: (...args: A) => Promise<R>, tag = DATASET_TAG): (...args: A) => Promise<R> {
  const inCache = unstable_cache(fn, [key, String(SHAPE)], { tags: [tag], revalidate: ONE_DAY });
  return (...args: A) => (process.env.NEXT_RUNTIME ? inCache(...args) : fn(...args));
}
