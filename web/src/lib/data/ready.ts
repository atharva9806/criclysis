import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Null when the database has no such table yet: the site can be newer than the last refresh, which is what migrates. */
export async function orNotReady<T>(run: Promise<T>): Promise<T | null> {
  try {
    return await run;
  } catch (e) {
    const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
    if (code === "42P01") return null;
    throw e;
  }
}

/** Whether a refresh has stored catches and stumpings yet. */
export async function hasFielding(): Promise<boolean> {
  const any = await orNotReady(Promise.resolve(db.execute(sql`SELECT 1 FROM fielding LIMIT 1`)));
  return Boolean(any?.rows.length);
}
