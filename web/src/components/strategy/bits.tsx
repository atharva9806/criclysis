/**
 * Orange: worse than this player's usual. Blue: better. The same two colours
 * mean the same thing in every chart of the plan, each with its own icon or
 * words, and they stay apart for colour-blind readers (red and green don't).
 */
export const TONE = { attack: "var(--chart-2)", avoid: "var(--chart-1)" } as const;
/** Level with the usual, or nothing to compare with. */
export const PLAIN = "var(--chart-6)";

/** A label whose bracket, such as "(1-10)", never breaks across lines. */
export function Label({ text }: { text: string }) {
  const m = /^(.*\S)\s*(\([^)]+\))$/.exec(text);
  return m ? (
    <>
      {m[1]} <span className="whitespace-nowrap">{m[2]}</span>
    </>
  ) : (
    <>{text}</>
  );
}
