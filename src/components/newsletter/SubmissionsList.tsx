/*
 * SubmissionsList (#submit) — renders user-submitted blurbs at the bottom of
 * an issue in the reader. Delegates block parsing and media rendering to
 * SubmissionContent so reader, preview, and edit views stay identical.
 */
import React from "react";
import { useQuery } from "@tanstack/react-query";
import styled from "styled-components";
import { getSubmissions } from "../../services/firestoreCrud";
import { SubmissionContent } from "./SubmissionContent";
import { ArticleSubheader } from "../newsletters/newsStyles";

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

interface SubmissionsListProps {
  newsletterId: string;
  issueId: string;
}

export function SubmissionsList({
  newsletterId,
  issueId,
}: SubmissionsListProps): React.ReactElement | null {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["submissions", newsletterId, issueId],
    queryFn: () => getSubmissions(newsletterId, issueId),
  });

  if (isLoading || isError || !data || data.length === 0) return null;

  return (
    <Wrapper>
      <ArticleSubheader>Reader Submissions</ArticleSubheader>
      {data.map((s) => (
        <SubmissionCard key={s.id}>
          {s.title && <SubmissionTitle>{s.title}</SubmissionTitle>}
          <SubmissionContent text={s.text} title={s.title} />
          <SubmissionAuthor>— {s.authorName}</SubmissionAuthor>
        </SubmissionCard>
      ))}
    </Wrapper>
  );
}
