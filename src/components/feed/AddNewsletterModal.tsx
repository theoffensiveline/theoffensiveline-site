import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../contexts/AuthContext";
import { createNewsletter, getNewslettersForLeague } from "../../services/firestoreCrud";
import { getLeague as getPlatformLeague, getPlatform } from "../../utils/api/FantasyAPI";
import { verifyLeagueMembership } from "../../utils/leagueClaim";
import { setSelectedNewsletter } from "../../utils/selectedNewsletter";
import LeagueAvatar from "../shared/LeagueAvatar";
import type { SavedLeague } from "../../utils/survivorUtils";
import type { FeedSource } from "../../hooks/useFeedData";
import type { NewsletterDoc } from "../../types/firestore";

/* ------------------------------------------------------------------ */
/*  Styled Components                                                  */
/* ------------------------------------------------------------------ */

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  z-index: 1300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
`;

const Panel = styled.div<{ $inline?: boolean }>`
  background: ${({ theme }: any) => theme.componentBackground};
  color: ${({ theme }: any) => theme.text};
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  border-radius: 14px;
  width: 100%;
  max-width: 560px;
  max-height: ${({ $inline }) => ($inline ? "none" : "86vh")};
  overflow-y: auto;
  padding: 24px;
  box-shadow: ${({ $inline }) => ($inline ? "none" : "0 16px 40px rgba(0, 0, 0, 0.28)")};
  text-align: left;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
`;

const Title = styled.h2`
  margin: 0;
  font-size: 20px;
  color: ${({ theme }: any) => theme.text};
`;

const CloseBtn = styled.button`
  background: none;
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  color: ${({ theme }: any) => theme.text};
  border-radius: 8px;
  width: 32px;
  height: 32px;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;

  &:hover {
    border-color: ${({ theme }: any) => theme.neutral3};
  }
`;

const SectionTitle = styled.h3`
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.9px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.55;
  margin: 20px 0 10px;

  &:first-of-type {
    margin-top: 4px;
  }
`;

const TabRow = styled.div`
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
`;

const Tab = styled.button<{ $active: boolean }>`
  flex: 1;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid
    ${({ theme, $active }: any) => ($active ? theme.newsBlue : `${theme.neutral3}44`)};
  background: ${({ theme, $active }: any) => ($active ? `${theme.newsBlue}18` : "transparent")};
  color: ${({ theme, $active }: any) => ($active ? theme.newsBlue : theme.text)};
  font-weight: ${({ $active }) => ($active ? 600 : 400)};
  font-size: 13px;
  cursor: pointer;
`;

const InputRow = styled.div`
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
`;

const Input = styled.input`
  flex: 1;
  min-width: 180px;
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid ${({ theme }: any) => theme.neutral3}66;
  background: ${({ theme }: any) => theme.background};
  color: ${({ theme }: any) => theme.text};
  font-size: 14px;
`;

const PrimaryBtn = styled.button`
  background: ${({ theme }: any) => theme.newsBlue};
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 9px 16px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
`;

const SecondaryBtn = styled.button`
  background: none;
  border: 1px solid ${({ theme }: any) => theme.newsBlue}77;
  color: ${({ theme }: any) => theme.newsBlue};
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    border-color: ${({ theme }: any) => theme.newsBlue};
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }
`;

const SubtleText = styled.p`
  font-size: 13px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.65;
  margin: 6px 0 0;
  line-height: 1.45;
`;

const ErrorText = styled.p`
  font-size: 13px;
  color: ${({ theme }: any) => theme.closeLossRed};
  margin: 8px 0 0;
`;

const SuccessText = styled.p`
  font-size: 13px;
  color: ${({ theme }: any) => theme.success};
  margin: 8px 0 0;
`;

const YearDivider = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 14px 0 8px;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.7px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.65;

  &::after {
    content: "";
    flex: 1;
    height: 1px;
    background: ${({ theme }: any) => theme.neutral3}33;
  }
`;

const PastSeasonsToggle = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin-top: 14px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px dashed ${({ theme }: any) => theme.neutral3}55;
  background: transparent;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.72;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    opacity: 1;
    border-color: ${({ theme }: any) => theme.neutral3};
  }
