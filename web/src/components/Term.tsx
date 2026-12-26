"use client";

import { useId, useRef, type ReactNode } from "react";
import { GLOSSARY, type TermKey } from "@/lib/glossary";

/** A cricket term from the glossary that explains itself when tapped. */
export function Term({ id, children }: { id: TermKey; children?: ReactNode }) {
  const { term, meaning } = GLOSSARY[id];
  return (
    <Explain term={term} meaning={meaning}>
      {children ?? term}
    </Explain>
  );
}

/**
 * Text that opens a one-line meaning when tapped. The native popover closes on
 * Escape or a tap elsewhere and sits above everything, so a table's scroll
 * container never clips it. Without JavaScript positioning it opens in the
 * middle of the screen.
 */
export function Explain({ term, meaning, children }: { term: string; meaning?: string; children: ReactNode }) {
  const pop = useId();
  const button = useRef<HTMLButtonElement>(null);

  function place(el: HTMLElement) {
    const at = button.current?.getBoundingClientRect();
    if (!at) return;
    const gap = 6;
    const edge = 12;
    const left = Math.max(edge, Math.min(at.left, document.documentElement.clientWidth - el.offsetWidth - edge));
    const below = at.bottom + gap;
    const top = below + el.offsetHeight + edge > window.innerHeight ? Math.max(edge, at.top - gap - el.offsetHeight) : below;
    Object.assign(el.style, { margin: "0", left: `${left}px`, top: `${top}px` });
  }

  return (
    <>
      <button ref={button} type="button" className="term" popoverTarget={pop}>
        {children}
      </button>
      <span id={pop} popover="auto" className="term-pop" onToggle={(e) => e.newState === "open" && place(e.currentTarget)}>
        <strong>{term}</strong>
        {meaning ? `: ${meaning}` : null}
      </span>
    </>
  );
}
