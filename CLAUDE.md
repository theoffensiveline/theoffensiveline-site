# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

The Offensive Line is a fantasy football league website built with React. It features weekly newsletters, league standings, survivor pools, leaderboards, and hot dog tracker functionality. The site uses Firebase for authentication and data storage, Sleeper and ESPN APIs for fantasy football data, and is deployed to Firebase Hosting.

## Quick Start for New Sessions

Before starting any work, read these files in order:

- aigen/pair_programming.md - Our workflow process for iterative development
- aigen/technical_considerations.md - Lessons learned and implementation decisions

## Development Commands

```bash
# Install dependencies
pnpm install

# Start development server (opens on localhost:3000)
pnpm start

# Run all tests once (CI=true is required — without it jest enters watch mode)
CI=true pnpm test

# Run a subset by filename pattern (positional regex arg, passed through to jest)
CI=true pnpm test espnTrim

# Do NOT use `pnpm test -- --testPathPattern=...` — pnpm mangles the forwarded
# flag into react-scripts' config arg, jest rejects the testPattern, and every
# suite runs and fails. Use the positional form above instead.

# Lint, type-check, and verify formatting (all run in CI — must pass before committing)
pnpm lint
pnpm typecheck
pnpm format:check

# Enable per-section performance timing in dev server (sections >200ms emit console.warn)
REACT_APP_NEWSLETTER_PERF=1 pnpm start
```

## Deployment

The site is deployed to Firebase Hosting. Firebase rewrites all routes to `/index.html` for client-side routing.

## Architecture Overview

### Core Application Structure

- `AuthContext.tsx`: Firebase Google authentication and user profiles
- `ThemeContext.tsx`: Light/dark theme switching (persisted to localStorage)
- All routes defined in [App.jsx](src/App.jsx) using `react-router-dom`, protected with `<ProtectedRoute>`
- Most routes include a `:leagueId` parameter; pages are in `/src/pages/`
- Uses `@tanstack/react-query` for server state, React Context for auth/theme

### Data Sources & APIs

**Firebase:**

- Configuration in [firebase.js](src/firebase.js)
- Firestore used for: user profiles, survivor pool picks, hot dog tracking, ESPN proxy URL
- Google Auth for authentication

**Multi-Platform Fantasy API:**

All compute functions import from [src/utils/api/FantasyAPI.ts](src/utils/api/FantasyAPI.ts), which routes to the correct platform based on league ID prefix. Do **not** import directly from `SleeperAPI.ts` or `ESPNAdapter.ts` in compute utilities.

- Sleeper league IDs: plain numeric string (e.g., `123456`)
- ESPN league IDs: prefixed with `espn_` (e.g., `espn_123456`)

**Sleeper API:**

- [src/utils/api/SleeperAPI.ts](src/utils/api/SleeperAPI.ts) — raw fetchers with in-flight deduplication and Firestore-backed persistent caching
- [src/utils/api/platformCache.ts](src/utils/api/platformCache.ts) — platform-agnostic Firestore cache helpers (`readCache`, `readCacheWithTtl`, `writeCache`, `cacheKey`); shared across all adapters
- Player data cached in [sleeper_players.json](src/utils/api/sleeper_players.json) (trimmed to needed fields via `pnpm players:refresh` and lazily loaded via [src/utils/playerUtils.ts](src/utils/playerUtils.ts))
- Functions: `getLeague`, `getRosters`, `getMatchups`, `getTransactions`, `getPlayoffBracket`
- **Cache strategy:** Completed weeks (matchups, transactions) cached permanently in Firestore (`/apiCache` collection); stable endpoints (league, users, rosters, bracket) use 1-hour TTL; current week bypasses cache but falls back to stale cache on rate-limit errors. Current NFL week cached in-memory for 5 minutes.

**ESPN API:**

