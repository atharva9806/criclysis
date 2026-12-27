import type { Fmt } from "@/lib/contract/pipeline";
import { qs } from "@/lib/params";

export const outHref = (p: string, f?: Fmt) => `/strategy${qs({ mode: "out", p, f })}`;
/** The same address with a gap for the player, which PlayerSearch fills in. */
export const outPattern = (f?: Fmt) => decodeURIComponent(outHref("{slug}", f));
