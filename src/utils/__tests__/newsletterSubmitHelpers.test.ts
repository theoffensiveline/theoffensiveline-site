import { Timestamp } from "firebase/firestore";
import { leagueIds } from "../../components/constants/LeagueConstants";
import type { FeedSource } from "../../hooks/useFeedData";
import type { NewsletterDoc } from "../../types/firestore";
import {
  buildSubmittableNewsletters,
  getFeedSubmitAction,
  hasSubmitFeature,
  resolveInitialSubmitNewsletterId,
} from "../newsletterSubmitHelpers";

function makeFeedSource(overrides: Partial<FeedSource> = {}): FeedSource {
  const id = overrides.id ?? "nl-1";
  const leagueId = overrides.leagueId ?? "league-1";
  return {
    id,
    kind: "newsletter",
    newsletterId: id,
    leagueId,
    leagueIds: [leagueId],
    name: "Test Newsletter",
    platform: "sleeper",
    role: "member",
    features: ["submit"],
    seasons: [{ leagueId, season: 2026 }],
    isEditor: false,
    isHidden: false,
    ...overrides,
  };
}

function makeNewsletterDoc(
  id: string,
  overrides: Partial<NewsletterDoc> = {}
): { id: string } & NewsletterDoc {
  const activeLeagueId = overrides.activeLeagueId ?? "league-extra";
  return {
    id,
    name: "Extra Newsletter",
    editorUid: "u1",
    editorName: "Editor",
    coEditorUids: [],
    privacy: "public",
    features: ["submit"],
    seasons: [{ leagueId: activeLeagueId, season: 2026, verified: true }],
    activeLeagueId,
    leagueIds: [activeLeagueId],
    createdAt: Timestamp.fromMillis(1_700_000_000_000),
    ...overrides,
  };
}

describe("hasSubmitFeature", () => {
  test("returns true when submit flag is explicitly enabled", () => {
    expect(hasSubmitFeature(["submit", "bylaws"], "other-league")).toBe(true);
  });

  test("falls back to seed features for mainLeague", () => {
    expect(hasSubmitFeature([], leagueIds.mainLeague)).toBe(true);
  });

  test("returns false when submit is absent and not seeded", () => {
    expect(hasSubmitFeature(["bylaws"], "other-league")).toBe(false);
    expect(hasSubmitFeature(undefined, "other-league")).toBe(false);
  });
});

describe("getFeedSubmitAction", () => {
  const submittableA = makeFeedSource({
    id: "nl-a",
    newsletterId: "nl-a",
    leagueId: "l-a",
    leagueIds: ["l-a", "l-a-prev"],
    name: "Alpha Times",
    features: ["submit"],
  });
  const submittableB = makeFeedSource({
    id: "nl-b",
    newsletterId: "nl-b",
    leagueId: "l-b",
    leagueIds: ["l-b"],
    name: "Beta Weekly",
    features: ["submit", "bylaws"],
  });
  const optedOut = makeFeedSource({
    id: "nl-off",
    newsletterId: "nl-off",
    leagueId: "l-off",
    leagueIds: ["l-off"],
    name: "Quiet League",
    features: ["bylaws"],
  });
  const standaloneLeague = makeFeedSource({
    id: "standalone",
    kind: "league",
    newsletterId: undefined,
    leagueId: "l-solo",
    leagueIds: ["l-solo"],
    name: "Solo League",
    features: ["submit"],
  });

  test("returns null on All feed when no visible newsletters have submit enabled", () => {
    expect(getFeedSubmitAction(null, undefined, [optedOut, standaloneLeague])).toBeNull();
    expect(getFeedSubmitAction(null, undefined, [])).toBeNull();
  });

  test("returns single action on All feed when exactly one submittable newsletter exists", () => {
    expect(
      getFeedSubmitAction(null, undefined, [optedOut, standaloneLeague, submittableA])
    ).toEqual({
      kind: "single",
      newsletterId: "nl-a",
      leagueId: "l-a",
      newsletterName: "Alpha Times",
    });
  });

  test("returns all action on All feed when multiple submittable newsletters exist", () => {
    expect(
      getFeedSubmitAction(null, undefined, [submittableA, optedOut, submittableB, standaloneLeague])
    ).toEqual({
      kind: "all",
      count: 2,
    });
  });

  test("returns single action when filtered to a submittable newsletter and respects activeLeagueId", () => {
    expect(getFeedSubmitAction(submittableA, "l-a-prev", [submittableA, submittableB])).toEqual({
      kind: "single",
      newsletterId: "nl-a",
      leagueId: "l-a-prev",
      newsletterName: "Alpha Times",
    });
  });

  test("returns null when filtered to an opted-out newsletter or standalone league", () => {
    expect(getFeedSubmitAction(optedOut, "l-off", [submittableA, optedOut])).toBeNull();
    expect(
      getFeedSubmitAction(standaloneLeague, "l-solo", [submittableA, standaloneLeague])
    ).toBeNull();
  });
});

