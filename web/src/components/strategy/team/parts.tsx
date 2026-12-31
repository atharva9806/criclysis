/** Small pieces shared by the match plan's sections. Hook-free, so both server and client sections use them. */
import type { ReactNode } from "react";
import type { PlanSide } from "./types";
import { Flag } from "@/components/broadcast/Flag";

/** The side's flag and code; the full name for screen readers. */
export function SideTag({ side, className = "" }: { side: PlanSide; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold ${className}`}>
      <Flag mark={side.mark} size="xs" />
      <span aria-hidden="true">{side.code}</span>
      <span className="sr-only">{side.name}</span>
    </span>
  );
}

/** Which colour is which side. `does` adds what each side is doing in the chart ("batting", "bowling"). */
export function SideKey({ sides, does }: { sides: [PlanSide, PlanSide]; does?: [string, string] }) {
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
      {sides.map((s, i) => (
        <span key={s.id} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-3 rounded-[3px]" style={{ background: s.color }} />
          {s.name}
          {does ? ` ${does[i]}` : ""}
        </span>
      ))}
    </p>
  );
}

/** The figures behind a section's charts, one tap away. */
export function Tables({ children, label = "See every number in a table" }: { children: ReactNode; label?: string }) {
  return (
    <details className="group mt-4">
      <summary className="inline-flex min-h-10 items-center text-sm font-medium text-fg underline decoration-control underline-offset-4">
        <span className="group-open:hidden">{label}</span>
        <span className="hidden group-open:inline">Hide the table</span>
      </summary>
      <div className="mt-3 space-y-6">{children}</div>
    </details>
  );
}
