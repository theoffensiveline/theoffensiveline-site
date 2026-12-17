import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import styled from "styled-components";
import { useAuth } from "../contexts/AuthContext";
import { useFeedItems, useFeedSources, type FeedItem, type FeedSource } from "../hooks/useFeedData";
import { useNewsletterDoc } from "../hooks/useNewsletterDoc";
import { useSurvivorNudges } from "../hooks/useSurvivorNudges";
import { useShareUrl } from "../hooks/useShareUrl";
import { getPlatform } from "../utils/api/platform";
import { getSeedFeatures } from "../components/constants/LeagueConstants";
import { getEspnCredentials } from "../utils/espnCredentials";
import { getReadItemKeys, markItemRead, markItemsRead } from "../utils/readIssues";
import { setSelectedLeague, setSelectedNewsletter } from "../utils/selectedNewsletter";
import { getFeedSubmitAction } from "../utils/newsletterSubmitHelpers";
import AddNewsletterModal from "../components/feed/AddNewsletterModal";
import LeagueAvatar from "../components/shared/LeagueAvatar";
import ShareButton from "../components/newsletter/ShareButton";
import type { LeagueFeature } from "../types/firestore";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const PAGE_SIZE = 20;

const FEATURE_LINKS: {
  feature: LeagueFeature;
  label: string;
  path: (leagueId: string) => string;
}[] = [
  { feature: "survivor", label: "Survivor", path: (id) => `/survivorHome/${id}` },
  { feature: "submit", label: "Submit", path: (id) => `/newsletter-submit/${id}` },
  { feature: "bylaws", label: "Bylaws", path: (id) => `/bylaws/${id}` },
  { feature: "leaderboards", label: "Leaderboards", path: (id) => `/leaderboards/${id}` },
  { feature: "hotdogs", label: "Hot Dogs", path: (id) => `/league/${id}/hot-dogs` },
];

function formatRelativeDate(ms: number | null): string | null {
  if (!ms) return null;
  const diffMs = Date.now() - ms;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/* ------------------------------------------------------------------ */
/*  Styled Components                                                  */
/* ------------------------------------------------------------------ */

const Page = styled.div`
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 16px 64px;
  text-align: left;
`;

const WelcomeContainer = styled.div`
  max-width: 680px;
  margin: 0 auto;
  padding: 48px 20px 64px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
`;

const WelcomeTitle = styled.h1`
  font-size: 32px;
  margin: 0 0 10px;
  color: ${({ theme }: any) => theme.text};
`;

const WelcomeSubtitle = styled.p`
  font-size: 16px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.72;
  max-width: 480px;
  line-height: 1.5;
  margin: 0 0 24px;
`;

const GoogleSignInBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: ${({ theme }: any) => theme.newsBlue};
  color: #ffffff;
  border: none;
  border-radius: 999px;
  padding: 12px 28px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  margin-bottom: 28px;
  transition: opacity 0.15s ease;

  &:hover {
    opacity: 0.92;
  }
`;

const DividerLabel = styled.div`
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.5;
  margin: 8px 0 16px;
`;

const PlatformGrid = styled.div`
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: center;
`;

const PlatformCard = styled.button`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  border-radius: 12px;
  padding: 18px 24px;
  cursor: pointer;
  width: 175px;
  transition: all 0.15s ease;

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
    transform: translateY(-2px);
  }
`;

const ActionStrip = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 20px;
`;

const SurvivorBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.newsRed}88;
  border-left: 4px solid ${({ theme }: any) => theme.newsRed};
  flex-wrap: wrap;
`;

const DraftBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.newsBlue}55;
  flex-wrap: wrap;
`;

const BannerText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
`;

const BannerTitle = styled.span`
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }: any) => theme.text};
`;

const BannerSub = styled.span`
  font-size: 12px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.65;
