/*
 * Lightweight, dependency-free platform detection helpers.
 * Kept separate from FantasyAPI.ts so pages like NewsFeed can classify
 * league IDs without pulling in API adapters or player data.
 */

export type FantasyPlatform = "sleeper" | "espn" | "yahoo";

/**
 * Derive the platform from a namespaced league ID.
 */
export function getPlatform(leagueId: string): FantasyPlatform {
  if (leagueId.startsWith("yahoo_")) return "yahoo";
  if (leagueId.startsWith("espn_")) return "espn";
  return "sleeper";
}

/**
 * Strip the platform prefix, returning the raw ID used by the platform's own API.
 */
export function getPlatformLeagueId(leagueId: string): string {
  return leagueId.replace(/^(espn_|yahoo_)/, "");
}
