"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { HIT_LABEL, type SearchAnswer, type SearchHit } from "@/lib/search";
import { HitRow, type FlagAt } from "./SearchHits";
import { useSuggest } from "./useSuggest";

const noFlag: FlagAt = () => null;
/** Height of a usual list of suggestions, in px. */
const ROOM = 400;

/**
 * The search box for the whole site: players, teams, two teams together,
 * matches and pages. Enter opens the results page, which is also what the form
 * does without JavaScript. "/" jumps to the box from anywhere on the page.
 */
export function SiteSearch({ variant, autoFocus = false, onDone }: { variant: "bar" | "big"; autoFocus?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [opening, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  // The addresses of the flags, loaded once someone is about to search. Until then a side shows its colours and code.
  const [flags, setFlags] = useState<{ at: FlagAt } | null>(null);
  const { box, text, setText, hits, answer, settled, active, pick, close, list, optionId, input } = useSuggest<SearchAnswer>({
    url: "/api/search?q=",
    onPick: (hit) => {
      setText("");
      field.current?.blur();
      onDone?.();
      start(() => router.push((hit as SearchHit).href));
    },
  });

  useEffect(() => {
    if (autoFocus) field.current?.focus();
  }, [autoFocus]);

  // Only the box in the header listens, so that two on one page do not compete.
  useEffect(() => {
    if (variant !== "bar") return;
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || !field.current?.offsetParent) return;
      e.preventDefault();
      field.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [variant]);

  const big = variant === "big";
  /** Low on the screen the suggestions would open below its edge, so the box moves up first. */
  const onFocus = () => {
    if (!flags) import("@/lib/teams/flags").then((m) => setFlags({ at: m.flagSrc }), () => {});
    if (!big) return;
    const at = box.current?.getBoundingClientRect();
    if (at && window.innerHeight - at.bottom < ROOM) box.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <form
      role="search"
      aria-label={variant === "big" ? "Search the site" : "Quick search"}
      method="get"
      action="/search"
      onSubmit={(e) => {
        if (!text.trim()) return e.preventDefault();
        e.preventDefault();
        close();
        field.current?.blur();
        onDone?.();
        start(() => router.push(`/search?q=${encodeURIComponent(text.trim())}`));
      }}
      className="w-full"
    >
      <div ref={box} className="relative scroll-mt-24">
        <svg aria-hidden="true" width={big ? 20 : 16} height={big ? 20 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className={`pointer-events-none absolute inset-y-0 my-auto text-muted ${big ? "left-4" : "left-3"}`}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input {...input} ref={field} onFocus={onFocus} name="q" maxLength={80} aria-label="Search players, teams and matches" placeholder={big ? "Search a player, a team, India v Australia…" : "Search"} className={`input w-full ${big ? "min-h-14 pl-12 text-base sm:text-lg" : "min-h-10 pl-9 text-sm"}`} />
        <ul id={list} role="listbox" aria-label="Search results" hidden={!hits.length} className={`absolute top-full z-50 mt-1.5 max-h-[min(32rem,70vh)] overflow-y-auto rounded-card border border-line-strong bg-surface p-1.5 text-left font-sans normal-case tracking-normal text-fg shadow-pop ${big ? "inset-x-0" : "inset-x-0 lg:left-auto lg:w-[26rem]"}`}>
          {answer?.loose && hits.length ? (
            <li role="presentation" className="px-2 py-1.5 text-xs text-muted">Nothing is spelt like that. Did you mean:</li>
          ) : null}
          {hits.flatMap((hit, i) => {
            const h = hit as SearchHit;
            const first = i === 0 || (hits[i - 1] as SearchHit).kind !== h.kind;
            return [
              first ? (
                <li key={`label-${h.kind}-${i}`} role="presentation" className="px-2 pb-1 pt-2.5 font-display text-xs font-bold uppercase tracking-[0.08em] text-muted first:pt-1">{HIT_LABEL[h.kind]}</li>
              ) : null,
              <li
                key={h.key}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                className={`cursor-pointer rounded-control px-2 py-1.5 ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
                // Before the field loses focus, so the click still lands.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(h)}
              >
                <HitRow h={h} flagAt={flags?.at ?? noFlag} />
              </li>,
            ];
          })}
          {hits.some((h) => (h as SearchHit).photo) ? <li role="presentation" className="px-2 py-1.5 text-[0.6875rem] text-muted">Photos from Wikimedia Commons, credited on each player&apos;s page.</li> : null}
        </ul>
        {opening ? (
          <span aria-hidden="true" className="absolute inset-y-0 right-3 my-auto grid h-5 w-5 place-items-center bg-surface">
            <span className="h-4 w-4 rounded-full border-2 border-control border-t-accent motion-safe:animate-spin" />
          </span>
        ) : null}
        <span role="status" className="sr-only">
          {opening ? "Opening" : settled ? (hits.length ? `${hits.length} results` : "Nothing found") : ""}
        </span>
      </div>
    </form>
  );
}
