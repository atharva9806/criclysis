import type { Fmt } from "@/lib/contract/pipeline";
import { qs } from "@/lib/params";

/** The plans that start from one player's name: how to get a batter out, how to face a bowler. */
export type NameMode = "out" | "face";
export const nameHref = (mode: NameMode, p: string, f?: Fmt) => `/strategy${qs({ mode, p, f })}`;
export const outHref = (p: string, f?: Fmt) => nameHref("out", p, f);
export const faceHref = (p: string, f?: Fmt) => nameHref("face", p, f);
/** The same address with a gap for the player, which PlayerSearch fills in. */
export const namePattern = (mode: NameMode, f?: Fmt) => decodeURIComponent(nameHref(mode, "{slug}", f));
