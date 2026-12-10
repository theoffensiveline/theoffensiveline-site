import hotDogsData from "./hotDogs.json";
import { leagueIds } from "../components/constants/LeagueConstants";

export interface LegacyArchiveContent {
  mostRecentIssue: string[];
  newsletterIssues: string[];
}

export interface MotWLoserInfo {
  loser: string;
  count: number;
  type: string;
}

/** Static legacy newsletter archive for the main league. */
export const MAIN_LEAGUE_LEGACY_CONTENT: LegacyArchiveContent = {
  mostRecentIssue: [],
  newsletterIssues: [
    "2026 Post Draft Recap",
    "Hot Dog Tracker",
    "LLWS Draft Tracker",
    "2026 Realignment",
    "2026 Breaking News",
    "2026 Off Season Address",
    "2026 League Member Updates",
    "2025 Season Recap",
    "2025 Week 17",
    "2025 Week 16",
    "2025 Week 15",
    "2025 Week 14",
    "2025 Week 13",
    "2025 Week 12",
    "2025 Week 11",
    "2025 Week 10",
    "2025 Week 9",
    "2025 Week 8",
    "2025 Week 7",
    "2025 Week 6",
    "2025 Week 5",
    "2025 Week 4",
    "2025 Week 3",
    "2025 Week 2",
    "2025 Week 1",
    "2025 Post Draft Recap",
    "2025 Draft Order",
    "2025 Draft Order Challenge Results",
    "2024 Season Recap",
    "2024 Week 17",
    "2024 Week 16",
    "2024 Week 15",
    "2024 Week 14",
    "2024 Week 13",
    "2024 Week 12",
    "2024 Week 11",
    "2024 Week 10",
    "2024 Week 9",
    "2024 Week 8",
    "2024 Week 7",
    "2024 Week 6",
    "2024 Week 5",
    "2024 Week 4",
    "2024 Week 3",
    "2024 Week 2",
    "2024 Week 1",
    "2024 Preseason",
    "2024 Offseason",
    "2023 Season Recap",
    "2023 Week 17",
    "2023 Week 16",
    "2023 Week 15",
    "2023 Week 14",
    "2023 Week 13",
  ],
};

/** Static legacy newsletter archive for Walter Picks. */
export const WALTER_PICKS_LEGACY_CONTENT: LegacyArchiveContent = {
  mostRecentIssue: ["2024 WP Week 4"],
  newsletterIssues: [],
};

const EMPTY_CONTENT: LegacyArchiveContent = {
  mostRecentIssue: [],
  newsletterIssues: [],
};

/** Return the compiled legacy archive for a league ID (empty for non-legacy leagues). */
export function getLegacyArchiveForLeague(leagueId: string): LegacyArchiveContent {
  if (leagueId === leagueIds.mainLeague) return MAIN_LEAGUE_LEGACY_CONTENT;
  if (leagueId === leagueIds.walterPicks) return WALTER_PICKS_LEGACY_CONTENT;
  return EMPTY_CONTENT;
}

/** Look up Matchup of the Week punishment info for a legacy issue label. */
export function getMotWLoserInfo(issueName: string): MotWLoserInfo | null {
  const weekMatch = issueName.match(/(\d{4})\s+Week\s+(\d+)/);
  if (!weekMatch) return null;

  const year = parseInt(weekMatch[1], 10);
  const week = parseInt(weekMatch[2], 10);
  const hotdogEntry = hotDogsData.find((entry) => entry.year === year && entry.week === week);

  if (!hotdogEntry) return null;
  return {
    loser: hotdogEntry.loser,
    count: hotdogEntry.count,
    type: hotdogEntry.type,
  };
}

/** Format a legacy issue's punishment subtitle if one exists. */
export function formatMotWSubtitle(issueName: string): string | null {
  const info = getMotWLoserInfo(issueName);
  if (!info) return null;
  const unit = info.type === "hotdogs" ? "hotdogs" : "shots";
  return `MotW: ${info.loser} — ${info.count} ${unit}`;
}

/** Resolve the route path for a legacy issue entry. */
export function getLegacyIssuePath(leagueId: string, issueName: string): string {
  if (issueName === "Hot Dog Tracker") return `/league/${leagueId}/hot-dogs`;
  if (issueName === "LLWS Draft Tracker") return `/league/${leagueId}/llws`;
  return `/newsletter/${leagueId}/${encodeURIComponent(issueName)}`;
}

/**
 * Parse a best-effort season and sort rank from a legacy issue title
 * so legacy issues interleave sensibly in the unified feed.
 */
export function parseLegacyIssueSortMeta(
  issueName: string,
  indexInArchive: number
): { season: number; sortWeek: number } {
  const yearMatch = issueName.match(/\b(20\d{2})\b/);
  const season = yearMatch ? parseInt(yearMatch[1], 10) : 2026;
  const weekMatch = issueName.match(/Week\s+(\d+)/i);
  if (weekMatch) {
    return { season, sortWeek: parseInt(weekMatch[1], 10) };
  }
  if (/Season Recap/i.test(issueName)) {
    return { season, sortWeek: 18 };
  }
  /*
   * Non-weekly legacy entries (offseason addresses, draft recaps, realignment,
   * etc.) are preseason content that belong before Week 1 (< 1), preserving
   * their curated top-down archive order without outranking regular-season issues.
   */
  return { season, sortWeek: Math.max(0.01, 0.99 - indexInArchive * 0.005) };
}
