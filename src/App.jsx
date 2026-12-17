import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, Navigate, Outlet } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider as CustomThemeProvider, useTheme } from "./ThemeContext";
import { ThemeProvider as StyledThemeProvider } from "styled-components";
import { ColorConstants } from "./components/constants/ColorConstants";
import NavBar from "./components/NavBar";
import LeagueBackBar from "./components/LeagueBackBar";
import NewsFeed from "./pages/NewsFeed";
import { createGlobalStyle } from "styled-components";
import styled from "styled-components";
import { Box } from "@mui/material";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./contexts/AuthContext";
import { FeedbackProvider } from "./contexts/FeedbackContext";
import FloatingFeedbackButton from "./components/FloatingFeedbackButton";
import Snowfall from "react-snowfall";

/* Lazy-loaded secondary routes so initial load only pays for the landing feed */
const Login = lazy(() => import("./pages/Login"));
const SleeperLogin = lazy(() => import("./pages/SleeperLogin"));
const EspnLogin = lazy(() => import("./pages/EspnLogin"));
const YahooLogin = lazy(() => import("./pages/YahooLogin"));
const YahooCallback = lazy(() => import("./pages/YahooCallback"));
const Home = lazy(() => import("./pages/Home"));
const News = lazy(() => import("./pages/News"));
const Submit = lazy(() => import("./pages/Submit"));
const NewsletterSubmit = lazy(() => import("./pages/NewsletterSubmit"));
const Bylaws = lazy(() => import("./pages/Bylaws"));
const Newsletter = lazy(() => import("./pages/Newsletter"));
const CommissionerNote = lazy(() => import("./league/commishNote1"));
const Survivor = lazy(() => import("./pages/Survivor"));
const SurvivorHome = lazy(() => import("./pages/SurvivorHome"));
const Profile = lazy(() => import("./pages/Profile"));
const LeagueOverview = lazy(() =>
  import("./pages/LeagueOverview").then((m) => ({ default: m.LeagueOverview }))
);
const RecentActivity = lazy(() => import("./pages/RecentActivity"));
const LeagueHistory = lazy(() => import("./pages/LeagueHistory"));
const LeagueRosters = lazy(() => import("./pages/LeagueRosters"));
const LeagueWeeklyRecap = lazy(() => import("./pages/LeagueWeeklyRecap"));
const LeaderboardsHome = lazy(() => import("./components/leaderboard/LeaderboardsHome"));
const Leaderboard = lazy(() => import("./components/leaderboard/Leaderboard"));
const OverallLeaderboard = lazy(() => import("./components/leaderboard/OverallLeaderboard"));
const HotDogs = lazy(() => import("./pages/hotDogTracker/HotDogTracker"));
const LLWSTracker = lazy(() => import("./pages/llwsTracker/LLWSTracker"));
const LeagueNewsletters = lazy(() => import("./pages/LeagueNewsletters"));
const NewsletterSettings = lazy(() => import("./pages/NewsletterSettings"));
// Lazy-loaded: the builder pulls in Tiptap (~150KB) — only editors pay for it
const IssueBuilder = lazy(() => import("./pages/IssueBuilder"));
const IssueReader = lazy(() => import("./pages/IssueReader"));

const BackgroundWrapper = styled.div`
  background: ${({ $background }) => $background};
  min-height: 100vh;
`;

const GlobalStyle = createGlobalStyle`
  body {
    background-color: ${({ theme }) => theme.background};
    color: ${({ theme }) => theme.text};
  }

  h1, h2, h3, h4, h5, h6 {
    color: ${({ theme }) => theme.text};
  }

  a {
    color: ${({ theme }) => theme.link};
  }
`;

