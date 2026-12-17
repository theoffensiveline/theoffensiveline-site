import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import {
  getAllIssues,
  getIssuesForLeague,
  getLeague as getFirestoreLeague,
  getNewsletter,
  getNewslettersByCoEditor,
  getNewslettersByEditor,
  getNewslettersForLeague,
} from "../services/firestoreCrud";
import { getLeague as getPlatformLeague, getPlatform } from "../utils/api/FantasyAPI";
import { getSeedFeatures } from "../components/constants/LeagueConstants";
import { isIssueLive, isIssueScheduled } from "../utils/issueSchedule";
import {
  formatMotWSubtitle,
  getLegacyArchiveForLeague,
  getLegacyIssuePath,
  parseLegacyIssueSortMeta,
} from "../data/legacyNewsletters";
import type { IssueDoc, IssueSection, LeagueFeature, Platform } from "../types/firestore";

export interface FeedSourceSeason {
  leagueId: string;
  season: number;
  verified?: boolean;
}

/** A newsletter or standalone league that contributes items to the user's feed. */
export interface FeedSource {
  /** Newsletter ID for newsletters, or leagueId for standalone leagues. */
  id: string;
  kind: "newsletter" | "league";
  newsletterId?: string;
  /** Active league ID (current season). */
  leagueId: string;
  leagueIds: string[];
  name: string;
  avatar?: string;
  platform: Platform;
  role: "editor" | "co-editor" | "subscriber" | "member";
  editorName?: string;
  features: LeagueFeature[];
  seasons: FeedSourceSeason[];
  isEditor: boolean;
  isHidden: boolean;
}

export type FeedItemKind = "issue" | "legacy" | "recap";

/** A single readable card in the unified news feed. */
export interface FeedItem {
  /** Stable unique key used for React keys and read/unread tracking. */
  key: string;
  kind: FeedItemKind;
  sourceId: string;
  sourceName: string;
  sourceAvatar?: string;
  newsletterId?: string;
  leagueId: string;
  title: string;
  subtitle?: string;
  snippet?: string;
  season: number;
  week: number | null;
  sortWeek: number;
  publishedAtMs: number | null;
  path: string;
  badge?: string;
}

/** An unpublished or scheduled issue surfaced in the top strip for editors. */
export interface EditorDraftItem {
  key: string;
  newsletterId: string;
  newsletterName: string;
  leagueId: string;
  issueId: string;
  title: string;
  week: number | null;
  season: number;
  isScheduled: boolean;
  scheduledPublishAtMs: number | null;
  builderPath: string;
}

/**
 * Recursively extract plain text from a Tiptap JSON node for feed card snippets.
 */
