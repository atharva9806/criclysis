/** One search result: whose it is at a glance (a photo, one flag or two), what it is, and a line about it. */
import type { SearchHit } from "@/lib/search";
import { Flag } from "./broadcast/Flag";
import { PlayerPhoto } from "./PlayerPhoto";

/** Where the image of a flag is, from its code (lib/teams/flags.ts). */
export type FlagAt = (code: string | null | undefined) => string | null;

function Mark({ h, flagAt }: { h: SearchHit; flagAt: FlagAt }) {
  if (h.kind === "player") return <PlayerPhoto photo={h.photo ?? null} name={h.title} team={h.team ?? null} size="xs" credit="list" />;
  if (h.marks?.length)
    return (
      <span className="flex w-10 shrink-0 items-center justify-center gap-1">
        {h.marks.slice(0, 2).map((m) => (
          <Flag key={m.name} mark={{ ...m, flagSrc: flagAt(m.flag) }} size={h.marks!.length > 1 ? "xs" : "sm"} />
        ))}
      </span>
    );
  return (
    <span aria-hidden="true" className="grid h-8 w-10 shrink-0 place-items-center text-accent">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </span>
  );
}

export function HitRow({ h, flagAt }: { h: SearchHit; flagAt: FlagAt }) {
  return (
    <span className="flex min-h-9 items-center gap-3">
      <Mark h={h} flagAt={flagAt} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{h.title}</span>
        {h.sub ? <span className="block truncate text-xs text-muted">{h.sub}</span> : null}
      </span>
    </span>
  );
}