const ThemeWithStyledThemeProvider = () => {
  const { theme } = useTheme();
  const currentTheme = ColorConstants[theme];

  const isWinterMonth = () => {
    const month = new Date().getMonth();
    return month === 11 || month === 0;
  };

  return (
    <StyledThemeProvider theme={currentTheme}>
      <GlobalStyle />
      <BackgroundWrapper $background={currentTheme.background}>
        <BrowserRouter>
          <FeedbackProvider>
            {isWinterMonth() && (
              <Snowfall
                style={{
                  position: "fixed",
                  width: "100vw",
                  height: "100vh",
                  zIndex: 9999,
                }}
              />
            )}
            <NavBar />
            <Box sx={{ paddingTop: "64px" }}>
              <LeagueBackBar />
              <AppRoutes />
            </Box>
            <FloatingFeedbackButton />
          </FeedbackProvider>
        </BrowserRouter>
      </BackgroundWrapper>
    </StyledThemeProvider>
  );
};

// This component will render its children (the matched route) if authenticated
const ProtectedLayout = () => {
  return <Outlet />; // This renders the matched child route
};

const AppRoutes = () => {
  return (
    <Suspense fallback={<div style={{ textAlign: "center", padding: 40 }}>Loading…</div>}>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<Login />} />
        <Route path="/sleeper-login" element={<SleeperLogin />} />
        <Route path="/espn-login" element={<EspnLogin />} />
        <Route path="/yahoo-login" element={<YahooLogin />} />
        <Route path="/yahoo-callback" element={<YahooCallback />} />
        <Route path="/" element={<NewsFeed />} />
        <Route path="/league-picker" element={<Navigate to="/" replace />} />

        {/* Public routes - no auth required */}
        <Route path="/home/:leagueId" element={<Home />} />
        <Route path="/news" element={<News />} />
        <Route path="/submit/:leagueId" element={<Submit />} />
        <Route path="/newsletter-submit" element={<NewsletterSubmit />} />
        <Route path="/newsletter-submit/:leagueId" element={<NewsletterSubmit />} />
        <Route path="/bylaws/:leagueId" element={<Bylaws />} />
        <Route path="/newsletter/:leagueId/:issue" element={<Newsletter />} />
        <Route path="/leaderboards/:leagueId" element={<LeaderboardsHome />} />
        <Route path="/leaderboard/:leaderboardId" element={<Leaderboard />} />
        <Route path="/leaderboard/overall" element={<OverallLeaderboard />} />
        <Route path="/league/commishNote1" element={<CommissionerNote />} />
        <Route path="/league/:leagueId/league-overview" element={<LeagueOverview />} />
        <Route path="/league/:leagueId/recent-activity" element={<RecentActivity />} />
        <Route path="/league/:leagueId/league-history" element={<LeagueHistory />} />
        <Route path="/league/:leagueId/league-rosters" element={<LeagueRosters />} />
        <Route path="/league/:leagueId/weekly-recap/:week" element={<LeagueWeeklyRecap />} />
        <Route path="/league/:leagueId/hot-dogs" element={<HotDogs />} />
        <Route path="/league/:leagueId/llws" element={<LLWSTracker />} />
        <Route path="/league/:leagueId/newsletters" element={<LeagueNewsletters />} />
        <Route path="/n/:newsletterId" element={<NewsFeed />} />
        <Route path="/n/:newsletterId/settings" element={<NewsletterSettings />} />
        <Route path="/n/:newsletterId/builder" element={<IssueBuilder />} />
        <Route path="/n/:newsletterId/issue/:issueId" element={<IssueReader />} />

        {/* Protected routes - auth required */}
        <Route
          element={
            <ProtectedRoute>
              <ProtectedLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/survivorHome/:leagueId" element={<SurvivorHome />} />
          <Route path="/survivor/:leagueId" element={<Survivor />} />
          <Route path="/profile" element={<Profile />} />
        </Route>

        {/* Fallback route */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

const App = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000, // 5 minutes
        gcTime: 10 * 60 * 1000, // 10 minutes (formerly cacheTime)
      },
    },
  });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CustomThemeProvider>
          <ThemeWithStyledThemeProvider />
        </CustomThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

export default App;
