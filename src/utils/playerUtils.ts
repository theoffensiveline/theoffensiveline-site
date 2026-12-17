export interface TrimmedSleeperPlayer {
  full_name?: string | null;
  position?: string | null;
  fantasy_positions?: string[] | null;
  team?: string | null;
  espn_id?: number | string | null;
  yahoo_id?: number | string | null;
}

let _sleeperPlayersCache: Record<string, TrimmedSleeperPlayer> | null = null;
let _sleeperPlayersPromise: Promise<Record<string, TrimmedSleeperPlayer>> | null = null;
let _espnToSleeperIdCache: Record<string, string> | null = null;
let _yahooToSleeperIdCache: Record<string, string> | null = null;

/**
 * Lazily load and cache the trimmed Sleeper player map on first use.
 */
export async function loadSleeperPlayers(): Promise<Record<string, TrimmedSleeperPlayer>> {
  if (_sleeperPlayersCache) return _sleeperPlayersCache;
  if (!_sleeperPlayersPromise) {
    _sleeperPlayersPromise = import(
      /* webpackChunkName: "sleeper-players" */ "./api/sleeper_players.json"
    )
      .then((mod) => {
        const data = ((mod as { default?: Record<string, TrimmedSleeperPlayer> }).default ??
          mod) as Record<string, TrimmedSleeperPlayer>;
        _sleeperPlayersCache = data;
        return data;
      })
      .catch((err) => {
        _sleeperPlayersPromise = null;
        throw err;
      });
  }
  return _sleeperPlayersPromise;
}

/**
 * Lazily build and cache the ESPN player ID → Sleeper player ID reverse map.
 */
export async function getEspnToSleeperId(): Promise<Record<string, string>> {
  if (_espnToSleeperIdCache) return _espnToSleeperIdCache;
  const players = await loadSleeperPlayers();
  const map: Record<string, string> = {};
  for (const [sleeperId, player] of Object.entries(players)) {
    if (player.espn_id != null) {
      map[String(player.espn_id)] = sleeperId;
    }
  }
  _espnToSleeperIdCache = map;
  return map;
}

/**
 * Lazily build and cache the Yahoo player ID → Sleeper player ID reverse map.
 */
export async function getYahooToSleeperId(): Promise<Record<string, string>> {
  if (_yahooToSleeperIdCache) return _yahooToSleeperIdCache;
  const players = await loadSleeperPlayers();
  const map: Record<string, string> = {};
  for (const [sleeperId, player] of Object.entries(players)) {
    if (player.yahoo_id != null) {
      map[String(player.yahoo_id)] = sleeperId;
    }
  }
  _yahooToSleeperIdCache = map;
  return map;
}

/**
 * Reset lazy caches (intended for unit tests only).
 */
export function _resetPlayerUtilsCacheForTests(): void {
  _sleeperPlayersCache = null;
  _sleeperPlayersPromise = null;
  _espnToSleeperIdCache = null;
  _yahooToSleeperIdCache = null;
}

/*
 * Get player photo URL.
 * Pass isEspn=true for ESPN leagues so unmapped players (whose IDs are raw
 * ESPN numeric IDs not present in sleeperPlayers) get the ESPN CDN photo.
 * Mapped ESPN/Yahoo players already use Sleeper IDs and continue using Sleeper CDN.
 * Pass espnTeamAbbrev (e.g. "buf") for ESPN DEF entries to use the NFL team
 * logo CDN instead of the player headshot CDN.
 */
export const getPlayerPhoto = (
  playerId: string,
  isEspn?: boolean,
  espnTeamAbbrev?: string
): string => {
  if (espnTeamAbbrev) {
    return `https://a.espncdn.com/i/teamlogos/nfl/500/${espnTeamAbbrev}.png`;
  }
  if (/^\d+$/.test(playerId)) {
    if (isEspn && !_sleeperPlayersCache?.[playerId]) {
      return `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${playerId}.png&w=350&h=254`;
    }
    return `https://sleepercdn.com/content/nfl/players/${playerId}.jpg`;
  }
  return `https://sleepercdn.com/images/team_logos/nfl/${playerId.toLowerCase()}.png`;
};

/** Get position sort order for consistent player sorting. */
export const getPositionSortOrder = (position: string | null): number => {
  const positionOrder: { [key: string]: number } = {
    QB: 1,
    RB: 2,
    WR: 3,
    TE: 4,
    K: 5,
    DEF: 6,
  };
  return position ? positionOrder[position] || 99 : 99;
};

/** Sort players by their positions. */
export const sortPlayersByPosition = (
  playerIds: string[],
  playerMap: Record<string, { position: string | null }>
): string[] => {
  return [...playerIds].sort(
    (a, b) =>
      getPositionSortOrder(playerMap[a]?.position) - getPositionSortOrder(playerMap[b]?.position)
  );
};
