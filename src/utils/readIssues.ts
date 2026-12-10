/**
 * Lightweight localStorage tracker for read feed items.
 * Used to render subtle unread dots on the unified news feed.
 */

const STORAGE_KEY = "tol_read_issues_v1";
const MAX_STORED_IDS = 300;

function loadSet(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveSet(ids: Set<string>): void {
  try {
    const arr = Array.from(ids).slice(-MAX_STORED_IDS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function isItemRead(itemKey: string): boolean {
  return loadSet().has(itemKey);
}

export function markItemRead(itemKey: string): void {
  const set = loadSet();
  if (set.has(itemKey)) return;
  set.add(itemKey);
  saveSet(set);
}

export function markItemsRead(itemKeys: string[]): void {
  if (itemKeys.length === 0) return;
  const set = loadSet();
  let changed = false;
  for (const key of itemKeys) {
    if (!set.has(key)) {
      set.add(key);
      changed = true;
    }
  }
  if (changed) saveSet(set);
}

export function getReadItemKeys(): Set<string> {
  return loadSet();
}
