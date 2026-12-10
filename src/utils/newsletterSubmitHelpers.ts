import { getSeedFeatures } from "../components/constants/LeagueConstants";
import type { FeedSource } from "../hooks/useFeedData";
import type { LeagueFeature, NewsletterDoc } from "../types/firestore";

export interface SubmittableNewsletter {
  id: string;
  name: string;
  activeLeagueId: string;
  leagueIds: string[];
  seasons: { leagueId: string; season: number }[];
}

export type FeedSubmitAction =
  | { kind: "single"; newsletterId: string; leagueId: string; newsletterName: string }
  | { kind: "all"; count: number }
  | null;

export function hasSubmitFeature(
  features: LeagueFeature[] | undefined,
  activeLeagueId: string
): boolean {
  return (features ?? []).includes("submit") || getSeedFeatures(activeLeagueId).includes("submit");
}

/*
 * Determine what the persistent Submit banner on NewsFeed's ActionStrip
 * should show for the current filter selection. When a single newsletter (or
 * the "All" feed with one eligible newsletter) is active, link straight to
 * that newsletter; when multiple eligible newsletters exist on "All", link
 * to the picker route; otherwise hide the banner.
 */
export function getFeedSubmitAction(
  activeSource: FeedSource | null,
  activeLeagueId: string | undefined,
  visibleSources: FeedSource[]
): FeedSubmitAction {
  if (activeSource) {
    if (
      activeSource.kind === "newsletter" &&
      !!activeSource.newsletterId &&
      activeSource.features.includes("submit")
    ) {
      return {
        kind: "single",
        newsletterId: activeSource.newsletterId,
        leagueId: activeLeagueId ?? activeSource.leagueId,
        newsletterName: activeSource.name,
      };
    }
    return null;
  }

  const eligible = visibleSources.filter(
    (s) => s.kind === "newsletter" && !!s.newsletterId && s.features.includes("submit")
  );
  if (eligible.length === 0) return null;
  if (eligible.length === 1) {
    return {
      kind: "single",
      newsletterId: eligible[0].newsletterId!,
      leagueId: eligible[0].leagueId,
      newsletterName: eligible[0].name,
    };
  }
  return { kind: "all", count: eligible.length };
}

/*
 * Merge eligible newsletters from the user's visible feed sources with any
 * extra newsletter docs resolved directly by route/selection, deduplicated
 * by newsletter ID while preserving feed order first.
 */
export function buildSubmittableNewsletters(
  visibleSources: FeedSource[],
  extraCandidates: ({ id: string } & NewsletterDoc)[]
): SubmittableNewsletter[] {
  const byId = new Map<string, SubmittableNewsletter>();

  for (const s of visibleSources) {
    if (s.kind === "newsletter" && s.newsletterId && s.features.includes("submit")) {
      if (!byId.has(s.newsletterId)) {
        byId.set(s.newsletterId, {
          id: s.newsletterId,
          name: s.name,
          activeLeagueId: s.leagueId,
          leagueIds: s.leagueIds,
          seasons: s.seasons.map((season) => ({
            leagueId: season.leagueId,
            season: season.season,
          })),
        });
      }
    }
  }

  for (const c of extraCandidates) {
    if (!byId.has(c.id) && hasSubmitFeature(c.features, c.activeLeagueId)) {
      byId.set(c.id, {
        id: c.id,
        name: c.name,
        activeLeagueId: c.activeLeagueId,
        leagueIds: c.leagueIds,
        seasons: c.seasons.map((season) => ({
          leagueId: season.leagueId,
          season: season.season,
        })),
      });
    }
  }

  return Array.from(byId.values());
}

/*
 * Choose the initial newsletter ID for NewsletterSubmit:
 *  1. Explicit preferredNewsletterId (e.g., from navigation state or query)
 *  2. When a route leagueId is present, match selectedNewsletterId if it covers
 *     that league, else the first submittable newsletter covering it (never
 *     fall back to an unrelated newsletter for an explicit league URL)
 *  3. Parameterless route: first submittable newsletter in feed order
 */
export function resolveInitialSubmitNewsletterId({
  submittable,
  preferredNewsletterId,
  routeLeagueId,
  selectedNewsletterId,
}: {
  submittable: SubmittableNewsletter[];
  preferredNewsletterId?: string | null;
  routeLeagueId?: string;
  selectedNewsletterId?: string | null;
}): string | null {
  if (preferredNewsletterId && submittable.some((n) => n.id === preferredNewsletterId)) {
    return preferredNewsletterId;
  }

  if (routeLeagueId) {
    if (
      selectedNewsletterId &&
      submittable.some((n) => n.id === selectedNewsletterId && n.leagueIds.includes(routeLeagueId))
    ) {
      return selectedNewsletterId;
    }
    return submittable.find((n) => n.leagueIds.includes(routeLeagueId))?.id ?? null;
  }

  return submittable[0]?.id ?? null;
}
