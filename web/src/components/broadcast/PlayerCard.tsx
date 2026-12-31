/**
 * A leading player: the photo (or initials), the name and side, and one
 * headline number with the sample behind it. The whole card links to the
 * profile; the photo keeps its own compact credit link above that.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import type { PlayerPhoto as Photo } from "@/lib/contract/pipeline";
import { teamMark } from "@/lib/teams/flags";
import { PlayerPhoto } from "../PlayerPhoto";
import { Flag } from "./Flag";

export function PlayerCard({
  href,
  name,
  team,
  photo,
  value,
  unit,
  sample,
  tag,
}: {
  href: string;
  name: string;
  team: string | null;
  photo: Photo | null;
  value: ReactNode;
  unit: string;
  sample: ReactNode;
  /** Where they stand in the list, e.g. "1st for runs". */
  tag?: ReactNode;
}) {
  const mark = teamMark(team);
  return (
    <article className="group relative flex h-full w-full flex-col rounded-card has-[h3_a:focus-visible]:outline-2 has-[h3_a:focus-visible]:outline-offset-4 has-[h3_a:focus-visible]:outline-fg">
      <PlayerPhoto
        photo={photo}
        name={name}
        team={team}
        size="fill"
        credit="compact"
        avatar={{ background: mark.deep, color: mark.on }}
        // Above the card's stretched link, so the credit stays clickable; the photo itself lets clicks through to the card.
        className="pointer-events-none relative z-[2] [&_a]:pointer-events-auto"
      />
      <div className="flex flex-1 flex-col pt-3">
        {tag ? <p className="text-xs text-muted">{tag}</p> : null}
        <h3 className="mt-0.5 text-base font-semibold leading-snug">
          <Link href={href} className="underline-offset-[3px] outline-none after:absolute after:inset-0 after:z-[1] after:content-[''] group-hover:underline">
            {name}
          </Link>
        </h3>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted">
          <Flag mark={mark} size="xs" />
          <span className="truncate">{team ?? "Team not recorded"}</span>
        </p>
        <p className="mt-auto pt-3">
          <span className="score text-[1.75rem]">{value}</span>
          <span className="ml-1.5 text-sm text-muted">{unit}</span>
        </p>
        <p className="mt-0.5 text-xs text-muted">{sample}</p>
      </div>
    </article>
  );
}