- [src/utils/api/ESPNApi.ts](src/utils/api/ESPNApi.ts) — raw ESPN API fetchers with in-flight deduplication
- [src/utils/api/ESPNAdapter.ts](src/utils/api/ESPNAdapter.ts) — translates ESPN responses to Sleeper-compatible types so all compute utilities work unchanged
- [src/utils/espnCredentials.ts](src/utils/espnCredentials.ts) — localStorage management for `espn_s2` / `SWID` cookies
- [src/pages/EspnLogin.tsx](src/pages/EspnLogin.tsx) — multi-step league entry flow (public or private with cookie auth)
- [proxy-service/api/espn.js](proxy-service/api/espn.js) — server-side Vercel proxy that sets Cookie headers for private league requests (browsers can't set Cookie directly)
- Type definitions in [src/types/espnTypes.ts](src/types/espnTypes.ts)
- Player photo/headshot helpers in [src/utils/playerUtils.ts](src/utils/playerUtils.ts) (`getPlayerPhoto` handles ESPN CDN vs Sleeper fallback)
- **Limitations**: transactions and player projections are not available via the ESPN public API

**Private ESPN League Auth Flow:**

```
User enters espn_s2 + SWID → saved to localStorage
→ ESPNApi fetches proxy URL from Firestore (config/discord.webhookServiceUrl)
→ POST to proxy-service with { url, espn_s2, swid }
→ Proxy adds Cookie header → ESPN Private API
```

**Discord Integration:**

- Serverless proxy in `/discord-webhook-service`, deployed to Vercel
- Used via [src/utils/api/discord.js](src/utils/api/discord.js)

### Newsletter System

**Dynamic newsletters (#103/#84)** — the multi-league system replacing the legacy archive below:

- Newsletter entity at `/newsletters/{id}` in Firestore (seasons, features, editor); pages: `/n/:newsletterId` (seasons index, [NewsletterHome.tsx](src/pages/NewsletterHome.tsx)), `/n/:id/settings` (editor management), `/n/:id/builder` ([IssueBuilder.tsx](src/pages/IssueBuilder.tsx)), `/n/:id/issue/:issueId` (reader)
- Issues live at `/newsletters/{id}/issues/{issueId}` — weekly (`{season}_w{NN}`) and ad-hoc (`{season}_x{millis}`) forms; computed sections render live via [sectionRegistry.tsx](src/components/newsletter/sectionRegistry.tsx) (append-only); the selected newsletter's issues render on the per-season league home ([Home.jsx](src/pages/Home.jsx))
- CRUD in [firestoreCrud.ts](src/services/firestoreCrud.ts); rules in [firestore.rules](firestore.rules) are the only backend validation

**Legacy hand-written archive** (frozen; The Offensive Line + Walter Picks only):

- Located in `/src/newsletters/` organized by year (2023, 2024, 2025)
- Each newsletter is a folder with a main component + JSON data files
- Each newsletter exports `newsDate` and `articles` array (or default object with `newsDate`, `articles`, optional `meta`)
- Articles are React components rendered in masonry layout via [Newsletter.jsx](src/pages/Newsletter.jsx)
- Newsletter components imported in [Home.jsx](src/pages/Home.jsx) for navigation
- Data JSON files generated from the separate `ff-data-analytics` R repository (`main.R` for regular season, `end_of_season_recap.R` for recap)
- Styled components in [src/components/newsletters/](src/components/newsletters/): `newsStyles.jsx`, `chartStyles.jsx`, `tableStyles.jsx`
- See [src/newsletters/README.md](src/newsletters/README.md) for the full creation guide

### Newsletter Compute Utilities

All utilities live in [src/utils/newsletter/](src/utils/newsletter/) with signature `(leagueId: string, week: number) → Promise<T>`. Orchestrated in parallel by `useNewsletterData` in [src/hooks/useNewsletterData.ts](src/hooks/useNewsletterData.ts).

| Utility                   | Output Type           | Primary UI Consumer                                     |
| ------------------------- | --------------------- | ------------------------------------------------------- |
| `computeWeeklyAwards`     | `WeeklyAward[]`       | AwardsGridV2                                            |
| `computeLeaderboard`      | `LeaderboardData[]`   | LeaderboardTable                                        |
| `computeStarters`         | `StartersData[]`      | StartersTable                                           |
| `computeEfficiency`       | `EfficiencyData[]`    | EfficiencyChart                                         |
| `computeBestBall`         | `BestBallData[]`      | BestBallTable                                           |
| `computeMedian`           | `MedianData[]`        | MedianTable                                             |
| `computePowerRankings`    | `PowerRankingsData[]` | PowerRankingsTable                                      |
| `computePlayoffStandings` | `PlayoffTableData[]`  | PlayoffStandingsTable                                   |
| `computeSchedule`         | `ScheduleData`        | ScheduleMatrix                                          |
| `computeMatchupData`      | `MatchupData[]`       | StackedHistogram, WeeklyScoringChart, WeeklyMarginTable |
| `computeTradeVolume`      | `TradeVolumeSeason[]` | CumulativeTradesChart (Sleeper only; walks `previous_league_id`) |

Multi-week utilities fetch all weeks 1–N in a single `Promise.all`. The in-flight cache in both `SleeperAPI.ts` and `ESPNApi.ts` ensures concurrent identical requests share one HTTP request.

Tests live in [src/utils/newsletter/\_\_tests\_\_/](src/utils/newsletter/__tests__/) and fixtures in [src/utils/newsletter/testFixtures/](src/utils/newsletter/testFixtures/) (outside `__tests__` so Jest doesn't treat them as test suites).

See [docs/newsletter-data-flow.md](docs/newsletter-data-flow.md) for a full architecture diagram.

### Theming & Styling

- Uses `styled-components` throughout; theme accessed via `useTheme()` hook
- Color system defined in [ColorConstants.ts](src/components/constants/ColorConstants.ts)
- Background: `#ECECDF` (Alabaster) light / data viz gradient: `#FF3366` → `#20A4F4`
- See [STYLE.md](STYLE.md) for full palette and guidelines

## Common Tasks

### Adding a New Page

1. Create component in `/src/pages/`
2. Add route in [App.jsx](src/App.jsx) within `<ProtectedRoute>` (or outside for public pages)
3. Add navigation link in [NavBar.tsx](src/components/NavBar.tsx) if needed

### Working with Firestore

- Import `db` from [firebase.js](src/firebase.js)
- Use Firestore v9 modular API: `collection`, `doc`, `getDoc`, `setDoc`, `updateDoc`, `query`, etc.
- See [src/utils/survivorUtils.ts](src/utils/survivorUtils.ts) for examples

### Database Backup & Restore

- `pnpm db:backup` / `pnpm db:restore` / `pnpm db:validate` — Node-only scripts in `scripts/`, targeting the emulator when `FIRESTORE_EMULATOR_HOST` is set, otherwise production via ADC
- Full setup, workflows, and safety rails: [docs/database-backup.md](docs/database-backup.md)
- After changing anything in `scripts/`, run `pnpm db:roundtrip-test` against the dev emulator

## File Naming Conventions

- Components: PascalCase (`NavBar.tsx`, `LeagueOverview.tsx`)
- Utilities: camelCase (`survivorUtils.ts`, `leaderboardUtils.js`)
- JSON data: camelCase (`leaderboard.json`, `matchupData.json`)

## TypeScript

New files should use `.tsx` for components, `.ts` for utilities. Type definitions in `/src/types/`. Many older components still use `.jsx`.

Comment style: multi-line comments use block comments (`/* ... */`), never consecutive `//` lines. Single `//` is fine for one-liners.

## Special Notes

- Snowfall effect displays in December and January (see [App.jsx:58-74](src/App.jsx#L58-L74))
- The `/news` route loads an external iframe (legacy)
- Discord webhook service is a separate deployable in `/discord-webhook-service`
