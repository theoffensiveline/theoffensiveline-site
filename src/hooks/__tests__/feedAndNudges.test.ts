import {
  compareFeedItems,
  extractIssueSnippet,
  extractTiptapText,
  resolveIssueSnippet,
  type FeedItem,
} from "../useFeedData";
import { evaluateSurvivorNudge } from "../useSurvivorNudges";
import { isItemRead, markItemRead } from "../../utils/readIssues";
import { parseLegacyIssueSortMeta } from "../../data/legacyNewsletters";

describe("feed snippet extraction", () => {
  test("extracts plain text recursively from Tiptap JSON", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "What a wild" },
            { type: "text", text: "Week 12!" },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Playoff races are tight." }],
        },
      ],
    };

    expect(extractTiptapText(doc)).toBe("What a wild Week 12! Playoff races are tight.");
  });

  test("extractIssueSnippet pulls from first editor-text section and truncates", () => {
    const snippet = extractIssueSnippet(
      [
        { id: "1", type: "awards" },
        {
          id: "2",
          type: "editor-text",
          body: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "A".repeat(40) }] }],
          },
        },
      ],
      20
    );

    expect(snippet).toBe(`${"A".repeat(19)}…`);
  });

  test("extractIssueSnippet returns undefined when no authored section exists", () => {
    expect(extractIssueSnippet([{ id: "1", type: "power-rankings" }])).toBeUndefined();
  });

  test("resolveIssueSnippet prefers previewText over commentary and falls back when blank", () => {
    const sections = [
      {
        id: "1",
        type: "editor-text",
        body: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Body commentary." }] }],
        },
      },
    ];

    expect(resolveIssueSnippet({ previewText: "  Custom editor blurb  ", sections })).toBe(
      "Custom editor blurb"
    );
    expect(resolveIssueSnippet({ previewText: "   ", sections })).toBe("Body commentary.");
    expect(resolveIssueSnippet({ sections })).toBe("Body commentary.");
  });
});

describe("compareFeedItems", () => {
  const base: FeedItem = {
    key: "k1",
    kind: "issue",
    sourceId: "s1",
    sourceName: "League A",
    leagueId: "l1",
    title: "Week 5",
    season: 2026,
    week: 5,
    sortWeek: 5,
    publishedAtMs: null,
    path: "/n/s1/issue/2026_w05",
  };

  test("orders newer seasons first, then sortWeek, then manual issues over recaps", () => {
    const olderSeason: FeedItem = { ...base, key: "k0", season: 2025, sortWeek: 17 };
    const week6: FeedItem = { ...base, key: "k2", week: 6, sortWeek: 6 };
    const recapWeek5: FeedItem = { ...base, key: "k3", kind: "recap" };

    const sorted = [olderSeason, recapWeek5, base, week6].sort(compareFeedItems);
    expect(sorted.map((i) => i.key)).toEqual(["k2", "k1", "k3", "k0"]);
  });

  test("keeps strict transitivity when mixing manual issues with publish timestamps and auto recaps", () => {
    const week12Manual: FeedItem = {
      ...base,
      key: "manual-w12",
      week: 12,
      sortWeek: 12,
      publishedAtMs: 1_700_000_000_000,
    };
    const week5ManualPublishedLater: FeedItem = {
      ...base,
      key: "manual-w5",
      week: 5,
      sortWeek: 5,
      publishedAtMs: 1_750_000_000_000,
    };
    const week11Recap: FeedItem = {
      ...base,
      key: "recap-w11",
      kind: "recap",
      week: 11,
      sortWeek: 11,
      publishedAtMs: null,
    };

    const sorted = [week5ManualPublishedLater, week11Recap, week12Manual].sort(compareFeedItems);
    expect(sorted.map((i) => i.key)).toEqual(["manual-w12", "recap-w11", "manual-w5"]);
  });
});

describe("evaluateSurvivorNudge", () => {
  test("returns a nudge when pool is active, user is alive, and user has not picked this week", () => {
    const nudge = evaluateSurvivorNudge({
      leagueId: "123",
      leagueName: "Main League",
      userId: "user-2",
      currentWeek: 10,
      standings: {
        picks: [{ userId: "user-1", week: 1 }],
        userStatus: {
          "user-1": { lives: 2, isEliminated: false },
        },
      },
      isLocked: false,
    });

    expect(nudge).toEqual({
      leagueId: "123",
      leagueName: "Main League",
      week: 10,
      isLocked: false,
      lives: 2,
    });
  });

  test("returns null when nobody has made a pick this season", () => {
    const nudge = evaluateSurvivorNudge({
      leagueId: "123",
      leagueName: "Main League",
      userId: "user-1",
      currentWeek: 1,
      standings: {
        picks: [{ userId: "user-1", week: 1, missed: true }],
        userStatus: {},
      },
      isLocked: false,
    });

    expect(nudge).toBeNull();
  });

  test("returns null when user is eliminated", () => {
    const nudge = evaluateSurvivorNudge({
      leagueId: "123",
      leagueName: "Main League",
      userId: "user-1",
      currentWeek: 10,
      standings: {
        picks: [{ userId: "user-1", week: 1 }],
        userStatus: {
          "user-1": { lives: 0, isEliminated: true },
        },
      },
      isLocked: false,
    });

    expect(nudge).toBeNull();
  });

  test("returns null when user already picked for the current week", () => {
    const nudge = evaluateSurvivorNudge({
      leagueId: "123",
      leagueName: "Main League",
      userId: "user-1",
      currentWeek: 10,
      standings: {
        picks: [{ userId: "user-1", week: 10 }],
        userStatus: {
          "user-1": { lives: 2, isEliminated: false },
        },
      },
      isLocked: false,
    });

    expect(nudge).toBeNull();
  });
});

describe("readIssues storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("marks items read and persists in localStorage", () => {
    expect(isItemRead("issue:n1:2026_w01")).toBe(false);
    markItemRead("issue:n1:2026_w01");
    expect(isItemRead("issue:n1:2026_w01")).toBe(true);
  });
});

describe("parseLegacyIssueSortMeta", () => {
  test("parses year and week from weekly legacy titles", () => {
    expect(parseLegacyIssueSortMeta("2025 Week 14", 5)).toEqual({ season: 2025, sortWeek: 14 });
    expect(parseLegacyIssueSortMeta("2025 Season Recap", 2)).toEqual({
      season: 2025,
      sortWeek: 18,
    });
  });

  test("places preseason/offseason legacy titles below Week 1 while preserving order", () => {
    const postDraft = parseLegacyIssueSortMeta("2026 Post Draft Recap", 0);
    const realignment = parseLegacyIssueSortMeta("2026 Realignment", 1);
    const week1 = parseLegacyIssueSortMeta("2026 Week 1", 2);

    expect(postDraft.sortWeek).toBeLessThan(week1.sortWeek);
    expect(postDraft.sortWeek).toBeGreaterThan(realignment.sortWeek);
  });
});
