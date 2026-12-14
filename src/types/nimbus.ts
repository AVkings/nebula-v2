export type ThemeId = 'cloud' | 'mist' | 'daylight';

export type LyricThemeId =
  | 'royal'
  | 'lime'
  | 'book'
  | 'condensed'
  | 'echo'
  | 'beam'
  | 'glow'
  | 'nebula'
  | 'sunset'
  | 'soft'
  | 'retro'
  | 'street'
  | 'map'
  | 'rocket'
  | 'lowpoly'
  | 'paper'
  | 'starburst'
  | 'romance'
  | 'anchor'
  | 'sphere'
  | 'mountain'
  | 'thread'
  | 'anchorword'
  | 'code';

export type AdBlockerMode = 'auto' | 'manual';

export type RepeatMode = 'off' | 'all' | 'one';

export type SearchScope = 'all' | 'creators' | 'official';

export type SleepTimerMode = 'off' | '15' | '30' | '45' | 'end';

export interface AdBlockEvent {
  id: string;
  label: string;
  action: string;
  timestamp: string;
}

export interface AmbientConfig {
  sceneId: string;
  timeAroma?: 'auto' | 'morning' | 'afternoon' | 'evening' | 'night';
  scrimOpacity: number;
  backdropBlur: number;
  kenBurnsMotion: boolean;
  particleType: 'none' | 'drizzle' | 'motes';
  particleDensity: number;
  rainLevel: number;
  vinylLevel: number;
  hearthLevel: number;
}

export interface AccountProfile {
  id?: string;
  displayName: string;
  email?: string;
  product?: 'premium' | 'free' | 'open' | string;
  avatarUrl?: string;
  connected: boolean;
}

export interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  artists: string[];
  artistIds?: string[];
  album: string;
  albumId?: string;
  albumArt?: string;
  durationMs: number;
  previewUrl?: string | null;
  streamUrl?: string | null;
  youtubeVideoId?: string;
  sourceTag?: string;
  metadataSource?: string;
  isLocalFallback?: boolean;
}

export interface SpotifyPlaylist {
  id: string;
  uri: string;
  name: string;
  description?: string;
  imageUrl?: string;
  trackCount: number;
  ownerName?: string;
  tracks?: SpotifyTrack[];
}

export interface SpotifyArtist {
  id: string;
  name: string;
  imageUrl?: string;
  genres?: string[];
  followers?: number;
}

export interface SpotifyCategory {
  id: string;
  name: string;
  imageUrl?: string;
}

export interface SpotifyUserFeed {
  userPlaylists: SpotifyPlaylist[];
  savedAlbums?: SpotifyPlaylist[];
  likedTracks: SpotifyTrack[];
  recentTracks: SpotifyTrack[];
  topTracks: SpotifyTrack[];
  topArtists: SpotifyArtist[];
  categories: SpotifyCategory[];
}

export interface ListeningHistoryEntry {
  id: string;
  track: SpotifyTrack;
  playedAt: number;
}

export interface SavedLinkPlaylist {
  id: string;
  title: string;
  spotifyUrl: string;
  spotifyType: 'track' | 'playlist' | 'album';
  spotifyId: string;
  addedAt: number;
  imageUrl?: string;
  tracks?: SpotifyTrack[];
}

export interface CustomPlaylist {
  id: string;
  name: string;
  createdAt: number;
  tracks: SpotifyTrack[];
}

export interface NimbusPreferences {
  /** Bumped when stored fields change shape, so old saves migrate cleanly. */
  schemaVersion: number;
  theme: ThemeId;
  adBlockerMode: AdBlockerMode;
  muteWhileManualWaiting: boolean;
  adsBlockedTotal: number;
  ambient: AmbientConfig;
  /** Last chosen lyric stage — persisted with the rest of the settings. */
  lyricTheme: LyricThemeId;
  /** Fine sync correction in ms (clamped to ±3000). */
  lyricOffsetMs: number;
  /** Left icon-rail library panel is open. */
  libraryOpen: boolean;
  /** Last playback volume, 0..1. */
  volume: number;
  /** Rotate lyric themes automatically while a song plays. */
  autoCycleLyrics: boolean;
}

export interface LyricWordTiming {
  text: string;
  timeMs: number;
  /** True word end (word-synced sources); falls back to the next word start. */
  endMs?: number;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  /** True line end from word-synced sources (fixes trailing-word rushes). */
  endMs?: number;
  /** Word-level timings from enhanced LRC tags or a word-synced lyrics file. */
  words?: LyricWordTiming[];
}

export interface LyricsResult {
  trackName: string;
  artistName: string;
  /** Track length from the lyrics source (used to match the right edit). */
  duration?: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  /** LRCLIB word-synced lyrics file (YAML) — true per-word timings. */
  lyricsfile?: string | null;
  hasWordSync?: boolean;
  albumName?: string | null;
}

export interface TrackTasteStats {
  plays: number;
  fullListens: number;
  earlySkips: number;
  repeats: number;
  liked: boolean;
  lastPlayedAt: number;
  lastCompletionRatio: number;
}

export interface UserTasteProfile {
  artistWeights: Record<string, number>;
  vibeWeights: Record<string, number>;
  keywordWeights: Record<string, number>;
  trackStats: Record<string, TrackTasteStats>;
  recentTrackIds: string[];
  lastSkippedVibe?: string;
  lastSkippedArtist?: string;
  consecutiveSkips: number;
  smartRadioEnabled: boolean;
  updatedAt: number;
}
