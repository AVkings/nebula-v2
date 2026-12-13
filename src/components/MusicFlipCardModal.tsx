import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Clock3,
  Copy,
  Heart,
  Mic2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCw,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import type {
  LyricThemeId,
  LyricsResult,
  RepeatMode,
  SleepTimerMode,
  SpotifyTrack,
} from '../types/nimbus';
import { CLOUD_SPRING, CloudButton } from './cloud/CloudPrimitives';
import { LyricsStage } from './LyricsStage';
import { parseLyricsResult } from '../lyrics/lyrics';
import { cleanAlbum, publicPlaybackLabel } from '../utils/sourceLabel';

interface MusicFlipCardModalProps {
  open: boolean;
  onClose: () => void;
  track: SpotifyTrack | null;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  sleepTimer: SleepTimerMode;
  sleepRemainingSec: number | null;
  isLiked: boolean;
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  lyricTheme?: LyricThemeId;
  lyricOffsetMs?: number;
  playbackSourceLabel: string;
  onTogglePlay: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (ms: number) => void;
  onChangePlaybackRate: (rate: number) => void;
  onChangeSleepTimer: (mode: SleepTimerMode) => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onSelectArtist: (artistName: string, artistId?: string) => void;
  onShareTrack: (track: SpotifyTrack) => void;
}

const SPEED_OPTIONS = [
  { rate: 0.85, label: '0.85x', title: 'Slowed reverb pace' },
  { rate: 0.92, label: '0.92x', title: 'Dreamy drift' },
  { rate: 1, label: '1x', title: 'Original tempo' },
  { rate: 1.15, label: '1.15x', title: 'Upbeat sky' },
  { rate: 1.25, label: '1.25x', title: 'Sped up' },
];
const SLEEP_OPTIONS: Array<{ id: SleepTimerMode; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: '15', label: '15m' },
  { id: '30', label: '30m' },
  { id: '45', label: '45m' },
  { id: 'end', label: 'End of song' },
];

