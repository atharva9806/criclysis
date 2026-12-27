import type { PlayerHeader } from "./contract/db";

/** The hand and bowling type we hold, in words, for players whose article gives none. */
export function playerStyles(p: PlayerHeader, bowlingTypes: Record<string, { label: string }>): { batting: string | null; bowling: string | null } {
  return {
    batting: p.battingHand ? `${p.battingHand}-handed` : null,
    bowling: p.bowlingType ? (bowlingTypes[p.bowlingType]?.label ?? null) : null,
  };
}
