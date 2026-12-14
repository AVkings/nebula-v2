import type {
  AccountProfile,
  AmbientConfig,
  CustomPlaylist,
  ListeningHistoryEntry,
  NimbusPreferences,
  SavedLinkPlaylist,
  SpotifyTrack,
  UserTasteProfile,
} from '../types/nimbus';
import { LYRIC_THEMES } from '../lyrics/lyricThemes';
import { createDefaultTasteProfile } from '../utils/tasteAlgorithm';

/** Bump when a stored preference field changes shape. */
export const PREFERENCES_SCHEMA_VERSION = 2;

// Older builds kept these three settings under their own keys. They are read
// once here so an existing listener keeps their theme, sync offset and panel
// state after this upgrade — then the preferences document owns them.
const LEGACY_LYRIC_THEME_KEY = 'nebula_lyric_theme_v2';
const LEGACY_LYRIC_OFFSET_KEY = 'nebula_lyric_offset_v1';

export const PREFERENCES_STORAGE_KEY = 'cozyspin_preferences_v2';
export const ACCOUNT_PROFILE_STORAGE_KEY = 'cozyspin_account_profile_v1';
export const LISTENING_HISTORY_STORAGE_KEY = 'cozyspin_listening_history_v1';
export const SAVED_LINK_PLAYLISTS_STORAGE_KEY = 'cozyspin_saved_link_playlists_v1';
export const LIKED_TRACKS_STORAGE_KEY = 'cozyspin_liked_tracks_v1';
export const CUSTOM_PLAYLISTS_STORAGE_KEY = 'cozyspin_custom_playlists_v1';
export const PINNED_PLAYLISTS_STORAGE_KEY = 'cozyspin_pinned_playlists_v1';
export const TASTE_PROFILE_STORAGE_KEY = 'nimbus_taste_profile_v1';

const HISTORY_CAP = 200;
const SAVED_LINKS_CAP = 20;
const LIKED_TRACKS_CAP = 100;
const CUSTOM_PLAYLISTS_CAP = 30;
const PINNED_PLAYLISTS_CAP = 40;

const MEDIA_DB_NAME = 'cozyspin_media_db';
const MEDIA_STORE_NAME = 'backgrounds';
const ACTIVE_BG_KEY = 'active_custom_bg';

export const DEFAULT_AMBIENT_CONFIG: AmbientConfig = {
  sceneId: 'cloud-daylight',
  timeAroma: 'auto',
  scrimOpacity: 0.24,
  backdropBlur: 1,
  kenBurnsMotion: true,
  particleType: 'none',
  particleDensity: 45,
  rainLevel: 0,
  vinylLevel: 0,
  hearthLevel: 0,
};

export const DEFAULT_PREFERENCES: NimbusPreferences = {
  schemaVersion: PREFERENCES_SCHEMA_VERSION,
  theme: 'cloud',
  adBlockerMode: 'auto',
  muteWhileManualWaiting: true,
  adsBlockedTotal: 0,
  ambient: DEFAULT_AMBIENT_CONFIG,
  lyricTheme: 'code',
  lyricOffsetMs: 0,
  libraryOpen: true,
  volume: 0.75,
  autoCycleLyrics: false,
};

export const DEFAULT_ACCOUNT_PROFILE: AccountProfile = {
  displayName: 'Sky Listener',
  connected: false,
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Silently ignore quota or storage access errors
  }
}

function readLegacyString(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readLegacyNumber(key: string): number | null {
  const raw = readLegacyString(key);
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function clampLyricOffset(ms: number): number {
  return Math.max(-3000, Math.min(3000, Math.round(ms || 0)));
}

export function clampVolume(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.75));
}

function isLyricTheme(value: unknown): value is NimbusPreferences['lyricTheme'] {
  return LYRIC_THEMES.some((theme) => theme.id === value);
}

/**
 * One versioned document for every user setting. Old standalone keys are
 * migrated on read, so a returning listener keeps their theme and offsets.
 */
export function loadPreferences(): NimbusPreferences {
  const stored = safeReadJson<Partial<NimbusPreferences>>(PREFERENCES_STORAGE_KEY, {});
  const legacyTheme = readLegacyString(LEGACY_LYRIC_THEME_KEY);
  const legacyOffset = readLegacyNumber(LEGACY_LYRIC_OFFSET_KEY);

  const lyricTheme = isLyricTheme(stored.lyricTheme)
    ? stored.lyricTheme
    : isLyricTheme(legacyTheme)
      ? legacyTheme
      : DEFAULT_PREFERENCES.lyricTheme;

  return {
    ...DEFAULT_PREFERENCES,
    ...stored,
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    ambient: {
      ...DEFAULT_AMBIENT_CONFIG,
      ...(stored.ambient ?? {}),
    },
    lyricTheme,
    lyricOffsetMs: clampLyricOffset(stored.lyricOffsetMs ?? legacyOffset ?? 0),
    libraryOpen: stored.libraryOpen ?? DEFAULT_PREFERENCES.libraryOpen,
    volume: clampVolume(stored.volume ?? DEFAULT_PREFERENCES.volume),
    autoCycleLyrics: Boolean(stored.autoCycleLyrics),
  };
}

export function savePreferences(prefs: NimbusPreferences): void {
  safeWriteJson(PREFERENCES_STORAGE_KEY, {
    ...prefs,
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    lyricOffsetMs: clampLyricOffset(prefs.lyricOffsetMs),
    volume: clampVolume(prefs.volume),
  });
}

