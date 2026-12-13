import { getSpotifyAccessToken } from './nimbusMusicClient';
import type { SpotifyTrack } from '../types/nimbus';

/**
 * Spotify Connect playback via the Web Playback SDK.
 *
 * When the user has connected their Spotify account (and has Premium),
 * tracks play through Spotify's own backend on a virtual device named
 * "Nebula Web Player". That means:
 *  - full-length songs straight from Spotify (no previews, no ads),
 *  - the listen is recorded on the user's Spotify account (devices,
 *    Recently Played, recommendations, stats) — exactly like playing
 *    in the official app.
 * When Connect is unavailable (not connected / no Premium / no match),
 * `playTrackViaSpotifyConnect` returns false and the caller falls back
 * to the regular stream sources.
 */

interface SdkPlaybackState {
  paused: boolean;
  position: number;
  duration: number;
  track_window?: {
    current_track?: { uri?: string; duration_ms?: number };
  };
}

interface SdkPlayer {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, callback: (payload: unknown) => void) => boolean;
  getCurrentState: () => Promise<SdkPlaybackState | null>;
  setVolume: (volume: number) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  togglePlay: () => Promise<void>;
}

interface SpotifySdkWindow extends Window {
  Spotify?: {
    Player: new (options: {
      name: string;
      getOAuthToken: (callback: (token: string) => void) => void;
      volume?: number;
    }) => SdkPlayer;
  };
  onSpotifyWebPlaybackSDKReady?: () => void;
}

export interface ConnectPlaybackState {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  uri: string | null;
  ended: boolean;
}

type Subscriber = (state: ConnectPlaybackState) => void;

const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
const SPOTIFY_TRACK_URI = /^spotify:track:[A-Za-z0-9]{10,40}$/;

let sdkPromise: Promise<boolean> | null = null;
let player: SdkPlayer | null = null;
let playerReadyPromise: Promise<boolean> | null = null;
let deviceId: string | null = null;
let activeUri: string | null = null;
let activeDurationMs = 0;
let endedFiredForUri: string | null = null;
let accountUnavailable = false;
let premiumCache: { tokenKey: string; premium: boolean; at: number } | null = null;
let pollTimer: number | null = null;

const subscribers = new Set<Subscriber>();

