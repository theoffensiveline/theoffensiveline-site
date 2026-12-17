/**
 * IssueReader (#84) — public render of a published issue at
 * /n/:newsletterId/issue/:issueId. Computed sections render live via the
 * section registry; authored sections render their stored content.
 *
 * Drafts are hidden from non-editors client-side ("not published yet") —
 * true read-gating arrives with #103 sub-issue D. Scheduled issues (#schedule)
 * show a "publishes at X" placeholder until their time arrives, then reveal
 * on their own — the doc keeps status "draft" and lazily reads as live.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import { ArrowLeft, ArrowRight, Pencil } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import { useNewsletterDoc } from "../hooks/useNewsletterDoc";
import { useNewsletterData } from "../hooks/useNewsletterData";
import { useIssueReactions } from "../hooks/useIssueReactions";
import { useShareUrl } from "../hooks/useShareUrl";
import { getAllIssues, getIssue } from "../services/firestoreCrud";
import { isIssueLive, isIssueScheduled, formatScheduleTime } from "../utils/issueSchedule";
import { setSelectedNewsletter } from "../utils/selectedNewsletter";
import { markItemRead } from "../utils/readIssues";
import { IssueSectionView } from "../components/newsletter/IssueSectionView";
import { SECTION_REGISTRY } from "../components/newsletter/sectionRegistry";
import { SubmissionsList } from "../components/newsletter/SubmissionsList";
import { ShareButton } from "../components/newsletter/ShareButton";
import { IssuePage, Centered } from "../components/newsletter/pageStyles";
import {
  ArticleSubheader,
  NewsletterContainer,
  NewsletterTitle,
} from "../components/newsletters/newsStyles";
import type { IssueDoc } from "../types/firestore";
import type { AggregatedReaction } from "../utils/reactionUtils";

const EMPTY_REACTIONS: AggregatedReaction[] = [];

const TopBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 6px;
  margin-bottom: 6px;
  border-bottom: 1px solid ${({ theme }: any) => theme.neutral3}33;
`;

const TopBarActions = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const QuietAction = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: none;
  border: none;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.65;
  font-size: 13px;
  font-weight: 500;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    color 0.15s ease;

  &:hover {
    opacity: 1;
    color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const ClickableMasthead = styled(NewsletterTitle)`
  margin: 6px 0 4px;
  cursor: pointer;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 0.8;
  }
`;

const IssueSubheader = styled(ArticleSubheader)`
  padding: 6px 0 4px;
`;

const SectionsWrap = styled.div`
  & > section:first-child {
    margin-top: 4px;
    padding-top: 4px;
  }
`;

const JumpBar = styled.nav`
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding: 6px 0 4px;
  margin-bottom: 4px;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
`;

const JumpPill = styled.button`
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.neutral3}33;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.78;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-family: inherit;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    opacity: 1;
    border-color: ${({ theme }: any) => theme.newsBlue};
    color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const IssueFooter = styled.footer`
  margin-top: 32px;
  padding-top: 16px;
  border-top: 1px solid ${({ theme }: any) => theme.neutral3}33;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
`;

const FooterNavBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  color: ${({ theme }: any) => theme.text};
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  max-width: 45%;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
    color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const FooterLabel = styled.span`
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

function issueChronoKey(i: IssueDoc): number {
  return i.week != null ? i.week : (i.sortWeek ?? 998) + 0.5;
}

function formatIssueShortLabel(i: IssueDoc): string {
  return i.title || (i.week !== null ? `Week ${i.week}` : "Special issue");
}

/** Both client ID forms: weekly "2025_w03" and ad-hoc "2025_x{millis}". */
function isValidIssueId(issueId: string): boolean {
  return /^\d{4}_(w\d{2}|x\d+)$/.test(issueId);
}