export function extractTiptapText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const obj = node as Record<string, unknown>;
  if (typeof obj.text === "string") return obj.text;
  if (Array.isArray(obj.content)) {
    return obj.content
      .map((child) => extractTiptapText(child))
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

/**
 * Pull a short plain-text preview snippet from the first authored section of an issue.
 */
export function extractIssueSnippet(sections: IssueSection[], maxLength = 150): string | undefined {
  for (const section of sections) {
    if (section.type === "editor-text" && section.body) {
      const raw = extractTiptapText(section.body).replace(/\s+/g, " ").trim();
      if (raw.length > 0) {
        return raw.length > maxLength ? `${raw.slice(0, maxLength - 1).trimEnd()}…` : raw;
      }
    }
  }
  return undefined;
}

/**
 * Resolve the feed card snippet for an issue: prefer the editor-written
 * `previewText` when non-empty, otherwise fall back to the opening commentary.
 */
export function resolveIssueSnippet(
  issue: Pick<IssueDoc, "previewText" | "sections">,
  maxLength = 150
): string | undefined {
  const custom = issue.previewText?.replace(/\s+/g, " ").trim();
  if (custom) {
    return custom.length > maxLength ? `${custom.slice(0, maxLength - 1).trimEnd()}…` : custom;
  }
  return extractIssueSnippet(issue.sections ?? [], maxLength);
}

/**
 * Strict total-order comparator for feed items:
 *   1. Season descending (2026 before 2025)
 *   2. sortWeek descending (Week 12 before Week 11)
 *   3. Human-written issues before legacy archives before auto recaps
 *   4. Publish timestamp descending (null treated as 0)
 *   5. Key tie-breaker
 *
 * Pure lexicographic ordering guarantees transitivity in Array.prototype.sort.
 */
export function compareFeedItems(a: FeedItem, b: FeedItem): number {
  if (a.season !== b.season) return b.season - a.season;
  if (a.sortWeek !== b.sortWeek) return b.sortWeek - a.sortWeek;
  const kindOrder: Record<FeedItemKind, number> = { issue: 0, legacy: 1, recap: 2 };
  if (kindOrder[a.kind] !== kindOrder[b.kind]) {
    return kindOrder[a.kind] - kindOrder[b.kind];
  }
  const pubA = a.publishedAtMs ?? 0;
  const pubB = b.publishedAtMs ?? 0;
  if (pubA !== pubB) return pubB - pubA;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

function getIssueSortWeek(issue: IssueDoc): number {
  return issue.week != null ? issue.week : (issue.sortWeek ?? 998) + 0.5;
}

function getEffectivePublishedMs(issue: IssueDoc): number | null {
  if (issue.publishedAt) return issue.publishedAt.toMillis();
  if (issue.scheduledPublishAt && isIssueLive(issue)) {
    return issue.scheduledPublishAt.toMillis();
  }
  return null;
}

/**
 * Fetch all feed sources (newsletters + uncovered saved leagues) for the current user.
 */
export function useFeedSources() {
  const { currentUser, profile, savedLeagues, updateProfile } = useAuth();

  const subscribedIds = useMemo(
    () => profile?.subscribedNewsletterIds ?? [],
    [profile?.subscribedNewsletterIds]
  );
  const hiddenIds = useMemo(
    () => profile?.hiddenFeedSourceIds ?? [],
    [profile?.hiddenFeedSourceIds]
  );
  const sourceOrder = useMemo(() => profile?.feedSourceOrder ?? [], [profile?.feedSourceOrder]);
  const safeSavedLeagues = useMemo(() => savedLeagues ?? [], [savedLeagues]);
  const savedLeagueIdsKey = useMemo(
    () => safeSavedLeagues.map((l) => l.id).join(","),
    [safeSavedLeagues]
  );

  const query = useQuery({
    queryKey: ["feedSources", currentUser?.uid, subscribedIds.join(","), savedLeagueIdsKey],
    enabled: !!currentUser,
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<Omit<FeedSource, "isHidden">[]> => {
      const uid = currentUser!.uid;
      const savedById = new Map(safeSavedLeagues.map((l) => [l.id, l]));

      const [edited, coEdited] = await Promise.all([
        getNewslettersByEditor(uid),
        getNewslettersByCoEditor(uid),
      ]);

      const newslettersById = new Map<
        string,
        { doc: (typeof edited)[number]; role: FeedSource["role"] }
      >();

      edited.forEach((nl) => newslettersById.set(nl.id, { doc: nl, role: "editor" }));
      coEdited.forEach((nl) => {
        if (!newslettersById.has(nl.id)) {
          newslettersById.set(nl.id, { doc: nl, role: "co-editor" });
        }
      });

      // Subscribed newsletters (prune dangling IDs lazily)
      const dangling: string[] = [];
      await Promise.all(
        subscribedIds
          .filter((id) => !newslettersById.has(id))
          .map(async (id) => {
            const nl = await getNewsletter(id);
            if (nl) {
              newslettersById.set(id, { doc: { ...nl, id }, role: "subscriber" });
            } else {
              dangling.push(id);
            }
          })
      );
      if (dangling.length > 0) {
        updateProfile({
          subscribedNewsletterIds: subscribedIds.filter((id) => !dangling.includes(id)),
        });
      }

      // Auto-discover newsletters for all of the user's saved leagues
      await Promise.all(
        safeSavedLeagues.map(async (league) => {
          try {
            const found = await getNewslettersForLeague(league.id);
            found.forEach((nl) => {
              if (!newslettersById.has(nl.id)) {
                newslettersById.set(nl.id, { doc: nl, role: "member" });
              }
            });
          } catch {
            // Non-fatal: continue even if one league query fails
          }
        })
      );

      const sources: Omit<FeedSource, "isHidden">[] = [];
      const coveredLeagueIds = new Set<string>();

      for (const { doc: nl, role } of newslettersById.values()) {
        nl.leagueIds.forEach((lid) => coveredLeagueIds.add(lid));
        const matchedSaved =
          savedById.get(nl.activeLeagueId) ??
          nl.leagueIds.map((lid) => savedById.get(lid)).find(Boolean);
        const seasons = [...nl.seasons].sort((a, b) => b.season - a.season);
        const seedFeatures = getSeedFeatures(nl.activeLeagueId);
        const mergedFeatures = Array.from(new Set([...(nl.features ?? []), ...seedFeatures]));

        sources.push({
          id: nl.id,
          kind: "newsletter",
          newsletterId: nl.id,
          leagueId: nl.activeLeagueId,
          leagueIds: nl.leagueIds,
          name: nl.name,
          avatar: matchedSaved?.avatar,
          platform: getPlatform(nl.activeLeagueId),
          role,
          editorName: nl.editorName,
          features: mergedFeatures,
          seasons,
          isEditor: nl.editorUid === uid || nl.coEditorUids.includes(uid),
        });
      }

      /*
       * Add standalone saved leagues not covered by any newsletter.
       * Group by (platform, normalized name) so multi-season Sleeper renewals
       * collapse into one source with a seasons dropdown instead of duplicate pills.
       */
      const uncoveredLeagues = safeSavedLeagues.filter((l) => !coveredLeagueIds.has(l.id));
      const groupedUncovered = new Map<string, typeof uncoveredLeagues>();
      for (const league of uncoveredLeagues) {
        const groupKey = `${league.type}:${league.name.trim().toLowerCase()}`;
        const list = groupedUncovered.get(groupKey) ?? [];
        if (!list.some((existing) => existing.id === league.id)) {
          list.push(league);
        }
        groupedUncovered.set(groupKey, list);
      }

      const standaloneSources = await Promise.all(
        Array.from(groupedUncovered.values()).map(
          async (group): Promise<Omit<FeedSource, "isHidden">> => {
            const sorted = [...group].sort((a, b) => b.year - a.year);
            const latest = sorted[0];
            let features = getSeedFeatures(latest.id);
            try {
              const fsLeague = await getFirestoreLeague(latest.id);
              if (fsLeague?.features) {
                features = Array.from(new Set([...fsLeague.features, ...features]));
              }
            } catch {
              // Fall back to seed features
            }
            return {
              id: latest.id,
              kind: "league",
              leagueId: latest.id,
              leagueIds: sorted.map((l) => l.id),
              name: latest.name,
              avatar: latest.avatar ?? sorted.find((l) => l.avatar)?.avatar,
              platform: latest.type,
              role: "member",
              features,
              seasons: sorted.map((l) => ({ leagueId: l.id, season: l.year })),
              isEditor: false,
            };
          }
        )
      );

      sources.push(...standaloneSources);
      return sources;
    },
  });

  const sources: FeedSource[] = useMemo(() => {
    const orderIndex = new Map(sourceOrder.map((id, idx) => [id, idx]));
    const mapped = (query.data ?? []).map((src) => ({
      ...src,
      isHidden:
        hiddenIds.includes(src.id) ||
        (src.kind === "newsletter" && hiddenIds.includes(src.leagueId)),
    }));
    return mapped.sort((a, b) => {
      const idxA = orderIndex.get(a.id);
      const idxB = orderIndex.get(b.id);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      // Default: newest season first, then newsletters before standalone leagues
      const seasonA = a.seasons[0]?.season ?? 0;
      const seasonB = b.seasons[0]?.season ?? 0;
      if (seasonA !== seasonB) return seasonB - seasonA;
      if (a.kind !== b.kind) return a.kind === "newsletter" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [query.data, hiddenIds, sourceOrder]);

  return {
    sources,
    visibleSources: useMemo(() => sources.filter((s) => !s.isHidden), [sources]),
    hiddenSources: useMemo(() => sources.filter((s) => s.isHidden), [sources]),
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
}

/**
 * Fetch feed items and editor drafts for a set of FeedSources.
 * When `selectedSourceId` and `selectedSeasonLeagueId` are provided, fetches
 * that specific season; otherwise fetches each source's active season.
 */
export function useFeedItems(
  sources: FeedSource[],
  options?: { selectedSourceId?: string | null; selectedSeasonLeagueId?: string | null }
) {
  const targetSources = useMemo(() => {
    if (options?.selectedSourceId) {
      return sources.filter((s) => s.id === options.selectedSourceId);
    }
    return sources.filter((s) => !s.isHidden);
  }, [sources, options?.selectedSourceId]);

  const queryKeySources = useMemo(
    () =>
      targetSources
        .map((s) => {
          const leagueId =
            options?.selectedSourceId === s.id && options?.selectedSeasonLeagueId
              ? options.selectedSeasonLeagueId
              : s.leagueId;
          return `${s.id}:${leagueId}:${s.isEditor ? "e" : "r"}`;
        })
        .join("|"),
    [targetSources, options?.selectedSourceId, options?.selectedSeasonLeagueId]
  );

  return useQuery({
    queryKey: ["feedItems", queryKeySources],
    enabled: targetSources.length > 0,
    staleTime: 2 * 60 * 1000,
    queryFn: async (): Promise<{ items: FeedItem[]; drafts: EditorDraftItem[] }> => {
      const allItems: FeedItem[] = [];
      const allDrafts: EditorDraftItem[] = [];
      const seenItemKeys = new Set<string>();
      const pushUniqueItem = (item: FeedItem) => {
        if (seenItemKeys.has(item.key)) return;
        seenItemKeys.add(item.key);
        allItems.push(item);
      };

      await Promise.all(
        targetSources.map(async (source) => {
          const explicitSeasonLeagueId =
            options?.selectedSourceId === source.id && options?.selectedSeasonLeagueId
              ? options.selectedSeasonLeagueId
              : null;
          const targetLeagueId = explicitSeasonLeagueId ?? source.leagueId;
          const activeSeasonYear =
            source.seasons.find((s) => s.leagueId === targetLeagueId)?.season ??
            source.seasons[0]?.season ??
            new Date().getFullYear();

          const coveredWeeks = new Set<string>();
          let liveManualIssueCount = 0;

          // 1. Firestore newsletter issues (all seasons unless a specific season is selected)
          if (source.kind === "newsletter" && source.newsletterId) {
            try {
              const issues = explicitSeasonLeagueId
                ? await getIssuesForLeague(source.newsletterId, explicitSeasonLeagueId)
                : await getAllIssues(source.newsletterId);
              for (const issue of issues) {
                const live = isIssueLive(issue);
                const title =
                  issue.title || (issue.week != null ? `Week ${issue.week}` : "Special Issue");

                if (live) {
                  liveManualIssueCount += 1;
                  if (issue.week != null) {
                    coveredWeeks.add(`${issue.season}:${issue.week}`);
                  }
                  pushUniqueItem({
                    key: `issue:${source.newsletterId}:${issue.id}`,
                    kind: "issue",
                    sourceId: source.id,
                    sourceName: source.name,
                    sourceAvatar: source.avatar,
                    newsletterId: source.newsletterId,
                    leagueId: issue.leagueId,
                    title,
                    subtitle:
                      issue.title && issue.week != null
                        ? `${issue.season} · Week ${issue.week}`
                        : `${issue.season}`,
                    snippet: resolveIssueSnippet(issue),
                    season: issue.season,
                    week: issue.week,
                    sortWeek: getIssueSortWeek(issue),
                    publishedAtMs: getEffectivePublishedMs(issue),
                    path: `/n/${source.newsletterId}/issue/${issue.id}`,
                  });
                } else if (source.isEditor && issue.leagueId === source.leagueId) {
                  const scheduled = isIssueScheduled(issue);
                  allDrafts.push({
                    key: `draft:${source.newsletterId}:${issue.id}`,
                    newsletterId: source.newsletterId,
                    newsletterName: source.name,
                    leagueId: issue.leagueId,
                    issueId: issue.id,
                    title,
                    week: issue.week,
                    season: issue.season,
                    isScheduled: scheduled,
                    scheduledPublishAtMs: issue.scheduledPublishAt
                      ? issue.scheduledPublishAt.toMillis()
                      : null,
                    builderPath:
                      issue.week != null
                        ? `/n/${source.newsletterId}/builder?week=${issue.week}`
                        : `/n/${source.newsletterId}/builder?issue=${issue.id}`,
                  });
                }
              }
            } catch (err) {
              console.error(`Failed loading issues for newsletter ${source.newsletterId}:`, err);
            }
          }

          // 2. Legacy hand-written archive (main league + Walter Picks)
          const hasCustomLegacy = source.features.includes("custom-newsletters");
          if (hasCustomLegacy) {
            const legacy = getLegacyArchiveForLeague(targetLeagueId);
            const combined = [...legacy.mostRecentIssue, ...legacy.newsletterIssues].filter(
              (name) => name !== "Hot Dog Tracker" && name !== "LLWS Draft Tracker"
            );

            combined.forEach((issueName, idx) => {
              const { season, sortWeek } = parseLegacyIssueSortMeta(issueName, idx);
              const motwSubtitle = formatMotWSubtitle(issueName) ?? undefined;
              const weekMatch = issueName.match(/Week\s+(\d+)/i);
              const week = weekMatch ? parseInt(weekMatch[1], 10) : null;

              pushUniqueItem({
                key: `legacy:${targetLeagueId}:${issueName}`,
                kind: "legacy",
                sourceId: source.id,
                sourceName: source.name,
                sourceAvatar: source.avatar,
                newsletterId: source.newsletterId,
                leagueId: targetLeagueId,
                title: issueName,
                subtitle: motwSubtitle,
                season,
                week,
                sortWeek,
                publishedAtMs: null,
                path: getLegacyIssuePath(targetLeagueId, issueName),
                badge: "Archive",
              });
            });
          }

          /*
           * 3. Auto-generated weekly recaps:
           *    - Always shown for standalone leagues without a human newsletter
           *    - For newsletters, only shown if "weekly-recaps" is explicitly enabled
           *      or the newsletter has zero manual/legacy issues yet
           */
          const shouldShowRecaps =
            source.kind === "league"
              ? !hasCustomLegacy || source.features.includes("weekly-recaps")
              : source.features.includes("weekly-recaps") ||
                (!hasCustomLegacy && liveManualIssueCount === 0);

          if (shouldShowRecaps) {
            try {
              const platformLeague = await getPlatformLeague(targetLeagueId);
              const lastScoredLeg = platformLeague?.settings?.last_scored_leg;
              const lastReport = platformLeague?.settings?.last_report;
              const completedCount =
                typeof lastScoredLeg === "number" && lastScoredLeg > 0
                  ? lastScoredLeg
                  : typeof lastReport === "number" && lastReport > 0
                    ? lastReport
                    : 0;
              const seasonYear = platformLeague?.season
                ? parseInt(platformLeague.season, 10)
                : activeSeasonYear;

              for (let week = completedCount; week >= 1; week -= 1) {
                if (coveredWeeks.has(`${seasonYear}:${week}`)) continue;
                pushUniqueItem({
                  key: `recap:${targetLeagueId}:${seasonYear}:w${week}`,
                  kind: "recap",
                  sourceId: source.id,
                  sourceName: source.name,
                  sourceAvatar: source.avatar,
                  newsletterId: source.newsletterId,
                  leagueId: targetLeagueId,
                  title: `Week ${week} Weekly Recap`,
                  subtitle: `${seasonYear} · Auto-generated stats & awards`,
                  season: seasonYear,
                  week,
                  sortWeek: week,
                  publishedAtMs: null,
                  path: `/league/${targetLeagueId}/weekly-recap/${week}`,
                  badge: "Auto Recap",
                });
              }
            } catch (err) {
              console.error(`Failed loading recaps for league ${targetLeagueId}:`, err);
            }
          }
        })
      );

      allItems.sort(compareFeedItems);
      allDrafts.sort((a, b) => b.season - a.season || (b.week ?? 999) - (a.week ?? 999));

      return { items: allItems, drafts: allDrafts };
    },
  });
}
