import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  getRedirectUri,
  getValidSpotifyAccessToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
} from './server/oauthHelpers.ts';

const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;
const ALLOWED_SPOTIFY_TYPES = new Set(['playlist', 'track', 'album']);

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
  // Playing through here means the listen happens on the user's own
  // Spotify account (devices, history, recommendations) with no ads.
  'streaming',
  'user-modify-playback-state',
  'user-read-playback-state',
].join(' ');

interface NormalizedTrack {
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
}

interface NormalizedPlaylist {
  id: string;
  uri: string;
  name: string;
  description?: string;
  imageUrl?: string;
  trackCount: number;
  ownerName?: string;
  tracks: NormalizedTrack[];
}

interface NormalizedArtist {
  id: string;
  name: string;
  imageUrl?: string;
  genres?: string[];
  followers?: number;
}

interface SpotifyEmbedTrackItem {
  uri?: string;
  uid?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
  audioPreview?: { url?: string } | null;
}

interface SpotifyEmbedEntity {
  type?: string;
  id?: string;
  uri?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  coverArt?: { sources?: Array<{ url?: string }> };
  visualIdentity?: { image?: Array<{ url?: string }> };
  artists?: Array<{ name?: string }>;
  duration?: number;
  audioPreview?: { url?: string } | null;
  trackList?: SpotifyEmbedTrackItem[];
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

function normalizeSpotifyApiTrack(
  t: RawSpotifyTrack | null | undefined,
  fallbackAlbumName?: string,
  fallbackAlbumArt?: string,
): NormalizedTrack | null {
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

function extractSpotifyIdFromUri(uri: string | undefined, fallback: string): string {
  if (!uri) return fallback;
  const parts = uri.split(':');
  return parts[parts.length - 1] || fallback;
}

function extractCoverUrl(entity: SpotifyEmbedEntity): string | undefined {
  return (
    entity.visualIdentity?.image?.[0]?.url ||
    entity.coverArt?.sources?.[0]?.url ||
    undefined
  );
}

async function fetchSpotifyEmbedEntity(
  type: 'playlist' | 'track' | 'album',
  id: string,
): Promise<NormalizedPlaylist | null> {
  if (!ALLOWED_SPOTIFY_TYPES.has(type) || !SPOTIFY_ID_REGEX.test(id)) {
    return null;
  }

  const targetUrl = `https://open.spotify.com/embed/${type}/${id}`;
  const resp = await fetch(targetUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
  });

  if (!resp.ok) return null;

  const html = await resp.text();
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  );
  if (!match?.[1]) return null;

  const nextData = JSON.parse(match[1]) as {
    props?: {
      pageProps?: {
        state?: {
          data?: {
            entity?: SpotifyEmbedEntity;
          };
        };
      };
    };
  };

  const entity = nextData?.props?.pageProps?.state?.data?.entity;
  if (!entity) return null;

  const coverUrl = extractCoverUrl(entity);
  const title = entity.name || entity.title || `Spotify ${type}`;

  if (type === 'track') {
    const singleTrack: NormalizedTrack = {
      id,
      uri: entity.uri || `spotify:track:${id}`,
      name: title,
      artists:
        entity.artists?.map((a) => a.name || '').filter(Boolean) ??
        (entity.subtitle
          ? entity.subtitle.split(',').map((s) => s.trim())
          : ['Spotify Artist']),
      album: title,
      albumArt: coverUrl,
      durationMs: entity.duration ?? 180000,
      previewUrl: entity.audioPreview?.url ?? null,
      sourceTag: 'Spotify (Metadata)',
      metadataSource: 'Spotify',
    };
    return {
      id,
      uri: singleTrack.uri,
      name: title,
      description: singleTrack.artists.join(', '),
      imageUrl: coverUrl,
      trackCount: 1,
      ownerName: singleTrack.artists[0] || 'Spotify',
      tracks: [singleTrack],
    };
  }

