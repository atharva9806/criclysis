import Link from "next/link";
import { getDatasetMeta } from "@/lib/data";
import { date } from "@/lib/format";

/**
 * "Data: Cricsheet (ODC-By 1.0), matches up to <date>" (docs/ARCHITECTURE.md §4.4),
 * and where to read about what is not Cricsheet's.
 * Renders without the date when the database is unreachable, so a static
 * shell (e.g. the 404 page at build time) never fails on it.
 */
export async function DataCredit({ className = "" }: { className?: string }) {
  let asOf: string | null = null;
  try {
    asOf = (await getDatasetMeta())?.dataAsOf ?? null;
  } catch {
    asOf = null;
  }
  return (
    <p className={`text-xs text-muted ${className}`}>
      Data:{" "}
      <a href="https://cricsheet.org" className="link">
        Cricsheet
      </a>{" "}
      (
      <a href="https://opendatacommons.org/licenses/by/1-0/" className="link">
        ODC-By 1.0
      </a>
      )
      {asOf ? (
        <>
          , matches up to <time dateTime={asOf}>{date(asOf)}</time>
        </>
      ) : null}
      . Player photos, biodata and many player names come from{" "}
      <Link href="/method#people" className="link">
        other sources
      </Link>
      .
    </p>
  );
}
