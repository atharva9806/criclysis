/** Forgiving a slip of the finger: "kholi" for Kohli, "austrlia" for Australia. */

/** Letters to change, add, drop or swap to turn one word into the other; stops counting past `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let [before, row]: [number[], number[]] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      next.push(d);
      least = Math.min(least, d);
    }
    if (least > max) return max + 1;
    [before, row] = [row, next];
  }
  return row[b.length];
}

/** Lower case, without accents, apostrophes or anything else that is not a letter or a digit. */
export function wordsOf(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[\p{M}'’]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** How many slips a word of this length may have: a short word with one changed letter is another word. */
export const allowed = (word: string): number => (word.length <= 3 ? 0 : word.length <= 5 ? 1 : 2);

/**
 * How far what was typed is from a name: every typed word against the nearest
 * word of the name. Null when any of them is nowhere near.
 */
export function nearness(typed: readonly string[], name: readonly string[]): number | null {
  let total = 0;
  for (const w of typed) {
    const max = allowed(w);
    let best = max + 1;
    for (const n of name) best = Math.min(best, distance(w, n, max));
    if (best > max) return null;
    total += best;
  }
  return total;
}