export function loadAccountProfile(): AccountProfile {
  const stored = safeReadJson<Partial<AccountProfile>>(ACCOUNT_PROFILE_STORAGE_KEY, {});
  return {
    ...DEFAULT_ACCOUNT_PROFILE,
    ...stored,
  };
}

export function saveAccountProfile(profile: AccountProfile): void {
  safeWriteJson(ACCOUNT_PROFILE_STORAGE_KEY, profile);
}

export function loadListeningHistory(): ListeningHistoryEntry[] {
  const list = safeReadJson<ListeningHistoryEntry[]>(LISTENING_HISTORY_STORAGE_KEY, []);
  return Array.isArray(list) ? list.slice(0, HISTORY_CAP) : [];
}

export function appendListeningHistory(
  current: ListeningHistoryEntry[],
  track: SpotifyTrack,
): ListeningHistoryEntry[] {
  const entry: ListeningHistoryEntry = {
    id: `${track.id}_${Date.now()}`,
    track,
    playedAt: Date.now(),
  };
  const next = [entry, ...current].slice(0, HISTORY_CAP);
  safeWriteJson(LISTENING_HISTORY_STORAGE_KEY, next);
  return next;
}

export function clearListeningHistory(): void {
  safeWriteJson(LISTENING_HISTORY_STORAGE_KEY, []);
}

export function loadSavedLinkPlaylists(): SavedLinkPlaylist[] {
  const list = safeReadJson<SavedLinkPlaylist[]>(SAVED_LINK_PLAYLISTS_STORAGE_KEY, []);
  return Array.isArray(list) ? list.slice(0, SAVED_LINKS_CAP) : [];
}

export function saveSavedLinkPlaylists(items: SavedLinkPlaylist[]): SavedLinkPlaylist[] {
  const capped = items.slice(0, SAVED_LINKS_CAP);
  safeWriteJson(SAVED_LINK_PLAYLISTS_STORAGE_KEY, capped);
  return capped;
}

export function loadLikedTracks(): SpotifyTrack[] {
  const list = safeReadJson<SpotifyTrack[]>(LIKED_TRACKS_STORAGE_KEY, []);
  return Array.isArray(list) ? list.slice(0, LIKED_TRACKS_CAP) : [];
}

export function saveLikedTracks(tracks: SpotifyTrack[]): SpotifyTrack[] {
  const capped = tracks.slice(0, LIKED_TRACKS_CAP);
  safeWriteJson(LIKED_TRACKS_STORAGE_KEY, capped);
  return capped;
}

export function loadCustomPlaylists(): CustomPlaylist[] {
  const list = safeReadJson<CustomPlaylist[]>(CUSTOM_PLAYLISTS_STORAGE_KEY, []);
  return Array.isArray(list) ? list.slice(0, CUSTOM_PLAYLISTS_CAP) : [];
}

export function saveCustomPlaylists(playlists: CustomPlaylist[]): CustomPlaylist[] {
  const capped = playlists.slice(0, CUSTOM_PLAYLISTS_CAP);
  safeWriteJson(CUSTOM_PLAYLISTS_STORAGE_KEY, capped);
  return capped;
}

export function loadPinnedPlaylistIds(): string[] {
  const list = safeReadJson<string[]>(PINNED_PLAYLISTS_STORAGE_KEY, []);
  return Array.isArray(list) ? list.slice(0, PINNED_PLAYLISTS_CAP) : [];
}

export function savePinnedPlaylistIds(ids: string[]): string[] {
  const unique = Array.from(new Set(ids)).slice(0, PINNED_PLAYLISTS_CAP);
  safeWriteJson(PINNED_PLAYLISTS_STORAGE_KEY, unique);
  return unique;
}

export function loadTasteProfile(): UserTasteProfile {
  const defaults = createDefaultTasteProfile();
  const stored = safeReadJson<Partial<UserTasteProfile>>(TASTE_PROFILE_STORAGE_KEY, {});
  return {
    ...defaults,
    ...stored,
    artistWeights: stored.artistWeights ?? {},
    vibeWeights: stored.vibeWeights ?? {},
    keywordWeights: stored.keywordWeights ?? {},
    trackStats: stored.trackStats ?? {},
    recentTrackIds: Array.isArray(stored.recentTrackIds)
      ? stored.recentTrackIds.slice(0, 36)
      : [],
  };
}

export function saveTasteProfile(profile: UserTasteProfile): UserTasteProfile {
  safeWriteJson(TASTE_PROFILE_STORAGE_KEY, profile);
  return profile;
}

export interface StoredCustomBackground {
  blob: Blob;
  mimeType: string;
  name: string;
  updatedAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const request = window.indexedDB.open(MEDIA_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
          db.createObjectStore(MEDIA_STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function saveCustomBackgroundBlob(
  file: File,
): Promise<StoredCustomBackground | null> {
  try {
    const db = await openMediaDb();
    const record: StoredCustomBackground = {
      blob: file,
      mimeType: file.type || 'image/jpeg',
      name: file.name || 'custom-sky',
      updatedAt: Date.now(),
    };
    return await new Promise((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.put(record, ACTIVE_BG_KEY);
      req.onsuccess = () => resolve(record);
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function loadCustomBackgroundBlob(): Promise<StoredCustomBackground | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readonly');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.get(ACTIVE_BG_KEY);
      req.onsuccess = () => {
        const result = req.result as StoredCustomBackground | undefined;
        resolve(result ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function clearCustomBackgroundBlob(): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(MEDIA_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.delete(ACTIVE_BG_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore storage errors
  }
}
