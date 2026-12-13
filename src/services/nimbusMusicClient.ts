import type {
  AccountProfile,
  LyricsResult,
  SearchScope,
  SpotifyArtist,
  SpotifyPlaylist,
  SpotifyTrack,
  SpotifyUserFeed,
} from '../types/nimbus';
import { SKY_STARTER_PLAYLISTS, parseSpotifyLink } from '../data/skyCatalog';
import {
  lyricsCacheKey,
  readLyricsCache,
  writeLyricsCache,
} from './lyricsCache';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-top-read',
  'user-read-recently-played',
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  // Playback: full-song streaming via the Web Playback SDK / Connect.
  'streaming',
  'user-modify-playback-state',
  'user-read-playback-state',
].join(' ');

const PKCE_STATE_KEY = 'nimbus_pkce_state';
const PKCE_VERIFIER_KEY = 'nimbus_pkce_verifier';
const PKCE_SESSION_KEY = 'nimbus_pkce_session_v1';

const PIPED_SEARCH_BASE = 'https://api.piped.private.coffee';
const JIOSAAVN_SEARCH_BASE = 'https://jiosaavn-api-privatecvc2.vercel.app';
const FEATURED_SPOTIFY_IDS = [
  '37i9dQZF1DXcBWIGoYBM5M', // Today's Top Hits
  '37i9dQZF1DWWQRwui0ExPn', // Lofi Beats
  '37i9dQZF1DX4WYpdgoIcn6', // Chill Hits
  '37i9dQZF1DX4sWSpwq3LiO', // Peaceful Piano
];

interface PkceSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  clientId: string;
}

interface RawSpotifyTrack {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  preview_url?: string | null;
  artists?: Array<{ id?: string; name?: string }>;
  album?: {
    id?: string;
    name?: string;
    images?: Array<{ url?: string }>;
  };
}

let detectedBackendMode: 'express' | 'static' | null = null;

async function fetchBackendJson<T>(
  path: string,
  init?: RequestInit,
): Promise<{ available: boolean; ok: boolean; status: number; data: T | null }> {
  if (detectedBackendMode === 'static') {
    return { available: false, ok: false, status: 404, data: null };
  }

  try {
    const resp = await fetch(path, init);
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      detectedBackendMode = 'static';
      return { available: false, ok: false, status: resp.status, data: null };
    }
    detectedBackendMode = 'express';
    const data = (await resp.json().catch(() => null)) as T | null;
    return { available: true, ok: resp.ok, status: resp.status, data };
  } catch {
    detectedBackendMode = 'static';
    return { available: false, ok: false, status: 0, data: null };
  }
}

export function isStaticHostingMode(): boolean {
  return detectedBackendMode === 'static';
}

export function getPublicSpotifyClientId(): string {
  return (import.meta.env.VITE_SPOTIFY_CLIENT_ID || '').trim();
}

export function getStaticRedirectUri(): string {
  if (typeof window === 'undefined') return '/auth-callback.html';
  return new URL('auth-callback.html', document.baseURI).href;
}

function randomBase64Url(lengthBytes = 32): string {
  const bytes = new Uint8Array(lengthBytes);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Base64Url(plain: string): Promise<string> {
  const data = new TextEncoder().encode(plain);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function loadPkceSession(): PkceSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(PKCE_SESSION_KEY) ||
      window.localStorage.getItem(PKCE_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PkceSession;
  } catch {
    return null;
  }
}

function savePkceSession(session: PkceSession | null): void {
  try {
    if (!session) {
      window.sessionStorage.removeItem(PKCE_SESSION_KEY);
      window.localStorage.removeItem(PKCE_SESSION_KEY);
    } else {
      const encoded = JSON.stringify(session);
      window.sessionStorage.setItem(PKCE_SESSION_KEY, encoded);
      window.localStorage.setItem(PKCE_SESSION_KEY, encoded);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function startStaticPkceAuthUrl(clientId: string): Promise<string> {
  const state = randomBase64Url(24);
  const verifier = randomBase64Url(48);
  const challenge = await sha256Base64Url(verifier);

  try {
    window.sessionStorage.setItem(PKCE_STATE_KEY, state);
    window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  } catch {
    // Ignore storage errors
  }

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getStaticRedirectUri(),
    scope: SPOTIFY_SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    show_dialog: 'true',
  });

  return `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}`;
}

export async function exchangeStaticPkceCode(
  code: string,
  incomingState: string,
  clientId: string,
): Promise<{ ok: boolean; error?: string }> {
  let expectedState = '';
  let verifier = '';
  try {
    expectedState = window.sessionStorage.getItem(PKCE_STATE_KEY) || '';
    verifier = window.sessionStorage.getItem(PKCE_VERIFIER_KEY) || '';
    window.sessionStorage.removeItem(PKCE_STATE_KEY);
    window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  } catch {
    // Ignore storage errors
  }

  if (!expectedState || !verifier || incomingState !== expectedState) {
    return { ok: false, error: 'PKCE state verification failed. Please try signing in again.' };
  }

  try {
    const resp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getStaticRedirectUri(),
        client_id: clientId,
        code_verifier: verifier,
      }),
    });

    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!resp.ok || !data.access_token) {
      return {
        ok: false,
        error: data.error_description || data.error || 'Spotify PKCE token exchange failed.',
      };
    }

    savePkceSession({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
      clientId,
    });

    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error during Spotify PKCE token exchange.' };
  }
}

async function getValidPkceToken(): Promise<string | null> {
  const session = loadPkceSession();
  if (!session) return null;
  if (session.expiresAt > Date.now()) {
    return session.accessToken;
  }
  if (!session.refreshToken) {
    return session.accessToken;
  }

  try {
    const resp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        client_id: session.clientId,
      }),
    });
    if (!resp.ok) return session.accessToken;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (data.access_token) {
      savePkceSession({
        accessToken: data.access_token,
        refreshToken: data.refresh_token || session.refreshToken,
        expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
        clientId: session.clientId,
      });
      return data.access_token;
    }
  } catch {
    // Keep existing token
  }
  return session.accessToken;
}

/**
 * Returns a currently-valid Spotify access token for Web API / Web Playback
 * SDK use, from whichever session is active:
 *  1. Browser PKCE session (auto-refreshed via refresh_token → the user
 *     stays connected across visits without signing in again).
 *  2. Express server session cookie (token minted/refreshed server-side).
 * Returns null when the user has not connected Spotify.
 */
export async function getSpotifyAccessToken(): Promise<string | null> {
  const pkceToken = await getValidPkceToken();
  if (pkceToken) return pkceToken;
  try {
    const resp = await fetch('/api/auth/token', { credentials: 'include' });
    if (!resp.ok) return null;
    const data = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      accessToken?: string;
    } | null;
    return data?.ok && data.accessToken ? data.accessToken : null;
  } catch {
    return null;
  }
}

async function spotifyWebApiGet<T>(
  token: string,
  endpoint: string,
): Promise<{ status: number; data: T | null; errorText?: string; retryAfter?: string | null }> {
  try {
    const url = endpoint.startsWith('https://api.spotify.com/')
      ? endpoint
      : `https://api.spotify.com/v1${endpoint}`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) {
      const errorText = await resp.text().catch(() => '');
      return {
        status: resp.status,
        data: null,
        errorText,
        retryAfter: resp.headers.get('retry-after'),
      };
    }
    return { status: resp.status, data: (await resp.json()) as T };
  } catch {
    return { status: 0, data: null };
  }
}

function normalizeSpotifyTrack(
  t: RawSpotifyTrack | null | undefined,
  fallbackAlbumName?: string,
  fallbackAlbumArt?: string,
): SpotifyTrack | null {
  if (!t || !t.id || !t.name) return null;
  return {
    id: t.id,
    uri: t.uri || `spotify:track:${t.id}`,
    name: t.name,
    artists: t.artists?.map((a) => a.name || '').filter(Boolean) || ['Unknown Artist'],
    artistIds: t.artists?.map((a) => a.id || '').filter(Boolean),
    album: t.album?.name || fallbackAlbumName || 'Single',
    albumId: t.album?.id,
    albumArt: t.album?.images?.[0]?.url || fallbackAlbumArt,
    durationMs: t.duration_ms ?? 180000,
    previewUrl: t.preview_url ?? null,
    sourceTag: 'Spotify (Metadata)',
    metadataSource: 'Spotify',
  };
}

