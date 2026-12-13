import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Cookie,
  Crown,
  ExternalLink,
  KeyRound,
  Link2,
  LogOut,
} from 'lucide-react';
import {
  beginAuthPopupUrl,
  getAuthStatus,
  loginWithSpotifyTokenOrCookie,
  logoutAuth,
} from '../services/nimbusMusicClient';
import { resetSpotifyConnectAvailability } from '../services/spotifyConnectPlayer';
import type { AccountProfile } from '../types/nimbus';
import { CLOUD_SPRING, CloudButton, CloudModal } from './cloud/CloudPrimitives';

interface SpotifyConnectButtonProps {
  profile: AccountProfile;
  configured: boolean;
  onStatusChanged: (
    connected: boolean,
    profile: AccountProfile | null,
    configured: boolean,
  ) => void;
  onShowToast: (message: string) => void;
}

export const SpotifyConnectButton: React.FC<SpotifyConnectButtonProps> = ({
  profile,
  onStatusChanged,
  onShowToast,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [credentialInput, setCredentialInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    setOauthBusy(false);
  };

  const handleOAuthConnect = async () => {
    if (oauthBusy) return;
    setAuthError(null);
    setOauthBusy(true);
    try {
      const res = await beginAuthPopupUrl();
      if (!res.url) {
        setOauthBusy(false);
        setModalOpen(true);
        setAuthError(
          res.error ||
            'One-click connect is unavailable here — use the advanced token sign-in below.',
        );
        return;
      }

      const popup = window.open(
        res.url,
        'nebula-spotify-connect',
        'width=540,height=680,menubar=no,toolbar=no',
      );
      if (!popup) {
        setOauthBusy(false);
        setModalOpen(true);
        setAuthError(
          'Popup was blocked by the browser. Allow popups for this site, or use the advanced token sign-in.',
        );
        return;
      }

      const startedAt = Date.now();
      pollRef.current = window.setInterval(() => {
        void (async () => {
          if (popup.closed || Date.now() - startedAt > 3 * 60 * 1000) {
            stopPolling();
            const status = await getAuthStatus().catch(() => null);
            if (status?.connected && status.profile) {
              resetSpotifyConnectAvailability();
              onStatusChanged(true, status.profile, status.configured);
              onShowToast(
                `Connected as ${status.profile.displayName} — plays now record to your Spotify account`,
              );
              setModalOpen(false);
            }
            return;
          }
          try {
            const status = await getAuthStatus().catch(() => null);
            if (status?.connected && status.profile) {
              stopPolling();
              try {
                popup.close();
              } catch {
                // Ignore cross-origin close failures
              }
              resetSpotifyConnectAvailability();
              onStatusChanged(true, status.profile, status.configured);
              onShowToast(
                `Connected as ${status.profile.displayName} — plays now record to your Spotify account`,
              );
              setModalOpen(false);
            }
          } catch {
            // Popup navigation cross-origin moments are expected; keep polling.
          }
        })();
      }, 1500);
    } catch {
      setOauthBusy(false);
      setModalOpen(true);
      setAuthError('Could not start Spotify connect. Try the advanced token sign-in.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = credentialInput.trim();
    if (!cleaned || busy) return;

    setBusy(true);
    setAuthError(null);
    try {
      const result = await loginWithSpotifyTokenOrCookie(cleaned);
      if (result.ok && result.profile) {
        onStatusChanged(true, result.profile, true);
        setCredentialInput('');
        setModalOpen(false);
        onShowToast(`Signed in as ${result.profile.displayName || 'Spotify Listener'}`);
      } else {
        setAuthError(result.error || 'Could not verify Spotify token or cookie.');
      }
    } catch {
      setAuthError('Unexpected network error while checking your Spotify session.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAuth();
      resetSpotifyConnectAvailability();
      onStatusChanged(false, null, true);
      onShowToast('Signed out of Spotify');
    } finally {
      setBusy(false);
    }
  };

  if (profile.connected) {
    const isPremium = profile.product === 'premium';
    return (
      <div className="flex items-center gap-2">
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={CLOUD_SPRING}
          title={
            isPremium
              ? 'Connected with Premium — music streams from Spotify and records to your account'
              : 'Connected — full Spotify playback needs Premium; Nebula streams will be used meanwhile'
          }
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] py-1 pr-3 pl-1.5 backdrop-blur-md"
        >
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ffd60a] text-xs font-bold text-white">
              {profile.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <span className="max-w-[110px] truncate text-xs font-semibold text-white">
            {profile.displayName}
          </span>
          {isPremium ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ffd60a] px-2 py-0.5 text-[10px] font-bold text-white">
              <Crown className="h-3 w-3" />
              Premium
            </span>
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#ffd60a]" />
          )}
        </motion.div>

        <CloudButton
          shape="orb"
          size="sm"
          variant="soft"
          disabled={busy}
          title="Disconnect Spotify"
          aria-label="Disconnect Spotify"
          onClick={() => void handleLogout()}
        >
          <LogOut className="h-3.5 w-3.5" />
        </CloudButton>
      </div>
    );
  }

  return (
    <>
      <CloudButton
        variant="primary"
        size="sm"
        disabled={busy || oauthBusy}
        onClick={() => {
          setAuthError(null);
          setModalOpen(true);
        }}
      >
        <Link2 className="h-4 w-4" />
        <span>{oauthBusy ? 'Connecting…' : 'Connect Spotify'}</span>
      </CloudButton>

      <CloudModal
        open={modalOpen}
        onClose={() => {
          if (!busy) setModalOpen(false);
        }}
        title="Connect your Spotify account"
        subtitle="Full songs stream from Spotify with no ads, and everything you listen to here is recorded on your own Spotify account. Nebula reconnects automatically on your next visit."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-sm">
          <CloudButton
            variant="primary"
            size="lg"
            className="w-full"
            disabled={oauthBusy || busy}
            onClick={() => void handleOAuthConnect()}
          >
            <Link2 className="h-4.5 w-4.5" />
            <span>{oauthBusy ? 'Waiting for Spotify…' : 'Connect with Spotify'}</span>
          </CloudButton>
          <p className="-mt-2 text-center text-xs text-[#a7a7a7]">
            Spotify Premium unlocks full-song playback through your account.
            On a free plan, Nebula automatically switches to ad-free streams —
            you will never hear an ad either way.
          </p>

          {authError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#5a2b2b] bg-[#33191e] p-3.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f3727f]" />
              <p className="text-xs leading-relaxed text-[#f3c2c7]">{authError}</p>
            </div>
          )}

          <div className="flex items-center gap-3 text-[11px] font-semibold tracking-wider text-[#727272] uppercase">
            <span className="h-px flex-1 bg-white/10" />
            <span>Advanced · token sign-in</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-sm">
            <div className="space-y-2">
              <label
                htmlFor="nebula-spotify-credential"
                className="flex items-center gap-2 text-xs font-semibold text-white"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#ffd60a]" />
                <span>Spotify Access Token (BQ...) or sp_dc Cookie</span>
              </label>
              <textarea
                id="nebula-spotify-credential"
                value={credentialInput}
                onChange={(e) => setCredentialInput(e.target.value)}
                rows={3}
                spellCheck={false}
                autoComplete="off"
                placeholder="Paste Bearer BQ... token, JSON snippet, or sp_dc=... cookie"
                className="w-full resize-none rounded-lg border border-white/10 bg-[#1a1a24] px-4 py-3 font-mono text-xs text-white shadow-inner placeholder:text-[#727272] focus:border-[#ffd60a] focus:outline-none"
              />
            </div>

            <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.04] p-4 text-xs leading-relaxed text-[#b3b3b3]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Cookie className="h-3.5 w-3.5 text-[#ffd60a]" />
                  <span>How to copy your Spotify session token</span>
                </span>
                <a
                  href="https://open.spotify.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-[#ffd60a] hover:underline"
                >
                  <span>Open Spotify</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <ol className="list-decimal space-y-1 pl-4 text-[#b3b3b3]">
                <li>
                  Sign in at <span className="font-semibold text-white">open.spotify.com</span>{' '}
                  and press <span className="font-semibold text-white">F12</span> (DevTools → Network).
                </li>
                <li>
                  Filter by <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">v1/me</code> or{' '}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">api/token</code>{' '}
                  (or refresh once).
                </li>
                <li>
                  Copy your <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">Authorization: Bearer BQ...</code>{' '}
                  token and paste it above. Prefer the one-click connect above whenever
                  possible — it stays signed in automatically.
                </li>
              </ol>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <CloudButton
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </CloudButton>
              <CloudButton
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy || !credentialInput.trim()}
              >
                <span>{busy ? 'Verifying...' : 'Sign In'}</span>
              </CloudButton>
            </div>
          </form>
        </div>
      </CloudModal>
    </>
  );
};
