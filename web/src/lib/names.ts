/**
 * Names for sentences.
 *
 * Players are shown by the name they are known by ("Virat Kohli"), and running
 * text uses the surname, as commentary does. Where that starts is only plain
 * from the scorecard name, which has initials in front of it ("V Kohli").
 */

const INITIALS = /^[A-Z]{1,6}$/;

/**
 * For sentences: "V Kohli" -> "Kohli", "HE van der Dussen" -> "van der Dussen", "Babar Azam" -> "Babar Azam".
 * Cricsheet numbers players who share a name ("Mohammad Nawaz (3)"); the number goes too.
 */
export function shortName(name: string): string {
  const words = name.trim().replace(/\s+\(\d+\)$/, "").split(/\s+/);
  let n = 0;
  while (n < words.length - 1 && INITIALS.test(words[n])) n++;
  return words.slice(n).join(" ");
}

/** "Kohli" -> "Kohli's", "Stokes" -> "Stokes'". */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