export interface AuthStatusResult {
  connected: boolean;
  configured: boolean;
  mode: 'express' | 'pkce';
  authError: string | null;
  profile: AccountProfile | null;
}

function parseClientSpotifyCredential(rawInput: string): {
  kind: 'token' | 'cookie' | 'unknown';
  value: string;
} {
  const trimmed = rawInput.trim().replace(/^['"]+|['"]+$/g, '');
  if (!trimmed) return { kind: 'unknown', value: '' };

  if (
    trimmed.startsWith('{') ||
    trimmed.includes('"accessToken"') ||
    trimmed.includes('"access_token"')
  ) {
    try {
      const parsed = JSON.parse(trimmed) as {
        accessToken?: string;
        access_token?: string;
      };
      const tok = (parsed.accessToken || parsed.access_token || '').trim();
      if (tok) return { kind: 'token', value: tok };
    } catch {
      const jsonMatch = /"(?:accessToken|access_token)"\s*:\s*"([^"]+)"/.exec(
        trimmed,
      );
      if (jsonMatch?.[1]) return { kind: 'token', value: jsonMatch[1].trim() };
    }
  }

  const spDcMatch = /(?:^|[;\s])sp_dc=([^;\s"']+)/i.exec(trimmed);
  if (spDcMatch?.[1]) {
    return { kind: 'cookie', value: spDcMatch[1].trim() };
  }

  const bearerCleaned = trimmed
    .replace(/^authorization\s*:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .trim();

  if (/^BQ[A-Za-z0-9._-]{20,}$/.test(bearerCleaned)) {
    return { kind: 'token', value: bearerCleaned };
  }

  if (/^AQ[A-Za-z0-9._-]{20,}$/.test(bearerCleaned)) {
    return { kind: 'cookie', value: bearerCleaned };
  }

  if (/^[A-Za-z0-9._-]{30,}$/.test(bearerCleaned)) {
    return { kind: 'token', value: bearerCleaned };
  }

  return { kind: 'unknown', value: '' };
}

export async function loginWithSpotifyTokenOrCookie(
  credential: string,
): Promise<{ ok: boolean; profile?: AccountProfile; error?: string }> {
  const parsed = parseClientSpotifyCredential(credential);
  if (parsed.kind === 'unknown' || !parsed.value) {
    return {
      ok: false,
      error:
        'Unrecognized format. Paste your Spotify Access Token (starts with BQ...) or sp_dc=... cookie from open.spotify.com.',
    };
  }

  // Verify Bearer tokens directly from the user's browser first so shared cloud server IPs do not trigger Spotify HTTP 429 rate limits
  if (parsed.kind === 'token') {
    const meRes = await spotifyWebApiGet<{
      id?: string;
      display_name?: string;
      email?: string;
      product?: string;
      images?: Array<{ url?: string }>;
    }>(parsed.value, '/me');

    if (meRes.data) {
      savePkceSession({
        accessToken: parsed.value,
        expiresAt: Date.now() + 55 * 60 * 1000,
        clientId: 'session_token',
      });

      return {
        ok: true,
        profile: {
          id: meRes.data.id,
          displayName: meRes.data.display_name || 'Spotify Listener',
          email: meRes.data.email,
          product: meRes.data.product || 'open',
          avatarUrl: meRes.data.images?.[0]?.url,
          connected: true,
        },
      };
    }

    if (meRes.status === 401) {
      return {
        ok: false,
        error:
          'This Spotify token has expired or is invalid. Copy a fresh Authorization Bearer BQ... token from open.spotify.com.',
      };
    }
    if (meRes.status === 403) {
      return {
        ok: false,
        error:
          'Spotify returned 403 Forbidden for this token. Use a fresh web-player Authorization Bearer token from open.spotify.com.',
      };
    }
    if (meRes.status === 429) {
      const waitHint = meRes.retryAfter ? ` (retry after ~${meRes.retryAfter}s)` : '';
      return {
        ok: false,
        error: `Spotify temporarily rate-limited your browser${waitHint}. Wait a few seconds and click Sign In again.`,
      };
    }
  }

  // Cookie (sp_dc=...) or browser CORS fallback goes through backend
  const backend = await fetchBackendJson<{
    ok?: boolean;
    profile?: AccountProfile;
    error?: string;
  }>('/api/auth/token-login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });

  if (backend.available) {
    if (backend.ok && backend.data?.ok && backend.data.profile) {
      return { ok: true, profile: backend.data.profile };
    }
    return {
      ok: false,
      error: backend.data?.error || 'Could not verify Spotify token or cookie.',
    };
  }

  if (parsed.kind === 'cookie') {
    return {
      ok: false,
      error:
        'Browser-only hosting cannot exchange raw sp_dc cookies across domains. Paste your Spotify Access Token (Authorization: Bearer BQ... from DevTools Network on open.spotify.com) instead.',
    };
  }

  return {
    ok: false,
    error: 'Could not reach Spotify to verify this token. Check your connection and try again.',
  };
}

export async function getAuthStatus(): Promise<AuthStatusResult> {
  // Check browser-verified token first so client-verified sessions are never shadowed by server IP limits
  const browserToken = await getValidPkceToken();
  if (browserToken) {
    const meRes = await spotifyWebApiGet<{
      id?: string;
      display_name?: string;
      email?: string;
      product?: string;
      images?: Array<{ url?: string }>;
    }>(browserToken, '/me');

    if (meRes.data) {
      return {
        connected: true,
        configured: true,
        mode: 'pkce',
        authError: null,
        profile: {
          id: meRes.data.id,
          displayName: meRes.data.display_name || 'Spotify Listener',
          email: meRes.data.email,
          product: meRes.data.product || 'open',
          avatarUrl: meRes.data.images?.[0]?.url,
          connected: true,
        },
      };
    }

    if (meRes.status === 401 || meRes.status === 403) {
      savePkceSession(null);
    } else if (meRes.status === 429) {
      // Keep browser session on transient 429 without wiping credentials
      return {
        connected: true,
        configured: true,
        mode: 'pkce',
        authError: null,
        profile: {
          displayName: 'Spotify Listener',
          connected: true,
        },
      };
    }
  }

  const backend = await fetchBackendJson<{
    connected?: boolean;
    configured?: boolean;
    authError?: string | null;
    profile?: AccountProfile | null;
  }>('/api/auth/status', { credentials: 'include' });

  if (backend.available && backend.data) {
    return {
      connected: Boolean(backend.data.connected),
      configured: backend.data.configured ?? true,
      mode: 'express',
      authError: backend.data.authError ?? null,
      profile: backend.data.profile ?? null,
    };
  }

  return {
    connected: false,
    configured: true,
    mode: 'pkce',
    authError: null,
    profile: null,
  };
}

export async function beginAuthPopupUrl(): Promise<{
  mode: 'express' | 'pkce';
  url?: string;
  error?: string;
}> {
  if (detectedBackendMode !== 'static') {
    const backend = await fetchBackendJson<{ url?: string; error?: string }>(
      '/api/auth/url',
      { credentials: 'include' },
    );
    if (backend.available) {
      return {
        mode: 'express',
        url: backend.data?.url,
        error: backend.data?.error,
      };
    }
  }

  const clientId = getPublicSpotifyClientId();
  if (!clientId) {
    return {
      mode: 'pkce',
      error: 'VITE_SPOTIFY_CLIENT_ID is not configured for static hosting.',
    };
  }
  const url = await startStaticPkceAuthUrl(clientId);
  return { mode: 'pkce', url };
}

export async function logoutAuth(): Promise<void> {
  savePkceSession(null);
  if (detectedBackendMode !== 'static') {
    await fetchBackendJson('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  }
}

export async function fetchSpotifyUserFeed(): Promise<SpotifyUserFeed | null> {
  const browserToken = await getValidPkceToken();
  if (browserToken) {
    const [
      playlistsRaw,
      savedAlbumsRaw,
      savedTracksRaw,
      recentRaw,
      topTracksRaw,
      topArtistsRaw,
      categoriesRaw,
    ] = await Promise.all([
      spotifyWebApiGet<{
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          description?: string;
          images?: Array<{ url?: string }>;
          tracks?: { total?: number };
          owner?: { display_name?: string };
        }>;
      }>(browserToken, '/me/playlists?limit=24'),
      spotifyWebApiGet<{
        items?: Array<{
          album?: {
            id?: string;
            uri?: string;
            name?: string;
            total_tracks?: number;
            images?: Array<{ url?: string }>;
            artists?: Array<{ name?: string }>;
            tracks?: { items?: RawSpotifyTrack[] };
          };
        }>;
      }>(browserToken, '/me/albums?limit=16'),
      spotifyWebApiGet<{ items?: Array<{ track?: RawSpotifyTrack }> }>(
        browserToken,
        '/me/tracks?limit=25',
      ),
      spotifyWebApiGet<{ items?: Array<{ track?: RawSpotifyTrack }> }>(
        browserToken,
        '/me/player/recently-played?limit=20',
      ),
      spotifyWebApiGet<{ items?: RawSpotifyTrack[] }>(
        browserToken,
        '/me/top/tracks?limit=20&time_range=short_term',
      ),
      spotifyWebApiGet<{
        items?: Array<{
          id?: string;
          name?: string;
          genres?: string[];
          followers?: { total?: number };
          images?: Array<{ url?: string }>;
        }>;
      }>(browserToken, '/me/top/artists?limit=12&time_range=medium_term'),
      spotifyWebApiGet<{
        categories?: {
          items?: Array<{
            id?: string;
            name?: string;
            icons?: Array<{ url?: string }>;
          }>;
        };
      }>(browserToken, '/browse/categories?limit=12'),
    ]);

    return {
      userPlaylists: (playlistsRaw.data?.items ?? [])
        .filter((p) => Boolean(p.id && p.name))
        .map((p) => ({
          id: p.id!,
          uri: p.uri || `spotify:playlist:${p.id}`,
          name: p.name!,
          description: p.description || '',
          imageUrl: p.images?.[0]?.url,
          trackCount: p.tracks?.total ?? 0,
          ownerName: p.owner?.display_name || 'You',
          tracks: [],
        })),
      savedAlbums: (savedAlbumsRaw.data?.items ?? [])
        .filter((entry) => Boolean(entry.album?.id && entry.album?.name))
        .map((entry) => {
          const alb = entry.album!;
          const albumArt = alb.images?.[0]?.url;
          const albumName = alb.name!;
          const albumTracks = (alb.tracks?.items ?? [])
            .map((t) => normalizeSpotifyTrack(t, albumName, albumArt))
            .filter((t): t is SpotifyTrack => Boolean(t));
          return {
            id: alb.id!,
            uri: alb.uri || `spotify:album:${alb.id}`,
            name: albumName,
            description: alb.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Album',
            imageUrl: albumArt,
            trackCount: alb.total_tracks ?? albumTracks.length,
            ownerName: alb.artists?.[0]?.name || 'Album',
            tracks: albumTracks,
          };
        }),
      likedTracks: (savedTracksRaw.data?.items ?? [])
        .map((i) => normalizeSpotifyTrack(i.track))
        .filter((t): t is SpotifyTrack => Boolean(t)),
      recentTracks: (recentRaw.data?.items ?? [])
        .map((i) => normalizeSpotifyTrack(i.track))
        .filter((t): t is SpotifyTrack => Boolean(t)),
      topTracks: (topTracksRaw.data?.items ?? [])
        .map((t) => normalizeSpotifyTrack(t))
        .filter((t): t is SpotifyTrack => Boolean(t)),
      topArtists: (topArtistsRaw.data?.items ?? [])
        .filter((a) => Boolean(a.id && a.name))
        .map((a) => ({
          id: a.id!,
          name: a.name!,
          imageUrl: a.images?.[0]?.url,
          genres: a.genres?.slice(0, 3) ?? [],
          followers: a.followers?.total,
        })),
      categories: (categoriesRaw.data?.categories?.items ?? [])
        .filter((c) => Boolean(c.id && c.name))
        .map((c) => ({
          id: c.id!,
          name: c.name!,
          imageUrl: c.icons?.[0]?.url,
        })),
    };
  }

  const backend = await fetchBackendJson<SpotifyUserFeed>('/api/spotify/feed', {
    credentials: 'include',
  });
  if (backend.available) {
    return backend.ok ? backend.data : null;
  }
  return null;
}

export async function fetchSpotifyPlaylistById(
  id: string,
): Promise<SpotifyPlaylist | null> {
  const token = await getValidPkceToken();
  if (token) {
    const res = await spotifyWebApiGet<{
      id?: string;
      uri?: string;
      name?: string;
      description?: string;
      images?: Array<{ url?: string }>;
      owner?: { display_name?: string };
      tracks?: {
        total?: number;
        next?: string | null;
        items?: Array<{ track?: RawSpotifyTrack | null; item?: RawSpotifyTrack | null }>;
      };
    }>(token, `/playlists/${encodeURIComponent(id)}`);

    if (res.data?.id) {
      const tracks: SpotifyTrack[] = [];
      const collect = (
        items?: Array<{ track?: RawSpotifyTrack | null; item?: RawSpotifyTrack | null }>,
      ) => {
        for (const entry of items ?? []) {
          const t = normalizeSpotifyTrack(entry.track ?? entry.item);
          if (t) tracks.push(t);
        }
      };

      collect(res.data.tracks?.items);
      let nextUrl = res.data.tracks?.next ?? null;
      let pages = 0;
      while (nextUrl && pages < 4) {
        pages++;
        const page = await spotifyWebApiGet<{
          next?: string | null;
          items?: Array<{ track?: RawSpotifyTrack | null; item?: RawSpotifyTrack | null }>;
        }>(token, nextUrl);
        if (!page.data) break;
        collect(page.data.items);
        nextUrl = page.data.next ?? null;
      }

      return {
        id: res.data.id,
        uri: res.data.uri || `spotify:playlist:${res.data.id}`,
        name: res.data.name || 'Spotify Playlist',
        description: res.data.description || '',
        imageUrl: res.data.images?.[0]?.url,
        trackCount: res.data.tracks?.total ?? tracks.length,
        ownerName: res.data.owner?.display_name || 'Spotify',
        tracks,
      };
    }
  }

  const backend = await fetchBackendJson<{ playlist?: SpotifyPlaylist }>(
    `/api/spotify/playlist/${encodeURIComponent(id)}`,
    { credentials: 'include' },
  );
  if (backend.available) {
    return backend.ok ? backend.data?.playlist ?? null : null;
  }

  return fetchStaticSpotifyEmbedViaMicrolink('playlist', id);
}

export async function fetchSpotifyArtistDetails(id: string): Promise<{
  artist: SpotifyArtist | null;
  topTracks: SpotifyTrack[];
  albums: SpotifyPlaylist[];
}> {
  const token = await getValidPkceToken();
  if (token) {
    const [artistRes, topRes, albumsRes] = await Promise.all([
      spotifyWebApiGet<{
        id?: string;
        name?: string;
        genres?: string[];
        followers?: { total?: number };
        images?: Array<{ url?: string }>;
      }>(token, `/artists/${encodeURIComponent(id)}`),
      spotifyWebApiGet<{ tracks?: RawSpotifyTrack[] }>(
        token,
        `/artists/${encodeURIComponent(id)}/top-tracks`,
      ),
      spotifyWebApiGet<{
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          images?: Array<{ url?: string }>;
          total_tracks?: number;
          release_date?: string;
        }>;
      }>(token, `/artists/${encodeURIComponent(id)}/albums?include_groups=album,single&limit=12`),
    ]);

    return {
      artist: artistRes.data?.id
        ? {
            id: artistRes.data.id,
            name: artistRes.data.name || 'Artist',
            genres: artistRes.data.genres?.slice(0, 4) ?? [],
            followers: artistRes.data.followers?.total ?? 0,
            imageUrl: artistRes.data.images?.[0]?.url,
          }
        : null,
      topTracks: (topRes.data?.tracks ?? [])
        .map((t) => normalizeSpotifyTrack(t))
        .filter((t): t is SpotifyTrack => Boolean(t)),
      albums: (albumsRes.data?.items ?? [])
        .filter((a) => Boolean(a.id))
        .map((a) => ({
          id: a.id!,
          uri: a.uri || `spotify:album:${a.id}`,
          name: a.name || 'Album',
          imageUrl: a.images?.[0]?.url,
          trackCount: a.total_tracks ?? 0,
          ownerName: a.release_date?.slice(0, 4) || 'Album',
          tracks: [],
        })),
    };
  }

  const backend = await fetchBackendJson<{
    artist?: SpotifyArtist;
    topTracks?: SpotifyTrack[];
    albums?: SpotifyPlaylist[];
  }>(`/api/spotify/artist/${encodeURIComponent(id)}`, {
    credentials: 'include',
  });
  if (backend.available) {
    return {
      artist: backend.data?.artist ?? null,
      topTracks: backend.data?.topTracks ?? [],
      albums: backend.data?.albums ?? [],
    };
  }

  return { artist: null, topTracks: [], albums: [] };
}

export async function toggleSpotifyTrackLike(
  trackId: string,
  liked: boolean,
): Promise<void> {
  const token = await getValidPkceToken();
  if (token) {
    await fetch(
      `https://api.spotify.com/v1/me/tracks?ids=${encodeURIComponent(trackId)}`,
      {
        method: liked ? 'PUT' : 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      },
    ).catch(() => {});
    return;
  }

  if (detectedBackendMode !== 'static') {
    await fetchBackendJson('/api/spotify/library/toggle', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId, liked }),
    });
  }
}

