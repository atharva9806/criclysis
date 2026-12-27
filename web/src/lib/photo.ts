/**
 * Player photos come from Wikimedia Commons, which refuses browsers at random
 * (429) when it thinks a site asks too often, and a refused photo is a blank
 * box. So the pages point at our own address, /api/photo/<slug>, which fetches
 * the file once and leaves it in the CDN (app/api/photo/[slug]/route.ts).
 */
const HOST = /^https:\/\/(upload|thumb|commons)\.wikimedia\.org\//;
/** The two sizes shown; Commons keeps thumbnails of these widths ready. */
export const SMALL = 120;

export const isCommons = (url: string): boolean => HOST.test(url);

/** Wider than this, an upright frame would cut away much of the photo, and the player may not be in the middle. */
export const WIDE = 1.15;
export const isWide = (ratio: number | null | undefined): boolean => (ratio ?? 0) > WIDE;

/** A short fingerprint of the file, so a new photo gets a new address and an old copy is never shown for it. */
function version(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h * 33) ^ url.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Our address for a player's photo; a URL from anywhere but Commons gets none. */
export function photoUrl(slug: string, thumbUrl: string): string | null {
  return isCommons(thumbUrl) ? `/api/photo/${slug}?v=${version(thumbUrl)}` : null;
}

/** The same photo for a list, 120 px wide. */
export const smallPhoto = (url: string): string => (url.startsWith("/api/photo/") ? `${url}&s=${SMALL}` : url);

/** The Commons files to try, in order: for the small size the ready-made 120 px thumbnail, then the one we hold. */
export function commonsSources(thumbUrl: string, small: boolean): string[] {
  if (!small) return [thumbUrl];
  return [...new Set([thumbUrl.replace(/\/\d+px-(?=[^/]+$)/, `/${SMALL}px-`), thumbUrl])];
}