  const rawTracks = Array.isArray(entity.trackList) ? entity.trackList : [];
  const tracks: NormalizedTrack[] = rawTracks.map((item, index) => {
    const trackId = extractSpotifyIdFromUri(item.uri, `${id}_${index}`);
    const artists = item.subtitle
      ? item.subtitle
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : ['Unknown Artist'];

    return {
      id: trackId,
      uri: item.uri || `spotify:track:${trackId}`,
      name: item.title || `Track ${index + 1}`,
      artists,
      album: title,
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
    name: title,
    description:
      entity.subtitle ||
      entity.description ||
      `Imported from Spotify (${tracks.length} songs)`,
    imageUrl: coverUrl,
    trackCount: tracks.length,
    ownerName: entity.subtitle || 'Spotify',
    tracks,
  };
}

const FEATURED_SPOTIFY_IDS = [
  '37i9dQZF1DXcBWIGoYBM5M', // Today's Top Hits
  '37i9dQZF1DWWQRwui0ExPn', // Lofi Beats
  '37i9dQZF1DX4WYpdgoIcn6', // Chill Hits
  '37i9dQZF1DX4sWSpwq3LiO', // Peaceful Piano
];

let featuredCache: { expiresAt: number; playlists: NormalizedPlaylist[] } | null =
  null;

async function spotifyApiGet<T>(
  accessToken: string,
  endpoint: string,
): Promise<T | null> {
  const url = endpoint.startsWith('https://api.spotify.com/')
    ? endpoint
    : `https://api.spotify.com/v1${endpoint}`;
  let resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (resp.status === 429) {
    const retrySec = Number(resp.headers.get('retry-after') || '1');
    if (Number.isFinite(retrySec) && retrySec > 0 && retrySec <= 2) {
      await new Promise((r) => setTimeout(r, retrySec * 1000));
      resp = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    }
  }
  if (!resp.ok) return null;
  return (await resp.json()) as T;
}

async function fetchSpotifyApiPlaylistFull(
  token: string,
  id: string,
): Promise<NormalizedPlaylist | null> {
  const pl = await spotifyApiGet<{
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
  }>(token, `/playlists/${id}`);

  if (!pl || !pl.id) return null;

  const collected: NormalizedTrack[] = [];
  const collectItems = (
    items?: Array<{ track?: RawSpotifyTrack | null; item?: RawSpotifyTrack | null }>,
  ) => {
    for (const entry of items ?? []) {
      const normalized = normalizeSpotifyApiTrack(entry.track ?? entry.item);
      if (normalized) collected.push(normalized);
    }
  };

  collectItems(pl.tracks?.items);

  let nextUrl = pl.tracks?.next ?? null;
  let pages = 0;
  while (nextUrl && pages < 4) {
    pages++;
    const page = await spotifyApiGet<{
      next?: string | null;
      items?: Array<{ track?: RawSpotifyTrack | null; item?: RawSpotifyTrack | null }>;
    }>(token, nextUrl);
    if (!page) break;
    collectItems(page.items);
    nextUrl = page.next ?? null;
  }

  return {
    id: pl.id,
    uri: pl.uri || `spotify:playlist:${pl.id}`,
    name: pl.name || 'Spotify Playlist',
    description: pl.description || '',
    imageUrl: pl.images?.[0]?.url,
    trackCount: pl.tracks?.total ?? collected.length,
    ownerName: pl.owner?.display_name || 'Spotify',
    tracks: collected,
  };
}

async function fetchSpotifyApiEntity(
  token: string,
  type: 'playlist' | 'track' | 'album',
  id: string,
): Promise<NormalizedPlaylist | null> {
  if (type === 'playlist') {
    return fetchSpotifyApiPlaylistFull(token, id);
  }
  if (type === 'album') {
    const alb = await spotifyApiGet<{
      id?: string;
      uri?: string;
      name?: string;
      images?: Array<{ url?: string }>;
      artists?: Array<{ name?: string }>;
      tracks?: { total?: number; next?: string | null; items?: RawSpotifyTrack[] };
    }>(token, `/albums/${id}`);
    if (!alb?.id) return null;
    const coverArt = alb.images?.[0]?.url;
    const albumName = alb.name || 'Spotify Album';
    const collected: NormalizedTrack[] = (alb.tracks?.items ?? [])
      .map((t) => normalizeSpotifyApiTrack(t, albumName, coverArt))
      .filter((t): t is NormalizedTrack => Boolean(t));

    let nextUrl = alb.tracks?.next ?? null;
    let pages = 0;
    while (nextUrl && pages < 3) {
      pages++;
      const page = await spotifyApiGet<{
        next?: string | null;
        items?: RawSpotifyTrack[];
      }>(token, nextUrl);
      if (!page) break;
      for (const item of page.items ?? []) {
        const normalized = normalizeSpotifyApiTrack(item, albumName, coverArt);
        if (normalized) collected.push(normalized);
      }
      nextUrl = page.next ?? null;
    }

    return {
      id: alb.id,
      uri: alb.uri || `spotify:album:${alb.id}`,
      name: albumName,
      description: alb.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Spotify Album',
      imageUrl: coverArt,
      trackCount: alb.tracks?.total ?? collected.length,
      ownerName: alb.artists?.[0]?.name || 'Spotify',
      tracks: collected,
    };
  }

  const tr = await spotifyApiGet<RawSpotifyTrack>(token, `/tracks/${id}`);
  const normalized = normalizeSpotifyApiTrack(tr);
  if (!normalized) return null;
  return {
    id: normalized.id,
    uri: normalized.uri,
    name: normalized.name,
    description: normalized.artists.join(', '),
    imageUrl: normalized.albumArt,
    trackCount: 1,
    ownerName: normalized.artists[0] || 'Spotify',
    tracks: [normalized],
  };
}

async function resolveShortSpotifyShareUrl(
  rawUrl: string,
): Promise<{ type: 'playlist' | 'track' | 'album'; id: string } | null> {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (!['spotify.link', 'spoti.fi', 'spotify.app.link', 'open.spotify.com'].includes(host)) {
      return null;
    }
    let finalUrl = parsed.href;
    if (host !== 'open.spotify.com') {
      const resp = await fetch(parsed.href, {
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      });
      finalUrl = resp.url || parsed.href;
    }
    const target = new URL(finalUrl);
    if (target.hostname.toLowerCase() !== 'open.spotify.com') return null;
    const rawSegs = target.pathname.split('/').filter(Boolean);
    let idx = 0;
    if (rawSegs[idx]?.toLowerCase().startsWith('intl-')) idx++;
    if (rawSegs[idx]?.toLowerCase() === 'embed') idx++;
    if (rawSegs[idx]?.toLowerCase() === 'user' && rawSegs[idx + 1]) idx += 2;
    const t = rawSegs[idx]?.toLowerCase();
    const id = rawSegs[idx + 1];
    if (
      (t === 'playlist' || t === 'track' || t === 'album') &&
      id &&
      SPOTIFY_ID_REGEX.test(id)
    ) {
      return { type: t, id };
    }
  } catch {
    return null;
  }
  return null;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// --- SPOTIFY OAUTH ROUTES ---
app.get('/api/auth/url', (_req, res) => {
  const clientId = process.env['SPOTIFY_CLIENT_ID'];
  if (!clientId) {
    res.status(500).json({
      error:
        'SPOTIFY_CLIENT_ID is not configured in Settings > Secrets yet.',
    });
    return;
  }

  const { state, nonce } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri('/auth/callback'),
    scope: SPOTIFY_SCOPES,
    state,
    show_dialog: 'true',
  });

  res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error =
    typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code =
    typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state =
    typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  if (error) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, `Spotify returned: ${error}`));
    return;
  }

  if (!code || !state) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Missing authorization code or state.'));
    return;
  }

  if (!stateNonce) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'Missing browser state cookie (third-party cookies may be blocked in this iframe). Try allowing third-party cookies or opening Nimbus in a full browser tab.',
        ),
      );
    return;
  }

  if (!consumeOAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          'OAuth state expired or invalid. Please try clicking Spotify Login again.',
        ),
      );
    return;
  }

  const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret) {
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(false, 'Spotify client secrets are missing'),
      );
    return;
  }

  try {
    const basicAuth = Buffer.from(
      `${clientId}:${clientSecret}`,
      'utf8',
    ).toString('base64');

    const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || 'Token exchange failed',
      );
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSpotifySession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresInSec: tokenData.expires_in,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Spotify OAuth callback error:', err);
    const msg = err instanceof Error ? err.message : 'Token exchange failed';
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, msg));
  }
});