export async function createSpotifyUserPlaylist(
  name: string,
): Promise<SpotifyPlaylist | null> {
  const token = await getValidPkceToken();
  if (token) {
    const meRes = await spotifyWebApiGet<{ id?: string }>(token, '/me');
    if (meRes.data?.id) {
      const resp = await fetch(
        `https://api.spotify.com/v1/users/${encodeURIComponent(meRes.data.id)}/playlists`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name, public: false }),
        },
      ).catch(() => null);

      if (resp && resp.ok) {
        const created = (await resp.json()) as {
          id: string;
          uri: string;
          name: string;
        };
        return {
          id: created.id,
          uri: created.uri,
          name: created.name,
          trackCount: 0,
          ownerName: 'You',
          tracks: [],
        };
      }
    }
  }

  if (detectedBackendMode !== 'static') {
    const backend = await fetchBackendJson<{ playlist?: SpotifyPlaylist }>(
      '/api/spotify/playlists/create',
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      },
    );
    if (backend.available) {
      return backend.ok ? backend.data?.playlist ?? null : null;
    }
  }

  return null;
}

// --- CORS-SAFE STATIC FULL-LENGTH MUSIC, SPOTIFY EMBED & LYRICS ---

function normalizeTokenText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReasonableTrackMatch(
  candidateTitle: string,
  candidateArtist: string,
  targetTitle: string,
  targetArtist: string,
): boolean {
  const cTitle = normalizeTokenText(candidateTitle);
  const tTitle = normalizeTokenText(targetTitle);
  if (!cTitle || !tTitle) return false;

  const titleMatched =
    cTitle === tTitle ||
    cTitle.includes(tTitle) ||
    tTitle.includes(cTitle) ||
    (() => {
      const tWords = tTitle.split(' ').filter((w) => w.length >= 2);
      if (tWords.length === 0) return false;
      const matched = tWords.filter((w) => cTitle.includes(w));
      return matched.length / tWords.length >= 0.75;
    })();

  if (!titleMatched) return false;

  const cleanTargetArtist = normalizeTokenText(targetArtist);
  const genericArtists = new Set(['', 'artist', 'spotify', 'unknown artist', 'nimbus']);
  if (genericArtists.has(cleanTargetArtist)) return true;

  const artistWords = cleanTargetArtist.split(' ').filter((w) => w.length >= 2);
  if (artistWords.length === 0) return true;
  const cAll = `${normalizeTokenText(candidateArtist)} ${cTitle}`;
  return artistWords.some((w) => cAll.includes(w));
}

