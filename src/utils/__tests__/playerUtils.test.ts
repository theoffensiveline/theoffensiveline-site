import {
  _resetPlayerUtilsCacheForTests,
  getEspnToSleeperId,
  getPlayerPhoto,
  getYahooToSleeperId,
  loadSleeperPlayers,
  sortPlayersByPosition,
} from "../playerUtils";

describe("playerUtils", () => {
  beforeEach(() => {
    _resetPlayerUtilsCacheForTests();
  });

  it("lazily loads sleeper players and caches subsequent calls", async () => {
    const first = await loadSleeperPlayers();
    const second = await loadSleeperPlayers();
    expect(first).toBe(second);
    expect(Object.keys(first).length).toBeGreaterThan(1000);
    expect(first["HOU"]).toMatchObject({ position: "DEF", team: "HOU" });
  });

  it("builds ESPN and Yahoo reverse ID maps lazily", async () => {
    const espnMap = await getEspnToSleeperId();
    const yahooMap = await getYahooToSleeperId();
    expect(espnMap["15299"]).toBe("1");
    expect(yahooMap["26154"]).toBe("1");
    expect(await getEspnToSleeperId()).toBe(espnMap);
    expect(await getYahooToSleeperId()).toBe(yahooMap);
  });

  it("resolves player photos for Sleeper, ESPN, and DEF entries", async () => {
    expect(getPlayerPhoto("HOU")).toBe("https://sleepercdn.com/images/team_logos/nfl/hou.png");
    expect(getPlayerPhoto("1234", true, "buf")).toBe(
      "https://a.espncdn.com/i/teamlogos/nfl/500/buf.png"
    );
    expect(getPlayerPhoto("99999999", true)).toBe(
      "https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/99999999.png&w=350&h=254"
    );

    await loadSleeperPlayers();
    expect(getPlayerPhoto("1", true)).toBe("https://sleepercdn.com/content/nfl/players/1.jpg");
    expect(getPlayerPhoto("1", false)).toBe("https://sleepercdn.com/content/nfl/players/1.jpg");
  });

  it("sorts players in standard positional order", () => {
    const playerMap = {
      p_unk: { position: null },
      p_def: { position: "DEF" },
      p_k: { position: "K" },
      p_te: { position: "TE" },
      p_wr: { position: "WR" },
      p_rb: { position: "RB" },
      p_qb: { position: "QB" },
    };
    const sorted = sortPlayersByPosition(
      ["p_unk", "p_def", "p_te", "p_k", "p_wr", "p_qb", "p_rb"],
      playerMap
    );
    expect(sorted).toEqual(["p_qb", "p_rb", "p_wr", "p_te", "p_k", "p_def", "p_unk"]);
  });
});
