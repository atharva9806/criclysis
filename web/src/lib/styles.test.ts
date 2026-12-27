import { describe, expect, it } from "vitest";
import type { PlayerHeader } from "./contract/db";
import { playerStyles } from "./styles";

const TYPES = { ob: { label: "Off break" } };
const player = (battingHand: string | null, bowlingType: string | null) => ({ battingHand, bowlingType }) as PlayerHeader;

describe("playerStyles", () => {
  it("puts the hand and the bowling type in words", () => {
    expect(playerStyles(player("left", "ob"), TYPES)).toEqual({ batting: "left-handed", bowling: "Off break" });
  });

  it("says nothing about what we do not hold, or a type this build does not know", () => {
    expect(playerStyles(player(null, null), TYPES)).toEqual({ batting: null, bowling: null });
    expect(playerStyles(player("", ""), TYPES)).toEqual({ batting: null, bowling: null });
    expect(playerStyles(player("right", "xyz"), TYPES)).toEqual({ batting: "right-handed", bowling: null });
  });
});
