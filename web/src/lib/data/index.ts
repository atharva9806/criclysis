/**
 * Server data layer (docs/ARCHITECTURE.md §4.3). Every function reads
 * Postgres through Drizzle and is cached under the "dataset" tag; results are
 * plain JSON-serialisable rows from lib/contract/db.ts.
 */
export { CHECK_TAG, DATASET_TAG } from "./cache";
export { getDatasetMeta } from "./meta";
export { getLastChecked, readImportStatus } from "./check";
export { getWinModel, listWinModels, type WinModelSummary } from "./models";
export { getLatestResults, getMatch, listMatches, listMatchYears, listReplayable } from "./matches";
export { getReplay, getReplayContext } from "./replays";
export { getCareerYears, getLeaderCards, getLeaders, getLatestMatches, getPhotoFile, getPlayerBreakdown, getPlayerHeader, getPlayerNames, getPlayerProfile, getPlayerSummary, listPlayers, searchPlayers } from "./players";
export { getFielding } from "./fielding";
export { getFaceToFace, getRivals, type FaceToFace, type Rival, type Rivals } from "./duels";
export { getHeadToHead, getTeam, getTeamAbout, getTeamLabels, listTeams } from "./teams";
export type { LeaderCard } from "./players";
export { buildPlayerDossier } from "./strategy-player";
export { buildMatchupPlan } from "./strategy-team";
export { getGetOut } from "./getout";
export { getFace } from "./face";
export { getSide, getSideMeetings } from "./beat";
export { searchSite } from "./search";
