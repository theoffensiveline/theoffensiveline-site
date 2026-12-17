/*
 * Refresh or trim src/utils/api/sleeper_players.json.
 *
 * Usage:
 *   node scripts/refresh-sleeper-players.js          # fetch from Sleeper API & trim
 *   node scripts/refresh-sleeper-players.js --local  # trim existing local JSON in-place
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const TARGET_PATH = path.resolve(__dirname, "../src/utils/api/sleeper_players.json");
const SLEEPER_PLAYERS_URL = "https://api.sleeper.app/v1/players/nfl";
const KEEP_FIELDS = [
  "full_name",
  "position",
  "fantasy_positions",
  "team",
  "espn_id",
  "yahoo_id",
];

function trimSleeperPlayers(raw) {
  const trimmed = {};
  for (const [id, player] of Object.entries(raw)) {
    if (!player || typeof player !== "object") continue;
    const entry = {};
    for (const field of KEEP_FIELDS) {
      if (player[field] !== undefined && player[field] !== null) {
        entry[field] = player[field];
      }
    }
    trimmed[id] = entry;
  }
  return trimmed;
}

async function loadRawPlayers(useLocal) {
  if (useLocal) {
    return JSON.parse(fs.readFileSync(TARGET_PATH, "utf8"));
  }
  const response = await fetch(SLEEPER_PLAYERS_URL);
  if (!response.ok) {
    throw new Error(`Sleeper API returned ${response.status} ${response.statusText}`);
  }
  return response.json();
}

async function main() {
  const useLocal = process.argv.includes("--local");
  const raw = await loadRawPlayers(useLocal);
  const trimmed = trimSleeperPlayers(raw);
  const serialized = JSON.stringify(trimmed);
  fs.writeFileSync(TARGET_PATH, serialized, "utf8");

  const rawBytes = Buffer.byteLength(serialized, "utf8");
  const gzBytes = zlib.gzipSync(serialized).length;
  const count = Object.keys(trimmed).length;
  console.log(
    `Wrote ${count} players to ${path.relative(process.cwd(), TARGET_PATH)} (${(
      rawBytes / 1048576
    ).toFixed(2)} MB raw, ${(gzBytes / 1024).toFixed(1)} KB gzipped)`
  );
}

main().catch((err) => {
  console.error("Failed to refresh sleeper_players.json:", err);
  process.exit(1);
});
