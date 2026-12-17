import React, { useState } from "react";
import styled from "styled-components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2 } from "lucide-react";
import {
  deleteSubmission,
  getSubmissions,
  moderateSubmission,
  reorderSubmissions,
  sortSubmissions,
} from "../../services/firestoreCrud";
import { SubmissionContent } from "./SubmissionContent";
import type { SubmissionDoc } from "../../types/firestore";

const Panel = styled.section`
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid ${({ theme }: any) => theme.neutral3}44;
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-wrap: wrap;
`;

const Heading = styled.h2`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: ${({ theme }: any) => theme.text};
`;

const SubMeta = styled.span`
  font-size: 12px;
  color: ${({ theme }: any) => theme.neutral2};
`;

const EmptyNote = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }: any) => theme.neutral2};
`;

const ErrorBanner = styled.p`
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  color: ${({ theme }: any) => theme.text};
  background-color: #d9302522;
  border: 1px solid #d9302566;
`;

const List = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const Card = styled.div<{ $hidden?: boolean }>`
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  background-color: ${({ theme }: any) => theme.componentBackground};
  opacity: ${({ $hidden }) => ($hidden ? 0.6 : 1)};
`;

const CardHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 6px;
`;

const AuthorMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }: any) => theme.text};
`;

const HiddenBadge = styled.span`
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 999px;
  background-color: ${({ theme }: any) => theme.neutral3}33;
  color: ${({ theme }: any) => theme.neutral1};
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
`;

const ActionButton = styled.button<{ $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }: any) => theme.neutral3}55;
  background: transparent;
  color: ${({ theme, $danger }: any) => ($danger ? "#d93025" : theme.neutral1)};
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;

  &:hover:not(:disabled) {
    background-color: ${({ theme }: any) => theme.neutral3}22;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

const SubmissionTitle = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: ${({ theme }: any) => theme.text};
  margin-bottom: 4px;
`;

type SubmissionWithId = SubmissionDoc & { id: string };

interface BuilderSubmissionsPanelProps {
  newsletterId: string;
  issueId: string;
  week: number;
  disabled?: boolean;
}

/**
 * Editor moderation panel shown at the bottom of IssueBuilder for weekly
 * issues. Lets editors reorder, hide/show, or permanently delete reader
 * submissions across both draft and published issues.
 */
export function BuilderSubmissionsPanel({
  newsletterId,
  issueId,
  week,
  disabled = false,
}: BuilderSubmissionsPanelProps): React.ReactElement | null {
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryKey = ["submissions", newsletterId, issueId] as const;

  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => getSubmissions(newsletterId, issueId),
  });

  if (isLoading) return null;

  if (isError) {
    return (
      <Panel aria-label="Reader submissions curation">
        <HeaderRow>
          <Heading>Reader submissions · Week {week}</Heading>
        </HeaderRow>
        <ErrorBanner role="alert">Couldn't load reader submissions.</ErrorBanner>
      </Panel>
    );
  }

  const submissions = sortSubmissions(data ?? []);
  const hiddenCount = submissions.filter((s) => s.hidden).length;

  async function handleMove(index: number, delta: -1 | 1): Promise<void> {
    const target = index + delta;
    if (target < 0 || target >= submissions.length) return;
    const moving = submissions[index];
    const reordered = [...submissions];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    setBusyId(moving.id);
    setConfirmDeleteId(null);
    setActionError(null);
    try {
      await reorderSubmissions(
        newsletterId,
        issueId,
        reordered.map((s) => s.id)
      );
      const updated: SubmissionWithId[] = reordered.map((s, i) => ({ ...s, sortOrder: i }));
      queryClient.setQueryData(queryKey, updated);
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setActionError("Couldn't save submission order — try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleHidden(submission: SubmissionWithId): Promise<void> {
    const nextHidden = !submission.hidden;
    setBusyId(submission.id);
    setConfirmDeleteId(null);
    setActionError(null);
    try {
      await moderateSubmission(newsletterId, issueId, submission.id, { hidden: nextHidden });
      queryClient.setQueryData<SubmissionWithId[]>(queryKey, (prev) =>
        (prev ?? submissions).map((s) =>
          s.id === submission.id ? { ...s, hidden: nextHidden } : s
        )
      );
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setActionError("Couldn't update submission visibility — try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(submissionId: string): Promise<void> {
    setBusyId(submissionId);
    setConfirmDeleteId(null);
    setActionError(null);
    try {
      await deleteSubmission(newsletterId, issueId, submissionId);
      queryClient.setQueryData<SubmissionWithId[]>(queryKey, (prev) =>
        (prev ?? submissions).filter((s) => s.id !== submissionId)
      );
      await queryClient.invalidateQueries({ queryKey });
    } catch {
      setActionError("Couldn't delete submission — try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel aria-label="Reader submissions curation">
      <HeaderRow>
        <Heading>
          Reader submissions · Week {week} ({submissions.length})
        </Heading>
        <SubMeta>
          {hiddenCount > 0
            ? `${submissions.length - hiddenCount} visible · ${hiddenCount} hidden`
            : "Appended at the end of the published issue"}
        </SubMeta>
      </HeaderRow>

      {actionError && <ErrorBanner role="alert">{actionError}</ErrorBanner>}

      {submissions.length === 0 ? (
        <EmptyNote>No reader submissions for this week yet.</EmptyNote>
      ) : (
        <List>
          {submissions.map((s, idx) => {
            const isBusy = busyId !== null;
            const isConfirming = confirmDeleteId === s.id;
            return (
              <Card key={s.id} $hidden={!!s.hidden}>
                <CardHeader>
                  <AuthorMeta>
                    <span>— {s.authorName}</span>
                    {s.hidden && <HiddenBadge>Hidden</HiddenBadge>}
                  </AuthorMeta>
                  {!disabled && (
                    <Actions>
                      <ActionButton
                        type="button"
                        aria-label={`Move submission from ${s.authorName} up`}
                        disabled={idx === 0 || isBusy}
                        onClick={() => handleMove(idx, -1)}
                        title="Move up"
                      >
                        <ArrowUp size={13} />
                      </ActionButton>
                      <ActionButton
                        type="button"
                        aria-label={`Move submission from ${s.authorName} down`}
                        disabled={idx === submissions.length - 1 || isBusy}
                        onClick={() => handleMove(idx, 1)}
                        title="Move down"
                      >
                        <ArrowDown size={13} />
                      </ActionButton>
                      <ActionButton
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleHidden(s)}
                      >
                        {s.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
                        {s.hidden ? "Show" : "Hide"}
                      </ActionButton>
                      {isConfirming ? (
                        <ActionButton
                          type="button"
                          $danger
                          disabled={isBusy}
                          onClick={() => handleDelete(s.id)}
                        >
                          <Trash2 size={13} />
                          Confirm delete
                        </ActionButton>
                      ) : (
                        <ActionButton
                          type="button"
                          $danger
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(s.id)}
                        >
                          <Trash2 size={13} />
                          Delete
                        </ActionButton>
                      )}
                    </Actions>
                  )}
                </CardHeader>
                {s.title && <SubmissionTitle>{s.title}</SubmissionTitle>}
                <SubmissionContent text={s.text} title={s.title} />
              </Card>
            );
          })}
        </List>
      )}
    </Panel>
  );
}