function parseSpotifyCredentialInput(rawInput: string): {
  kind: 'token' | 'cookie' | 'unknown';
  value: string;
} {
  const trimmed = rawInput.trim().replace(/^['"]+|['"]+$/g, '');
  if (!trimmed) return { kind: 'unknown', value: '' };

  if (trimmed.startsWith('{') || trimmed.includes('"accessToken"') || trimmed.includes('"access_token"')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        accessToken?: string;
        access_token?: string;
      };
      const tok = (parsed.accessToken || parsed.access_token || '').trim();
      if (tok) return { kind: 'token', value: tok };
    } catch {
      const jsonMatch = /"(?:accessToken|access_token)"\s*:\s*"([^"]+)"/.exec(trimmed);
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

async function exchangeSpDcCookieForAccessToken(
  spDc: string,
): Promise<{ token: string | null; reason?: string }> {
  const browserHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/json',
    'Accept-Language': 'en-US,en;q=0.9',
    Cookie: `sp_dc=${spDc}`,
  };

  try {
    const htmlResp = await fetch('https://open.spotify.com/', {
      headers: browserHeaders,
    });
    if (htmlResp.ok) {
      const html = await htmlResp.text();
      const sessionMatch = html.match(
        /<script id="session" type="application\/json">([\s\S]*?)<\/script>/,
      );
      if (sessionMatch?.[1]) {
        const sessionJson = JSON.parse(sessionMatch[1]) as {
          accessToken?: string;
        };
        if (sessionJson.accessToken) {
          return { token: sessionJson.accessToken };
        }
      }
      const inlineTokenMatch = /"accessToken"\s*:\s*"(BQ[A-Za-z0-9._-]+)"/.exec(html);
      if (inlineTokenMatch?.[1]) {
        return { token: inlineTokenMatch[1] };
      }
    }
  } catch {
    // Try transport endpoint next
  }

  try {
    const tokResp = await fetch(
      'https://open.spotify.com/get_access_token?reason=transport&productType=web_player',
      { headers: browserHeaders },
    );
    if (tokResp.ok) {
      const data = (await tokResp.json()) as {
        accessToken?: string;
        isAnonymous?: boolean;
      };
      if (data.accessToken && !data.isAnonymous) {
        return { token: data.accessToken };
      }
    }
  } catch {
    // Blocked by Spotify TOTP protection
  }

  return {
    token: null,
    reason:
      'Spotify now protects raw sp_dc cookie exchanges with a browser challenge. Copy your Spotify Access Token (starts with BQ... from DevTools Network -> Authorization: Bearer) and paste it here instead.',
  };
}

app.post('/api/auth/token-login', async (req, res) => {
  const reqHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.get('host');
  if (!isAllowedRequestOrigin(req.headers.origin, reqHost)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawCredential =
    typeof req.body?.credential === 'string' ? req.body.credential : '';
  if (!rawCredential.trim() || rawCredential.length > 8192) {
    res.status(400).json({
      error: 'Paste a Spotify Access Token (BQ...) or sp_dc cookie value.',
    });
    return;
  }

  const parsed = parseSpotifyCredentialInput(rawCredential);
  if (parsed.kind === 'unknown' || !parsed.value) {
    res.status(400).json({
      error:
        'Unrecognized format. Paste a Spotify Bearer/Access Token (starts with BQ...) or sp_dc=... cookie.',
    });
    return;
  }

  let accessToken = parsed.value;
  if (parsed.kind === 'cookie') {
    const exchanged = await exchangeSpDcCookieForAccessToken(parsed.value);
    if (!exchanged.token) {
      res.status(400).json({ error: exchanged.reason });
      return;
    }
    accessToken = exchanged.token;
  }

  try {
    const meResp = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!meResp.ok) {
      if (meResp.status === 429) {
        const retryAfter = meResp.headers.get('retry-after');
        const waitHint = retryAfter ? ` (~${retryAfter}s)` : '';
        res.status(429).json({
          error: `Spotify temporarily rate-limited the cloud server${waitHint} (HTTP 429). Paste a Bearer BQ... token (verified directly in your browser) or wait a moment and try again.`,
        });
        return;
      }
      const detail =
        meResp.status === 401
          ? 'This Spotify token has expired or is invalid. Grab a fresh token from open.spotify.com.'
          : meResp.status === 403
            ? 'Spotify returned 403 Forbidden for this token. Use a fresh web-player Authorization Bearer token from open.spotify.com.'
            : `Spotify rejected this token (HTTP ${meResp.status}).`;
      res.status(401).json({ error: detail });
      return;
    }

    const me = (await meResp.json()) as {
      id?: string;
      display_name?: string;
      email?: string;
      product?: string;
      images?: Array<{ url?: string }>;
    };

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSpotifySession(sessionId, {
      accessToken,
      expiresInSec: 3600,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      ok: true,
      profile: {
        id: me.id,
        displayName: me.display_name || 'Spotify Listener',
        email: me.email,
        product: me.product || 'open',
        avatarUrl: me.images?.[0]?.url,
        connected: true,
      },
    });
  } catch {
    res.status(502).json({
      error: 'Network error while verifying token with Spotify.',
    });
  }
});

app.get('/api/auth/status', async (req, res) => {
  const configured = true;
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.json({ connected: false, configured, profile: null, authError: null });
    return;
  }

  try {
    const meResp = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!meResp.ok) {
      const errBody = await meResp.text().catch(() => '');
      const authError =
        meResp.status === 401
          ? 'Spotify session token expired. Paste a fresh Spotify token to sign back in.'
          : `Spotify profile lookup failed (HTTP ${meResp.status}${errBody ? `: ${errBody.slice(0, 100)}` : ''}).`;
      res.json({ connected: false, configured, profile: null, authError });
      return;
    }

    const me = (await meResp.json()) as {
      id?: string;
      display_name?: string;
      email?: string;
      product?: string;
      images?: Array<{ url?: string }>;
    };

    res.json({
      connected: true,
      configured,
      authError: null,
      profile: {
        id: me.id,
        displayName: me.display_name || 'Spotify Listener',
        email: me.email,
        product: me.product || 'open',
        avatarUrl: me.images?.[0]?.url,
        connected: true,
      },
    });
  } catch {
    res.json({
      connected: false,
      configured,
      profile: null,
      authError: 'Network error while verifying Spotify profile.',
    });
  }
});

app.get('/api/auth/token', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({ ok: false, error: 'No active Spotify session.' });
    return;
  }
  res.json({ ok: true, accessToken: token, expiresInSec: 3600 });
});