describe("buildSubmittableNewsletters", () => {
  test("filters to submittable newsletters, preserves feed order, and deduplicates extras", () => {
    const srcA = makeFeedSource({
      id: "nl-a",
      newsletterId: "nl-a",
      leagueId: "l-a",
      name: "Alpha",
      features: ["submit"],
    });
    const srcOptOut = makeFeedSource({
      id: "nl-off",
      newsletterId: "nl-off",
      leagueId: "l-off",
      name: "Opted Out",
      features: [],
    });
    const srcLeague = makeFeedSource({
      id: "solo",
      kind: "league",
      newsletterId: undefined,
      leagueId: "l-solo",
      features: ["submit"],
    });

    const extraDup = makeNewsletterDoc("nl-a", { name: "Alpha Duplicate" });
    const extraOptOut = makeNewsletterDoc("nl-extra-off", { features: [] });
    const extraSeeded = makeNewsletterDoc("nl-seeded", {
      name: "The Offensive Line",
      activeLeagueId: leagueIds.mainLeague,
      leagueIds: [leagueIds.mainLeague],
      features: [],
      seasons: [{ leagueId: leagueIds.mainLeague, season: 2026, verified: true }],
    });

    const result = buildSubmittableNewsletters(
      [srcOptOut, srcA, srcLeague],
      [extraDup, extraOptOut, extraSeeded]
    );

    expect(result.map((n) => n.id)).toEqual(["nl-a", "nl-seeded"]);
    expect(result[0].name).toBe("Alpha");
  });
});

describe("resolveInitialSubmitNewsletterId", () => {
  const list = [
    {
      id: "nl-1",
      name: "One",
      activeLeagueId: "l-1",
      leagueIds: ["l-1", "l-1-old"],
      seasons: [{ leagueId: "l-1", season: 2026 }],
    },
    {
      id: "nl-2",
      name: "Two",
      activeLeagueId: "l-2",
      leagueIds: ["l-2", "l-shared"],
      seasons: [{ leagueId: "l-2", season: 2026 }],
    },
    {
      id: "nl-3",
      name: "Three",
      activeLeagueId: "l-3",
      leagueIds: ["l-3", "l-shared"],
      seasons: [{ leagueId: "l-3", season: 2026 }],
    },
  ];

  test("prefers explicit preferredNewsletterId when submittable", () => {
    expect(
      resolveInitialSubmitNewsletterId({
        submittable: list,
        preferredNewsletterId: "nl-3",
        routeLeagueId: "l-1",
        selectedNewsletterId: "nl-1",
      })
    ).toBe("nl-3");
  });

  test("uses selectedNewsletterId for routeLeagueId when it covers that league", () => {
    expect(
      resolveInitialSubmitNewsletterId({
        submittable: list,
        routeLeagueId: "l-shared",
        selectedNewsletterId: "nl-3",
      })
    ).toBe("nl-3");
  });

  test("falls back to first newsletter covering routeLeagueId when selected does not cover it", () => {
    expect(
      resolveInitialSubmitNewsletterId({
        submittable: list,
        routeLeagueId: "l-shared",
        selectedNewsletterId: "nl-1",
      })
    ).toBe("nl-2");
  });

  test("returns null for a routeLeagueId not covered by any submittable newsletter", () => {
    expect(
      resolveInitialSubmitNewsletterId({
        submittable: list,
        routeLeagueId: "l-opted-out",
        selectedNewsletterId: "nl-1",
      })
    ).toBeNull();
  });

  test("defaults to first submittable newsletter on parameterless route", () => {
    expect(resolveInitialSubmitNewsletterId({ submittable: list })).toBe("nl-1");
    expect(resolveInitialSubmitNewsletterId({ submittable: [] })).toBeNull();
  });
});