function extractVideoIdFromPipedUrl(url?: string): string | null {
  if (!url) return null;
  const m = /[?&]v=([A-Za-z0-9_-]{11})/.exec(url) || /\/([A-Za-z0-9_-]{11})$/.exec(url);
  return m?.[1] ?? null;
}

async function searchPipedTracks(
  q: string,
  filter: 'music_songs' | 'videos',
  limit = 16,
  sourceTag = 'YouTube',
): Promise<SpotifyTrack[]> {
  try {
    const params = new URLSearchParams({
      q: q.slice(0, 140),
      filter,
    });
    const resp = await fetch(`${PIPED_SEARCH_BASE}/search?${params.toString()}`, {
      signal: AbortSignal.timeout(2600),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      items?: Array<{
        url?: string;
        title?: string;
        uploaderName?: string;
        duration?: number;
        thumbnail?: string;
      }>;
    };

    const results: SpotifyTrack[] = [];
    const seen = new Set<string>();
    for (const item of data.items ?? []) {
      const vid = extractVideoIdFromPipedUrl(item.url);
      if (!vid || seen.has(vid) || !item.title) continue;
      if (typeof item.duration === 'number' && item.duration > 25 * 60) continue;
      seen.add(vid);
      results.push({
        id: `yt_${vid}`,
        uri: `nimbus:yt:${vid}`,
        name: item.title,
        artists: [item.uploaderName || 'Artist'],
        album: filter === 'videos' ? 'YouTube Upload & Edit' : 'YouTube Music',
        albumArt: item.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        durationMs: (item.duration && item.duration > 0 ? item.duration : 180) * 1000,
        youtubeVideoId: vid,
        previewUrl: null,
        sourceTag,
      });
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function searchJioSaavnTracks(
  q: string,
  limit = 14,
): Promise<SpotifyTrack[]> {
  try {
    const params = new URLSearchParams({
      query: q.slice(0, 120),
      limit: String(limit),
    });
    const resp = await fetch(`${JIOSAAVN_SEARCH_BASE}/search/songs?${params.toString()}`, {
      signal: AbortSignal.timeout(2600),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      data?: {
        results?: Array<{
          id?: string;
          name?: string;
          duration?: string | number;
          primaryArtists?: string;
          album?: { name?: string };
          image?: Array<{ link?: string }>;
          downloadUrl?: Array<{ quality?: string; link?: string }>;
        }>;
      };
    };

    return (data.data?.results ?? [])
      .filter((item) => Boolean(item.id && item.name && item.downloadUrl?.length))
      .map((item) => {
        const downloads = item.downloadUrl ?? [];
        const bestStream =
          downloads.find((d) => d.quality === '320kbps')?.link ||
          downloads[downloads.length - 1]?.link ||
          null;
        const images = item.image ?? [];
        const bestImg = images[images.length - 1]?.link || images[0]?.link;
        const durSec = Number(item.duration || 180);
        const artistList = item.primaryArtists
          ? item.primaryArtists.split(',').map((a) => a.trim()).filter(Boolean)
          : ['Artist'];

        return {
          id: `saavn_${item.id}`,
          uri: `nimbus:saavn:${item.id}`,
          name: (item.name || 'Untitled').replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
          artists: artistList,
          album: item.album?.name || 'Single',
          albumArt: bestImg,
          durationMs: (Number.isFinite(durSec) && durSec > 0 ? durSec : 180) * 1000,
          streamUrl: bestStream,
          previewUrl: null,
          sourceTag: 'JioSaavn 320k',
        };
      });
  } catch {
    return [];
  }
}

async function searchAudiusTracks(
  q: string,
  limit = 14,
): Promise<SpotifyTrack[]> {
  try {
    const params = new URLSearchParams({
      query: q.slice(0, 120),
      app_name: 'Nimbus',
    });
    const resp = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?${params.toString()}`,
      { signal: AbortSignal.timeout(2600) },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        duration?: number;
        genre?: string;
        user?: { name?: string };
        artwork?: { '480x480'?: string; '150x150'?: string };
      }>;
    };

    return (data.data ?? [])
      .filter((t) => Boolean(t.id && t.title))
      .slice(0, limit)
      .map((t) => ({
        id: `audius_${t.id}`,
        uri: `nimbus:audius:${t.id}`,
        name: t.title || 'Untitled',
        artists: [t.user?.name || 'Creator Upload'],
        album: t.genre || 'Creator Remix & Edit',
        albumArt: t.artwork?.['480x480'] || t.artwork?.['150x150'],
        durationMs: (t.duration ?? 180) * 1000,
        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(t.id!)}/stream?app_name=Nimbus`,
        previewUrl: null,
        sourceTag: 'Audius',
      }));
  } catch {
    return [];
  }
}

async function searchAudiusPlaylists(
  q: string,
  limit = 8,
): Promise<SpotifyPlaylist[]> {
  try {
    const resp = await fetch(
      `https://discoveryprovider.audius.co/v1/playlists/search?query=${encodeURIComponent(q.slice(0, 120))}&app_name=Nimbus`,
      { signal: AbortSignal.timeout(2600) },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      data?: Array<{
        id?: string;
        playlist_name?: string;
        description?: string;
        artwork?: { '480x480'?: string; '150x150'?: string };
        user?: { name?: string };
        playlist_contents?: Array<unknown>;
      }>;
    };
    return (data.data ?? [])
      .filter((pl) => Boolean(pl.id && pl.playlist_name))
      .slice(0, limit)
      .map((pl) => ({
        id: `audius_pl_${pl.id}`,
        uri: `nimbus:audius:playlist:${pl.id}`,
        name: pl.playlist_name || 'Playlist',
        description: pl.description || 'Audius Playlist',
        imageUrl: pl.artwork?.['480x480'] || pl.artwork?.['150x150'],
        trackCount: pl.playlist_contents?.length ?? 0,
        ownerName: `Audius · ${pl.user?.name || 'Creator'}`,
        tracks: [],
      }));
  } catch {
    return [];
  }
}

async function searchItunesTracks(
  q: string,
  limit = 8,
): Promise<SpotifyTrack[]> {
  try {
    const params = new URLSearchParams({
      term: q.slice(0, 120),
      entity: 'song',
      limit: String(limit),
    });
    const resp = await fetch(
      `https://itunes.apple.com/search?${params.toString()}`,
      { signal: AbortSignal.timeout(2400) },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
        previewUrl?: string;
      }>;
    };

    return (data.results ?? [])
      .filter((item) => Boolean(item.trackId && item.trackName))
      .map((item) => ({
        id: `itunes_${item.trackId}`,
        uri: `nimbus:track:${item.trackId}`,
        name: item.trackName || 'Untitled',
        artists: item.artistName ? [item.artistName] : ['Unknown Artist'],
        album: item.collectionName || 'Single',
        albumArt: item.artworkUrl100?.replace('100x100bb', '400x400bb'),
        durationMs: item.trackTimeMillis ?? 180000,
        previewUrl: item.previewUrl ?? null,
        sourceTag: 'Apple iTunes (30s)',
      }));
  } catch {
    return [];
  }
}

export async function searchCatalog(
  q: string,
  scope: SearchScope,
): Promise<{ tracks: SpotifyTrack[]; playlists: SpotifyPlaylist[] }> {
  const token = await getValidPkceToken();

  const browserSpotifySearchPromise = token
    ? spotifyWebApiGet<{
        tracks?: { items?: RawSpotifyTrack[] };
        playlists?: {
          items?: Array<{
            id?: string;
            uri?: string;
            name?: string;
            description?: string;
            images?: Array<{ url?: string }>;
            owner?: { display_name?: string };
            tracks?: { total?: number };
          } | null>;
        };
      }>(token, `/search?q=${encodeURIComponent(q)}&type=track,playlist&limit=10`)
    : Promise.resolve(null);

  const backendPromise = fetchBackendJson<{
    tracks?: SpotifyTrack[];
    playlists?: SpotifyPlaylist[];
  }>(`/api/music/search?q=${encodeURIComponent(q)}&scope=${scope}`);

  const [backend, browserSp] = await Promise.all([
    backendPromise,
    browserSpotifySearchPromise,
  ]);

  const browserSpTracks = (browserSp?.data?.tracks?.items ?? [])
    .map((t) => normalizeSpotifyTrack(t))
    .filter((t): t is SpotifyTrack => Boolean(t));
  const browserSpPlaylists: SpotifyPlaylist[] = (
    browserSp?.data?.playlists?.items ?? []
  )
    .filter((pl): pl is NonNullable<typeof pl> => Boolean(pl && pl.id && pl.name))
    .map((pl) => ({
      id: pl.id!,
      uri: pl.uri || `spotify:playlist:${pl.id}`,
      name: pl.name!,
      description: pl.description || 'Spotify Playlist',
      imageUrl: pl.images?.[0]?.url,
      trackCount: pl.tracks?.total ?? 0,
      ownerName: `Spotify · ${pl.owner?.display_name || 'Spotify'}`,
      tracks: [],
    }));

  if (backend.available) {
    const serverTracks = backend.ok ? backend.data?.tracks ?? [] : [];
    const serverPlaylists = backend.ok ? backend.data?.playlists ?? [] : [];
    const seenT = new Set<string>();
    const tracks: SpotifyTrack[] = [];
    for (const t of [...browserSpTracks, ...serverTracks]) {
      if (seenT.has(t.id)) continue;
      seenT.add(t.id);
      tracks.push(t);
    }
    const seenP = new Set<string>();
    const playlists: SpotifyPlaylist[] = [];
    for (const pl of [...browserSpPlaylists, ...serverPlaylists]) {
      if (seenP.has(pl.id)) continue;
      seenP.add(pl.id);
      playlists.push(pl);
    }
    return { tracks: tracks.slice(0, 32), playlists: playlists.slice(0, 16) };
  }

  const audiusPlaylistsPromise = searchAudiusPlaylists(q, 8);

  if (scope === 'official') {
    const [jio, pipedSongs, itunes, auPlaylists] = await Promise.all([
      searchJioSaavnTracks(q, 14),
      searchPipedTracks(q, 'music_songs', 14, 'YouTube'),
      searchItunesTracks(q, 8),
      audiusPlaylistsPromise,
    ]);
    return {
      tracks: [...browserSpTracks, ...jio, ...pipedSongs, ...itunes].slice(0, 30),
      playlists: [...browserSpPlaylists, ...auPlaylists].slice(0, 14),
    };
  }

  if (scope === 'creators') {
    const hasModifier = /remix|cover|edit|slowed|reverb|acoustic|mashup|nightcore|instrumental|version|recreated|lofi|piano|violin/i.test(
      q,
    );
    const creatorQ = hasModifier ? q : `${q} cover remix edit`;
    const [pipedDirect, pipedEdits, audius, auPlaylists] = await Promise.all([
      searchPipedTracks(q, 'videos', 12, 'YouTube'),
      hasModifier ? Promise.resolve([]) : searchPipedTracks(creatorQ, 'videos', 12, 'YouTube'),
      searchAudiusTracks(q, 10),
      audiusPlaylistsPromise,
    ]);
    const seen = new Set<string>();
    const out: SpotifyTrack[] = [];
    for (const t of [...pipedEdits, ...pipedDirect, ...audius]) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      out.push(t);
    }
    return {
      tracks: out.slice(0, 28),
      playlists: [...browserSpPlaylists, ...auPlaylists].slice(0, 14),
    };
  }

  const [jioTracks, pipedSongs, pipedVideos, audiusTracks, auPlaylists] = await Promise.all([
    searchJioSaavnTracks(q, 10),
    searchPipedTracks(q, 'music_songs', 10, 'YouTube'),
    searchPipedTracks(q, 'videos', 8, 'YouTube'),
    searchAudiusTracks(q, 8),
    audiusPlaylistsPromise,
  ]);

  const combined: SpotifyTrack[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(
    browserSpTracks.length,
    jioTracks.length,
    pipedSongs.length,
    pipedVideos.length,
    audiusTracks.length,
  );
  for (let i = 0; i < maxLen; i++) {
    for (const candidate of [
      browserSpTracks[i],
      jioTracks[i],
      pipedSongs[i],
      pipedVideos[i],
      audiusTracks[i],
    ]) {
      if (candidate && !seen.has(candidate.id)) {
        seen.add(candidate.id);
        combined.push(candidate);
      }
    }
  }
  return {
    tracks: combined.slice(0, 30),
    playlists: [...browserSpPlaylists, ...auPlaylists].slice(0, 14),
  };
}

export async function searchCatalogTracks(
  q: string,
  scope: SearchScope,
): Promise<SpotifyTrack[]> {
  const { tracks } = await searchCatalog(q, scope);
  return tracks;
}

export async function fetchExternalPlaylistById(
  prefixedId: string,
): Promise<SpotifyPlaylist | null> {
  const isDeezer = prefixedId.startsWith('deezer_pl_');
  const isAudius = prefixedId.startsWith('audius_pl_');
  if (!isDeezer && !isAudius) {
    return fetchSpotifyPlaylistById(prefixedId);
  }

  const source = isDeezer ? 'deezer' : 'audius';
  const rawId = prefixedId.replace(/^(deezer_pl_|audius_pl_)/, '');

  const backend = await fetchBackendJson<{ playlist?: SpotifyPlaylist }>(
    `/api/music/external-playlist?source=${source}&id=${encodeURIComponent(rawId)}`,
  );
  if (backend.available && backend.ok && backend.data?.playlist) {
    return backend.data.playlist;
  }

  if (source === 'audius') {
    try {
      const [metaResp, tracksResp] = await Promise.all([
        fetch(
          `https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(rawId)}?app_name=Nimbus`,
        ),
        fetch(
          `https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(rawId)}/tracks?app_name=Nimbus`,
        ),
      ]);
      const metaJson = metaResp.ok
        ? ((await metaResp.json()) as {
            data?: Array<{
              playlist_name?: string;
              description?: string;
              artwork?: { '480x480'?: string };
              user?: { name?: string };
            }>;
          })
        : { data: [] };
      const trJson = tracksResp.ok
        ? ((await tracksResp.json()) as {
            data?: Array<{
              id?: string;
              title?: string;
              duration?: number;
              genre?: string;
              user?: { name?: string };
              artwork?: { '480x480'?: string; '150x150'?: string };
            }>;
          })
        : { data: [] };
      const meta = metaJson.data?.[0];
      const tracks: SpotifyTrack[] = (trJson.data ?? [])
        .filter((t) => Boolean(t.id && t.title))
        .map((t) => ({
          id: `audius_${t.id}`,
          uri: `nimbus:audius:${t.id}`,
          name: t.title || 'Track',
          artists: [t.user?.name || 'Creator'],
          album: t.genre || meta?.playlist_name || 'Audius',
          albumArt: t.artwork?.['480x480'] || t.artwork?.['150x150'] || meta?.artwork?.['480x480'],
          durationMs: (t.duration ?? 180) * 1000,
          streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(t.id!)}/stream?app_name=Nimbus`,
          previewUrl: null,
          sourceTag: 'Audius',
        }));

      return {
        id: prefixedId,
        uri: `nimbus:audius:playlist:${rawId}`,
        name: meta?.playlist_name || 'Audius Playlist',
        description: meta?.description || `Audius Playlist · ${tracks.length} songs`,
        imageUrl: meta?.artwork?.['480x480'] || tracks[0]?.albumArt,
        trackCount: tracks.length,
        ownerName: `Audius · ${meta?.user?.name || 'Creator'}`,
        tracks,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export interface ResolvedStreamInfo {
  videoIds: string[];
  streamUrl?: string | null;
  previewUrl?: string | null;
}

const clientStreamResolveCache = new Map<
  string,
  { expiresAt: number; data: ResolvedStreamInfo }
>();
const inFlightStreamResolves = new Map<string, Promise<ResolvedStreamInfo>>();

function streamCacheKey(title: string, artist: string, durationMs?: number): string {
  const durSec = durationMs && durationMs > 20000 ? Math.round(durationMs / 1000) : 0;
  return `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}::${durSec}`;
}

export function getCachedTrackStream(
  title: string,
  artist: string,
  durationMs?: number,
): ResolvedStreamInfo | null {
  const hit = clientStreamResolveCache.get(streamCacheKey(title, artist, durationMs));
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }
  return null;
}

export async function resolveFullTrackStream(
  title: string,
  artist: string,
  durationMs?: number,
): Promise<ResolvedStreamInfo> {
  const key = streamCacheKey(title, artist, durationMs);
  const cached = clientStreamResolveCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const pending = inFlightStreamResolves.get(key);
  if (pending) return pending;

  const task = (async (): Promise<ResolvedStreamInfo> => {
    const params = new URLSearchParams({ title, artist });
    if (durationMs && durationMs > 20000) {
      params.set('durationSec', String(Math.round(durationMs / 1000)));
    }
    const backend = await fetchBackendJson<{
      videoIds?: string[];
      streamUrl?: string | null;
      previewUrl?: string | null;
    }>(`/api/music/full-stream?${params.toString()}`);

    let resolved: ResolvedStreamInfo;
    if (backend.available && backend.ok && backend.data) {
      resolved = {
        videoIds: Array.isArray(backend.data.videoIds)
          ? backend.data.videoIds
          : [],
        streamUrl: backend.data.streamUrl ?? null,
        previewUrl: backend.data.previewUrl ?? null,
      };
    } else {
      // Static GitHub Pages: resolve full-length streams via Piped (YouTube),
      // verified JioSaavn 320kbps MP4 and verified Audius streams.
      // EVERY candidate is validated by title/artist AND duration (±6s) —
      // unvalidated first-hits were playing remixes/covers/other songs.
      const cleanQuery = `${title} ${artist}`.trim();
      const targetSec = durationMs && durationMs > 20000 ? durationMs / 1000 : 0;
      const durDiffSec = (ms?: number) =>
        targetSec && ms && ms !== 180000 ? Math.abs(ms / 1000 - targetSec) : 9999;
      const durOK = (ms?: number) =>
        !targetSec || !ms || ms === 180000 || Math.abs(ms / 1000 - targetSec) <= 6;

      const [pipedSongs, pipedVideos, jioMatches, itunesMatches, audiusMatches] =
        await Promise.all([
          searchPipedTracks(`${cleanQuery} audio`, 'music_songs', 6, 'YouTube'),
          searchPipedTracks(`${cleanQuery} audio`, 'videos', 4, 'YouTube'),
          searchJioSaavnTracks(cleanQuery, 5),
          searchItunesTracks(cleanQuery, 3),
          searchAudiusTracks(cleanQuery, 8).catch(() => []),
        ]);

      const scoredVideos = [...pipedSongs, ...pipedVideos]
        .filter(
          (item) =>
            item.youtubeVideoId &&
            isReasonableTrackMatch(item.name, item.artists.join(' '), title, artist) &&
            durOK(item.durationMs),
        )
        .sort((a, b) => durDiffSec(a.durationMs) - durDiffSec(b.durationMs));
      const videoIds: string[] = [];
      for (const item of scoredVideos) {
        if (item.youtubeVideoId && !videoIds.includes(item.youtubeVideoId)) {
          videoIds.push(item.youtubeVideoId);
          if (videoIds.length >= 2) break;
        }
      }

      const verifiedJio = jioMatches
        .filter((m) => isReasonableTrackMatch(m.name, m.artists.join(' '), title, artist))
        .sort((a, b) => durDiffSec(a.durationMs) - durDiffSec(b.durationMs))
        .find((m) => durOK(m.durationMs));
      const verifiedAudius = audiusMatches.find(
        (m) =>
          isReasonableTrackMatch(m.name, m.artists.join(' '), title, artist) &&
          durOK(m.durationMs),
      );
      const itunesHit = itunesMatches.find((m) =>
        isReasonableTrackMatch(m.name, m.artists.join(' '), title, artist),
      );

      resolved = {
        videoIds,
        streamUrl: verifiedJio?.streamUrl ?? verifiedAudius?.streamUrl ?? null,
        previewUrl: itunesHit?.previewUrl ?? null,
      };
    }

    if (
      resolved.videoIds.length > 0 ||
      resolved.streamUrl ||
      resolved.previewUrl
    ) {
      if (clientStreamResolveCache.size > 300) {
        const firstKey = clientStreamResolveCache.keys().next().value;
        if (firstKey) clientStreamResolveCache.delete(firstKey);
      }
      clientStreamResolveCache.set(key, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        data: resolved,
      });
    }

    return resolved;
  })().finally(() => {
    inFlightStreamResolves.delete(key);
  });

  inFlightStreamResolves.set(key, task);
  return task;
}

export async function prefetchTrackStream(
  track: SpotifyTrack | null | undefined,
): Promise<ResolvedStreamInfo | null> {
  if (!track || track.isLocalFallback || track.streamUrl || track.youtubeVideoId) {
    return null;
  }
  return resolveFullTrackStream(track.name, track.artists[0] || '', track.durationMs).catch(
    () => null,
  );
}

interface MicrolinkEmbedEntity {
  type?: string;
  id?: string;
  uri?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  coverArt?: { sources?: Array<{ url?: string }> };
  visualIdentity?: { image?: Array<{ url?: string }> };
  trackList?: Array<{
    uri?: string;
    uid?: string;
    title?: string;
    subtitle?: string;
    duration?: number;
    audioPreview?: { url?: string } | null;
  }>;
}

async function fetchStaticSpotifyEmbedViaMicrolink(
  type: 'playlist' | 'album',
  id: string,
): Promise<SpotifyPlaylist | null> {
  try {
    const embedUrl = `https://open.spotify.com/embed/${type}/${encodeURIComponent(id)}`;
    const apiUrl = `https://api.microlink.io/?url=${encodeURIComponent(embedUrl)}&data.nextData.selector=%23__NEXT_DATA__`;
    const resp = await fetch(apiUrl);
    if (!resp.ok) return null;

    const payload = (await resp.json()) as {
      data?: {
        title?: string;
        image?: { url?: string };
        nextData?:
          | string
          | {
              props?: {
                pageProps?: {
                  state?: {
                    data?: {
                      entity?: MicrolinkEmbedEntity;
                    };
                  };
                };
              };
            };
      };
    };

    const nextObj =
      typeof payload.data?.nextData === 'string'
        ? (JSON.parse(payload.data.nextData) as {
            props?: { pageProps?: { state?: { data?: { entity?: MicrolinkEmbedEntity } } } };
          })
        : payload.data?.nextData;

    const entity = nextObj?.props?.pageProps?.state?.data?.entity;
    if (!entity || !Array.isArray(entity.trackList) || entity.trackList.length === 0) {
      return null;
    }

    const coverUrl =
      entity.visualIdentity?.image?.[0]?.url ||
      entity.coverArt?.sources?.[0]?.url ||
      payload.data?.image?.url;
    const playlistName = entity.name || entity.title || payload.data?.title || `Spotify ${type}`;

    const tracks: SpotifyTrack[] = entity.trackList.map((item, idx) => {
      const uriParts = item.uri?.split(':') ?? [];
      const trackId = uriParts[uriParts.length - 1] || `${id}_${idx}`;
      const artists = item.subtitle
        ? item.subtitle.split(',').map((s) => s.trim()).filter(Boolean)
        : ['Artist'];

      return {
        id: trackId,
        uri: item.uri || `spotify:track:${trackId}`,
        name: item.title || `Track ${idx + 1}`,
        artists,
        album: playlistName,
        albumArt: coverUrl,
        durationMs: item.duration ?? 180000,
        previewUrl: item.audioPreview?.url ?? null,
        sourceTag: 'Spotify (Metadata)',
        metadataSource: 'Spotify',
      };
    });

    return {
      id,
      uri: entity.uri || `spotify:${type}:${id}`,
      name: playlistName,
      description:
        entity.subtitle ||
        entity.description ||
        `Imported from Spotify (${tracks.length} songs)`,
      imageUrl: coverUrl,
      trackCount: tracks.length,
      ownerName: entity.subtitle || 'Spotify',
      tracks,
    };
  } catch {
    return null;
  }
}

export async function fetchFeaturedPlaylists(): Promise<SpotifyPlaylist[]> {
  const backend = await fetchBackendJson<{ playlists?: SpotifyPlaylist[] }>(
    '/api/music/featured',
  );
  if (backend.available && backend.ok && backend.data?.playlists?.length) {
    return backend.data.playlists;
  }

  // Static mode: retrieve real featured Spotify playlists directly via public embed reader
  const fetched = await Promise.all(
    FEATURED_SPOTIFY_IDS.map((pid) => fetchStaticSpotifyEmbedViaMicrolink('playlist', pid)),
  );
  const validSpotify = fetched.filter((p): p is SpotifyPlaylist =>
    Boolean(p && p.tracks && p.tracks.length > 0),
  );
  if (validSpotify.length > 0) {
    return validSpotify;
  }

  const [lofiTracks, popTracks] = await Promise.all([
    searchPipedTracks('lofi chill beats study', 'music_songs', 10, 'Full Stream'),
    searchJioSaavnTracks('top chill pop hits', 10),
  ]);

  const dynamicFeatured: SpotifyPlaylist[] = [];
  if (lofiTracks.length > 0) {
    dynamicFeatured.push({
      id: 'sky-lofi-clouds',
      uri: 'nimbus:playlist:sky-lofi-clouds',
      name: 'Lofi Cloud Drift',
      description: 'Full-length beats & ambient chill sessions.',
      imageUrl: lofiTracks[0].albumArt,
      trackCount: lofiTracks.length,
      ownerName: 'Nimbus Sky',
      tracks: lofiTracks,
    });
  }
  if (popTracks.length > 0) {
    dynamicFeatured.push({
      id: 'sky-daylight-hits',
      uri: 'nimbus:playlist:sky-daylight-hits',
      name: 'Daylight Sky Rotation',
      description: 'Bright afternoon hits & acoustic favorites.',
      imageUrl: popTracks[0].albumArt,
      trackCount: popTracks.length,
      ownerName: 'Nimbus Sky',
      tracks: popTracks,
    });
  }

  return [...dynamicFeatured, ...SKY_STARTER_PLAYLISTS];
}

export async function importPublicSpotifyLink(
  type: 'playlist' | 'track' | 'album' | null,
  id: string | null,
  rawUrl?: string,
): Promise<{ ok: boolean; playlist?: SpotifyPlaylist; error?: string }> {
  const qs = new URLSearchParams();
  if (type) qs.set('type', type);
  if (id) qs.set('id', id);
  if (rawUrl) qs.set('url', rawUrl);

  const backend = await fetchBackendJson<{
    playlist?: SpotifyPlaylist;
    error?: string;
  }>(`/api/music/spotify-import?${qs.toString()}`, { credentials: 'include' });

  if (backend.available) {
    if (backend.ok && backend.data?.playlist) {
      return { ok: true, playlist: backend.data.playlist };
    }
    const browserToken = await getValidPkceToken();
    if (!browserToken) {
      return {
        ok: false,
        error:
          backend.data?.error ||
          'Could not retrieve songs for this Spotify link.',
      };
    }
  }

  // Resolve spotify.link / spoti.fi short links in static mode via Microlink redirect follow
  let resolvedType = type;
  let resolvedId = id;
  if ((!resolvedType || !resolvedId) && rawUrl) {
    try {
      const ml = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(rawUrl)}`,
      ).then((r) => r.json() as Promise<{ data?: { url?: string } }>);
      if (ml.data?.url) {
        const parsed = parseSpotifyLink(ml.data.url);
        if (parsed) {
          resolvedType = parsed.type;
          resolvedId = parsed.id;
        }
      }
    } catch {
      // Handled below
    }
  }

  if (!resolvedType || !resolvedId) {
    return {
      ok: false,
      error:
        'Paste a valid open.spotify.com/playlist/..., /album/..., or /track/... URL.',
    };
  }

  // 1. If optionally signed in via PKCE, try authenticated Spotify Web API first (private + >100 tracks)
  const token = await getValidPkceToken();
  if (token) {
    if (resolvedType === 'playlist') {
      const pl = await fetchSpotifyPlaylistById(resolvedId);
      if (pl && (pl.tracks?.length ?? 0) > 0) return { ok: true, playlist: pl };
    } else if (resolvedType === 'album') {
      const albRes = await spotifyWebApiGet<{
        id?: string;
        uri?: string;
        name?: string;
        images?: Array<{ url?: string }>;
        artists?: Array<{ name?: string }>;
        tracks?: { total?: number; next?: string | null; items?: RawSpotifyTrack[] };
      }>(token, `/albums/${encodeURIComponent(resolvedId)}`);
      if (albRes.data?.id) {
        const albumArt = albRes.data.images?.[0]?.url;
        const albumName = albRes.data.name || 'Spotify Album';
        const tracks = (albRes.data.tracks?.items ?? [])
          .map((t) => normalizeSpotifyTrack(t, albumName, albumArt))
          .filter((t): t is SpotifyTrack => Boolean(t));

        let nextUrl = albRes.data.tracks?.next ?? null;
        let pages = 0;
        while (nextUrl && pages < 3) {
          pages++;
          const page = await spotifyWebApiGet<{
            next?: string | null;
            items?: RawSpotifyTrack[];
          }>(token, nextUrl);
          if (!page.data) break;
          for (const item of page.data.items ?? []) {
            const t = normalizeSpotifyTrack(item, albumName, albumArt);
            if (t) tracks.push(t);
          }
          nextUrl = page.data.next ?? null;
        }

        if (tracks.length > 0) {
          return {
            ok: true,
            playlist: {
              id: albRes.data.id,
              uri: albRes.data.uri || `spotify:album:${albRes.data.id}`,
              name: albumName,
              imageUrl: albumArt,
              trackCount: albRes.data.tracks?.total ?? tracks.length,
              ownerName: albRes.data.artists?.[0]?.name || 'Spotify',
              tracks,
            },
          };
        }
      }
    } else if (resolvedType === 'track') {
      const trRes = await spotifyWebApiGet<RawSpotifyTrack>(
        token,
        `/tracks/${encodeURIComponent(resolvedId)}`,
      );
      const track = normalizeSpotifyTrack(trRes.data);
      if (track) {
        return {
          ok: true,
          playlist: {
            id: resolvedId,
            uri: track.uri,
            name: track.name,
            imageUrl: track.albumArt,
            trackCount: 1,
            ownerName: track.artists[0] || 'Spotify',
            tracks: [track],
          },
        };
      }
    }
  }

  // 2. No login required: read the exact Spotify embed trackList via CORS-safe embed extractor
  if (resolvedType === 'playlist' || resolvedType === 'album') {
    const embedPl = await fetchStaticSpotifyEmbedViaMicrolink(resolvedType, resolvedId);
    if (embedPl && (embedPl.tracks?.length ?? 0) > 0) {
      return { ok: true, playlist: embedPl };
    }
    return {
      ok: false,
      error:
        'Could not retrieve songs for this Spotify link. Make sure the playlist is Public (private or personalized mixes require Login).',
    };
  }

  // Single Spotify track link without login -> oEmbed metadata + exact full-song resolution
  try {
    const oembedResp = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${resolvedId}`)}`,
    );
    if (!oembedResp.ok) {
      return { ok: false, error: 'Could not retrieve this Spotify track link.' };
    }
    const meta = (await oembedResp.json()) as {
      title?: string;
      thumbnail_url?: string;
    };
    const title = meta.title || 'Spotify Track';
    const [jio, piped] = await Promise.all([
      searchJioSaavnTracks(title, 2),
      searchPipedTracks(title, 'music_songs', 2),
    ]);
    const matchedTrack: SpotifyTrack = {
      id: resolvedId,
      uri: `spotify:track:${resolvedId}`,
      name: title,
      artists: jio[0]?.artists || piped[0]?.artists || ['Spotify'],
      album: title,
      albumArt: meta.thumbnail_url || jio[0]?.albumArt || piped[0]?.albumArt,
      durationMs: jio[0]?.durationMs || piped[0]?.durationMs || 180000,
      streamUrl: jio[0]?.streamUrl ?? null,
      youtubeVideoId: piped[0]?.youtubeVideoId,
      sourceTag: 'Spotify (Metadata)',
      metadataSource: 'Spotify',
    };
    return {
      ok: true,
      playlist: {
        id: resolvedId,
        uri: `spotify:track:${resolvedId}`,
        name: title,
        imageUrl: matchedTrack.albumArt,
        trackCount: 1,
        ownerName: matchedTrack.artists[0] || 'Spotify',
        tracks: [matchedTrack],
      },
    };
  } catch {
    return { ok: false, error: 'Could not import this Spotify link.' };
  }
}

export async function fetchTrackLyrics(
  title: string,
  artist: string,
  durationSec: number,
): Promise<LyricsResult | null> {
  const cacheKey = lyricsCacheKey(title, artist, durationSec);
  const cached = readLyricsCache(cacheKey);
  if (cached) return cached;

  const cleanTitle = title
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s*\[.*?\]\s*/g, ' ')
    .replace(
      /\s*[-~|]\s*(slowed|reverb|cover|remix|edit|nightcore|audio|lyric|official).*$/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();

  const fromRecord = (data: LyricsResult, fallbackTitle: string): LyricsResult => ({
    trackName: data.trackName || fallbackTitle,
    artistName: data.artistName || artist,
    albumName: data.albumName ?? null,
    syncedLyrics: data.syncedLyrics ?? null,
    plainLyrics: data.plainLyrics ?? null,
    lyricsfile: data.lyricsfile ?? null,
    hasWordSync: Boolean(data.hasWordSync),
  });

  let result: LyricsResult | null = null;

  // Local full-stack server first (adds caching + identification headers).
  const params = new URLSearchParams({
    title,
    artist,
    durationSec: String(Math.round(durationSec)),
  });
  const backend = await fetchBackendJson<LyricsResult>(
    `/api/music/lyrics?${params.toString()}`,
  );
  if (backend.available && backend.ok && backend.data) {
    result = fromRecord(backend.data, title);
  }

  // Direct CORS-enabled LRCLIB fallback (static hosting / offline server).
  if (!result || (!result.syncedLyrics && !result.lyricsfile && !result.plainLyrics)) {
    try {
      const headers = {
        'Lrclib-Client': 'Nebula v1.0 (https://github.com/nebula-music)',
      };
      const getParams = new URLSearchParams({
        track_name: cleanTitle || title,
        artist_name: artist,
      });
      if (durationSec > 0) {
        getParams.set('duration', String(Math.round(durationSec)));
      }
      const directResp = await fetch(`https://lrclib.net/api/get?${getParams.toString()}`, {
        headers,
      });
      if (directResp.ok) {
        const data = (await directResp.json()) as LyricsResult;
        if (data.syncedLyrics || data.plainLyrics || data.lyricsfile) {
          result = fromRecord(data, title);
        }
      }

      if (!result) {
        const searchResp = await fetch(
          `https://lrclib.net/api/search?q=${encodeURIComponent(
            `${cleanTitle || title} ${artist}`.trim(),
          )}`,
          { headers },
        );
        if (searchResp.ok) {
          const list = (await searchResp.json()) as LyricsResult[];
          // Prefer the closest duration so radio edits / live versions don't
          // borrow each other's timestamps.
          const matching = list.filter(
            (item) => item.syncedLyrics || item.plainLyrics || item.lyricsfile,
          );
          const target = Math.round(durationSec);
          matching.sort((a, b) => {
            const aDiff = Math.abs((a.duration ?? target) - target);
            const bDiff = Math.abs((b.duration ?? target) - target);
            return aDiff - bDiff;
          });
          const first = matching[0];
          if (first) result = fromRecord(first, title);
        }
      }
    } catch {
      // Ignore lyrics errors — playback continues without lyrics.
    }
  }

  if (result) writeLyricsCache(cacheKey, result);

  return (
    result ?? {
      trackName: title,
      artistName: artist,
      syncedLyrics: null,
      plainLyrics: null,
      lyricsfile: null,
      hasWordSync: false,
    }
  );
}
