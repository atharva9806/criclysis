/**
 * Names for sentences and headings.
 *
 * Cricsheet names most players by initials ("V Kohli", "RG Sharma"), and the
 * full name we hold is the legal one ("Rohit Gurunath Sharma", "Kannaur Lokesh
 * Rahul"), which is often not what anyone calls the player. So a full name is
 * only used when it is plainly the Cricsheet name spelled out, and running
 * text uses the surname, as commentary does.
 */

const INITIALS = /^[A-Z]{1,6}$/;
/** Lower-case words that belong to a surname: "de Kock", "van der Dussen". */
const PARTICLE = /^[a-z']+$/;

/** Cricsheet numbers players who share a name: "Mohammad Nawaz (3)". */
function withoutNumber(name: string): string {
  return name.trim().replace(/\s+\(\d+\)$/, "");
}

/** The initials and the rest: "HE van der Dussen" -> ["HE", "van der Dussen"]; no initials -> ["", name]. */
function split(name: string): [string, string] {
  const words = withoutNumber(name).split(/\s+/);
  let n = 0;
  while (n < words.length - 1 && INITIALS.test(words[n])) n++;
  return [words.slice(0, n).join(""), words.slice(n).join(" ")];
}

/** For sentences: "V Kohli" -> "Kohli", "Q de Kock" -> "de Kock", "Babar Azam" -> "Babar Azam". */
export function shortName(name: string): string {
  return split(name)[1];
}

/**
 * For headings: "V Kohli" with the full name "Virat Kohli" -> "Virat Kohli".
 * Only one initial and one surname can be spelled out safely; anything else
 * ("KL Rahul", "RG Sharma", "B Sai Sudharsan") keeps the Cricsheet name.
 */
export function displayName(name: string, fullName?: string | null): string {
  const plain = withoutNumber(name);
  const [initials, surname] = split(name);
  if (initials.length !== 1 || !fullName) return plain;
  const surnameWords = surname.split(" ");
  if (!surnameWords.slice(0, -1).every((w) => PARTICLE.test(w))) return plain;
  const first = fullName.trim().split(/\s+/)[0];
  const full = fullName.trim().toLowerCase();
  if (first.length < 2 || first[0].toUpperCase() !== initials || !full.endsWith(` ${surname.toLowerCase()}`)) return plain;
  return `${first} ${surname}`;
}

/** "Kohli" -> "Kohli's", "Stokes" -> "Stokes'". */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}