`;

const BannerBtn = styled.button<{ $accent?: "red" | "blue" }>`
  background: ${({ theme, $accent }: any) => ($accent === "red" ? theme.newsRed : theme.newsBlue)};
  color: #ffffff;
  border: none;
  border-radius: 999px;
  padding: 7px 16px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    opacity: 0.9;
  }
`;

const FilterHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
`;

const PillScroll = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  flex: 1;
  padding-bottom: 2px;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
`;

const FilterPill = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid
    ${({ theme, $active }: any) => ($active ? theme.newsBlue : `${theme.neutral3}44`)};
  background: ${({ theme, $active }: any) =>
    $active ? theme.newsBlue : theme.componentBackground};
  color: ${({ theme, $active }: any) => ($active ? "#ffffff" : theme.text)};
  font-size: 13px;
  font-weight: ${({ $active }) => ($active ? 600 : 500)};
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.15s ease;

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const AddButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid ${({ theme }: any) => theme.newsBlue};
  background: ${({ theme }: any) => theme.newsBlue}18;
  color: ${({ theme }: any) => theme.newsBlue};
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;

  &:hover {
    background: ${({ theme }: any) => theme.newsBlue};
    color: #ffffff;
  }
`;

const LeagueUtilityBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  margin-bottom: 16px;
  border-radius: 10px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.neutral3}33;
`;

const UtilityLinks = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
`;

const UtilityChip = styled.button`
  background: none;
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  color: ${({ theme }: any) => theme.text};
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
    color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const SeasonSelect = styled.select`
  background: ${({ theme }: any) => theme.background};
  color: ${({ theme }: any) => theme.text};
  border: 1px solid ${({ theme }: any) => theme.neutral3}55;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 600;
`;

const HideButton = styled.button`
  background: none;
  border: none;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.55;
  font-size: 12px;
  cursor: pointer;
  padding: 4px 6px;

  &:hover {
    opacity: 1;
    text-decoration: underline;
  }
`;

const FeedMetaRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-bottom: 8px;
`;

const MarkReadBtn = styled.button`
  background: none;
  border: none;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.55;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  padding: 2px 4px;

  &:hover {
    opacity: 1;
    color: ${({ theme }: any) => theme.newsBlue};
  }
`;

const SeasonDivider = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 10px 0 4px;
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.8px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.5;

  &::before,
  &::after {
    content: "";
    flex: 1;
    height: 1px;
    background: ${({ theme }: any) => theme.neutral3}33;
  }
`;

const FeedList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const FeedCard = styled.article`
  position: relative;
  overflow: hidden;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1.5px solid ${({ theme }: any) => theme.text}28;
  border-radius: 12px;
  padding: 20px 18px 16px;
  box-shadow: 3px 3px 0 ${({ theme }: any) => theme.text}14;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.12s ease;

  &::before {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 4px;
    background: linear-gradient(
      90deg,
      ${({ theme }: any) => theme.newsRed} 0%,
      ${({ theme }: any) => theme.newsBlue} 100%
    );
  }

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
    box-shadow: 4px 4px 0 ${({ theme }: any) => theme.newsBlue}2e;
    transform: translateY(-2px);
  }
`;

const CardTopRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid ${({ theme }: any) => theme.text}1f;
  font-size: 12px;
  color: ${({ theme }: any) => theme.text};
`;

const UnreadDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ theme }: any) => theme.newsBlue};
  flex-shrink: 0;
`;

const SourceLabel = styled.span`
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.7px;
  text-transform: uppercase;
  opacity: 0.88;
`;

const MetaMuted = styled.span`
  opacity: 0.55;
`;

const Badge = styled.span<{ $variant?: "edition" | "muted" }>`
  margin-left: auto;
  font-size: 10.5px;
  padding: 2px 8px;
  border-radius: 6px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  ${({ theme, $variant }: any) =>
    $variant === "edition"
      ? `
    background: ${theme.newsRed};
    color: #ffffff;
    border: 1.5px solid ${theme.text}cc;
    box-shadow: 2px 2px 0 ${theme.text}55;
    font-weight: 800;
    transform: rotate(-1.5deg);
    opacity: 1;
  `
      : `
    border: 1px solid ${theme.neutral3}66;
    color: ${theme.text};
    font-weight: 600;
    opacity: 0.7;
  `}