`;

const SectionHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 20px 0 10px;

  &:first-of-type {
    margin-top: 4px;
  }
`;

const InlineActionLink = styled.button`
  background: none;
  border: none;
  color: ${({ theme }: any) => theme.newsBlue};
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;

  &:hover {
    text-decoration: underline;
  }
`;

const HideChipBtn = styled.button`
  background: none;
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.7;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 11px;
  cursor: pointer;

  &:hover {
    opacity: 1;
    border-color: ${({ theme }: any) => theme.neutral3};
  }
`;

const OrderBtn = styled.button`
  background: none;
  border: 1px solid ${({ theme }: any) => theme.neutral3}44;
  color: ${({ theme }: any) => theme.text};
  border-radius: 6px;
  width: 28px;
  height: 28px;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &:hover:not(:disabled) {
    border-color: ${({ theme }: any) => theme.newsBlue};
    color: ${({ theme }: any) => theme.newsBlue};
  }

  &:disabled {
    opacity: 0.3;
    cursor: default;
  }
`;

const LeagueCard = styled.div`
  border: 1px solid ${({ theme }: any) => theme.neutral3}33;
  background: ${({ theme }: any) => theme.background};
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 10px;
`;

const LeagueRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const LeagueInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const LeagueName = styled.div`
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }: any) => theme.text};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const LeagueMeta = styled.div`
  font-size: 12px;
  color: ${({ theme }: any) => theme.text};
  opacity: 0.6;
`;

const SubList = styled.div`
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid ${({ theme }: any) => theme.neutral3}22;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const NewsletterSubRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
`;

const CreateBox = styled.div`
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: ${({ theme }: any) => theme.componentBackground};
  border: 1px solid ${({ theme }: any) => theme.newsBlue}44;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

/* ------------------------------------------------------------------ */
/*  Per-League Row with Newsletter Discovery + Become Editor           */
/* ------------------------------------------------------------------ */

interface LeagueEntryProps {
  league: SavedLeague;
  onClose?: () => void;
}

