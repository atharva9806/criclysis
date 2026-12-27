"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { PlayerHit } from "@/lib/contract/db";
import { PlayerPhoto } from "./PlayerPhoto";
import { useSuggest } from "./useSuggest";

type Found = { hits: PlayerHit[]; loose: boolean };

/**
 * A name box that suggests players as you type. Picking one goes straight to
 * `href`, where "{slug}" stands for the player. Without JavaScript, or when
 * the suggestions fail, it is an ordinary field of the form around it.
 */
export function PlayerSearch({ name, defaultValue = "", href, placeholder = "e.g. Joe Root" }: { name: string; defaultValue?: string; href: string; placeholder?: string }) {
  const router = useRouter();
  const [opening, start] = useTransition();
  const { box, text, setText, hits, answer, settled, active, pick, list, optionId, input } = useSuggest<Found>({
    url: "/api/players/search?q=",
    initial: defaultValue,
    onPick: (hit) => {
      setText((hit as PlayerHit).name);
      start(() => router.push(href.replace("{slug}", (hit as PlayerHit).slug)));
    },
  });

  return (
    <div ref={box} className="relative">
      <input {...input} name={name} placeholder={placeholder} className="input" onFocus={(e) => e.currentTarget.select()} />
      <ul id={list} role="listbox" aria-label="Players" hidden={!hits.length} className="absolute inset-x-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-card border border-line-strong bg-surface p-1 font-sans normal-case tracking-normal text-fg shadow-pop">
        {answer?.loose && hits.length ? (
          <li role="presentation" className="px-2 py-1.5 text-xs font-normal text-muted">
            No player by that exact name. Did you mean:
          </li>
        ) : null}
        {hits.map((h, i) => (
          <li
            key={h.slug}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            className={`flex cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
            // Before the field loses focus, so the click still lands.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => pick(h)}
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
        {opening ? `Opening ${text}` : settled ? (hits.length ? `${hits.length} players found` : "No player found") : ""}
      </span>
    </div>
  );
}