function formatClock(ms: number): string {
  const secTotal = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(secTotal / 60);
  const s = secTotal % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusicFlipCardModal: React.FC<MusicFlipCardModalProps> = ({
  open,
  onClose,
  track,
  isPlaying,
  progressMs,
  durationMs,
  shuffle,
  repeatMode,
  playbackRate,
  sleepTimer,
  sleepRemainingSec,
  isLiked,
  lyrics,
  lyricsLoading,
  lyricTheme = 'tunnel',
  lyricOffsetMs = 0,
  playbackSourceLabel,
  onTogglePlay,
  onSkipPrev,
  onSkipNext,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onChangePlaybackRate,
  onChangeSleepTimer,
  onToggleLike,
  onSelectArtist,
  onShareTrack,
}) => {
  const prefersReduced = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedLyrics, setCopiedLyrics] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, glareX: 50, glareY: 50 });

  useEffect(() => {
    if (!open) {
      setFlipped(false);
      setShowSleepMenu(false);
      setCopiedLyrics(false);
      setTilt({ rx: 0, ry: 0, glareX: 50, glareY: 50 });
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const syncedLines = useMemo(() => parseLyricsResult(lyrics), [lyrics]);

  const copyableLyricsText = useMemo(() => {
    if (syncedLines.length > 0) {
      return syncedLines.map((l) => l.text).join('\n');
    }
    return lyrics?.plainLyrics?.trim() || '';
  }, [syncedLines, lyrics?.plainLyrics]);

  if (!track || typeof document === 'undefined') return null;

  const safeDuration = Math.max(1000, durationMs || track.durationMs || 180000);
  const progressPct = Math.min(100, Math.max(0, (progressMs / safeDuration) * 100));

  const handleCoverMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (flipped || prefersReduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: (0.5 - ny) * 14,
      ry: (nx - 0.5) * 14,
      glareX: nx * 100,
      glareY: ny * 100,
    });
  };

  const resetCoverTilt = () => {
    setTilt({ rx: 0, ry: 0, glareX: 50, glareY: 50 });
  };

  const modalContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Music Card: ${track.name}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.94 }}
            transition={CLOUD_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[460px] max-h-[92vh] overflow-y-auto cloud-surface-solid cloud-silhouette p-6 sm:p-8 text-white"
          >
            {/* Header row */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ffd60a]">
                  {publicPlaybackLabel(playbackSourceLabel)}
                </div>
                <div className="text-xs text-[#b3b3b3] truncate">
                  {cleanAlbum(track.album) ?? track.artists.join(', ')}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <CloudButton
                  shape="orb"
                  size="sm"
                  variant={flipped ? 'primary' : 'soft'}
                  title={flipped ? 'Show Album Cover' : 'Flip for Lyrics'}
                  aria-label={flipped ? 'Show Album Cover' : 'Flip for Lyrics'}
                  onClick={() => setFlipped((f) => !f)}
                >
                  <Mic2 className="w-3.5 h-3.5" />
                </CloudButton>

                <CloudButton
                  shape="orb"
                  size="sm"
                  variant="soft"
                  aria-label="Close music card"
                  onClick={onClose}
                >
                  <X className="w-4 h-4" />
                </CloudButton>
              </div>
            </div>

            {/* TOP: 3D FLIP PICTURE <-> LYRICS CARD WITH AURORA HALO & POINTER TILT */}
            <div
              className="relative perspective-1200 w-full aspect-square max-h-[340px] mx-auto mb-5"
              onMouseMove={handleCoverMove}
              onMouseLeave={resetCoverTilt}
            >
              {/* Animated aurora halo behind cover */}
              <motion.div
                aria-hidden="true"
                animate={
                  isPlaying && !prefersReduced
                    ? {
                        scale: [0.96, 1.06, 0.96],
                        opacity: [0.45, 0.78, 0.45],
                      }
                    : { scale: 0.95, opacity: 0.25 }
                }
                transition={
                  isPlaying && !prefersReduced
                    ? { repeat: Infinity, duration: 2.8, ease: 'easeInOut' }
                    : { duration: 0.3 }
                }
                className="pointer-events-none absolute -inset-3 rounded-[44px] bg-[#26262b] blur-xl"
              />

              <motion.div
                animate={{
                  rotateY: flipped ? 180 : tilt.ry,
                  rotateX: flipped ? 0 : tilt.rx,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 240,
                  damping: 22,
                  mass: 0.9,
                }}
                className="relative w-full h-full preserve-3d cursor-pointer"
                onClick={() => {
                  resetCoverTilt();
                  setFlipped((f) => !f);
                }}
              >
                {/* FRONT FACE: MUSIC PICTURE */}
                <div className="absolute inset-0 backface-hidden rounded-[36px] overflow-hidden border-2 border-white/10 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)] bg-[#26262b] group">
                  {track.albumArt ? (
                    <motion.img
                      src={track.albumArt}
                      alt={cleanAlbum(track.album) ?? track.name}
                      referrerPolicy="no-referrer"
                      animate={
                        isPlaying && !prefersReduced
                          ? { scale: [1, 1.03, 1] }
                          : { scale: 1 }
                      }
                      transition={
                        isPlaying && !prefersReduced
                          ? { repeat: Infinity, duration: 5, ease: 'easeInOut' }
                          : { duration: 0.3 }
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#ffd60a]">
                      <Music className="w-20 h-20" />
                    </div>
                  )}

                  {/* Subtle floating flip cue */}
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-white/[0.07] backdrop-blur-md border border-white/10 text-[11px] font-semibold text-white shadow-sm flex items-center gap-1.5 whitespace-nowrap">
                    <RotateCw className="w-3 h-3 text-[#ffd60a]" />
                    <span>Click cover to flip for lyrics</span>
                  </div>
                </div>

                {/* BACK FACE: SYNCED LYRICS */}
                <div
                  style={{ transform: 'rotateY(180deg)' }}
                  className="absolute inset-0 backface-hidden rounded-[36px] border-2 border-white/10 bg-[#171717] shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)] p-5 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ffd60a]">
                      <Mic2 className="w-3.5 h-3.5" />
                      <span>
                        {syncedLines.length > 0 ? 'Synced Lyrics' : 'Lyrics'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {copyableLyricsText && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void navigator.clipboard
                              ?.writeText(copyableLyricsText)
                              .catch(() => {});
                            setCopiedLyrics(true);
                            window.setTimeout(() => setCopiedLyrics(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-[#ffd60a] cursor-pointer transition-colors"
                          title="Copy lyrics to clipboard"
                        >
                          {copiedLyrics ? (
                            <Check className="w-3 h-3 text-[#ffd60a]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedLyrics ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                      <span className="text-[11px] font-medium text-[#b3b3b3] flex items-center gap-1">
                        <RotateCw className="w-3 h-3" />
                        Tap to flip
                      </span>
                    </div>
                  </div>

                  <div
                    className="min-h-0 flex-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <LyricsStage
                      syncedLines={syncedLines}
                      plainLyrics={lyrics?.plainLyrics ?? null}
                      loading={lyricsLoading}
                      progressMs={progressMs}
                      isPlaying={isPlaying}
                      syncOffsetMs={lyricOffsetMs}
                      theme={lyricTheme}
                      onSeek={onSeek}
                      backdropUrl={track.albumArt}
                      emptyText="No lyrics found for this track yet."
                      className="h-full"
                      announce={false}
                    />
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Track Title, Artist Links, Like */}
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                  {track.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-1.5 text-sm text-[#b3b3b3] mt-0.5">
                  {track.artists.map((artistName, i) => (
                    <React.Fragment key={`${artistName}_${i}`}>
                      {i > 0 && <span>,</span>}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectArtist(artistName, track.artistIds?.[i]);
                          onClose();
                        }}
                        className="hover:text-[#ffd60a] hover:underline cursor-pointer truncate font-medium"
                      >
                        {artistName}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <CloudButton
                shape="orb"
                size="sm"
                variant="soft"
                aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                onClick={() => onToggleLike(track)}
              >
                <motion.span
                  key={isLiked ? 'liked' : 'unliked'}
                  initial={{ scale: 0.72 }}
                  animate={{ scale: 1 }}
                  transition={CLOUD_SPRING}
                  className="inline-flex"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      isLiked ? 'fill-[#ffd60a] text-[#ffd60a]' : 'text-[#b3b3b3]'
                    }`}
                  />
                </motion.span>
              </CloudButton>
            </div>

            {/* Progress Scrubber */}
            <div className="space-y-1.5 mb-4">
              <div className="relative h-4 flex items-center">
                <div className="w-full h-2 bg-white/[0.10] rounded-full overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-[#ffd60a] rounded-full transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Seek track"
                  min={0}
                  max={safeDuration}
                  value={Math.min(progressMs, safeDuration)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono-tabular text-[#b3b3b3]">
                <span>{formatClock(progressMs)}</span>
                <span>{formatClock(safeDuration)}</span>
              </div>
            </div>

            {/* Primary Transport Controls */}
            <div className="flex items-center justify-center gap-3 mb-5">
              <CloudButton
                shape="orb"
                size="sm"
                variant={shuffle ? 'primary' : 'ghost'}
                aria-label="Shuffle"
                onClick={onToggleShuffle}
              >
                <Shuffle className="w-4 h-4" />
              </CloudButton>

              <CloudButton
                shape="orb"
                size="md"
                variant="soft"
                aria-label="Previous"
                onClick={onSkipPrev}
              >
                <SkipBack className="w-4.5 h-4.5" />
              </CloudButton>

              <CloudButton
                shape="orb"
                size="lg"
                variant="primary"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={onTogglePlay}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </CloudButton>

              <CloudButton
                shape="orb"
                size="md"
                variant="soft"
                aria-label="Next"
                onClick={onSkipNext}
              >
                <SkipForward className="w-4.5 h-4.5" />
              </CloudButton>

              <CloudButton
                shape="orb"
                size="sm"
                variant={repeatMode !== 'off' ? 'primary' : 'ghost'}
                aria-label={`Repeat: ${repeatMode}`}
                onClick={onCycleRepeat}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </CloudButton>
            </div>

            {/* Extra Spotify Controls: Vibe Tempo, Sleep Timer, Share */}
            <div className="relative pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 bg-white/[0.10] p-1 rounded-full">
                {SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.rate}
                    type="button"
                    title={opt.title}
                    onClick={() => onChangePlaybackRate(opt.rate)}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      playbackRate === opt.rate
                        ? 'bg-[#ffd60a] text-black'
                        : 'text-[#b3b3b3] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <CloudButton
                  size="sm"
                  variant={sleepTimer !== 'off' ? 'primary' : 'soft'}
                  onClick={() => setShowSleepMenu((s) => !s)}
                >
                  <Clock3 className="w-3.5 h-3.5" />
                  <span>
                    {sleepTimer === 'off'
                      ? 'Sleep'
                      : sleepTimer === 'end'
                        ? 'End of song'
                        : sleepRemainingSec !== null
                          ? `${Math.ceil(sleepRemainingSec / 60)}m`
                          : `${sleepTimer}m`}
                  </span>
                </CloudButton>

                <CloudButton
                  shape="orb"
                  size="sm"
                  variant="soft"
                  aria-label="Share song"
                  title="Copy song link"
                  onClick={() => {
                    onShareTrack(track);
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#ffd60a]" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                </CloudButton>
              </div>

              {showSleepMenu && (
                <div className="w-full mt-2 p-2 rounded-2xl bg-white/[0.10] border border-white/10 flex flex-wrap items-center justify-end gap-1.5">
                  {SLEEP_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChangeSleepTimer(opt.id);
                        setShowSleepMenu(false);
                      }}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer ${
                        sleepTimer === opt.id
                          ? 'bg-[#ffd60a] text-black'
                          : 'bg-white/[0.07] text-[#ffd60a] hover:bg-white/[0.10]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return createPortal(modalContent, document.body);
};