const LeagueEntry: React.FC<LeagueEntryProps> = ({ league, onClose }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, profile, updateProfile } = useAuth();
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState(league.name);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const { data: newsletters } = useQuery({
    queryKey: ["newslettersForLeague", league.id],
    queryFn: () => getNewslettersForLeague(league.id),
    staleTime: 2 * 60 * 1000,
  });

  const { data: membership, isLoading: checkingMembership } = useQuery({
    queryKey: ["leagueMembership", league.id, profile?.sleeperUserId ?? "none"],
    queryFn: () => verifyLeagueMembership(league.id, profile),
    enabled: showCreate && !!currentUser,
    staleTime: 60 * 60 * 1000,
  });

  const subscribedIds = profile?.subscribedNewsletterIds ?? [];
  const hiddenIds = profile?.hiddenFeedSourceIds ?? [];

  const toggleFollow = async (nl: NewsletterDoc & { id: string }) => {
    if (!currentUser || togglingId) return;
    setTogglingId(nl.id);
    try {
      const isFollowing = subscribedIds.includes(nl.id);
      const nextSubs = isFollowing
        ? subscribedIds.filter((id) => id !== nl.id)
        : [...subscribedIds, nl.id];
      const nextHidden = isFollowing
        ? hiddenIds
        : hiddenIds.filter((id) => id !== nl.id && id !== league.id);
      await updateProfile({
        subscribedNewsletterIds: nextSubs,
        hiddenFeedSourceIds: nextHidden,
      });
      await queryClient.invalidateQueries({ queryKey: ["feedSources"] });
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreate = async () => {
    if (!currentUser || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const platformLeague = await getPlatformLeague(league.id);
      const seasonNum = platformLeague?.season ? parseInt(platformLeague.season, 10) : league.year;
      const newsletterName = name.trim() || league.name;
      const id = await createNewsletter({
        name: newsletterName,
        editorUid: currentUser.uid,
        editorName: profile?.customDisplayName || currentUser.displayName || "Editor",
        coEditorUids: [],
        privacy: "public",
        features: [],
        seasons: [{ leagueId: league.id, season: seasonNum, verified: true }],
        activeLeagueId: league.id,
      });
      setSelectedNewsletter(id, league.id);
      await queryClient.invalidateQueries({ queryKey: ["newslettersForLeague", league.id] });
      await queryClient.invalidateQueries({ queryKey: ["feedSources"] });
      onClose?.();
      navigate(`/n/${id}/builder`);
    } catch (err) {
      console.error("Failed to create newsletter:", err);
      setCreateError("Couldn't create the newsletter. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <LeagueCard>
      <LeagueRow>
        <LeagueAvatar src={league.avatar} alt={league.name} size={36} />
        <LeagueInfo>
          <LeagueName>{league.name}</LeagueName>
          <LeagueMeta>
            {league.type.toUpperCase()} · {league.year}
          </LeagueMeta>
        </LeagueInfo>
        <SecondaryBtn onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? "Cancel" : "Become Editor"}
        </SecondaryBtn>
      </LeagueRow>

      {newsletters && newsletters.length > 0 && (
        <SubList>
          {newsletters.map((nl) => {
            const isEditor =
              !!currentUser &&
              (nl.editorUid === currentUser.uid || nl.coEditorUids.includes(currentUser.uid));
            const isFollowing = subscribedIds.includes(nl.id);
            return (
              <NewsletterSubRow key={nl.id}>
                <span>
                  <strong>{nl.name}</strong>{" "}
                  <span style={{ opacity: 0.6 }}>· ed. {nl.editorName || "unknown"}</span>
                </span>
                {isEditor ? (
                  <SecondaryBtn
                    onClick={() => {
                      setSelectedNewsletter(nl.id, nl.activeLeagueId);
                      onClose?.();
                      navigate(`/n/${nl.id}/builder`);
                    }}
                  >
                    Open Builder
                  </SecondaryBtn>
                ) : (
                  <SecondaryBtn onClick={() => toggleFollow(nl)} disabled={togglingId === nl.id}>
                    {isFollowing ? "Following ✓" : "Follow"}
                  </SecondaryBtn>
                )}
              </NewsletterSubRow>
            );
          })}
        </SubList>
      )}

      {showCreate && (
        <CreateBox>
          {checkingMembership && <SubtleText>Checking league membership…</SubtleText>}
          {!checkingMembership &&
            membership?.reason === "no-sleeper-link" &&
            getPlatform(league.id) === "sleeper" && (
              <SubtleText>
                Link your Sleeper username in the section below to verify you're in this league.
              </SubtleText>
            )}
          {!checkingMembership && membership?.reason === "not-in-league" && (
            <ErrorText>Only members of this league can create a newsletter for it.</ErrorText>
          )}
          {!checkingMembership && membership?.reason === "fetch-failed" && (
            <ErrorText>Couldn't verify league membership right now — try again shortly.</ErrorText>
          )}
          {!checkingMembership && membership?.isMember && (
            <>
              <SubtleText style={{ margin: 0 }}>
                Create a newsletter for <strong>{league.name}</strong>. You'll be its editor and can
                publish weekly or special issues.
              </SubtleText>
              <InputRow>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={league.name}
                  maxLength={80}
                />
                <PrimaryBtn onClick={handleCreate} disabled={creating}>
                  {creating ? "Creating…" : "Create & Write"}
                </PrimaryBtn>
              </InputRow>
              {createError && <ErrorText>{createError}</ErrorText>}
            </>
          )}
        </CreateBox>
      )}
    </LeagueCard>
  );
};

/* ------------------------------------------------------------------ */
/*  Main Modal / Inline Panel                                          */
/* ------------------------------------------------------------------ */

export interface AddNewsletterModalProps {
  open: boolean;
  onClose?: () => void;
  visibleSources?: FeedSource[];
  onReorderSources?: (orderedIds: string[]) => void;
  onHideSource?: (sourceId: string) => void;
  onHideMultipleSources?: (sourceIds: string[]) => void;
  hiddenSources?: FeedSource[];
  onUnhideSource?: (sourceId: string) => void;
  /** Render inline (for empty-state onboarding) instead of in a modal backdrop. */
  inline?: boolean;
}

const AddNewsletterModal: React.FC<AddNewsletterModalProps> = ({
  open,
  onClose,
  visibleSources = [],
  onReorderSources,
  onHideSource,
  onHideMultipleSources,
  hiddenSources = [],
  onUnhideSource,
  inline = false,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser, profile, savedLeagues = [], linkSleeper, addLeague } = useAuth();

  const [platformTab, setPlatformTab] = useState<"sleeper" | "espn" | "yahoo">("sleeper");
  const [sleeperInput, setSleeperInput] = useState(profile?.sleeperUsername ?? "");
  const [sleeperBusy, setSleeperBusy] = useState(false);
  const [sleeperMsg, setSleeperMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [espnLeagueId, setEspnLeagueId] = useState("");
  const [espnBusy, setEspnBusy] = useState(false);
  const [espnMsg, setEspnMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [showPastSeasons, setShowPastSeasons] = useState(false);

  const leaguesByYear = React.useMemo(() => {
    const map = new Map<number, SavedLeague[]>();
    for (const league of savedLeagues) {
      const list = map.get(league.year) ?? [];
      list.push(league);
      map.set(league.year, list);
    }
    return Array.from(map.entries())
      .sort(([yearA], [yearB]) => yearB - yearA)
      .map(([year, leagues]) => ({ year, leagues }));
  }, [savedLeagues]);

  const latestYearGroup = leaguesByYear[0] ?? null;
  const pastYearGroups = leaguesByYear.slice(1);
  const pastLeagueCount = pastYearGroups.reduce((sum, g) => sum + g.leagues.length, 0);

  if (!open) return null;

  const handleConnectSleeper = async () => {
    const trimmed = sleeperInput.trim();
    if (!trimmed) return;
    if (!currentUser) {
      navigate("/sleeper-login");
      return;
    }
    setSleeperBusy(true);
    setSleeperMsg(null);
    const res = await linkSleeper(trimmed);
    setSleeperBusy(false);
    if (res.success) {
      setSleeperMsg({
        type: "ok",
        text: `Linked @${trimmed} and synced your leagues!`,
      });
      await queryClient.invalidateQueries({ queryKey: ["feedSources"] });
      await queryClient.invalidateQueries({ queryKey: ["leagueMembership"] });
    } else {
      setSleeperMsg({ type: "err", text: res.error ?? "Could not link Sleeper account." });
    }
  };

  const handleConnectEspn = async () => {
    const cleaned = espnLeagueId.trim().replace(/^espn_/i, "");
    if (!cleaned) return;
    setEspnBusy(true);
    setEspnMsg(null);
    try {
      const prefixed = `espn_${cleaned}`;
      const league = await getPlatformLeague(prefixed);
      if (currentUser && league) {
        await addLeague({
          id: prefixed,
          type: "espn",
          name: league.name || `ESPN League ${cleaned}`,
          year: parseInt(league.season, 10) || new Date().getFullYear(),
        });
        await queryClient.invalidateQueries({ queryKey: ["feedSources"] });
        setEspnMsg({ type: "ok", text: `Added ${league.name || prefixed} to your leagues!` });
        setEspnLeagueId("");
      }
    } catch {
      setEspnMsg({
        type: "err",
        text: "Couldn't load that public ESPN league. If it's private, use the ESPN cookie setup below.",
      });
    } finally {
      setEspnBusy(false);
    }
  };

  const handleMoveSource = (index: number, delta: -1 | 1) => {
    if (!onReorderSources) return;
    const target = index + delta;
    if (target < 0 || target >= visibleSources.length) return;
    const ids = visibleSources.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    onReorderSources(ids);
  };

  const content = (
    <Panel $inline={inline} onClick={(e) => e.stopPropagation()}>
      <Header>
        <Title>{inline ? "Connect Your Leagues" : "Manage & Add Leagues"}</Title>
        {!inline && onClose && (
          <CloseBtn onClick={onClose} aria-label="Close">
            ×
          </CloseBtn>
        )}
      </Header>

      {/* --- Reorder or hide visible leagues in the filter bar --- */}
      {!inline &&
        visibleSources.length > 0 &&
        (onReorderSources || onHideSource) &&
        (() => {
          const latestVisibleYear = Math.max(
            ...visibleSources.map((s) => s.seasons[0]?.season ?? 0)
          );
          const pastVisibleIds = visibleSources
            .filter((s) => (s.seasons[0]?.season ?? 0) < latestVisibleYear)
            .map((s) => s.id);

          return (
            <>
              <SectionHeaderRow>
                <SectionTitle style={{ margin: 0 }}>
                  Your Feed Bar (Order &amp; Visibility)
                </SectionTitle>
                {pastVisibleIds.length > 0 && onHideMultipleSources && (
                  <InlineActionLink
                    type="button"
                    onClick={() => onHideMultipleSources(pastVisibleIds)}
                  >
                    Hide past seasons ({pastVisibleIds.length})
                  </InlineActionLink>
                )}
              </SectionHeaderRow>
              {visibleSources.map((src, idx) => {
                const year = src.seasons[0]?.season;
                const isPast = year != null && year < latestVisibleYear;
                return (
                  <LeagueCard
                    key={`order-${src.id}`}
                    style={{ padding: "8px 12px", marginBottom: 6 }}
                  >
                    <LeagueRow>
                      <LeagueAvatar src={src.avatar} alt={src.name} size={26} />
                      <LeagueInfo>
                        <LeagueName>{src.name}</LeagueName>
                        <LeagueMeta>
                          {year ?? "Current"}
                          {isPast ? " · Past season" : ""}
                          {" · "}
                          {src.kind === "newsletter" ? "Newsletter" : "Auto Recap"}
                        </LeagueMeta>
                      </LeagueInfo>
                      {onReorderSources && visibleSources.length > 1 && (
                        <>
                          <OrderBtn
                            type="button"
                            aria-label={`Move ${src.name} up`}
                            disabled={idx === 0}
                            onClick={() => handleMoveSource(idx, -1)}
                          >
                            ↑
                          </OrderBtn>
                          <OrderBtn
                            type="button"
                            aria-label={`Move ${src.name} down`}
                            disabled={idx === visibleSources.length - 1}
                            onClick={() => handleMoveSource(idx, 1)}
                          >
                            ↓
                          </OrderBtn>
                        </>
                      )}
                      {onHideSource && (
                        <HideChipBtn type="button" onClick={() => onHideSource(src.id)}>
                          Hide
                        </HideChipBtn>
                      )}
                    </LeagueRow>
                  </LeagueCard>
                );
              })}
            </>
          );
        })()}

      {/* --- Connect a Platform --- */}
      <SectionTitle>Connect a Fantasy Platform</SectionTitle>
      <TabRow>
        <Tab $active={platformTab === "sleeper"} onClick={() => setPlatformTab("sleeper")}>
          😴 Sleeper
        </Tab>
        <Tab $active={platformTab === "espn"} onClick={() => setPlatformTab("espn")}>
          🏈 ESPN
        </Tab>
        <Tab $active={platformTab === "yahoo"} onClick={() => setPlatformTab("yahoo")}>
          🟣 Yahoo
        </Tab>
      </TabRow>

      {platformTab === "sleeper" && (
        <div>
          <InputRow>
            <Input
              type="text"
              value={sleeperInput}
              onChange={(e) => setSleeperInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleConnectSleeper()}
              placeholder="Enter Sleeper username"
            />
            <PrimaryBtn onClick={handleConnectSleeper} disabled={sleeperBusy}>
              {sleeperBusy ? "Syncing…" : profile?.sleeperUsername ? "Re-sync" : "Connect"}
            </PrimaryBtn>
          </InputRow>
          <SubtleText>
            {profile?.sleeperUsername
              ? `Connected as @${profile.sleeperUsername}. Your leagues sync automatically.`
              : "Links your Sleeper account and pulls all of your leagues into your feed."}
          </SubtleText>
          {sleeperMsg &&
            (sleeperMsg.type === "ok" ? (
              <SuccessText>{sleeperMsg.text}</SuccessText>
            ) : (
              <ErrorText>{sleeperMsg.text}</ErrorText>
            ))}
        </div>
      )}

      {platformTab === "espn" && (
        <div>
          <InputRow>
            <Input
              type="text"
              value={espnLeagueId}
              onChange={(e) => setEspnLeagueId(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleConnectEspn()}
              placeholder="Enter ESPN league ID"
            />
            <PrimaryBtn onClick={handleConnectEspn} disabled={espnBusy}>
              {espnBusy ? "Checking…" : "Add League"}
            </PrimaryBtn>
          </InputRow>
          <SubtleText>
            Private ESPN league?{" "}
            <button
              onClick={() => {
                onClose?.();
                navigate(
                  espnLeagueId.trim()
                    ? `/espn-login?leagueId=${espnLeagueId.trim()}`
                    : "/espn-login"
                );
              }}
              style={{
                background: "none",
                border: "none",
                color: "inherit",
                textDecoration: "underline",
                cursor: "pointer",
                padding: 0,
                font: "inherit",
              }}
            >
              Set up ESPN cookies →
            </button>
          </SubtleText>
          {espnMsg &&
            (espnMsg.type === "ok" ? (
              <SuccessText>{espnMsg.text}</SuccessText>
            ) : (
              <ErrorText>{espnMsg.text}</ErrorText>
            ))}
        </div>
      )}

      {platformTab === "yahoo" && (
        <div>
          <PrimaryBtn
            onClick={() => {
              onClose?.();
              navigate("/yahoo-login");
            }}
          >
            Connect with Yahoo →
          </PrimaryBtn>
          <SubtleText>
            Sign in with Yahoo to pull your Yahoo Fantasy league into the feed.
          </SubtleText>
        </div>
      )}

      {/* --- Your Leagues (grouped by season year; past seasons tucked away) --- */}
      {latestYearGroup && (
        <>
          <SectionTitle>Your Leagues — Follow or Become an Editor</SectionTitle>
          <YearDivider>{latestYearGroup.year} Season</YearDivider>
          {latestYearGroup.leagues.map((league) => (
            <LeagueEntry key={league.id} league={league} onClose={onClose} />
          ))}

          {pastYearGroups.length > 0 && (
            <>
              <PastSeasonsToggle type="button" onClick={() => setShowPastSeasons((prev) => !prev)}>
                <span>
                  Past seasons ({pastYearGroups.map((g) => g.year).join(", ")}) · {pastLeagueCount}{" "}
                  {pastLeagueCount === 1 ? "league" : "leagues"}
                </span>
                <span>{showPastSeasons ? "Hide ▴" : "Show ▾"}</span>
              </PastSeasonsToggle>

              {showPastSeasons &&
                pastYearGroups.map((group) => (
                  <React.Fragment key={group.year}>
                    <YearDivider>{group.year} Season</YearDivider>
                    {group.leagues.map((league) => (
                      <LeagueEntry key={league.id} league={league} onClose={onClose} />
                    ))}
                  </React.Fragment>
                ))}
            </>
          )}
        </>
      )}

      {/* --- Hidden leagues --- */}
      {hiddenSources.length > 0 && onUnhideSource && (
        <>
          <SectionTitle>Hidden from Your Feed</SectionTitle>
          {hiddenSources.map((src) => (
            <LeagueCard key={src.id}>
              <LeagueRow>
                <LeagueAvatar src={src.avatar} alt={src.name} size={32} />
                <LeagueInfo>
                  <LeagueName>{src.name}</LeagueName>
                  <LeagueMeta>Hidden</LeagueMeta>
                </LeagueInfo>
                <SecondaryBtn onClick={() => onUnhideSource(src.id)}>Show in feed</SecondaryBtn>
              </LeagueRow>
            </LeagueCard>
          ))}
        </>
      )}
    </Panel>
  );

  if (inline) return content;

  return <Backdrop onClick={onClose}>{content}</Backdrop>;
};

export default AddNewsletterModal;
