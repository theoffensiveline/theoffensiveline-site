/**
 * Renders one issue section (#84) — shared by the builder preview and the
 * published reader. Computed sections go through SectionShell with live
 * data; authored sections render their stored Tiptap JSON. Unknown types
 * render nothing (append-only registry contract).
 */
import React, { useMemo } from "react";
import styled from "styled-components";
import { SectionShell } from "./SectionShell";
import { SECTION_REGISTRY } from "./sectionRegistry";
import { RichTextView } from "./RichText";
import { ReactionBar } from "./ReactionBar";
import { ArticleSubheader } from "../newsletters/newsStyles";
import type { NewsletterData } from "../../hooks/useNewsletterData";
import type { IssueSection } from "../../types/firestore";
import type { AggregatedReaction } from "../../utils/reactionUtils";

const AuthoredBlock = styled.div`
  margin: 24px 0;
  padding: 0 8px;
  scroll-margin-top: 80px;
`;

export interface SectionReactionContext {
  items: AggregatedReaction[];
  currentUid: string | null;
  isSignedIn: boolean;
  onToggle: (sectionId: string, emoji: string) => void;
  onSignIn: () => Promise<void>;
}

interface IssueSectionViewProps {
  section: IssueSection;
  data: NewsletterData;
  leagueId: string;
  /** Null for ad-hoc issues — computed sections degrade to nothing. */
  week: number | null;
  /** Builder-only: enables inline editing affordances (e.g. WP odds inputs). */
  onPatchSection?: (patch: Partial<IssueSection>) => void;
  /** Reader-only: when provided, renders emoji reactions below the section. */
  reactions?: SectionReactionContext;
}

export function IssueSectionView({
  section,
  data,
  leagueId,
  week,
  onPatchSection,
  reactions,
}: IssueSectionViewProps): React.ReactElement | null {
  const reactionItems = reactions?.items;
  const reactionUid = reactions?.currentUid ?? null;
  const reactionSignedIn = reactions?.isSignedIn ?? false;
  const onToggleReaction = reactions?.onToggle;
  const onSignIn = reactions?.onSignIn;

  const reactionFooter = useMemo(
    () =>
      reactionItems && onToggleReaction && onSignIn ? (
        <ReactionBar
          sectionId={section.id}
          reactions={reactionItems}
          currentUid={reactionUid}
          isSignedIn={reactionSignedIn}
          onToggle={onToggleReaction}
          onSignIn={onSignIn}
        />
      ) : null,
    [reactionItems, reactionUid, reactionSignedIn, onToggleReaction, onSignIn, section.id]
  );

  if (section.type === "editor-text") {
    return (
      <AuthoredBlock id={section.id}>
        {section.title && <ArticleSubheader>{section.title}</ArticleSubheader>}
        <RichTextView content={section.body} />
        {reactionFooter}
      </AuthoredBlock>
    );
  }

  const entry = SECTION_REGISTRY[section.type];
  if (!entry) return null; // unknown type — degrade silently
  if (week === null) return null; // computed section in a week-less issue
  if (entry.shouldRender && !entry.shouldRender(data, section)) return null;

  const result = entry.result(data);
  return (
    <SectionShell
      id={section.id}
      sectionKey={section.type}
      leagueId={leagueId}
      week={week}
      title={entry.title(data, section)}
      subtitle={entry.subtitle?.(data, section)}
      status={result.status}
      error={result.error}
      onRetry={() => result.refetch()}
      skeleton={entry.skeleton}
      footer={reactionFooter}
    >
      {entry.render(data, section, onPatchSection)}
    </SectionShell>
  );
}
