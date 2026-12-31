/**
 * Two sides facing each other: each under a rule in its own colour, with its
 * flag, name and record. On narrow screens they stack.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import type { TeamMark } from "@/lib/teams/flags";
import { Flag } from "./Flag";

function Half({ mark, href, right = false, children }: { mark: TeamMark; href?: string; right?: boolean; children?: ReactNode }) {
  return (
    <div
      className={`flex min-w-0 flex-1 items-center gap-4 border-t-4 py-5 md:py-7 ${right ? "md:flex-row-reverse md:text-right" : ""}`}
      style={{ borderTopColor: `light-dark(${mark.lineLight}, ${mark.lineDark})` }}
    >
      <Flag mark={mark} size="xl" label />
      <div className="min-w-0">
        <p className="text-title">
          {href ? (
            <Link href={href} className="link-quiet">
              {mark.name}
            </Link>
          ) : (
            mark.name
          )}
        </p>
        {children}
      </div>
    </div>
  );
}

/** `noteA` and `noteB` go under the names, e.g. each side's record. */
export function FaceOff({ a, b, hrefA, hrefB, noteA, noteB }: { a: TeamMark; b: TeamMark; hrefA?: string; hrefB?: string; noteA?: ReactNode; noteB?: ReactNode }) {
  return (
    <div className="flex flex-col border-b border-line md:flex-row md:gap-6">
      <Half mark={a} href={hrefA}>{noteA}</Half>
      <span aria-hidden="true" className="hidden self-center text-lg text-muted md:block">
        v
      </span>
      <Half mark={b} href={hrefB} right>{noteB}</Half>
    </div>
  );
}
