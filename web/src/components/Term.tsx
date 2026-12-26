"use client";

import { useId, useRef, type ReactNode } from "react";
import { GLOSSARY, type TermKey } from "@/lib/glossary";

/**
 * A cricket term that explains itself: tapping it opens its one-line meaning.
 * The native popover closes on Escape or a tap elsewhere and sits above
 * everything, so a table's scroll container never clips it. Without
 * JavaScript positioning it opens in the middle of the screen.
 */
export function Term({ id, children }: { id: TermKey; children?: ReactNode }) {
  const pop = useId();
  const button = useRef<HTMLButtonElement>(null);
  const { term, meaning } = GLOSSARY[id];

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
        {children ?? term}
      </button>
      <span id={pop} popover="auto" className="term-pop" onToggle={(e) => e.newState === "open" && place(e.currentTarget)}>
        <strong>{term}</strong> {meaning}
      </span>
    </>
  );
}