function IssueReader(): React.ReactElement {
  const { newsletterId, issueId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useAuth();
  const fromFeed = (location.state as { fromFeed?: string } | null)?.fromFeed;

  const validId = !!issueId && isValidIssueId(issueId);

  const { data: newsletter, isLoading: newsletterLoading } = useNewsletterDoc(newsletterId);

  const { data: issue, isFetched } = useQuery({
    queryKey: ["issue", newsletterId, issueId],
    queryFn: () => getIssue(newsletterId!, issueId!),
    enabled: !!newsletterId && validId,
  });

  const { data: allIssues } = useQuery({
    queryKey: ["allIssues", newsletterId],
    queryFn: () => getAllIssues(newsletterId!),
    enabled: !!newsletterId,
    staleTime: 2 * 60 * 1000,
  });

  // Reading an issue selects its newsletter (same as visiting the newsletter
  // home) — otherwise a shared issue link leaves the NavBar pointed at
  // whatever was selected before, a dead end for first-time visitors (#108).
  useEffect(() => {
    if (newsletterId && newsletter) {
      setSelectedNewsletter(newsletterId, newsletter.activeLeagueId);
    }
    if (newsletterId && issueId) {
      markItemRead(`issue:${newsletterId}:${issueId}`);
    }
  }, [newsletterId, newsletter, issueId]);

  const isEditor =
    !!currentUser &&
    !!newsletter &&
    (newsletter.editorUid === currentUser.uid || newsletter.coEditorUids.includes(currentUser.uid));

  // Hooks must run unconditionally; week NaN disables the queries
  const motwSeed = newsletter?.seasons.find((s) => s.leagueId === issue?.leagueId)?.motwSeed;
  const newsletterData = useNewsletterData(issue?.leagueId, issue?.week ?? NaN, motwSeed);

  const live = issue ? isIssueLive(issue) : false;
  const scheduled = issue ? isIssueScheduled(issue) : false;
  const issueReactions = useIssueReactions(newsletterId, issueId, live);
  const shareUrl = useShareUrl(newsletterId, issueId);

  useEffect(() => {
    if (!newsletter || !issue || (!live && !isEditor)) return;
    const label = issue.title || (issue.week !== null ? `Week ${issue.week}` : "Special issue");
    document.title = `${label} · ${newsletter.name} — The Offensive Line`;
    return () => {
      document.title = "The Offensive Line";
    };
  }, [newsletter, issue, live, isEditor]);

  const submissionsReactions = useMemo(
    () =>
      live
        ? {
            bySection: issueReactions.reactionsBySection,
            currentUid: issueReactions.currentUid,
            isSignedIn: issueReactions.isSignedIn,
            onToggle: issueReactions.toggleReaction,
            onSignIn: issueReactions.signIn,
          }
        : undefined,
    [
      live,
      issueReactions.reactionsBySection,
      issueReactions.currentUid,
      issueReactions.isSignedIn,
      issueReactions.toggleReaction,
      issueReactions.signIn,
    ]
  );

  const { prevIssue, nextIssue } = useMemo(() => {
    if (!allIssues || !issueId) return { prevIssue: null, nextIssue: null };
    const visible = allIssues
      .filter((i) => isIssueLive(i) || isEditor)
      .sort(
        (a, b) =>
          a.season - b.season ||
          issueChronoKey(a) - issueChronoKey(b) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      );
    const idx = visible.findIndex((i) => i.id === issueId);
    if (idx === -1) return { prevIssue: null, nextIssue: null };
    return {
      prevIssue: idx > 0 ? visible[idx - 1] : null,
      nextIssue: idx < visible.length - 1 ? visible[idx + 1] : null,
    };
  }, [allIssues, issueId, isEditor]);

  const jumpTargets = useMemo(() => {
    if (!issue) return [];
    const list: { id: string; label: string }[] = [];
    for (const sec of issue.sections) {
      if (sec.type === "editor-text") {
        list.push({ id: sec.id, label: sec.title?.trim() || "Commentary" });
      } else {
        const entry = SECTION_REGISTRY[sec.type];
        if (!entry || issue.week === null) continue;
        if (entry.shouldRender && !entry.shouldRender(newsletterData, sec)) continue;
        const label =
          sec.type === "matchup"
            ? sec.title?.trim() || `Matchup ${sec.matchupId ?? ""}`.trim()
            : entry.label;
        list.push({ id: sec.id, label });
      }
    }
    return list;
  }, [issue, newsletterData]);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openSiblingIssue = (targetId: string) => {
    navigate(`/n/${newsletterId}/issue/${targetId}`, { state: location.state });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Re-render once when a scheduled publish fires so the "publishes at X"
  // placeholder reveals the issue without a manual refresh.
  const [, forceTick] = useState(0);
  useEffect(() => {
    const ms = issue?.scheduledPublishAt ? issue.scheduledPublishAt.toMillis() - Date.now() : null;
    if (ms === null || ms <= 0) return;
    const t = setTimeout(() => forceTick((n) => n + 1), Math.min(ms + 250, 2_000_000_000));
    return () => clearTimeout(t);
  }, [issue?.scheduledPublishAt]);

  if (!validId) return <Centered>Invalid issue ID.</Centered>;
  if (newsletterLoading || !isFetched) return <Centered>Loading…</Centered>;
  if (!newsletter) return <Centered>Newsletter not found.</Centered>;
  if (!issue) return <Centered>This issue doesn't exist yet.</Centered>;
  if (!live && !isEditor) {
    return (
      <Centered>
        {scheduled && issue.scheduledPublishAt
          ? `This issue publishes ${formatScheduleTime(issue.scheduledPublishAt)} — check back then.`
          : "This issue hasn't been published yet — check back soon."}
      </Centered>
    );
  }

  // The builder edits only the active season, so older seasons' issues
  // can't offer an editor-mode hand-off.
  const activeSeason = newsletter.seasons.find(
    (s) => s.leagueId === newsletter.activeLeagueId
  )?.season;
  const canOpenInBuilder = isEditor && issue.season === activeSeason;

  return (
    <IssuePage>
      <NewsletterContainer>
        <TopBar>
          <QuietAction type="button" onClick={() => navigate(fromFeed || "/")}>
            <ArrowLeft size={14} />
            Feed
          </QuietAction>
          <TopBarActions>
            {canOpenInBuilder && (
              <QuietAction
                type="button"
                onClick={() =>
                  navigate(
                    issue.week !== null
                      ? `/n/${newsletterId}/builder?week=${issue.week}`
                      : `/n/${newsletterId}/builder?issue=${issueId}`
                  )
                }
              >
                <Pencil size={14} />
                Edit
              </QuietAction>
            )}
            <ShareButton
              minimal
              url={shareUrl}
              title={`${newsletter.name} – ${issue.title || (issue.week !== null ? `Week ${issue.week}` : "Special issue")}`}
            />
          </TopBarActions>
        </TopBar>

        <ClickableMasthead
          onClick={() => navigate(currentUser ? `/?source=${newsletterId}` : `/n/${newsletterId}`)}
          title="View all issues"
        >
          {newsletter.name}
        </ClickableMasthead>
        <IssueSubheader>
          {issue.title || (issue.week !== null ? `Week ${issue.week}` : "Special issue")}
          {" · "}
          {issue.season}
          {issue.title && issue.week !== null ? ` · Week ${issue.week}` : ""}
          {!live
            ? scheduled && issue.scheduledPublishAt
              ? ` · publishes ${formatScheduleTime(issue.scheduledPublishAt)}`
              : " · DRAFT"
            : ""}
        </IssueSubheader>

        {jumpTargets.length >= 2 && (
          <JumpBar aria-label="Jump to section">
            {jumpTargets.map((t) => (
              <JumpPill key={t.id} type="button" onClick={() => scrollToSection(t.id)}>
                {t.label}
              </JumpPill>
            ))}
          </JumpBar>
        )}

        <SectionsWrap>
          {issue.sections.map((section) => (
            <IssueSectionView
              key={section.id}
              section={section}
              data={newsletterData}
              leagueId={issue.leagueId}
              week={issue.week}
              reactions={
                live
                  ? {
                      items: issueReactions.reactionsBySection.get(section.id) ?? EMPTY_REACTIONS,
                      currentUid: issueReactions.currentUid,
                      isSignedIn: issueReactions.isSignedIn,
                      onToggle: issueReactions.toggleReaction,
                      onSignIn: issueReactions.signIn,
                    }
                  : undefined
              }
            />
          ))}
        </SectionsWrap>

        {issue.week !== null && (
          <SubmissionsList
            newsletterId={newsletterId!}
            issueId={issueId!}
            reactions={submissionsReactions}
          />
        )}

        <IssueFooter>
          {prevIssue ? (
            <FooterNavBtn type="button" onClick={() => openSiblingIssue(prevIssue.id)}>
              <ArrowLeft size={14} style={{ flexShrink: 0 }} />
              <FooterLabel>{formatIssueShortLabel(prevIssue)}</FooterLabel>
            </FooterNavBtn>
          ) : (
            <span />
          )}

          <ShareButton
            minimal
            url={shareUrl}
            title={`${newsletter.name} – ${issue.title || (issue.week !== null ? `Week ${issue.week}` : "Special issue")}`}
          />

          {nextIssue ? (
            <FooterNavBtn type="button" onClick={() => openSiblingIssue(nextIssue.id)}>
              <FooterLabel>{formatIssueShortLabel(nextIssue)}</FooterLabel>
              <ArrowRight size={14} style={{ flexShrink: 0 }} />
            </FooterNavBtn>
          ) : (
            <span />
          )}
        </IssueFooter>
      </NewsletterContainer>
    </IssuePage>
  );
}

export default IssueReader;