`;

const CardTitle = styled.h3`
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 800;
  color: ${({ theme }: any) => theme.text};
  line-height: 1.25;
  letter-spacing: -0.2px;
`;

const CardSubtitle = styled.div`
  font-size: 13px;
  color: ${({ theme }: any) => theme.newsBlue};
  margin-bottom: 4px;
`;

const CardSnippet = styled.p`
  margin: 8px 0 0;
  padding-left: 11px;
  border-left: 3px solid transparent;
  border-image: linear-gradient(
      180deg,
      ${({ theme }: any) => theme.newsRed} 0%,
      ${({ theme }: any) => theme.newsBlue} 100%
    )
    1;
  font-size: 13.5px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.8;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;

const EmptyBox = styled.div`
  text-align: center;
  padding: 36px 20px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.neutral3}33;
  border-radius: 12px;
  color: ${({ theme }: any) => theme.text};
`;

const LoadMoreBtn = styled.button`
  display: block;
  margin: 20px auto 0;
  background: none;
  border: 1px solid ${({ theme }: any) => theme.newsBlue}88;
  color: ${({ theme }: any) => theme.newsBlue};
  border-radius: 999px;
  padding: 9px 22px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: ${({ theme }: any) => theme.newsBlue}15;
  }
`;

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#ffffff"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#ffffff"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      fill="#ffffff"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#ffffff"
    />
  </svg>
);

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

const SharedHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid ${({ theme }: any) => theme.neutral3}33;
`;

const SharedTitle = styled.h1`
  margin: 0;
  font-size: 24px;
  color: ${({ theme }: any) => theme.text};
