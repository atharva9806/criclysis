/** The signs this page uses over and over: hard or easy, clear or luck, and who "similar batters" are. No hooks. */
import { Explain } from "@/components/Term";
import { ICON, PLAIN, TONE } from "../bits";

export type Level = "hard" | "even" | "easy";

/** Orange with ▼: hard for the batter. Blue with ▲: easy. The same two as in the rest of Strategy. */
export const COLOR: Record<Level, string> = { hard: TONE.attack, even: PLAIN, easy: TONE.avoid };
const SIGN: Record<Level, string> = { hard: ICON.attack, even: "=", easy: ICON.avoid };
export const levelText = (l: Level, name: string) => (l === "even" ? "About the usual" : `${l === "hard" ? "Hard" : "Easy"} for ${name}`);

export function LevelSign({ level }: { level: Level }) {
  return (
    <span aria-hidden="true" className="font-bold" style={{ color: level === "even" ? undefined : COLOR[level] }}>
      {SIGN[level]}
    </span>
  );
}

/** Whether a gap may be luck: a word and a shape, never a colour alone. */
export function LuckMark({ clear }: { clear: boolean }) {
  return clear ? (
    <span className="badge whitespace-nowrap border-fg/60 bg-surface text-fg">
      <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="m4 12.5 5.5 5.5L20 6.5" />
      </svg>
      Clear gap
    </span>
  ) : (
    <span className="badge whitespace-nowrap border-dashed border-control bg-transparent">
      <span aria-hidden="true">?</span> May be luck
    </span>
  );
}

/** A hollow diamond: similar batters, in every chart of the page. */
export function Diamond({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" className={`block h-2.5 w-2.5 rotate-45 border-2 border-fg bg-surface ${className}`} style={style} />;
}

export function Similar({ group, children }: { group: "top" | "lower"; children?: React.ReactNode }) {
  return (
    <Explain
      term="Similar batters"
      meaning={
        group === "top"
          ? "Everyone in this format with 300 balls or more who mostly bats in the top seven, added up."
          : "Everyone in this format with 300 balls or more who mostly bats below number seven, added up."
      }
    >
      {children ?? "Similar batters"}
    </Explain>
  );
}