app.post('/api/auth/logout', (req, res) => {
  const reqHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.get('host');
  if (!isAllowedRequestOrigin(req.headers.origin, reqHost)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSpotifySession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// --- PERSONALIZED SPOTIFY FEED & API PROXY ---
app.get('/api/spotify/feed', async (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Not signed in with Spotify' });
    return;
  }

  try {
    const [
      playlistsRaw,
      savedAlbumsRaw,
      savedTracksRaw,
      recentRaw,
      topTracksRaw,
      topArtistsRaw,
      categoriesRaw,
    ] = await Promise.all([
      spotifyApiGet<{
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          description?: string;
          images?: Array<{ url?: string }>;
          tracks?: { total?: number };
          owner?: { display_name?: string };
        }>;
      }>(token, '/me/playlists?limit=24'),
      spotifyApiGet<{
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
      }>(token, '/me/albums?limit=16'),
      spotifyApiGet<{
        items?: Array<{ track?: RawSpotifyTrack }>;
      }>(token, '/me/tracks?limit=25'),
      spotifyApiGet<{
        items?: Array<{ track?: RawSpotifyTrack }>;
      }>(token, '/me/player/recently-played?limit=20'),
      spotifyApiGet<{
        items?: RawSpotifyTrack[];
      }>(token, '/me/top/tracks?limit=20&time_range=short_term'),
      spotifyApiGet<{
        items?: Array<{
          id?: string;
          name?: string;
          genres?: string[];
          followers?: { total?: number };
          images?: Array<{ url?: string }>;
        }>;
      }>(token, '/me/top/artists?limit=12&time_range=medium_term'),
      spotifyApiGet<{
        categories?: {
          items?: Array<{
            id?: string;
            name?: string;
            icons?: Array<{ url?: string }>;
          }>;
        };
      }>(token, '/browse/categories?limit=12'),
    ]);

    const userPlaylists: NormalizedPlaylist[] = (playlistsRaw?.items ?? [])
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
      }));

    const savedAlbums: NormalizedPlaylist[] = (savedAlbumsRaw?.items ?? [])
      .filter((entry) => Boolean(entry.album?.id && entry.album?.name))
      .map((entry) => {
        const alb = entry.album!;
        const albumArt = alb.images?.[0]?.url;
        const albumName = alb.name!;
        const albumTracks = (alb.tracks?.items ?? [])
          .map((t) => normalizeSpotifyApiTrack(t, albumName, albumArt))
          .filter((t): t is NormalizedTrack => Boolean(t));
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
      });

    const likedTracks = (savedTracksRaw?.items ?? [])
      .map((i) => normalizeSpotifyApiTrack(i.track))
      .filter((t): t is NormalizedTrack => Boolean(t));

    const recentTracks = (recentRaw?.items ?? [])
      .map((i) => normalizeSpotifyApiTrack(i.track))
      .filter((t): t is NormalizedTrack => Boolean(t));

    const topTracks = (topTracksRaw?.items ?? [])
      .map((t) => normalizeSpotifyApiTrack(t))
      .filter((t): t is NormalizedTrack => Boolean(t));

    const topArtists: NormalizedArtist[] = (topArtistsRaw?.items ?? [])
      .filter((a) => Boolean(a.id && a.name))
      .map((a) => ({
        id: a.id!,
        name: a.name!,
        imageUrl: a.images?.[0]?.url,
        genres: a.genres?.slice(0, 3) ?? [],
        followers: a.followers?.total,
      }));

    const categories = (categoriesRaw?.categories?.items ?? [])
      .filter((c) => Boolean(c.id && c.name))
      .map((c) => ({
        id: c.id!,
        name: c.name!,
        imageUrl: c.icons?.[0]?.url,
      }));

    res.json({
      userPlaylists,
      savedAlbums,
      likedTracks,
      recentTracks,
      topTracks,
      topArtists,
      categories,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Spotify feed' });
  }
});

app.get('/api/spotify/playlist/:id', async (req, res) => {
  const id = req.params.id;
  if (!SPOTIFY_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid playlist ID' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (token) {
    try {
      const playlist = await fetchSpotifyApiPlaylistFull(token, id);
      if (playlist) {
        res.json({ playlist });
        return;
      }
    } catch {
      // Fallback to public embed
    }
  }

  const embed = await fetchSpotifyEmbedEntity('playlist', id);
  if (!embed) {
    res.status(404).json({ error: 'Playlist not found' });
    return;
  }
  res.json({ playlist: embed });
});

app.get('/api/spotify/artist/:id', async (req, res) => {
  const id = req.params.id;
  if (!SPOTIFY_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid artist ID' });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Sign in with Spotify to browse artist details' });
    return;
  }

  try {
    const [artist, top, albums] = await Promise.all([
      spotifyApiGet<{
        id?: string;
        name?: string;
        genres?: string[];
        followers?: { total?: number };
        images?: Array<{ url?: string }>;
      }>(token, `/artists/${id}`),
      spotifyApiGet<{ tracks?: RawSpotifyTrack[] }>(
        token,
        `/artists/${id}/top-tracks`,
      ),
      spotifyApiGet<{
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          images?: Array<{ url?: string }>;
          total_tracks?: number;
          release_date?: string;
        }>;
      }>(token, `/artists/${id}/albums?include_groups=album,single&limit=12`),
    ]);

    if (!artist || !artist.id) {
      res.status(404).json({ error: 'Artist not found' });
      return;
    }

    res.json({
      artist: {
        id: artist.id,
        name: artist.name || 'Artist',
        genres: artist.genres?.slice(0, 4) ?? [],
        followers: artist.followers?.total ?? 0,
        imageUrl: artist.images?.[0]?.url,
      },
      topTracks: (top?.tracks ?? [])
        .map((t) => normalizeSpotifyApiTrack(t))
        .filter((t): t is NormalizedTrack => Boolean(t)),
      albums: (albums?.items ?? []).map((a) => ({
        id: a.id!,
        uri: a.uri || `spotify:album:${a.id}`,
        name: a.name || 'Album',
        imageUrl: a.images?.[0]?.url,
        trackCount: a.total_tracks ?? 0,
        ownerName: a.release_date?.slice(0, 4) || 'Album',
        tracks: [],
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load artist details' });
  }
});

app.post('/api/spotify/library/toggle', async (req, res) => {
  const reqHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.get('host');
  if (!isAllowedRequestOrigin(req.headers.origin, reqHost)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Not signed in with Spotify' });
    return;
  }

  const trackId = typeof req.body?.trackId === 'string' ? req.body.trackId : '';
  const liked = Boolean(req.body?.liked);
  if (!SPOTIFY_ID_REGEX.test(trackId)) {
    res.status(400).json({ error: 'Invalid Spotify track ID' });
    return;
  }

  const resp = await fetch(
    `https://api.spotify.com/v1/me/tracks?ids=${encodeURIComponent(trackId)}`,
    {
      method: liked ? 'PUT' : 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  res.status(resp.ok ? 200 : resp.status).json({ ok: resp.ok });
});

app.post('/api/spotify/playlists/create', async (req, res) => {
  const reqHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : undefined) || req.get('host');
  if (!isAllowedRequestOrigin(req.headers.origin, reqHost)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({ error: 'Not signed in with Spotify' });
    return;
  }

  const name =
    typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
  if (!name) {
    res.status(400).json({ error: 'Playlist name is required' });
    return;
  }

  const me = await spotifyApiGet<{ id?: string }>(token, '/me');
  if (!me?.id) {
    res.status(400).json({ error: 'Could not determine Spotify user ID' });
    return;
  }

  const resp = await fetch(
    `https://api.spotify.com/v1/users/${encodeURIComponent(me.id)}/playlists`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name, public: false }),
    },
  );

  if (!resp.ok) {
    res.status(resp.status).json({ error: 'Failed to create Spotify playlist' });
    return;
  }
  const created = (await resp.json()) as {
    id: string;
    uri: string;
    name: string;
  };
  res.json({
    playlist: {
      id: created.id,
      uri: created.uri,
      name: created.name,
      trackCount: 0,
      ownerName: 'You',
      tracks: [],
    },
  });
});