`;

const SharedActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;

const NewsFeed: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { newsletterId: routeNewsletterId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentUser, profile, signIn, updateProfile } = useAuth();

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedSeasonLeagueId, setSelectedSeasonLeagueId] = useState<string | null>(null);
  const [readKeys, setReadKeys] = useState<Set<string>>(() => getReadItemKeys());
  const [subscribing, setSubscribing] = useState(false);

  const selectedSourceId = routeNewsletterId ?? searchParams.get("source");

  const { sources, visibleSources, hiddenSources, isLoading: sourcesLoading } = useFeedSources();
  const { data: routeNewsletterDoc, isLoading: routeNewsletterLoading } =
    useNewsletterDoc(routeNewsletterId);

  useEffect(() => {
    if (routeNewsletterId && routeNewsletterDoc) {
      setSelectedNewsletter(routeNewsletterId, routeNewsletterDoc.activeLeagueId);
    }
  }, [routeNewsletterId, routeNewsletterDoc]);

  const effectiveSources: FeedSource[] = useMemo(() => {
    if (!routeNewsletterId || !routeNewsletterDoc) return sources;
    if (sources.some((s) => s.id === routeNewsletterId)) return sources;

    const uid = currentUser?.uid;
    const isEditor =
      !!uid &&
      (routeNewsletterDoc.editorUid === uid || routeNewsletterDoc.coEditorUids.includes(uid));
    const seasons = [...routeNewsletterDoc.seasons].sort((a, b) => b.season - a.season);
    const mergedFeatures = Array.from(
      new Set([
        ...(routeNewsletterDoc.features ?? []),
        ...getSeedFeatures(routeNewsletterDoc.activeLeagueId),
      ])
    );

    const routeSource: FeedSource = {
      id: routeNewsletterId,
      kind: "newsletter",
      newsletterId: routeNewsletterId,
      leagueId: routeNewsletterDoc.activeLeagueId,
      leagueIds: routeNewsletterDoc.leagueIds,
      name: routeNewsletterDoc.name,
      platform: getPlatform(routeNewsletterDoc.activeLeagueId),
      role: isEditor ? "editor" : "subscriber",
      editorName: routeNewsletterDoc.editorName,
      features: mergedFeatures,
      seasons,
      isEditor,
      isHidden: false,
    };

    return [routeSource, ...sources];
  }, [routeNewsletterId, routeNewsletterDoc, sources, currentUser?.uid]);

  const activeSource: FeedSource | null = useMemo(
    () =>
      selectedSourceId ? (effectiveSources.find((s) => s.id === selectedSourceId) ?? null) : null,
    [effectiveSources, selectedSourceId]
  );

  const newsletterShareUrl = useShareUrl(routeNewsletterId);

  useEffect(() => {
    if (!routeNewsletterId || !activeSource) return;
    document.title = `${activeSource.name} — The Offensive Line`;
    return () => {
      document.title = "The Offensive Line";
    };
  }, [routeNewsletterId, activeSource]);

  const activeLeagueId =
    activeSource && selectedSeasonLeagueId ? selectedSeasonLeagueId : activeSource?.leagueId;

  const feedSubmitAction = useMemo(
    () => getFeedSubmitAction(activeSource, activeLeagueId, visibleSources),
    [activeSource, activeLeagueId, visibleSources]
  );

  const { data: feedData, isLoading: feedLoading } = useFeedItems(effectiveSources, {
    selectedSourceId: activeSource?.id ?? null,
    selectedSeasonLeagueId: activeSource ? selectedSeasonLeagueId : null,
  });

  const { data: survivorNudges } = useSurvivorNudges(
    routeNewsletterId ? [] : sources,
    currentUser?.uid
  );

  const isSubscribedToRoute =
    !!routeNewsletterId && !!profile?.subscribedNewsletterIds?.includes(routeNewsletterId);

  const handleToggleRouteSubscription = async () => {
    if (!routeNewsletterId || !currentUser || subscribing) return;
    setSubscribing(true);
    try {
      const current = profile?.subscribedNewsletterIds ?? [];
      const next = isSubscribedToRoute
        ? current.filter((id) => id !== routeNewsletterId)
        : [...current, routeNewsletterId];
      await updateProfile({ subscribedNewsletterIds: next });
    } finally {
      setSubscribing(false);
    }
  };

  const handleSelectSource = (sourceId: string | null) => {
    setVisibleCount(PAGE_SIZE);
    setSelectedSeasonLeagueId(null);
    if (sourceId) {
      setSearchParams({ source: sourceId });
    } else {
      setSearchParams({});
    }
  };

  const handleHideSource = async (sourceId: string) => {
    const current = profile?.hiddenFeedSourceIds ?? [];
    if (current.includes(sourceId)) return;
    await updateProfile({ hiddenFeedSourceIds: [...current, sourceId] });
    if (selectedSourceId === sourceId) {
      handleSelectSource(null);
    }
  };

  const handleHideMultipleSources = async (sourceIds: string[]) => {
    const current = profile?.hiddenFeedSourceIds ?? [];
    const next = Array.from(new Set([...current, ...sourceIds]));
    await updateProfile({ hiddenFeedSourceIds: next });
    if (selectedSourceId && sourceIds.includes(selectedSourceId)) {
      handleSelectSource(null);
    }
  };

  const handleUnhideSource = async (sourceId: string) => {
    const current = profile?.hiddenFeedSourceIds ?? [];
    await updateProfile({ hiddenFeedSourceIds: current.filter((id) => id !== sourceId) });
  };

  const handleReorderSources = async (orderedIds: string[]) => {
    await updateProfile({ feedSourceOrder: orderedIds });
  };

  const handleOpenItem = (item: FeedItem) => {
    markItemRead(item.key);
    setReadKeys((prev) => new Set(prev).add(item.key));
    if (item.newsletterId) {
      setSelectedNewsletter(item.newsletterId, item.leagueId);
    } else {
      setSelectedLeague(item.leagueId);
    }
    navigate(item.path, {
      state: { fromFeed: `${location.pathname}${location.search}` },
    });
  };

  const handleSignIn = async () => {
    try {
      await signIn();
    } catch (err) {
      console.error("Sign in failed:", err);
    }
  };

  /* --- Direct /n/:newsletterId route: show loading or not-found if invalid --- */
  if (routeNewsletterId) {
    if (routeNewsletterLoading) {
      return (
        <Page>
          <EmptyBox>Loading newsletter…</EmptyBox>
        </Page>
      );
    }
    if (!routeNewsletterDoc) {
      return (
        <Page>
          <EmptyBox>
            <p style={{ margin: "0 0 12px", fontWeight: 600 }}>Newsletter not found.</p>
            <AddButton onClick={() => navigate("/")}>Go to feed</AddButton>
          </EmptyBox>
        </Page>
      );
    }
  }

  /* --- Logged-out welcome view (home route only) --- */
  if (!currentUser && !routeNewsletterId) {
    return (
      <WelcomeContainer>
        <WelcomeTitle>The Offensive Line</WelcomeTitle>
        <WelcomeSubtitle>
          All of your fantasy football newsletters and weekly recaps in one feed. Sign in to sync
          your leagues, or browse any league below.
        </WelcomeSubtitle>

        <GoogleSignInBtn onClick={handleSignIn}>
          <GoogleIcon />
          Sign in with Google
        </GoogleSignInBtn>

        <DividerLabel>Or browse without an account</DividerLabel>
        <PlatformGrid>
          <PlatformCard onClick={() => navigate("/sleeper-login")}>
            <span style={{ fontSize: 30, marginBottom: 8 }}>😴</span>
            <strong style={{ fontSize: 16 }}>Sleeper</strong>
            <span style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>Username or league ID</span>
          </PlatformCard>
          <PlatformCard onClick={() => navigate("/espn-login")}>
            <span style={{ fontSize: 30, marginBottom: 8 }}>🏈</span>
            <strong style={{ fontSize: 16 }}>ESPN</strong>
            <span style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>Enter league ID</span>
          </PlatformCard>
          <PlatformCard onClick={() => navigate("/yahoo-login")}>
            <span style={{ fontSize: 30, marginBottom: 8 }}>🟣</span>
            <strong style={{ fontSize: 16 }}>Yahoo</strong>
            <span style={{ fontSize: 12, opacity: 0.65, marginTop: 2 }}>Sign in with Yahoo</span>
          </PlatformCard>
        </PlatformGrid>
      </WelcomeContainer>
    );
  }

  /* --- Signed-in user with 0 leagues/newsletters yet: inline onboarding (home route only) --- */
  if (!routeNewsletterId && !sourcesLoading && sources.length === 0) {
    return (
      <Page>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <WelcomeTitle style={{ fontSize: 26 }}>Welcome to The Offensive Line</WelcomeTitle>
          <WelcomeSubtitle style={{ margin: "0 auto" }}>
            Connect a league below to pull all your newsletters and weekly recaps into your feed.
          </WelcomeSubtitle>
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <AddNewsletterModal open={true} inline={true} />
        </div>
      </Page>
    );
  }

  const items = feedData?.items ?? [];
  const drafts = feedData?.drafts ?? [];
  const displayedItems = items.slice(0, visibleCount);
  const unreadItemKeys = items.filter((i) => !readKeys.has(i.key)).map((i) => i.key);

  const handleMarkAllRead = () => {
    if (unreadItemKeys.length === 0) return;
    markItemsRead(unreadItemKeys);
    setReadKeys((prev) => {
      const next = new Set(prev);
      unreadItemKeys.forEach((k) => next.add(k));
      return next;
    });
  };

  return (
    <Page>
      {/* --- Action Strip: Survivor pick reminders, Editor drafts, & Submit --- */}
      {((survivorNudges && survivorNudges.length > 0) ||
        drafts.length > 0 ||
        !!feedSubmitAction) && (
        <ActionStrip>
          {survivorNudges?.map((nudge) => (
            <SurvivorBanner key={`survivor-${nudge.leagueId}`}>
              <BannerText>
                <BannerTitle>
                  🏆 {nudge.leagueName} Survivor — Week {nudge.week} pick needed
                </BannerTitle>
                <BannerSub>
                  {nudge.isLocked
                    ? "Weekend lock is active — view current standings and picks."
                    : `You're still alive (${nudge.lives} ${nudge.lives === 1 ? "life" : "lives"} left). Lock in your pick before Thursday 8 PM ET.`}
                </BannerSub>
              </BannerText>
              <BannerBtn
                $accent="red"
                onClick={() => {
                  setSelectedLeague(nudge.leagueId);
                  navigate(`/survivor/${nudge.leagueId}`);
                }}
              >
                {nudge.isLocked ? "View Survivor →" : "Make Pick →"}
              </BannerBtn>
            </SurvivorBanner>
          ))}

          {drafts.map((draft) => (
            <DraftBanner key={draft.key}>
              <BannerText>
                <BannerTitle>
                  ✍️ {draft.isScheduled ? "Scheduled" : "Draft"}: {draft.title}
                </BannerTitle>
                <BannerSub>
                  {draft.newsletterName} · {draft.season}
                </BannerSub>
              </BannerText>
              <BannerBtn
                $accent="blue"
                onClick={() => {
                  setSelectedNewsletter(draft.newsletterId, draft.leagueId);
                  navigate(draft.builderPath);
                }}
              >
                Continue writing →
              </BannerBtn>
            </DraftBanner>
          ))}

          {feedSubmitAction && (
            <DraftBanner>
              <BannerText>
                <BannerTitle>
                  {feedSubmitAction.kind === "single"
                    ? `📬 Submit to ${feedSubmitAction.newsletterName}`
                    : "📬 Submit to a newsletter"}
                </BannerTitle>
                <BannerSub>Send in memes or quotes for the next issue.</BannerSub>
              </BannerText>
              <BannerBtn
                $accent="blue"
                onClick={() => {
                  const fromFeed = `${location.pathname}${location.search}`;
                  if (feedSubmitAction.kind === "single") {
                    setSelectedNewsletter(feedSubmitAction.newsletterId, feedSubmitAction.leagueId);
                    navigate(`/newsletter-submit/${feedSubmitAction.leagueId}`, {
                      state: { fromFeed, newsletterId: feedSubmitAction.newsletterId },
                    });
                  } else {
                    navigate("/newsletter-submit", { state: { fromFeed } });
                  }
                }}
              >
                Submit →
              </BannerBtn>
            </DraftBanner>
          )}
        </ActionStrip>
      )}

      {/* --- Direct /n/:newsletterId header vs normal Feed filter bar --- */}
      {routeNewsletterId && activeSource ? (
        <>
          <SharedHeader>
            <div>
              <SharedTitle>{activeSource.name}</SharedTitle>
              {activeSource.editorName && (
                <BannerSub>Edited by {activeSource.editorName}</BannerSub>
              )}
            </div>
            <SharedActions>
              <ShareButton
                minimal
                title={activeSource.name}
                url={newsletterShareUrl ?? `${window.location.origin}/n/${routeNewsletterId}`}
              />
              <UtilityChip onClick={() => navigate("/")}>← All feeds</UtilityChip>
              {currentUser && !activeSource.isEditor && (
                <BannerBtn
                  $accent="blue"
                  onClick={handleToggleRouteSubscription}
                  disabled={subscribing}
                >
                  {subscribing ? "…" : isSubscribedToRoute ? "Following ✓" : "Follow"}
                </BannerBtn>
              )}
              {!currentUser && (
                <BannerBtn $accent="blue" onClick={handleSignIn}>
                  Sign in to follow
                </BannerBtn>
              )}
            </SharedActions>
          </SharedHeader>

          {activeSource.leagueId.startsWith("espn_") && !getEspnCredentials() && (
            <DraftBanner style={{ marginBottom: 14 }}>
              <BannerText>
                <BannerTitle>This league is on ESPN</BannerTitle>
                <BannerSub>Enter ESPN cookies to view live stats for private leagues.</BannerSub>
              </BannerText>
              <BannerBtn
                $accent="blue"
                onClick={() =>
                  navigate(`/espn-login?leagueId=${activeSource.leagueId.replace(/^espn_/, "")}`)
                }
              >
                Enter cookies →
              </BannerBtn>
            </DraftBanner>
          )}
        </>
      ) : (
        <FilterHeader>
          <PillScroll>
            <FilterPill $active={!activeSource} onClick={() => handleSelectSource(null)}>
              All
            </FilterPill>
            {visibleSources.map((src) => (
              <FilterPill
                key={src.id}
                $active={activeSource?.id === src.id}
                onClick={() => handleSelectSource(src.id)}
              >
                {src.avatar && <LeagueAvatar src={src.avatar} alt={src.name} size={18} />}
                {src.name}
              </FilterPill>
            ))}
          </PillScroll>
          <AddButton onClick={() => setAddModalOpen(true)} aria-label="Add newsletter or league">
            + Add
          </AddButton>
        </FilterHeader>
      )}

      {/* --- League Utility Bar (when a single league/newsletter is selected) --- */}
      {activeSource && activeLeagueId && (
        <LeagueUtilityBar>
          <UtilityLinks>
            {activeSource.seasons.length > 1 && (
              <SeasonSelect
                aria-label="Select season"
                value={activeLeagueId}
                onChange={(e) => setSelectedSeasonLeagueId(e.target.value)}
              >
                {activeSource.seasons.map((s) => (
                  <option key={s.leagueId} value={s.leagueId}>
                    {s.season}
                    {s.leagueId === activeSource.leagueId ? " (current)" : ""}
                  </option>
                ))}
              </SeasonSelect>
            )}

            {activeSource.isEditor && activeSource.newsletterId && (
              <>
                <UtilityChip
                  onClick={() => {
                    setSelectedNewsletter(activeSource.newsletterId!, activeSource.leagueId);
                    navigate(`/n/${activeSource.newsletterId}/builder`);
                  }}
                >
                  ✍️ Write Issue
                </UtilityChip>
                <UtilityChip
                  onClick={() => {
                    setSelectedNewsletter(activeSource.newsletterId!, activeSource.leagueId);
                    navigate(`/n/${activeSource.newsletterId}/settings`);
                  }}
                >
                  Settings
                </UtilityChip>
              </>
            )}

            {FEATURE_LINKS.filter((f) => activeSource.features.includes(f.feature)).map((f) => (
              <UtilityChip
                key={f.feature}
                onClick={() => {
                  if (activeSource.newsletterId) {
                    setSelectedNewsletter(activeSource.newsletterId, activeLeagueId);
                  } else {
                    setSelectedLeague(activeLeagueId);
                  }
                  navigate(f.path(activeLeagueId), {
                    state: {
                      fromFeed: `${location.pathname}${location.search}`,
                      newsletterId: activeSource.newsletterId,
                    },
                  });
                }}
              >
                {f.label}
              </UtilityChip>
            ))}

            <UtilityChip onClick={() => navigate(`/league/${activeLeagueId}/league-overview`)}>
              Overview
            </UtilityChip>
            <UtilityChip onClick={() => navigate(`/league/${activeLeagueId}/league-rosters`)}>
              Rosters
            </UtilityChip>
            <UtilityChip onClick={() => navigate(`/league/${activeLeagueId}/league-history`)}>
              History
            </UtilityChip>
            <UtilityChip onClick={() => navigate(`/league/${activeLeagueId}/recent-activity`)}>
              Activity
            </UtilityChip>
          </UtilityLinks>

          {currentUser && !routeNewsletterId && (
            <HideButton onClick={() => handleHideSource(activeSource.id)}>
              Hide news for this league
            </HideButton>
          )}
        </LeagueUtilityBar>
      )}

      {/* --- Feed Stream --- */}
      {sourcesLoading || feedLoading ? (
        <EmptyBox>Loading your feed…</EmptyBox>
      ) : visibleSources.length === 0 && hiddenSources.length > 0 ? (
        <EmptyBox>
          <p style={{ margin: "0 0 12px" }}>All of your leagues are currently hidden.</p>
          <AddButton onClick={() => setAddModalOpen(true)}>Manage Hidden Leagues</AddButton>
        </EmptyBox>
      ) : displayedItems.length === 0 ? (
        <EmptyBox>
          <p style={{ margin: "0 0 8px", fontWeight: 600 }}>No issues published yet.</p>
          <p style={{ margin: "0 0 14px", opacity: 0.7, fontSize: 14 }}>
            Weekly recaps appear automatically once Week 1 completes, or you can start writing your
            own newsletter right now.
          </p>
          <AddButton onClick={() => setAddModalOpen(true)}>+ Start or Add a Newsletter</AddButton>
        </EmptyBox>
      ) : (
        <>
          {unreadItemKeys.length > 0 && (
            <FeedMetaRow>
              <MarkReadBtn type="button" onClick={handleMarkAllRead}>
                Mark all read ({unreadItemKeys.length})
              </MarkReadBtn>
            </FeedMetaRow>
          )}
          <FeedList>
            {displayedItems.map((item, idx) => {
              const unread = !readKeys.has(item.key);
              const relDate = formatRelativeDate(item.publishedAtMs);
              const prevSeason = idx > 0 ? displayedItems[idx - 1].season : item.season;
              const showSeasonDivider = idx > 0 && item.season !== prevSeason;
              return (
                <React.Fragment key={item.key}>
                  {showSeasonDivider && <SeasonDivider>{item.season} Season</SeasonDivider>}
                  <FeedCard onClick={() => handleOpenItem(item)} role="button">
                    <CardTopRow>
                      {unread && <UnreadDot title="Unread" />}
                      {item.sourceAvatar && (
                        <LeagueAvatar src={item.sourceAvatar} alt={item.sourceName} size={20} />
                      )}
                      <SourceLabel>{item.sourceName}</SourceLabel>
                      {relDate && <MetaMuted>· {relDate}</MetaMuted>}
                      {item.kind === "issue" ? (
                        <Badge $variant="edition">
                          {item.week != null ? `Week ${item.week}` : "Special"}
                        </Badge>
                      ) : (
                        item.badge && <Badge>{item.badge}</Badge>
                      )}
                    </CardTopRow>
                    <CardTitle>{item.title}</CardTitle>
                    {item.subtitle && <CardSubtitle>{item.subtitle}</CardSubtitle>}
                    {item.snippet && <CardSnippet>{item.snippet}</CardSnippet>}
                  </FeedCard>
                </React.Fragment>
              );
            })}
          </FeedList>

          {items.length > visibleCount && (
            <LoadMoreBtn onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
              Show more ({items.length - visibleCount} remaining)
            </LoadMoreBtn>
          )}
        </>
      )}

      {/* --- Add / Manage Modal --- */}
      <AddNewsletterModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        visibleSources={visibleSources}
        onReorderSources={handleReorderSources}
        onHideSource={handleHideSource}
        onHideMultipleSources={handleHideMultipleSources}
        hiddenSources={hiddenSources}
        onUnhideSource={handleUnhideSource}
      />
    </Page>
  );
};

export default NewsFeed;
