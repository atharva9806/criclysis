import type { NextRequest } from "next/server";
import { searchPlayers } from "@/lib/data";
import { KEPT_BRIEFLY } from "@/lib/cdn";
import { str } from "@/lib/params";

/** Names for the search box as someone types. The answer only changes with a refresh, so the CDN keeps it for a day. */
export async function GET(req: NextRequest) {
  const q = (str(req.nextUrl.searchParams.get("q")) ?? "").trim().toLowerCase().slice(0, 60);
  const found = q.length < 2 ? { hits: [], loose: false } : await searchPlayers(q);
  return Response.json(found, { headers: { "Cache-Control": KEPT_BRIEFLY } });
}