// --- PUBLIC SPOTIFY EMBED + MULTI-SOURCE CATALOG ROUTES ---
app.get('/api/music/featured', async (_req, res) => {
  try {
    if (featuredCache && featuredCache.expiresAt > Date.now()) {
      res.json({ playlists: featuredCache.playlists });
      return;
    }

    const results = await Promise.all(
      FEATURED_SPOTIFY_IDS.map((pid) =>
        fetchSpotifyEmbedEntity('playlist', pid).catch(() => null),
      ),
    );
    const playlists = results.filter((p): p is NormalizedPlaylist =>
      Boolean(p && p.tracks.length > 0),
    );
    if (playlists.length > 0) {
      featuredCache = {
        expiresAt: Date.now() + 15 * 60 * 1000,
        playlists,
      };
    }
    res.json({ playlists });
  } catch {
    res.json({ playlists: [] });
  }
});

app.get('/api/music/spotify-import', async (req, res) => {
  let rawType = typeof req.query['type'] === 'string' ? req.query['type'] : '';
  let rawId = typeof req.query['id'] === 'string' ? req.query['id'] : '';
  const rawUrl = typeof req.query['url'] === 'string' ? req.query['url'] : '';

  if ((!ALLOWED_SPOTIFY_TYPES.has(rawType) || !SPOTIFY_ID_REGEX.test(rawId)) && rawUrl) {
    const resolved = await resolveShortSpotifyShareUrl(rawUrl);
    if (resolved) {
      rawType = resolved.type;
      rawId = resolved.id;
    }
  }

  if (!ALLOWED_SPOTIFY_TYPES.has(rawType) || !SPOTIFY_ID_REGEX.test(rawId)) {
    res.status(400).json({ error: 'Invalid Spotify link type or ID' });
    return;
  }

  const entityType = rawType as 'playlist' | 'track' | 'album';

  try {
    // 1. Prefer authenticated Spotify Web API if user is signed in (supports private, personalized, & paginated playlists)
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);
    if (token) {
      const apiEntity = await fetchSpotifyApiEntity(token, entityType, rawId);
      if (apiEntity && apiEntity.tracks.length > 0) {
        res.json({ playlist: apiEntity });
        return;
      }
    }

    // 2. Public Spotify Embed fallback (no auth required)
    const embedEntity = await fetchSpotifyEmbedEntity(entityType, rawId);
    if (!embedEntity || embedEntity.tracks.length === 0) {
      res.status(404).json({
        error: token
          ? 'Could not read tracks from this Spotify link. Make sure the playlist is public or belongs to your account.'
          : 'Could not retrieve tracks for this Spotify link. Make sure the playlist is public, or click Spotify Login first for private/personalized mixes.',
      });
      return;
    }
    res.json({ playlist: embedEntity });
  } catch {
    res.status(500).json({ error: 'Failed to retrieve Spotify playlist tracks' });
  }
});

function parseDurationLabelToMs(label?: string): number {
  if (!label) return 180000;
  const parts = label
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 180000;
  if (parts.length === 2) {
    return (parts[0] * 60 + parts[1]) * 1000;
  }
  if (parts.length === 3) {
    return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  }
  return 180000;
}

async function searchYouTubeCreatorTracks(
  q: string,
  limit = 18,
): Promise<NormalizedTrack[]> {
  try {
    const ytResp = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q.slice(0, 140))}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
    );
    if (!ytResp.ok) return [];
    const html = await ytResp.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match?.[1]) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      longBylineText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                      thumbnail?: { thumbnails?: Array<{ url?: string }> };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents ?? [];

    const results: NormalizedTrack[] = [];
    const seenIds = new Set<string>();

    for (const sec of sections) {
      const items = sec.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        const v = item.videoRenderer;
        if (!v?.videoId || seenIds.has(v.videoId)) continue;
        if (!v.lengthText?.simpleText) continue;

        const durationMs = parseDurationLabelToMs(v.lengthText.simpleText);
        const lowerQ = q.toLowerCase();
        const allowsLong = /mix|loop|hour|medley|concert|live|mashup|album/.test(
          lowerQ,
        );
        if (durationMs > 25 * 60 * 1000 && !allowsLong) continue;

        const title =
          v.title?.runs?.map((r) => r.text ?? '').join('').trim() || 'Untitled';
        const creator =
          v.ownerText?.runs?.[0]?.text?.trim() ||
          v.longBylineText?.runs?.[0]?.text?.trim() ||
          'Creator Upload';
        const thumbs = v.thumbnail?.thumbnails ?? [];
        const rawThumb = thumbs[thumbs.length - 1]?.url;

        seenIds.add(v.videoId);
        results.push({
          id: `yt_${v.videoId}`,
          uri: `nimbus:yt:${v.videoId}`,
          name: title,
          artists: [creator],
          album: 'Creator Upload & Edit',
          albumArt: rawThumb,
          durationMs,
          previewUrl: null,
          youtubeVideoId: v.videoId,
          sourceTag: 'YouTube',
        });

        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function searchItunesOfficialTracks(
  q: string,
  limit = 16,
): Promise<NormalizedTrack[]> {
  try {
    const params = new URLSearchParams({
      term: q.slice(0, 120),
      entity: 'song',
      limit: String(limit),
    });
    const resp = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
      signal: AbortSignal.timeout(2800),
    });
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

async function searchJioSaavnServerTracks(
  q: string,
  limit = 10,
): Promise<NormalizedTrack[]> {
  try {
    const params = new URLSearchParams({
      query: q.slice(0, 120),
      limit: String(limit),
    });
    const resp = await fetch(
      `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?${params.toString()}`,
      { signal: AbortSignal.timeout(2800) },
    );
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

async function searchDeezerServerPlaylists(
  q: string,
  limit = 8,
): Promise<NormalizedPlaylist[]> {
  try {
    const resp = await fetch(
      `https://api.deezer.com/search/playlist?q=${encodeURIComponent(q.slice(0, 120))}&limit=${limit}`,
      { signal: AbortSignal.timeout(2600) },
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      data?: Array<{
        id?: number;
        title?: string;
        nb_tracks?: number;
        picture_big?: string;
        picture_medium?: string;
        user?: { name?: string };
      }>;
    };
    return (data.data ?? [])
      .filter((pl) => Boolean(pl.id && pl.title && (pl.nb_tracks ?? 0) > 0))
      .map((pl) => ({
        id: `deezer_pl_${pl.id}`,
        uri: `nimbus:deezer:playlist:${pl.id}`,
        name: pl.title || 'Playlist',
        description: `Deezer Playlist · ${pl.user?.name || 'Deezer'}`,
        imageUrl: pl.picture_big || pl.picture_medium,
        trackCount: pl.nb_tracks ?? 0,
        ownerName: `Deezer · ${pl.user?.name || 'Community'}`,
        tracks: [],
      }));
  } catch {
    return [];
  }
}

async function searchAudiusServerPlaylists(
  q: string,
  limit = 6,
): Promise<NormalizedPlaylist[]> {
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
        description: pl.description || `Audius Playlist`,
        imageUrl: pl.artwork?.['480x480'] || pl.artwork?.['150x150'],
        trackCount: pl.playlist_contents?.length ?? 0,
        ownerName: `Audius · ${pl.user?.name || 'Creator'}`,
        tracks: [],
      }));
  } catch {
    return [];
  }
}

