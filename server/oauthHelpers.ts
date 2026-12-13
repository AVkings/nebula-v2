import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

export interface SpotifySessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt: number;
  sessionExpiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __nimbusOAuthStates?: Map<string, PendingStateEntry>;
  __nimbusOAuthSessions?: Map<string, SpotifySessionEntry>;
};

const pendingStates = (globalStore.__nimbusOAuthStates ??= new Map());
const sessions = (globalStore.__nimbusOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  requestHost?: string | undefined,
): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (requestHost) {
    try {
      const originHost = new URL(originHeader).host;
      const expectedHosts = requestHost
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      if (expectedHosts.includes(originHost)) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function saveSpotifySession(
  sessionId: string,
  tokens: {
    accessToken: string;
    refreshToken?: string;
    expiresInSec?: number;
  },
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  sessions.set(sessionId, {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    tokenExpiresAt: now + Math.max(60, (tokens.expiresInSec ?? 3600) - 60) * 1000,
    sessionExpiresAt: now + SESSION_TTL_MS,
  });
}

export function getSpotifySession(
  sessionId: string | undefined,
): SpotifySessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export async function getValidSpotifyAccessToken(
  sessionId: string | undefined,
): Promise<string | null> {
  if (!sessionId) return null;
  const entry = getSpotifySession(sessionId);
  if (!entry) return null;

  if (entry.tokenExpiresAt > Date.now()) {
    return entry.accessToken;
  }

  // Refresh if refresh_token is available
  const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
  if (!entry.refreshToken || !clientId || !clientSecret) {
    return entry.accessToken;
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString(
      'base64',
    );
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: entry.refreshToken,
      }),
    });
    if (!resp.ok) return entry.accessToken;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (data.access_token) {
      saveSpotifySession(sessionId, {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || entry.refreshToken,
        expiresInSec: data.expires_in ?? 3600,
      });
      return data.access_token;
    }
  } catch {
    // Keep existing token on transient refresh error
  }
  return entry.accessToken;
}

export function deleteSpotifySession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const escapedStatusText = (
    success
      ? 'Connected to Spotify! This window will close automatically.'
      : `Spotify sign-in could not complete: ${errorMessage || 'Authentication failed'}`
  )
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Nimbus · Spotify Sign-In</title></head>
  <body style="font-family:system-ui,sans-serif;background:linear-gradient(180deg,#5bb4e6 0%,#bfefff 100%);color:#0f2942;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
    <div style="max-width:420px;background:rgba(255,255,255,0.95);border-radius:32px;padding:28px;text-align:center;box-shadow:0 20px 45px rgba(35,126,192,0.28);">
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;">${escapedStatusText}</p>
      ${
        success
          ? ''
          : '<button onclick="window.close()" style="border:none;background:#237ec0;color:#fff;padding:10px 22px;border-radius:999px;font-weight:600;cursor:pointer;">Close Window</button>'
      }
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var isSuccess = ${success ? 'true' : 'false'};
        try {
          if (window.opener) {
            window.opener.postMessage(msg, window.location.origin);
          }
        } catch (e) {}
        if (isSuccess) {
          if (window.opener) {
            window.close();
          } else {
            window.location.href = '/';
          }
        }
      })();
    </script>
  </body>
</html>`;
}
