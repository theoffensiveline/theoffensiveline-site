/**
 * useIssueReactions — fetches all emoji reactions for a published dynamic
 * newsletter issue in one Firestore query and exposes optimistic Discord-style
 * toggling per section or reader submission.
 */
import { useCallback, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Timestamp } from "firebase/firestore";
import { useAuth } from "../contexts/AuthContext";
import {
  deleteSectionReaction,
  getIssueReactions,
  setSectionReaction,
} from "../services/firestoreCrud";
import {
  aggregateIssueReactions,
  computeNextUserEmojis,
  type AggregatedReaction,
} from "../utils/reactionUtils";
import type { ReactionDoc } from "../types/firestore";

export interface IssueReactionsState {
  reactionsBySection: Map<string, AggregatedReaction[]>;
  isLoading: boolean;
  toggleReaction: (sectionId: string, emoji: string) => void;
  isSignedIn: boolean;
  signIn: () => Promise<void>;
  currentUid: string | null;
}

export function useIssueReactions(
  newsletterId: string | undefined,
  issueId: string | undefined,
  enabled = true
): IssueReactionsState {
  const { currentUser, profile, signIn } = useAuth();
  const queryClient = useQueryClient();

  /* Keep a ref to signIn so downstream memoized children don't re-render when AuthContext updates. */
  const signInRef = useRef(signIn);
  signInRef.current = signIn;
  const stableSignIn = useCallback(() => signInRef.current(), []);

  /* Serialize Firestore writes per sectionId so rapid clicks land in order. */
  const pendingBySectionRef = useRef<Map<string, Promise<void>>>(new Map());

  const queryKey = useMemo(
    () => ["issueReactions", newsletterId, issueId] as const,
    [newsletterId, issueId]
  );

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => getIssueReactions(newsletterId!, issueId!),
    enabled: enabled && !!newsletterId && !!issueId,
    staleTime: 60 * 1000,
  });

  const currentUid = currentUser?.uid ?? null;
  const userName =
    profile?.customDisplayName?.trim() || currentUser?.displayName?.trim() || "Anonymous";

  const reactionsBySection = useMemo(
    () => aggregateIssueReactions(data ?? [], currentUid),
    [data, currentUid]
  );

  const toggleReaction = useCallback(
    (sectionId: string, emoji: string) => {
      if (!newsletterId || !issueId || !currentUid) return;

      const currentDocs = queryClient.getQueryData<ReactionDoc[]>(queryKey) ?? [];
      const existing = currentDocs.find((d) => d.sectionId === sectionId && d.uid === currentUid);
      const currentEmojis = existing?.emojis ?? [];
      const nextEmojis = computeNextUserEmojis(currentEmojis, emoji);

      if (nextEmojis === currentEmojis) return;

      queryClient.setQueryData<ReactionDoc[]>(queryKey, (prev = []) => {
        const withoutMine = prev.filter(
          (d) => !(d.sectionId === sectionId && d.uid === currentUid)
        );
        if (nextEmojis.length === 0) {
          return withoutMine;
        }
        return [
          ...withoutMine,
          {
            sectionId,
            uid: currentUid,
            userName,
            emojis: nextEmojis,
            updatedAt: Timestamp.now(),
          },
        ];
      });

      const prevChain = pendingBySectionRef.current.get(sectionId) ?? Promise.resolve();
      const writePromise = prevChain
        .catch(() => {
          /* Prior failure was already handled; proceed with latest state. */
        })
        .then(async () => {
          if (nextEmojis.length > 0) {
            await setSectionReaction(
              newsletterId,
              issueId,
              sectionId,
              currentUid,
              userName,
              nextEmojis
            );
          } else {
            await deleteSectionReaction(newsletterId, issueId, sectionId, currentUid);
          }
        })
        .catch((err) => {
          console.error("Failed to update reaction:", err);
          queryClient.invalidateQueries({ queryKey });
        });

      pendingBySectionRef.current.set(sectionId, writePromise);
    },
    [newsletterId, issueId, currentUid, userName, queryClient, queryKey]
  );

  return {
    reactionsBySection,
    isLoading,
    toggleReaction,
    isSignedIn: !!currentUser,
    signIn: stableSignIn,
    currentUid,
  };
}
