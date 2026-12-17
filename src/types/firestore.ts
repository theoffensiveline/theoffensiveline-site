/**
 * Firestore document type definitions for multi-league support.
 * Platform-neutral — works for both Sleeper and ESPN leagues.
 *
 * Collections:
 *   /users/{uid}
 *   /leagues/{leagueId}
 *   /newsletters/{newsletterId}                       (issue #103)
 *   /newsletters/{newsletterId}/issues/{season}_w{week}
 *   /leagues/{leagueId}/weekData/{weekNumber}          (fate decided in #84)
 *
 * leagueId format: plain numeric for Sleeper, "espn_XXXXX" for ESPN,
 * "yahoo_XXXXX" for Yahoo.
 * platformLeagueId = raw ID as used by the platform's own API.
 *
 * NOTE: ESPN credentials (espn_s2 / SWID) are NEVER stored in Firestore.
 *       They belong in localStorage only.
 *
 * NOTE: /newsletters/{id}/issues/{issueId}/submissions/ holds user
 *       submissions appended to the bottom of an issue (#submit).
 *
 * NOTE: /newsletters/{id}/issues/{issueId}/reactions/ holds per-user emoji
 *       reactions on sections and submissions.
 */

import { Timestamp } from "firebase/firestore";

/** Supported fantasy platforms. */
export type Platform = "sleeper" | "espn" | "yahoo";

/** Privacy setting for a league or newsletter. Defaults to 'public'. */
export type Privacy = "public" | "league_only";

/** Issue publication status. */
export type NewsletterStatus = "draft" | "published";

/**
 * Per-league feature flags (issue #94). Leagues get the base experience by
 * default; flags enable extra nav items and pages. Graduating a feature to
 * all leagues = adding it to the default set at creation time.
 */
export type LeagueFeature =
  | "survivor"
  | "leaderboards"
  | "hotdogs"
  | "bylaws"
  | "submit"
  | "custom-newsletters"
  // Auto weekly recaps are on by default; "custom-newsletters" replaces them
  // with the hand-written archive unless "weekly-recaps" is also set.
  | "weekly-recaps";

/**
 * /users/{uid}
 *
 * Represents an authenticated user. One document per Firebase Auth UID.
 * Sleeper fields are set after Sleeper account linking.
 * ESPN league IDs are manually saved by the user.
 */
export interface UserDoc {
  /** User's email address from Firebase Auth. */
  email: string;
  /** Display name chosen by the user. */
  displayName: string;
  /** Timestamp when the user document was created. */
  createdAt: Timestamp;
  /** Sleeper user ID, set after account linking. */
  sleeperUserId?: string;
  /** Sleeper username, set after account linking. */
  sleeperUsername?: string;
  /** List of ESPN league IDs the user has manually saved. */
  espnLeagueIds?: string[];
  /** Newsletters the user follows — drives the "Your Newsletters" landing (#108). */
  subscribedNewsletterIds?: string[];
  /** Newsletter or league IDs the user chose to hide from their unified news feed. */
  hiddenFeedSourceIds?: string[];
  /** User-preferred display order of feed source IDs in the filter bar. */
  feedSourceOrder?: string[];
}

/**
 * /leagues/{leagueId}
 *
 * Platform metadata for a league-season. The document ID encodes the
 * platform: plain numeric for Sleeper, "espn_XXXXX" for ESPN.
 *
 * Demoted by #103: editor/privacy now live on NewsletterDoc. `features`
 * stays until ladder step 5 — the legacy league-home nav reads it.
 */
export interface LeagueDoc {
  /** Which fantasy platform this league belongs to. */
  platform: Platform;
  /** Raw league ID as used by the platform's own API. */
  platformLeagueId: string;
  /** Human-readable league name. */
  name: string;
  /** NFL season year (e.g. 2025). */
  season: number;
  /** Extra features enabled for this league. Empty = base experience only. */
  features: LeagueFeature[];
  /** Timestamp when the league document was created. */
  createdAt: Timestamp;
}

/**
 * The starting point of a season's Matchup of the Week chain. The seed
 * matchup's winner becomes the incumbent; each following week's MotW is
 * whichever matchup the incumbent plays in. Editor-set per season — the
 * chain rule alone can't recover the first MotW.
 */