app.get('/api/music/search', async (req, res) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 140) : '';
  const rawScope = typeof req.query['scope'] === 'string' ? req.query['scope'] : 'all';
  const scope =
    rawScope === 'creators' || rawScope === 'official' ? rawScope : 'all';

  if (!q) {
    res.status(400).json({ error: 'Search query is required' });
    return;
  }

  try {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = await getValidSpotifyAccessToken(sid);

    const spotifySearchPromise = token
      ? spotifyApiGet<{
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

    const playlistsPromise = Promise.all([
      spotifySearchPromise,
      searchDeezerServerPlaylists(q, 8),
      searchAudiusServerPlaylists(q, 6),
    ]).then(([spData, dzPls, auPls]) => {
      const spPls: NormalizedPlaylist[] = (spData?.playlists?.items ?? [])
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

      const seen = new Set<string>();
      const out: NormalizedPlaylist[] = [];
      for (const pl of [...spPls, ...dzPls, ...auPls]) {
        if (seen.has(pl.id)) continue;
        seen.add(pl.id);
        out.push(pl);
      }
      return out.slice(0, 16);
    });

    if (scope === 'official') {
      const [spData, jioTracks, itunesTracks, playlists] = await Promise.all([
        spotifySearchPromise,
        searchJioSaavnServerTracks(q, 12),
        searchItunesOfficialTracks(q, 14),
        playlistsPromise,
      ]);
      const spTracks = (spData?.tracks?.items ?? [])
        .map((t) => normalizeSpotifyApiTrack(t))
        .filter((t): t is NormalizedTrack => Boolean(t));
      res.json({ tracks: [...spTracks, ...jioTracks, ...itunesTracks].slice(0, 28), playlists });
      return;
    }

    if (scope === 'creators') {
      const hasModifier = /remix|cover|edit|slowed|reverb|acoustic|mashup|nightcore|instrumental|version|recreated|lofi|piano|violin/i.test(
        q,
      );
      const creatorQuery = hasModifier ? q : `${q} cover OR remix OR edit`;
      const [directMatches, modifiedMatches, playlists] = await Promise.all([
        searchYouTubeCreatorTracks(q, 14),
        hasModifier ? Promise.resolve([]) : searchYouTubeCreatorTracks(creatorQuery, 12),
        playlistsPromise,
      ]);

      const merged: NormalizedTrack[] = [];
      const seen = new Set<string>();
      for (const t of [...modifiedMatches, ...directMatches]) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        merged.push(t);
      }
      res.json({ tracks: merged.slice(0, 28), playlists });
      return;
    }

    const [spData, jioTracks, ytTracks, itunesTracks, playlists] = await Promise.all([
      spotifySearchPromise,
      searchJioSaavnServerTracks(q, 8),
      searchYouTubeCreatorTracks(q, 16),
      searchItunesOfficialTracks(q, 10),
      playlistsPromise,
    ]);

    const spTracks = (spData?.tracks?.items ?? [])
      .map((t) => normalizeSpotifyApiTrack(t))
      .filter((t): t is NormalizedTrack => Boolean(t));

    const combined: NormalizedTrack[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(
      spTracks.length,
      jioTracks.length,
      ytTracks.length,
      itunesTracks.length,
    );
    for (let i = 0; i < maxLen; i++) {
      for (const candidate of [spTracks[i], jioTracks[i], ytTracks[i], itunesTracks[i]]) {
        if (candidate && !seen.has(candidate.id)) {
          seen.add(candidate.id);
          combined.push(candidate);
        }
      }
    }

    res.json({ tracks: combined.slice(0, 30), playlists });
  } catch {
    res.status(500).json({ error: 'Failed to search songs and playlists' });
  }
});

