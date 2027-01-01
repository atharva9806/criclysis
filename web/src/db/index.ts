import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
    // A database that does not answer is an error the page can show, not an endless wait.
    connectionTimeoutMillis: 10_000,
  });

// Neon closes idle connections when it goes to sleep. The pool drops such a
// connection by itself, but without a listener Node would end the process.
if (!pool.listenerCount("error")) pool.on("error", (e) => console.error("An idle database connection was lost:", e.message));

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