export interface MotwSeed {
  /** Week the MotW chain starts (almost always 1). */
  week: number;
  /** matchup_id of the first MotW within that week. */
  matchupId: number;
}

/**
 * One league-season entry inside a newsletter (see NewsletterDoc).
 */
export interface NewsletterSeason {
  /** Prefixed league doc ID (plain numeric Sleeper, "espn_X", "yahoo_X"). */
  leagueId: string;
  /** NFL season year this league covers (e.g. 2025). */
  season: number;
  /**
   * Editor-chosen starting MotW for this season. Absent = this league
   * doesn't run MotW (or the editor hasn't set it yet); the motw-history
   * section renders nothing.
   */
  motwSeed?: MotwSeed;
  /**
   * Whether the editor passed a membership check for this league when it was
   * added. Unverified seasons are display-only: they never grant privacy
   * membership (#103 decision 4).
   */
  verified: boolean;
}

/**
 * /newsletters/{newsletterId}
 *
 * The top-level publication entity (issue #103). An editor creates a
 * newsletter for a league; it contains one or more league-seasons, possibly
 * across platforms. Multiple newsletters per league are allowed by design
 * (#103 decision 2 — exclusive claims would let squatters lock out real
 * leagues, since platform identity is unverifiable).
 */
export interface NewsletterDoc {
  /** Editor-chosen publication name. No uniqueness guarantee. */
  name: string;
  /** Firebase UID of the creator/editor. Creation is claiming — never null. */
  editorUid: string;
  /**
   * Editor's display name, denormalized at create time. Discovery lists show
   * it so league members can tell the real newsletter from an impersonator
   * (#103 decision 2) — user docs aren't publicly readable, so it can't be
   * looked up.
   */
  editorName: string;
  /** Firebase UIDs of co-editors. Must be empty at creation (rules-enforced). */
  coEditorUids: string[];
  /** Privacy setting. Gating lands in #103 sub-issue D. */
  privacy: Privacy;
  /** Feature flags for this publication's extra pages. */
  features: LeagueFeature[];
  /** Ordered league-seasons this publication covers. */
  seasons: NewsletterSeason[];
  /** League ID of the current season — explicit, never derived from order. */
  activeLeagueId: string;
  /**
   * Flattened seasons[].leagueId, kept in sync by the CRUD layer for
   * array-contains discovery queries. Never write directly.
   */
  leagueIds: string[];
  /** Timestamp when the newsletter was created. */
  createdAt: Timestamp;
}

/**
 * One entry in an issue's ordered sections array (#84).
 *
 * Two kinds, distinguished by whether data lives in the doc:
 *  - Computed sections store only a registry type key ("awards",
 *    "power-rankings", …) and render live from the platform API.
 *  - Authored sections ("editor-text") store their content inline.
 *
 * Unknown types must render as nothing — the registry is append-only, so
 * old clients meeting new types (and new clients meeting retired types)
 * degrade gracefully.
 */
export interface IssueSection {
  /** Stable unique ID within the issue (crypto.randomUUID at creation). */
  id: string;
  /** Registry type key, or "editor-text" for authored content. */
  type: string;
  /** Optional heading — authored sections, and the per-matchup override on "matchup" sections. */
  title?: string;
  /**
   * Optional editor-written preview blurb shown on feed cards and Open Graph /
   * iMessage link previews. Falls back to the first editor-text section when blank.
   */
  previewText?: string;
  /** Tiptap JSON document for authored sections. Absent on computed ones. */
  body?: Record<string, unknown>;
  /** "matchup" sections only: which matchup_id of the issue's week to render. */
  matchupId?: number;
  /**
   * "playoff-picture" sections only: editor-entered WP playoff odds keyed by
   * team name. Never computed — presence of the key (even an empty map)
   * enables the WP Playoff % column; absent = column hidden.
   */
  wpOdds?: Record<string, string>;
}

/**
 * /newsletters/{newsletterId}/issues/{issueId}
 *
 * An edition of a newsletter (#84). Two doc ID forms:
 *  - Weekly: "{season}_w{week}" with the week zero-padded ("2025_w02") so
 *    lexical order matches chronological order.
 *  - Ad-hoc (offseason address, draft recap, …): "{season}_x{epochMillis}"
 *    — no week, still season-scoped; the timestamp keeps creation order.
 */