app.get('/api/music/external-playlist', async (req, res) => {
  const source = typeof req.query['source'] === 'string' ? req.query['source'] : '';
  const id = typeof req.query['id'] === 'string' ? req.query['id'].trim() : '';

  if (!['deezer', 'audius'].includes(source) || !/^[A-Za-z0-9_-]{2,40}$/.test(id)) {
    res.status(400).json({ error: 'Invalid external playlist request' });
    return;
  }

  try {
    if (source === 'deezer') {
      const resp = await fetch(`https://api.deezer.com/playlist/${encodeURIComponent(id)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) {
        res.status(404).json({ error: 'Deezer playlist unavailable' });
        return;
      }
      const pl = (await resp.json()) as {
        id?: number;
        title?: string;
        description?: string;
        picture_big?: string;
        picture_medium?: string;
        nb_tracks?: number;
        creator?: { name?: string };
        tracks?: {
          data?: Array<{
            id?: number;
            title?: string;
            duration?: number;
            preview?: string;
            artist?: { name?: string };
            album?: { title?: string; cover_big?: string; cover_medium?: string };
          }>;
        };
      };

      const tracks: NormalizedTrack[] = (pl.tracks?.data ?? [])
        .filter((t) => Boolean(t.id && t.title))
        .map((t) => ({
          id: `dz_${t.id}`,
          uri: `nimbus:deezer:track:${t.id}`,
          name: t.title || 'Track',
          artists: [t.artist?.name || 'Artist'],
          album: t.album?.title || pl.title || 'Playlist',
          albumArt: t.album?.cover_big || t.album?.cover_medium || pl.picture_big,
          durationMs: (t.duration || 180) * 1000,
          previewUrl: t.preview || null,
          sourceTag: 'Deezer (Metadata)',
          metadataSource: 'Deezer',
        }));

      res.json({
        playlist: {
          id: `deezer_pl_${id}`,
          uri: `nimbus:deezer:playlist:${id}`,
          name: pl.title || 'Deezer Playlist',
          description: pl.description || `Deezer Playlist · ${tracks.length} songs`,
          imageUrl: pl.picture_big || pl.picture_medium,
          trackCount: pl.nb_tracks ?? tracks.length,
          ownerName: `Deezer · ${pl.creator?.name || 'Community'}`,
          tracks,
        },
      });
      return;
    }

    const [metaResp, tracksResp] = await Promise.all([
      fetch(
        `https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(id)}?app_name=Nimbus`,
        { signal: AbortSignal.timeout(4000) },
      ),
      fetch(
        `https://discoveryprovider.audius.co/v1/playlists/${encodeURIComponent(id)}/tracks?app_name=Nimbus`,
        { signal: AbortSignal.timeout(4000) },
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
    const tracks: NormalizedTrack[] = (trJson.data ?? [])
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

    res.json({
      playlist: {
        id: `audius_pl_${id}`,
        uri: `nimbus:audius:playlist:${id}`,
        name: meta?.playlist_name || 'Audius Playlist',
        description: meta?.description || `Audius Playlist · ${tracks.length} songs`,
        imageUrl: meta?.artwork?.['480x480'] || tracks[0]?.albumArt,
        trackCount: tracks.length,
        ownerName: `Audius · ${meta?.user?.name || 'Creator'}`,
        tracks,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load external playlist tracks' });
  }
});

function normalizeServerMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isServerTrackMatch(
  candidateTitle: string,
  candidateArtist: string,
  targetTitle: string,
  targetArtist: string,
): boolean {
  const cTitle = normalizeServerMatchText(candidateTitle);
  const tTitle = normalizeServerMatchText(targetTitle);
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

  const cleanArtist = normalizeServerMatchText(targetArtist);
  if (!cleanArtist || ['artist', 'spotify', 'unknown artist', 'nimbus'].includes(cleanArtist)) {
    return true;
  }
  const artistWords = cleanArtist.split(' ').filter((w) => w.length >= 2);
  if (artistWords.length === 0) return true;
  const cAll = `${normalizeServerMatchText(candidateArtist)} ${cTitle}`;
  return artistWords.some((w) => cAll.includes(w));
}

const serverStreamResolveCache = new Map<
  string,
  {
    expiresAt: number;
    payload: {
      videoIds: string[];
      streamUrl: string | null;
      previewUrl: string | null;
      albumArt: string | null;
    };
  }
>();

app.get('/api/music/full-stream', async (req, res) => {
  const title = typeof req.query['title'] === 'string' ? req.query['title'].trim() : '';
  const artist = typeof req.query['artist'] === 'string' ? req.query['artist'].trim() : '';
  const durationSec = Number(req.query['durationSec'] || 0);
  const targetDur = Number.isFinite(durationSec) && durationSec > 20 ? durationSec : 0;
  if (!title) {
    res.status(400).json({ error: 'Title is required' });
    return;
  }

  const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}::${Math.round(targetDur)}`;
  const cached = serverStreamResolveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json(cached.payload);
    return;
  }

  const query = `${title} ${artist} audio`.trim().slice(0, 140);
  const cleanQuery = `${title} ${artist}`.trim().slice(0, 120);
  let videoIds: string[] = [];
  let streamUrl: string | null = null;
  let audiusStream: string | null = null;
  let previewUrl: string | null = null;
  let albumArt: string | null = null;

  // Duration is the strongest disambiguator for playlist tracks (original vs
  // remix/live/lofi of the same title are seconds apart in search results).
  const durDiff = (d?: number) => (targetDur && d ? Math.abs(d - targetDur) : 9999);
  const durOK = (d?: number) => !targetDur || !d || Math.abs(d - targetDur) <= 6;

  await Promise.all([
    // Piped (YouTube) — candidates VALIDATED by title/artist + duration.
    // (Previously the first raw search-result IDs were returned unchecked,
    // so playlists played whatever ranked first — often the wrong song.)
    (async () => {
      try {
        const resp = await fetch(
          `https://api.piped.private.coffee/search?q=${encodeURIComponent(query)}&filter=music_songs`,
          { signal: AbortSignal.timeout(3000) },
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          items?: Array<{ url?: string; title?: string; uploaderName?: string; duration?: number }>;
        };
        const scored = (data.items ?? [])
          .map((item) => {
            const vid = /([A-Za-z0-9_-]{11})/.exec(item.url || '')?.[1] ?? null;
            return { vid, title: item.title || '', uploader: item.uploaderName || '', duration: item.duration || 0 };
          })
          .filter(
            (c) =>
              c.vid &&
              isServerTrackMatch(c.title, c.uploader, title, artist) &&
              durOK(c.duration || undefined),
          )
          .sort((a, b) => durDiff(a.duration) - durDiff(b.duration));
        videoIds = scored.slice(0, 2).map((c) => c.vid as string);
      } catch {
        // Fall through to scrape/oEmbed validation below
      }
    })(),
    // JioSaavn direct 320kbps — prefer an exact-duration match.
    (async () => {
      try {
        const jioParams = new URLSearchParams({ query: cleanQuery, limit: '6' });
        const jioResp = await fetch(
          `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?${jioParams.toString()}`,
          { signal: AbortSignal.timeout(3000) },
        );
        if (!jioResp.ok) return;
        const jioData = (await jioResp.json()) as {
          data?: {
            results?: Array<{
              name?: string;
              duration?: string | number;
              primaryArtists?: string;
              downloadUrl?: Array<{ quality?: string; link?: string }>;
            }>;
          };
        };
        const matched = (jioData.data?.results ?? [])
          .filter(
            (item) =>
              item.name &&
              item.downloadUrl?.length &&
              isServerTrackMatch(item.name, item.primaryArtists || '', title, artist),
          )
          .sort(
            (a, b) =>
              durDiff(Number(a.duration) || undefined) - durDiff(Number(b.duration) || undefined),
          );
        const best = matched.find((m) => durOK(Number(m.duration) || undefined)) ?? matched[0];
        if (best) {
          streamUrl =
            best.downloadUrl?.find((d) => d.quality === '320kbps')?.link ||
            best.downloadUrl?.[best.downloadUrl.length - 1]?.link ||
            null;
        }
      } catch {
        // Ignore JioSaavn errors
      }
    })(),
    // Audius direct stream — only exact title/artist/duration matches count
    // (Audius search is full of remixes/covers of the same title).
    (async () => {
      try {
        const resp = await fetch(
          `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanQuery)}&app_name=Nimbus`,
          { signal: AbortSignal.timeout(3000) },
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          data?: Array<{ id?: string; title?: string; duration?: number; user?: { name?: string } }>;
        };
        const hit = (data.data ?? []).find(
          (t) =>
            t.id &&
            t.title &&
            isServerTrackMatch(t.title, t.user?.name || '', title, artist) &&
            durOK(t.duration || undefined),
        );
        if (hit) {
          audiusStream = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(hit.id!)}/stream?app_name=Nimbus`;
        }
      } catch {
        // Ignore Audius errors
      }
    })(),
    (async () => {
      try {
        const params = new URLSearchParams({
          term: cleanQuery,
          entity: 'song',
          limit: '4',
        });
        const itunesResp = await fetch(
          `https://itunes.apple.com/search?${params.toString()}`,
          { signal: AbortSignal.timeout(3000) },
        );
        if (itunesResp.ok) {
          const itData = (await itunesResp.json()) as {
            results?: Array<{ previewUrl?: string; artworkUrl100?: string; trackName?: string; artistName?: string }>;
          };
          const hit =
            itData.results?.find((r) =>
              r.trackName ? isServerTrackMatch(r.trackName, r.artistName || '', title, artist) : false,
            ) ?? itData.results?.[0];
          previewUrl = hit?.previewUrl ?? null;
          albumArt =
            hit?.artworkUrl100?.replace('100x100bb', '400x400bb') ?? null;
        }
      } catch {
        // Ignore preview error
      }
    })(),
  ]);

  if (!streamUrl) streamUrl = audiusStream;

  // Last resort for video IDs: scrape YouTube search page, then VALIDATE each
  // candidate via oEmbed (real title/author) before accepting it.
  if (videoIds.length === 0) {
    try {
      const ytResp = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
        {
          signal: AbortSignal.timeout(3000),
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        },
      );
      if (ytResp.ok) {
        const html = await ytResp.text();
        const ids: string[] = [];
        for (const m of html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)) {
          if (m[1] && !ids.includes(m[1])) ids.push(m[1]);
          if (ids.length >= 6) break;
        }
        const checked = await Promise.all(
          ids.map(async (vid) => {
            try {
              const oe = await fetch(
                `https://www.youtube.com/oembed?url=${encodeURIComponent(
                  `https://www.youtube.com/watch?v=${vid}`,
                )}&format=json`,
                { signal: AbortSignal.timeout(2500) },
              );
              if (!oe.ok) return null;
              const meta = (await oe.json()) as { title?: string; author_name?: string };
              return meta.title && isServerTrackMatch(meta.title, meta.author_name || '', title, artist)
                ? vid
                : null;
            } catch {
              return null;
            }
          }),
        );
        videoIds = checked.filter((v): v is string => Boolean(v)).slice(0, 2);
      }
    } catch {
      // No validated video available — preview remains the final fallback.
    }
  }

  const payload = { videoIds, streamUrl, previewUrl, albumArt };
  if (videoIds.length > 0 || streamUrl || previewUrl) {
    if (serverStreamResolveCache.size > 400) {
      const oldestKey = serverStreamResolveCache.keys().next().value;
      if (oldestKey) serverStreamResolveCache.delete(oldestKey);
    }
    serverStreamResolveCache.set(cacheKey, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      payload,
    });
  }

  res.json(payload);
});

app.get('/api/music/lyrics', async (req, res) => {
  const title = typeof req.query['title'] === 'string' ? req.query['title'].trim() : '';
  const artist = typeof req.query['artist'] === 'string' ? req.query['artist'].trim() : '';
  const durationSec = Number(req.query['durationSec'] || 0);

  if (!title) {
    res.status(400).json({ error: 'Track title is required' });
    return;
  }

  type RawLyrics = {
    trackName?: string;
    artistName?: string;
    albumName?: string;
    duration?: number;
    syncedLyrics?: string | null;
    plainLyrics?: string | null;
    lyricsfile?: string | null;
    hasWordSync?: boolean;
  };

  const cleanTitle = title
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/\s*\[.*?\]\s*/g, ' ')
    .replace(/ﾉ.*?ﾉ/g, ' ')
    .replace(
      /\s*[-~|]\s*(slowed|reverb|cover|remix|edit|nightcore|audio|lyric|official).*$/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();

  const dashSplit = cleanTitle.split(/\s+[-~]\s+/);
  const guessedArtist = dashSplit.length >= 2 ? dashSplit[0].trim() : artist;
  const guessedTitle =
    dashSplit.length >= 2 ? dashSplit.slice(1).join(' ').trim() : cleanTitle;

  const headers = { 'Lrclib-Client': 'Nebula v1.0 (https://github.com/nebula-music)' };

  const respond = (data: RawLyrics) => {
    res.json({
      trackName: data.trackName || title,
      artistName: data.artistName || artist,
      albumName: data.albumName ?? null,
      syncedLyrics: data.syncedLyrics ?? null,
      plainLyrics: data.plainLyrics ?? null,
      lyricsfile: data.lyricsfile ?? null,
      hasWordSync: Boolean(data.hasWordSync),
    });
  };

  try {
    const params = new URLSearchParams({
      track_name: guessedTitle || cleanTitle || title,
      artist_name: guessedArtist || artist,
    });
    if (durationSec > 0) {
      params.set('duration', String(Math.round(durationSec)));
    }

    const directResp = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers,
    });
    if (directResp.ok) {
      const data = (await directResp.json()) as RawLyrics;
      if (data.syncedLyrics || data.plainLyrics || data.lyricsfile) {
        respond(data);
        return;
      }
    }

    const searchParams = new URLSearchParams({
      q: `${guessedTitle || cleanTitle || title} ${guessedArtist !== artist ? '' : artist}`.trim(),
    });
    const searchResp = await fetch(
      `https://lrclib.net/api/search?${searchParams.toString()}`,
      { headers },
    );
    if (searchResp.ok) {
      const list = (await searchResp.json()) as RawLyrics[];
      const matching = list.filter(
        (item) => item.syncedLyrics || item.plainLyrics || item.lyricsfile,
      );
      // Closest duration wins so live/radio edits don't swap timestamps.
      const target = Math.round(durationSec);
      matching.sort((a, b) => {
        const aDiff = Math.abs((a.duration ?? target) - target);
        const bDiff = Math.abs((b.duration ?? target) - target);
        return aDiff - bDiff;
      });
      const first = matching[0];
      if (first) {
        respond(first);
        return;
      }
    }

    respond({ trackName: title, artistName: artist });
  } catch {
    respond({ trackName: title, artistName: artist });
  }
});

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Nimbus server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
