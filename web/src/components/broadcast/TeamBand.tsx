/**
 * The head of a side's or player's page: the page's own ink on its own paper,
 * under a rule in the side's colour. The flag and that one rule carry the
 * team; the text keeps the page's contrast in both themes.
 */
import type { ReactNode } from "react";
import type { TeamMark } from "@/lib/teams/flags";

export function TeamBand({ mark, children, label }: { mark: TeamMark; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className="border-b border-line bg-surface">
      <span aria-hidden="true" className="block h-1" style={{ background: `light-dark(${mark.lineLight}, ${mark.lineDark})` }} />
      <div className="mx-auto w-full max-w-page px-4 py-6 sm:px-6 md:py-10">{children}</div>
    </section>
  );
}
