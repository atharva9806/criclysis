export type PlanMode = "player" | "out" | "face" | "beat" | "team";

/**
 * A strategy page's name in the browser tab, in bookmarks and for screen
 * readers, so that two plans open side by side can be told apart. Without a
 * player or team, or with one we don't have, it is the name of the kind of
 * plan, as in the page's menu. `mode` is null on the way in, /strategy.
 */
export function planTitle(mode: PlanMode | null, { player, team, opp }: { player?: string; team?: string; opp?: string }): string {
  switch (mode) {
    case "out":
      return player ? `Get ${player} out` : "Get a player out";
    case "face":
      return player ? `Face ${player}` : "Face a bowler";
    case "beat":
      return opp ? `Beat ${opp}` : "Beat a team";
    case "team":
      return team && opp ? `${team} v ${opp}: match plan` : "Plan for a match";
    case "player":
      return player ? `Plan for ${player}` : "Plan for a player";
    default:
      return player ? `Plan for ${player}` : "Strategy";
  }
}
