/*
 * SubmissionsList (#submit) — renders user-submitted blurbs at the bottom of
 * an issue in the reader. Delegates block parsing and media rendering to
 * SubmissionContent so reader, preview, and edit views stay identical.
 */
import React from "react";
import { useQuery } from "@tanstack/react-query";
import styled from "styled-components";
import { getSubmissions, sortSubmissions } from "../../services/firestoreCrud";
import { SubmissionContent } from "./SubmissionContent";
import { ReactionBar } from "./ReactionBar";
import { ArticleSubheader } from "../newsletters/newsStyles";
import { submissionReactionTargetId, type AggregatedReaction } from "../../utils/reactionUtils";

const Wrapper = styled.div`
  margin-top: 32px;
`;

const SubmissionCard = styled.div`
  margin: 16px 0;
  padding: 12px 8px;
  border-top: 1px solid ${({ theme }) => theme.text}33;
`;

const SubmissionTitle = styled.div`
  font-weight: 600;
  font-size: 15px;
  color: ${({ theme }) => theme.text};
  margin-bottom: 4px;
`;

const SubmissionAuthor = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.text}99;
  margin-top: 8px;
`;

const EMPTY_REACTIONS: AggregatedReaction[] = [];

export interface SubmissionsReactionContext {
  bySection: Map<string, AggregatedReaction[]>;
  currentUid: string | null;
  isSignedIn: boolean;
  onToggle: (sectionId: string, emoji: string) => void;
  onSignIn: () => Promise<void>;
}

interface SubmissionsListProps {
  newsletterId: string;
  issueId: string;
  reactions?: SubmissionsReactionContext;
}

export function SubmissionsList({
  newsletterId,
  issueId,
  reactions,
}: SubmissionsListProps): React.ReactElement | null {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["submissions", newsletterId, issueId],
    queryFn: () => getSubmissions(newsletterId, issueId),
  });

  if (isLoading || isError || !data) return null;

  const visible = sortSubmissions(data.filter((s) => !s.hidden));
  if (visible.length === 0) return null;

  return (
    <Wrapper>
      <ArticleSubheader>Reader Submissions</ArticleSubheader>
      {visible.map((s) => {
        const targetId = submissionReactionTargetId(s.id);
        return (
          <SubmissionCard key={s.id}>
            {s.title && <SubmissionTitle>{s.title}</SubmissionTitle>}
            <SubmissionContent text={s.text} title={s.title} />
            <SubmissionAuthor>— {s.authorName}</SubmissionAuthor>
            {reactions && (
              <ReactionBar
                compact
                sectionId={targetId}
                reactions={reactions.bySection.get(targetId) ?? EMPTY_REACTIONS}
                currentUid={reactions.currentUid}
                isSignedIn={reactions.isSignedIn}
                onToggle={reactions.onToggle}
                onSignIn={reactions.onSignIn}
              />
            )}
          </SubmissionCard>
        );
      })}
    </Wrapper>
  );
}
