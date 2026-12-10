import {
  aggregateIssueReactions,
  computeNextUserEmojis,
  formatReactorsTooltip,
  MAX_EMOJIS_PER_USER_SECTION,
  reactionDocId,
  submissionReactionTargetId,
} from "../reactionUtils";
import type { ReactionDoc } from "../../types/firestore";

function makeDoc(sectionId: string, uid: string, userName: string, emojis: string[]): ReactionDoc {
  return {
    sectionId,
    uid,
    userName,
    emojis,
    updatedAt: {} as any,
  };
}

describe("reactionUtils", () => {
  describe("ID helpers", () => {
    it("formats submission target IDs and reaction doc IDs", () => {
      expect(submissionReactionTargetId("sub123")).toBe("sub:sub123");
      expect(reactionDocId("sec-1", "uid-abc")).toBe("sec-1_uid-abc");
      expect(reactionDocId(submissionReactionTargetId("sub123"), "uid-abc")).toBe(
        "sub:sub123_uid-abc"
      );
    });
  });

  describe("aggregateIssueReactions", () => {
    it("groups reactions across sections, deduplicates, computes reactedByMe, and sorts deterministically", () => {
      const docs: ReactionDoc[] = [
        makeDoc("sec-1", "u1", "Trevor", ["😂", "🔥", "🔥", "custom_a"]),
        makeDoc("sec-1", "u2", "Alex", ["🔥", "💀", "custom_b"]),
        makeDoc("sec-1", "u3", "Sam", ["💀"]),
        makeDoc("sec-2", "u2", "Alex", ["🌭"]),
        makeDoc("sec-3", "u1", "Trevor", []),
      ];

      const grouped = aggregateIssueReactions(docs, "u1");

      expect(grouped.has("sec-3")).toBe(false);

      const sec1 = grouped.get("sec-1")!;
      expect(sec1.map((r) => [r.emoji, r.count, r.reactedByMe])).toEqual([
        ["🔥", 2, true],
        ["💀", 2, false],
        ["😂", 1, true],
        ["custom_a", 1, true],
        ["custom_b", 1, false],
      ]);

      expect(sec1[0].users).toEqual([
        { uid: "u1", userName: "Trevor" },
        { uid: "u2", userName: "Alex" },
      ]);

      const sec2 = grouped.get("sec-2")!;
      expect(sec2).toEqual([
        {
          emoji: "🌭",
          count: 1,
          users: [{ uid: "u2", userName: "Alex" }],
          reactedByMe: false,
        },
      ]);
    });

    it("returns an empty map for empty input", () => {
      expect(aggregateIssueReactions([], "u1").size).toBe(0);
    });
  });

  describe("computeNextUserEmojis", () => {
    it("adds and toggles off emojis while supporting multiple emojis per user", () => {
      const first = computeNextUserEmojis([], "🔥");
      expect(first).toEqual(["🔥"]);

      const second = computeNextUserEmojis(first, "😂");
      expect(second).toEqual(["🔥", "😂"]);

      const removed = computeNextUserEmojis(second, "🔥");
      expect(removed).toEqual(["😂"]);
    });

    it("enforces MAX_EMOJIS_PER_USER_SECTION when adding", () => {
      const maxed = Array.from({ length: MAX_EMOJIS_PER_USER_SECTION }, (_, i) => `e${i}`);
      expect(computeNextUserEmojis(maxed, "🔥")).toBe(maxed);
      /* Removing while at the cap is still allowed. */
      expect(computeNextUserEmojis(maxed, "e0")).toHaveLength(MAX_EMOJIS_PER_USER_SECTION - 1);
    });
  });

  describe("formatReactorsTooltip", () => {
    it("handles 0, 1, 2, 3+ users, places You first, and falls back to Anonymous", () => {
      expect(formatReactorsTooltip([], "u1")).toBe("");
      expect(formatReactorsTooltip([{ uid: "u1", userName: "Trevor" }], "u1")).toBe("You");
      expect(formatReactorsTooltip([{ uid: "u2", userName: "  " }], "u1")).toBe("Anonymous");
      expect(
        formatReactorsTooltip(
          [
            { uid: "u2", userName: "Trevor" },
            { uid: "u1", userName: "Me" },
          ],
          "u1"
        )
      ).toBe("You and Trevor");
      expect(
        formatReactorsTooltip(
          [
            { uid: "u2", userName: "Trevor" },
            { uid: "u3", userName: "Alex" },
            { uid: "u1", userName: "Me" },
          ],
          "u1"
        )
      ).toBe("You, Trevor, and Alex");
    });

    it("truncates long reactor lists with other/others", () => {
      const users = [
        { uid: "u1", userName: "A" },
        { uid: "u2", userName: "B" },
        { uid: "u3", userName: "C" },
        { uid: "u4", userName: "D" },
        { uid: "u5", userName: "E" },
        { uid: "u6", userName: "F" },
        { uid: "u7", userName: "G" },
      ];
      expect(formatReactorsTooltip(users, "u1", 6)).toBe("You, B, C, D, E, and 2 others");
      expect(formatReactorsTooltip(users.slice(0, 3), null, 2)).toBe("A, and 2 others");
      expect(formatReactorsTooltip(users.slice(0, 2), null, 1)).toBe("A and B");
    });
  });
});
