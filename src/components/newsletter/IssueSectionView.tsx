/**
 * Renders one issue section (#84) — shared by the builder preview and the
 * published reader. Computed sections go through SectionShell with live
 * data; authored sections render their stored Tiptap JSON. Unknown types
 * render nothing (append-only registry contract).
 */
import React from "react";
import styled from "styled-components";
import { SectionShell } from "./SectionShell";
import { SECTION_REGISTRY } from "./sectionRegistry";
import { RichTextView } from "./RichText";
import { ArticleSubheader } from "../newsletters/newsStyles";
import type { NewsletterData } from "../../hooks/useNewsletterData";
import type { IssueSection } from "../../types/firestore";

const AuthoredBlock = styled.div`
  margin: 24px 0;
  padding: 0 8px;
  scroll-margin-top: 80px;
`;

interface IssueSectionViewProps {
  section: IssueSection;
  data: NewsletterData;
  leagueId: string;
  /** Null for ad-hoc issues — computed sections degrade to nothing. */
  week: number | null;
  /** Builder-only: enables inline editing affordances (e.g. WP odds inputs). */
  onPatchSection?: (patch: Partial<IssueSection>) => void;
}

export function IssueSectionView({
  section,
  data,
  leagueId,
  week,
  onPatchSection,
}: IssueSectionViewProps): React.ReactElement | null {
  if (section.type === "editor-text") {
    return (
      <AuthoredBlock id={section.id}>
        {section.title && <ArticleSubheader>{section.title}</ArticleSubheader>}
        <RichTextView content={section.body} />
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
    >
      {entry.render(data, section, onPatchSection)}
    </SectionShell>
  );
}
