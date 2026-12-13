import type { LyricsResult } from '../types/nimbus';

/**
 * Lyrics are tiny JSON documents, so the user's device is the database:
 * a played song is fetched once from LRCLIB and then loads instantly (and
 * offline) on every replay. No account, no server, no manual entry.
 */
const STORAGE_KEY = 'nebula_lyrics_cache_v2';
const MAX_ENTRIES = 150;
const TTL_MS = 1000 * 60 * 60 * 24 * 30;

interface CacheEntry {
  at: number;
  data: LyricsResult;
}

type CacheStore = Record<string, CacheEntry>;

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function readStore(): CacheStore {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CacheStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: CacheStore): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Storage full: keep the newest half and try once more.
    try {
      const entries = Object.entries(store).sort((a, b) => b[1].at - a[1].at);
      const trimmed: CacheStore = Object.fromEntries(
        entries.slice(0, Math.max(10, Math.floor(MAX_ENTRIES / 2))),
      );
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore: caching is best-effort.
    }
  }
}

export function lyricsCacheKey(
  title: string,
  artist: string,
  durationSec: number,
): string {
  return `${artist.trim().toLowerCase()}::${title.trim().toLowerCase()}::${Math.round(
    durationSec || 0,
  )}`;
}

export function readLyricsCache(key: string): LyricsResult | null {
  const store = readStore();
  const hit = store[key];
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    delete store[key];
    writeStore(store);
    return null;
  }
  return hit.data;
}

export function writeLyricsCache(key: string, data: LyricsResult): void {
  if (!data || (!data.lyricsfile && !data.syncedLyrics && !data.plainLyrics)) return;
  const store = readStore();
  store[key] = { at: Date.now(), data };
  const keys = Object.keys(store);
  if (keys.length > MAX_ENTRIES) {
    keys
      .sort((a, b) => store[a].at - store[b].at)
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((k) => delete store[k]);
  }
  writeStore(store);
}