export interface IssueDoc {
  /** Whether this issue is a draft or has been published. */
  status: NewsletterStatus;
  /** Timestamp when the issue was published. Null if still draft. */
  publishedAt: Timestamp | null;
  /**
   * Lazy scheduled publish (no server job): while status stays "draft", a
   * future timestamp here means the issue goes live automatically once the
   * time passes — readers treat it as published from that moment on. Null or
   * absent when unscheduled. Always cleared on publish/revert.
   */
  scheduledPublishAt?: Timestamp | null;
  /** NFL season year this issue covers. */
  season: number;
  /** Week number within the season. Null for ad-hoc issues. */
  week: number | null;
  /** League doc ID the computed sections render from. */
  leagueId: string;
  /**
   * Editor-chosen title. The builder always writes the key (empty string
   * when unset — check falsiness with `||`, not `??`); older docs may lack
   * it entirely. Lists fall back to "Week N" when falsy.
   */
  title?: string;
  /**
   * Optional editor-written preview blurb shown on feed cards and Open Graph /
   * iMessage link previews. Falls back to the first editor-text section when blank.
   */
  previewText?: string;
  /**
   * Ad-hoc issues only: where the issue interleaves among the weeklies in
   * issue lists. N = "after Week N" (renders just above Week N in the
   * newest-first list), 0 = "before Week 1". Null/absent = top of season.
   */
  sortWeek?: number | null;
  /** Ordered sections; array order is render order. */
  sections: IssueSection[];
}

/**
 * /leagues/{leagueId}/weekData/{weekNumber}
 *
 * Auto-generated JSON cache of weekly stats for a league.
 * weekNumber is stored as a string document ID (e.g. "1", "2").
 */
export interface WeekDataDoc {
  /** Matchup results for the week. */
  matchups: Record<string, unknown>;
  /** Current standings after this week. */
  standings: Record<string, unknown>;
  /** Awards computed for this week. */
  awards: Record<string, unknown>;
  /** Leaderboard data for this week. */
  leaderboard: Record<string, unknown>;
}

/**
 * /newsletters/{newsletterId}/issues/{issueId}/submissions/{submissionId}
 *
 * A user-submitted blurb appended to the bottom of an issue (#submit). Any
 * authenticated user can create one; the editor never curates them — they
 * render verbatim below the issue's sections in the reader.
 *
 * `text` is free-form. A bare image URL renders as an <img>, a bare video URL
 * renders as a <video>, and a bare social post URL (tweet, Instagram, TikTok)
 * renders as an embed; otherwise plain text.
 */
export interface SubmissionDoc {
  /** Submission title (optional, may be empty string). */
  title: string;
  /** Body text, or a bare media/social URL rendered as an embed by the reader. */
  text: string;
  /** Firebase Auth UID of the submitter. */
  authorUid: string;
  /** Denormalized display name at submit time (user docs aren't public). */
  authorName: string;
  /** NFL season year this submission targets (matches the issue's season). */
  season: number;
  /** Week number this submission targets (matches the issue's week). */
  week: number;
  /** League doc ID the submission is for. */
  leagueId: string;
  /** Timestamp when the submission was created. */
  createdAt: Timestamp;
}

/**
 * /newsletters/{newsletterId}/issues/{issueId}/reactions/{sectionId}_{uid}
 *
 * Per-user emoji reactions on an issue section or reader submission.
 * One document per (sectionId, uid) keeps reads single-query and avoids
 * write contention between readers.
 */
export interface ReactionDoc {
  /** Target section ID within the issue, or "sub:{submissionId}" for reader submissions. */
  sectionId: string;
  /** Firebase Auth UID of the reactor. */
  uid: string;
  /** Denormalized display name at reaction time (user docs aren't publicly readable). */
  userName: string;
  /**
   * Non-empty list of emoji keys this user reacted with on this section.
   * Stored as open strings (currently Unicode emojis) so custom emoji keys
   * can be added later without schema or rules changes.
   */
  emojis: string[];
  /** Timestamp of the user's last reaction change on this section. */
  updatedAt: Timestamp;
}
