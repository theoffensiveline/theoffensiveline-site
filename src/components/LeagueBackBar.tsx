/**
 * Route-aware back affordance for the league-keyed pages (browser Back was
 * the only way out). Hierarchy: newsletter (/n/:id) → season league home
 * (/home/:leagueId) → league pages. Mounted once in App above the routes;
 * renders nothing on pages that have their own navigation (builder, reader,
 * newsletter home, login flows).
 */
import React from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { ArrowLeft } from "lucide-react";
import { getSelectedNewsletterId } from "../utils/selectedNewsletter";

const Bar = styled.div`
  max-width: 760px;
  margin: 0 auto;
  padding: 12px 16px 4px;
  text-align: left;
`;

const BackLink = styled.button`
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

/** League-keyed routes whose parent is the league home. */
const LEAGUE_PAGE_PATTERNS = [
  "/league/:leagueId/league-overview",
  "/league/:leagueId/recent-activity",
  "/league/:leagueId/league-history",
  "/league/:leagueId/league-rosters",
  "/league/:leagueId/weekly-recap/:week",
  "/league/:leagueId/hot-dogs",
  "/league/:leagueId/llws",
  // NOT /league/:leagueId/newsletters — the discovery page is an entry point
  // from the platform login flows, where "back to league home" makes no sense.
  "/submit/:leagueId",
  "/newsletter-submit/:leagueId",
  "/bylaws/:leagueId",
  "/leaderboards/:leagueId",
  "/survivorHome/:leagueId",
  "/survivor/:leagueId",
  "/newsletter/:leagueId/:issue",
];

function LeagueBackBar(): React.ReactElement | null {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const fromFeed = (state as { fromFeed?: string } | null)?.fromFeed;

  // League home or parameterless submit page → back to the unified feed.
  const homeMatch =
    matchPath("/home/:leagueId", pathname) ?? matchPath("/newsletter-submit", pathname);
  if (homeMatch) {
    return (
      <Bar>
        <BackLink type="button" onClick={() => navigate(fromFeed || "/")}>
          <ArrowLeft size={14} />
          Feed
        </BackLink>
      </Bar>
    );
  }

  // Any other league-keyed page → back to the unified feed (preserving filter if navigated from one).
  for (const pattern of LEAGUE_PAGE_PATTERNS) {
    const match = matchPath(pattern, pathname);
    if (match?.params.leagueId) {
      const newsletterId = getSelectedNewsletterId();
      const target = fromFeed || (newsletterId ? `/?source=${newsletterId}` : "/");
      return (
        <Bar>
          <BackLink type="button" onClick={() => navigate(target)}>
            <ArrowLeft size={14} />
            Feed
          </BackLink>
        </Bar>
      );
    }
  }

  return null;
}

export default LeagueBackBar;
