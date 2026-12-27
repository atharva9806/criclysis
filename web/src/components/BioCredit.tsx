import type { BioSource } from "@/lib/contract/pipeline";
import { date } from "@/lib/format";

/** The credit Wikipedia's licence asks for, with the day the article was read. */
export function BioCredit({ source, className = "" }: { source: BioSource; className?: string }) {
  return (
    <span className={className}>
      <a href={source.url} className="link">
        {source.title} on Wikipedia
      </a>{" "}
      (
      <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="link">
        CC BY-SA 4.0
      </a>
      ), read on {date(source.checked)}
    </span>
  );
}
