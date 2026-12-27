"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { PlayerHit } from "@/lib/contract/db";
import { PlayerPhoto } from "./PlayerPhoto";

type Found = { q: string; hits: PlayerHit[]; loose: boolean };
const WAIT_MS = 200;

/**
 * A name box that suggests players as you type. Picking one goes straight to
 * `href`, where "{slug}" stands for the player. Without JavaScript, or when
 * the suggestions fail, it is an ordinary field of the form around it.
 */
export function PlayerSearch({ name, defaultValue = "", href, placeholder = "e.g. Joe Root" }: { name: string; defaultValue?: string; href: string; placeholder?: string }) {
  const router = useRouter();
  const [opening, start] = useTransition();
  const list = useId();
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(defaultValue);
  const [found, setFound] = useState<Found | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = text.trim().toLowerCase();

  useEffect(() => {
    if (!open || q.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(q)}`, { signal: stop.signal });
        if (res.ok) setFound({ q, ...((await res.json()) as Omit<Found, "q">) });
      } catch {
        // No suggestions: the form still submits the text.
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [q, open]);

  useEffect(() => {
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, []);

  const hits = open && q.length >= 2 && found ? found.hits : [];
  const go = (hit: PlayerHit) => {
    setText(hit.name);
    setOpen(false);
    start(() => router.push(href.replace("{slug}", hit.slug)));
  };

  return (
    <div ref={box} className="relative">
      <input
        name={name}
        type="search"
        value={text}
        placeholder={placeholder}
        autoComplete="off"
        className="input"
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && hits[active] ? `${list}-${active}` : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) {
            e.preventDefault();
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive((n) => (n < 0 && step < 0 ? hits.length - 1 : (n + step + hits.length) % hits.length));
          } else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            go(hits[active]);
          }
        }}
      />
      <ul id={list} role="listbox" aria-label="Players" hidden={!hits.length} className="absolute inset-x-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-card border border-line-strong bg-surface p-1 font-sans normal-case tracking-normal text-fg shadow-pop">
        {found?.loose && hits.length ? (
          <li role="presentation" className="px-2 py-1.5 text-xs font-normal text-muted">
            No player by that exact name. Did you mean:
          </li>
        ) : null}
        {hits.map((h, i) => (
          <li
            key={h.slug}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === active}
            className={`flex cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
            // Before the field loses focus, so the click still lands.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => go(h)}
          >
            <PlayerPhoto photo={h.photo} name={h.name} team={h.team} size="xs" credit="list" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{h.name}</span>
              <span className="block truncate text-xs font-normal text-muted">{[h.team, h.gender === "female" ? "Women" : null, h.role].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
        {hits.some((h) => h.photo) ? (
          <li role="presentation" className="px-2 py-1.5 text-[0.6875rem] font-normal text-muted">
            Photos from Wikimedia Commons, credited on each player&apos;s page.
          </li>
        ) : null}
      </ul>
      {opening ? (
        <span aria-hidden="true" className="absolute inset-y-0 right-3 my-auto grid h-5 w-5 place-items-center bg-surface">
          <span className="h-4 w-4 rounded-full border-2 border-control border-t-accent motion-safe:animate-spin" />
        </span>
      ) : null}
      <span role="status" className="sr-only">
        {opening ? `Opening ${text}` : open && q.length >= 2 && found?.q === q ? (hits.length ? `${hits.length} players found` : "No player found") : ""}
      </span>
    </div>
  );
}
