import { type NextRequest, NextResponse } from "next/server";
import { getPhotoFile } from "@/lib/data";
import { SMALL, commonsSources, isCommons } from "@/lib/photo";

/** Wikimedia asks clients to name themselves; the pipeline's photo step uses the same words. */
const HEADERS = { "User-Agent": "criclysis-photos/1.0 (https://github.com/atharva9806/criclysis)", Accept: "image/*" };
const MAX_BYTES = 3_000_000;
const MONTH = 30 * 86400;

/**
 * A player's photo from Wikimedia Commons, fetched once and then kept by the
 * CDN. Only files stored for our own players are served, so this is not an
 * open proxy. When Commons refuses, the browser is sent to the file itself.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const file = await getPhotoFile((await params).slug);
  if (!file || !isCommons(file)) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } });
  for (const url of commonsSources(file, req.nextUrl.searchParams.get("s") === String(SMALL))) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8000), cache: "no-store" });
      if (res.status === 429) break; // asked to slow down: do not ask again for another size
      if (res.url && !isCommons(res.url)) continue; // redirected away from Wikimedia
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) continue;
      const body = await res.arrayBuffer();
      if (body.byteLength > MAX_BYTES) continue;
      return new NextResponse(body, {
        headers: { "Content-Type": type, "Cache-Control": `public, max-age=${7 * 86400}, s-maxage=${MONTH}, stale-while-revalidate=${MONTH}`, "X-Content-Type-Options": "nosniff" },
      });
    } catch {
      // Timed out or refused: try the next size, then the browser itself.
    }
  }
  return NextResponse.redirect(file, { status: 302, headers: { "Cache-Control": "no-store" } });
}