function notify(state: ConnectPlaybackState) {
  subscribers.forEach((cb) => {
    try {
      cb(state);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeSpotifyConnect(cb: Subscriber): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function loadSdkScript(): Promise<boolean> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<boolean>((resolve) => {
    const win = window as SpotifySdkWindow;
    if (win.Spotify?.Player) {
      resolve(true);
      return;
    }
    const previous = win.onSpotifyWebPlaybackSDKReady;
    win.onSpotifyWebPlaybackSDKReady = () => {
      previous?.();
      resolve(true);
    };
    if (!document.getElementById('spotify-web-playback-sdk')) {
      const script = document.createElement('script');
      script.id = 'spotify-web-playback-sdk';
      script.src = SDK_URL;
      script.async = true;
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    }
    window.setTimeout(() => resolve(Boolean(win.Spotify?.Player)), 10000);
  });
  return sdkPromise;
}

function handleSdkState(state: SdkPlaybackState | null) {
  if (!state || !activeUri) return;
  const uri = state.track_window?.current_track?.uri;
  if (uri && uri !== activeUri) return; // state for a track we didn't start

  const durationMs =
    state.duration || state.track_window?.current_track?.duration_ms || activeDurationMs;
  const positionMs = state.position ?? 0;
  const isPlaying = !state.paused && positionMs < durationMs;

  let ended = false;
  if (
    state.paused &&
    durationMs > 0 &&
    positionMs >= durationMs - 800 &&
    endedFiredForUri !== activeUri
  ) {
    ended = true;
    endedFiredForUri = activeUri;
  }

  notify({ isPlaying, positionMs, durationMs, uri: activeUri, ended });
}

async function ensurePlayer(): Promise<SdkPlayer | null> {
  if (player && deviceId) return player;
  if (playerReadyPromise) {
    const ok = await playerReadyPromise;
    return ok ? player : null;
  }

  playerReadyPromise = (async () => {
    const sdkOk = await loadSdkScript();
    if (!sdkOk) return false;
    const win = window as SpotifySdkWindow;
    if (!win.Spotify?.Player) return false;

    if (!player) {
      player = new win.Spotify.Player({
        name: 'Nebula Web Player',
        getOAuthToken: (callback) => {
          void getSpotifyAccessToken().then((token) => callback(token ?? ''));
        },
        volume: 0.75,
      });

      player.addListener('ready', (payload) => {
        const id = (payload as { device_id?: string })?.device_id;
        if (id) deviceId = id;
      });
      player.addListener('not_ready', (payload) => {
        const id = (payload as { device_id?: string })?.device_id;
        if (id && deviceId === id) deviceId = null;
      });
      player.addListener('player_state_changed', (payload) => {
        handleSdkState(payload as SdkPlaybackState);
      });
      player.addListener('account_error', () => {
        // Most commonly: account is not Premium, so streaming is denied.
        accountUnavailable = true;
      });
      player.addListener('playback_error', () => {
        // Transient per-track issues; the next play attempt retries.
      });
      player.addListener('authentication_error', () => {
        // getOAuthToken will mint/refresh on the next SDK token request.
      });
    }

    const connected = await player.connect().catch(() => false);
    if (!connected) return false;

    const deadline = Date.now() + 9000;
    while (!deviceId && Date.now() < deadline) {
      await new Promise((r) => window.setTimeout(r, 200));
    }
    return Boolean(deviceId);
  })();

  const ok = await playerReadyPromise;
  return ok ? player : null;
}

async function checkPremium(token: string): Promise<boolean | null> {
  const tokenKey = token.slice(-12);
  if (
    premiumCache &&
    premiumCache.tokenKey === tokenKey &&
    Date.now() - premiumCache.at < 10 * 60 * 1000
  ) {
    return premiumCache.premium;
  }
  try {
    const resp = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) return null;
    const me = (await resp.json()) as { product?: string };
    const premium = me.product === 'premium';
    premiumCache = { tokenKey, premium, at: Date.now() };
    return premium;
  } catch {
    return null;
  }
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolveSpotifyUri(
  track: SpotifyTrack,
  token: string,
): Promise<string | null> {
  if (track.uri && SPOTIFY_TRACK_URI.test(track.uri)) return track.uri;
  if (/^[A-Za-z0-9]{10,40}$/.test(track.id) && track.metadataSource === 'Spotify') {
    return `spotify:track:${track.id}`;
  }

  try {
    const q = `track:${track.name} artist:${track.artists[0] || ''}`.trim();
    const resp = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=5`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      tracks?: {
        items?: Array<{
          uri?: string;
          name?: string;
          duration_ms?: number;
          artists?: Array<{ name?: string }>;
        }>;
      };
    };
    const items = data.tracks?.items ?? [];
    const wantName = normalizeText(track.name);
    const wantArtist = normalizeText(track.artists[0] || '');

    let best: { uri: string; score: number } | null = null;
    for (const item of items) {
      if (!item.uri) continue;
      const name = normalizeText(item.name || '');
      let score = 0;
      if (name === wantName) score += 40;
      else if (name.includes(wantName) || wantName.includes(name)) score += 25;
      const artistNames = (item.artists ?? []).map((a) => normalizeText(a.name || ''));
      if (wantArtist && artistNames.some((a) => a === wantArtist)) score += 20;
      else if (
        wantArtist &&
        artistNames.some((a) => a.includes(wantArtist) || wantArtist.includes(a))
      ) {
        score += 12;
      }
      const diff = Math.abs((item.duration_ms ?? 0) - (track.durationMs || 0));
      if (diff > 0 && diff < 2500) score += 20;
      else if (diff < 8000) score += 10;
      if (!best || score > best.score) best = { uri: item.uri, score };
    }
    return best && best.score >= 40 ? best.uri : null;
  } catch {
    return null;
  }
}

function startPolling() {
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => {
    if (!player || !activeUri) return;
    void player
      .getCurrentState()
      .then((state) => handleSdkState(state))
      .catch(() => {});
  }, 700);
}

/**
 * Attempts to play the track through Spotify Connect (full song on the
 * user's own account). Returns true when Spotify playback has started.
 */
export async function playTrackViaSpotifyConnect(
  track: SpotifyTrack,
): Promise<boolean> {
  if (accountUnavailable) return false;
  const token = await getSpotifyAccessToken().catch(() => null);
  if (!token) return false;

  const premium = await checkPremium(token);
  if (premium === false) {
    accountUnavailable = true;
    return false;
  }

  const readyPlayer = await ensurePlayer().catch(() => null);
  if (!readyPlayer || !deviceId) return false;

  const uri = await resolveSpotifyUri(track, token);
  if (!uri) return false;

  try {
    const resp = await fetch(
      `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris: [uri] }),
      },
    );
    if (resp.status === 401) {
      // Token expired mid-flight: force one refresh and retry once.
      const fresh = await getSpotifyAccessToken().catch(() => null);
      if (!fresh || fresh === token) return false;
      const retry = await fetch(
        `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${fresh}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ uris: [uri] }),
        },
      );
      if (!retry.ok && retry.status !== 204) return false;
    } else if (!resp.ok && resp.status !== 204) {
      return false;
    }
  } catch {
    return false;
  }

  activeUri = uri;
  activeDurationMs = track.durationMs || 180000;
  endedFiredForUri = null;
  startPolling();
  notify({
    isPlaying: true,
    positionMs: 0,
    durationMs: activeDurationMs,
    uri,
    ended: false,
  });
  return true;
}

export async function toggleSpotifyConnectPlayback(): Promise<void> {
  if (!player) return;
  try {
    const state = await player.getCurrentState();
    if (!state) return;
    if (state.paused) await player.resume();
    else await player.pause();
  } catch {
    // Ignore SDK errors; polling will resync state.
  }
}

export async function seekSpotifyConnect(ms: number): Promise<void> {
  if (!player) return;
  try {
    await player.seek(Math.max(0, Math.round(ms)));
  } catch {
    // Ignore
  }
}

export async function setSpotifyConnectVolume(vol: number): Promise<void> {
  if (!player) return;
  try {
    await player.setVolume(Math.max(0, Math.min(1, vol)));
  } catch {
    // Ignore
  }
}

export async function pauseSpotifyConnect(): Promise<void> {
  if (!player) return;
  try {
    await player.pause();
  } catch {
    // Ignore
  }
}

/** True when a Spotify account is connected (token available). */
export async function hasConnectedSpotifyAccount(): Promise<boolean> {
  const token = await getSpotifyAccessToken().catch(() => null);
  return Boolean(token);
}

/** Resets the cached "account unavailable" flag (e.g. after reconnect). */
export function resetSpotifyConnectAvailability(): void {
  accountUnavailable = false;
  premiumCache = null;
}
