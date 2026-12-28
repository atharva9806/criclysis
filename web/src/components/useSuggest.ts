"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

const WAIT_MS = 200;
/** Shorter than this, everything matches. */
export const MIN_LETTERS = 2;

/**
 * What a text box with suggestions does, whatever it suggests: ask after a
 * short pause, walk through the answers with the arrow keys, pick with Enter,
 * close with Escape or a tap elsewhere. `url` ends where the text goes.
 */
export function useSuggest<T extends { hits: unknown[] }>({ url, initial = "", onPick }: { url: string; initial?: string; onPick: (hit: T["hits"][number]) => void }) {
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(initial);
  const [found, setFound] = useState<(T & { q: string }) | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = text.trim().toLowerCase();

  useEffect(() => {
    if (!open || q.length < MIN_LETTERS) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${url}${encodeURIComponent(q)}`, { signal: stop.signal });
        if (res.ok) setFound({ ...((await res.json()) as T), q });
      } catch {
        // No suggestions: the form still submits the text.
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [url, q, open]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const answer = open && q.length >= MIN_LETTERS ? found : null;
  const hits = (answer?.hits ?? []) as T["hits"];
  const pick = (hit: T["hits"][number]) => {
    setOpen(false);
    onPick(hit);
  };

  return {
    box,
    text,
    setText,
    hits,
    answer,
    /** The answer is for exactly what is typed now. */
    settled: answer?.q === q,
    active,
    pick,
    close: () => setOpen(false),
    list,
    optionId: (i: number) => `${list}-${i}`,
    input: {
      type: "search" as const,
      value: text,
      autoComplete: "off",
      role: "combobox" as const,
      "aria-expanded": hits.length > 0,
      "aria-controls": list,
      "aria-autocomplete": "list" as const,
      "aria-activedescendant": active >= 0 && hits[active] ? `${list}-${active}` : undefined,
      onChange: (e: { target: { value: string } }) => {
        setText(e.target.value);
        setOpen(true);
        setActive(-1);
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === "Escape") setOpen(false);
        else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) {
          e.preventDefault();
          const step = e.key === "ArrowDown" ? 1 : -1;
          setActive((n) => (n < 0 && step < 0 ? hits.length - 1 : (n + step + hits.length) % hits.length));
        } else if (e.key === "Enter" && hits[active]) {
          e.preventDefault();
          pick(hits[active]);
        }
      },
    },
  };
}
