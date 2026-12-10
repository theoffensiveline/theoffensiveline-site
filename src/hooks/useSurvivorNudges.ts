import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getNflState } from "../utils/api/SleeperAPI";
import { getSurvivorStandings, isInBlackoutPeriod } from "../utils/survivorUtils";
import type { FeedSource } from "./useFeedData";

export interface SurvivorNudge {
  leagueId: string;
  leagueName: string;
  week: number;
  isLocked: boolean;
  lives: number;
}

/**
 * Evaluate whether a league's survivor standings should trigger a pick reminder
 * for the given user and NFL week.
 *
 * Shows a nudge when:
 *  1. At least one pick has been made in the league this season (pool is active),
 *  2. The user is still alive (not eliminated), and
 *  3. The user has not submitted a pick for the current NFL week yet.
 */
export function evaluateSurvivorNudge(params: {
  leagueId: string;
  leagueName: string;
  userId: string;
  currentWeek: number;
  standings: {
    picks: Array<{ userId: string; week: number; missed?: boolean }>;
    userStatus: Record<string, { lives: number; isEliminated: boolean }>;
  };
  isLocked: boolean;
}): SurvivorNudge | null {
  const { leagueId, leagueName, userId, currentWeek, standings, isLocked } = params;

  // At least one real (non-synthetic) pick must exist this season
  const hasAnyRealPick = standings.picks.some((p) => !p.missed);
  if (!hasAnyRealPick) return null;

  const myStatus = standings.userStatus[userId];
  if (myStatus?.isEliminated) return null;

  const hasPickedThisWeek = standings.picks.some(
    (p) => p.userId === userId && p.week === currentWeek && !p.missed
  );
  if (hasPickedThisWeek) return null;

  return {
    leagueId,
    leagueName,
    week: currentWeek,
    isLocked,
    lives: myStatus?.lives ?? 2,
  };
}

/**
 * Check all survivor-enabled leagues for the current user and return
 * actionable reminders for leagues where a pick is still needed.
 */
export function useSurvivorNudges(sources: FeedSource[], userId: string | undefined) {
  const survivorLeagues = useMemo(() => {
    const seen = new Set<string>();
    const list: { leagueId: string; leagueName: string }[] = [];
    for (const s of sources) {
      if (s.isHidden) continue;
      if (!s.features.includes("survivor")) continue;
      if (seen.has(s.leagueId)) continue;
      seen.add(s.leagueId);
      list.push({ leagueId: s.leagueId, leagueName: s.name });
    }
    return list;
  }, [sources]);

  const leagueKey = useMemo(
    () => survivorLeagues.map((l) => l.leagueId).join(","),
    [survivorLeagues]
  );

  return useQuery({
    queryKey: ["survivorNudges", userId, leagueKey],
    enabled: !!userId && survivorLeagues.length > 0,
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<SurvivorNudge[]> => {
      let currentWeek = 0;
      try {
        const nflState = await getNflState();
        currentWeek = typeof nflState?.week === "number" ? nflState.week : 0;
      } catch {
        return [];
      }
      if (currentWeek < 1) return [];

      const locked = isInBlackoutPeriod();
      const results = await Promise.all(
        survivorLeagues.map(async ({ leagueId, leagueName }) => {
          try {
            const standings = await getSurvivorStandings(leagueId);
            return evaluateSurvivorNudge({
              leagueId,
              leagueName,
              userId: userId!,
              currentWeek,
              standings,
              isLocked: locked,
            });
          } catch {
            return null;
          }
        })
      );

      return results.filter((n): n is SurvivorNudge => n !== null);
    },
  });
}
