/**
 * Pure helper utilities, constants, and aggregation types for newsletter
 * section and submission emoji reactions.
 */
import type { ReactionDoc } from "../types/firestore";

export const MAX_EMOJIS_PER_USER_SECTION = 20;

export interface ReactionEmojiOption {
  /** Stored reaction key (Unicode emoji now; custom shortcode/key later). */
  key: string;
  /** Accessible label for screen readers and hover titles. */
  label: string;
  /** Optional custom image URL for future custom league emojis. */
  imageUrl?: string;
}

export const CURATED_REACTION_EMOJIS: readonly ReactionEmojiOption[] = [
  { key: "🔥", label: "Fire" },
  { key: "😂", label: "Laughing" },
  { key: "💀", label: "Dead" },
  { key: "🤡", label: "Clown" },
  { key: "🌭", label: "Hot Dog" },
  { key: "💯", label: "100" },
  { key: "💩", label: "Poop" },
  { key: "👀", label: "Eyes" },
  { key: "👎", label: "Thumbs Down" },
];

export const CURATED_EMOJI_MAP: ReadonlyMap<string, ReactionEmojiOption> = new Map(
  CURATED_REACTION_EMOJIS.map((opt) => [opt.key, opt])
);

const CURATED_ORDER_INDEX: ReadonlyMap<string, number> = new Map(
  CURATED_REACTION_EMOJIS.map((opt, idx) => [opt.key, idx])
);

export interface ReactionUser {
  uid: string;
  userName: string;
}

export interface AggregatedReaction {
  emoji: string;
  count: number;
  users: ReactionUser[];
  reactedByMe: boolean;
}

/**
 * Target ID used when reacting to a reader submission in the same
 * issue reactions subcollection.
 */
export function submissionReactionTargetId(submissionId: string): string {
  return `sub:${submissionId}`;
}

/**
 * Deterministic Firestore document ID for a user's reactions on one section.
 */
export function reactionDocId(sectionId: string, uid: string): string {
  return `${sectionId}_${uid}`;
}

/**
 * Group per-user reaction documents by sectionId and aggregate counts,
 * reactor lists, and current-user participation per emoji.
 */
export function aggregateIssueReactions(
  docs: ReactionDoc[],
  currentUid?: string | null
): Map<string, AggregatedReaction[]> {
  const bySection = new Map<string, Map<string, Map<string, ReactionUser>>>();

  for (const doc of docs) {
    if (!doc.sectionId || !doc.uid || !Array.isArray(doc.emojis) || doc.emojis.length === 0) {
      continue;
    }

    let emojiMap = bySection.get(doc.sectionId);
    if (!emojiMap) {
      emojiMap = new Map();
      bySection.set(doc.sectionId, emojiMap);
    }

    const seenEmojisInDoc = new Set<string>();
    const reactor: ReactionUser = {
      uid: doc.uid,
      userName: doc.userName,
    };

    for (const emoji of doc.emojis) {
      if (typeof emoji !== "string" || emoji.length === 0 || seenEmojisInDoc.has(emoji)) {
        continue;
      }
      seenEmojisInDoc.add(emoji);

      let usersByUid = emojiMap.get(emoji);
      if (!usersByUid) {
        usersByUid = new Map();
        emojiMap.set(emoji, usersByUid);
      }
      if (!usersByUid.has(doc.uid)) {
        usersByUid.set(doc.uid, reactor);
      }
    }
  }

  const result = new Map<string, AggregatedReaction[]>();

  for (const [sectionId, emojiMap] of bySection.entries()) {
    const list: AggregatedReaction[] = [];

    for (const [emoji, usersByUid] of emojiMap.entries()) {
      const users = Array.from(usersByUid.values());
      if (users.length === 0) continue;
      list.push({
        emoji,
        count: users.length,
        users,
        reactedByMe: !!currentUid && usersByUid.has(currentUid),
      });
    }

    list.sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const aCurated = CURATED_ORDER_INDEX.get(a.emoji);
      const bCurated = CURATED_ORDER_INDEX.get(b.emoji);
      if (aCurated !== undefined && bCurated !== undefined) {
        return aCurated - bCurated;
      }
      if (aCurated !== undefined) return -1;
      if (bCurated !== undefined) return 1;
      return a.emoji < b.emoji ? -1 : a.emoji > b.emoji ? 1 : 0;
    });

    if (list.length > 0) {
      result.set(sectionId, list);
    }
  }

  return result;
}

/**
 * Compute a user's next emoji list after toggling one emoji on a section.
 * Enforces MAX_EMOJIS_PER_USER_SECTION when adding a new emoji.
 */
export function computeNextUserEmojis(currentEmojis: string[], emoji: string): string[] {
  if (currentEmojis.includes(emoji)) {
    return currentEmojis.filter((e) => e !== emoji);
  }
  if (currentEmojis.length >= MAX_EMOJIS_PER_USER_SECTION) {
    return currentEmojis;
  }
  return [...currentEmojis, emoji];
}

/**
 * Format the list of users who reacted with an emoji for tooltips and summaries.
 * Places "You" first when the current user is among the reactors.
 */
export function formatReactorsTooltip(
  users: ReactionUser[],
  currentUid?: string | null,
  maxListed = 6
): string {
  if (users.length === 0) return "";

  const otherNames: string[] = [];
  let hasMe = false;

  for (const u of users) {
    if (currentUid && u.uid === currentUid) {
      hasMe = true;
    } else {
      otherNames.push(u.userName.trim() || "Anonymous");
    }
  }

  const names = hasMe ? ["You", ...otherNames] : otherNames;

  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length <= maxListed) {
    return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
  }

  const shownCount = Math.max(1, maxListed - 1);
  const remaining = names.length - shownCount;
  return `${names.slice(0, shownCount).join(", ")}, and ${remaining} ${remaining === 1 ? "other" : "others"}`;
}
