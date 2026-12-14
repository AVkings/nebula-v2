import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Focus,
  Heart,
  ListMusic,
  Maximize2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RepeatMode, SpotifyTrack } from '../types/nimbus';
import { CLOUD_SPRING } from './cloud/CloudPrimitives';
import { publicPlaybackLabel } from '../utils/sourceLabel';

interface CloudPlayerDockProps {
  track: SpotifyTrack | null;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isLiked: boolean;
  hasActiveAd: boolean;
  isQueueActive: boolean;
  playbackSourceLabel: string;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  onTogglePlay: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (ms: number) => void;
  onChangeVolume: (vol: number) => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onOpenQueue: () => void;
  onOpenMusicCard: () => void;
  onSelectArtist: (artistName: string, artistId?: string) => void;
  onSkipAdNow: () => void;
}

function formatTime(ms: number): string {
  const secTotal = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(secTotal / 60);
  const s = secTotal % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Aurora slider: frosted track, gradient fill, glowing knob on hover. */
const SliderBar: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  className?: string;
}> = ({ label, value, min, max, step = 1, onChange, className = '' }) => {
  const pct = Math.min(
    100,
    Math.max(0, ((value - min) / Math.max(1, max - min)) * 100),
  );
  return (
    <div className={`group/bar relative flex h-4 items-center ${className}`}>
      <div className="relative h-1 w-full rounded-full bg-white/[0.14]">
        <div
          className="h-full rounded-full bg-[#c084fc]"
          style={{ width: `${pct}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow-[0_0_10px_rgba(232,121,249,0.8)] transition-opacity group-hover/bar:opacity-100"
          style={{ left: `${pct}%` }}
        />
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
};

const IconBtn: React.FC<{
  label: string;
  title?: string;
  active?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ label, title, active = false, onClick, className = '', children }) => (
  <button
    type="button"
    aria-label={label}
    title={title ?? label}
    aria-pressed={active}
    onClick={onClick}
    className={`relative inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#c084fc] ${
      active ? 'text-[#c084fc]' : 'text-[#b3b3b3] hover:text-white'
    } ${className}`}
  >
    {children}
    {active && (
      <span
        aria-hidden="true"
        className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#c084fc]"
      />
    )}
  </button>
);

export const CloudPlayerDock: React.FC<CloudPlayerDockProps> = ({
  track,
  isPlaying,
  progressMs,
  durationMs,
  volume,
  shuffle,
  repeatMode,
  isLiked,
  hasActiveAd,
  isQueueActive,
  playbackSourceLabel,
  focusMode = false,
  onToggleFocus,
  onTogglePlay,
  onSkipPrev,
  onSkipNext,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onChangeVolume,
  onToggleLike,
  onOpenQueue,
  onOpenMusicCard,
  onSelectArtist,
  onSkipAdNow,
}) => {
  const safeDuration = Math.max(1000, durationMs || track?.durationMs || 180000);
  const viaSpotifyConnect = playbackSourceLabel.includes('Spotify Connect');
  const progressPct = Math.min(
    100,
    Math.max(0, (Math.min(progressMs, safeDuration) / safeDuration) * 100),
  );

  return (
    <AnimatePresence>
      {track && (
        <motion.div
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={CLOUD_SPRING}
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col items-center px-3 pb-3 sm:px-4 sm:pb-4"
        >
          {/* Ad-Shield strip */}
          <AnimatePresence>
            {hasActiveAd && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={CLOUD_SPRING}
                className="mb-2 flex w-full max-w-4xl items-center justify-between gap-3 rounded-full bg-[#c084fc] px-4 py-1.5 text-white shadow-[0_10px_32px_rgba(0,0,0,0.45)]"
              >
                <div className="flex min-w-0 items-center gap-2 text-xs font-bold">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    Ad detected — Ad-Shield muted it. Skip when ready.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onSkipAdNow}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-xs font-bold text-[#7c3aed] transition-transform hover:scale-105"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  <span>Skip Ad Now</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Floating glass player */}
          <div className="relative w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-[#131315]/80 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-2xl">
            {/* Progress hairline on the dock edge — the track line, always visible */}
            <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] bg-white/10">
              <div
                className="dock-progress h-full bg-[#c084fc]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center gap-3 px-4 pt-3 sm:gap-4 sm:px-5">
              {/* Track info */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenMusicCard}
                  aria-label="Open now playing view"
                  title="Open now playing view"
                  className="relative shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c084fc]"
                >
                  {track.albumArt ? (
                    <img
                      src={track.albumArt}
                      alt={track.album}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-xl object-cover shadow-[0_6px_20px_rgba(0,0,0,0.4)]"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#26262b] text-white">
                      <Music className="h-6 w-6" />
                    </div>
                  )}
                  {isPlaying && (
                    <span
                      aria-hidden="true"
                      className="absolute -inset-1 -z-10 animate-pulse rounded-2xl bg-[#a855f7]/30 blur-md"
                    />
                  )}
                </button>

                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={onOpenMusicCard}
                    title={track.name}
                    className="block max-w-full cursor-pointer truncate text-left text-sm font-bold text-white hover:underline"
                  >
                    {track.name}
                  </button>
                  <div className="truncate text-xs text-[#b3b3b3]">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectArtist(track.artists[0] || '', track.artistIds?.[0])
                      }
                      className="cursor-pointer hover:text-white hover:underline"
                    >
                      {track.artists.join(', ')}
                    </button>
                  </div>
                  <div
                    className={`mt-0.5 truncate text-[11px] font-medium ${
                      viaSpotifyConnect ? 'text-[#c084fc]' : 'text-[#727272]'
                    }`}
                    title={viaSpotifyConnect ? 'Playing on your Spotify account' : 'Nebula · High quality'}
                  >
                    {viaSpotifyConnect
                      ? '● Playing on your Spotify account'
                      : publicPlaybackLabel(playbackSourceLabel)}
                  </div>
                </div>

                <button
                  type="button"
                  aria-label={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  title={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  onClick={() => onToggleLike(track)}
                  className="ml-1 inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-[#c084fc]"
                >
                  <motion.span
                    key={isLiked ? 'liked' : 'unliked'}
                    initial={{ scale: 0.7 }}
                    animate={{ scale: 1 }}
                    transition={CLOUD_SPRING}
                    className="inline-flex"
                  >
                    <Heart
                      className={`h-5 w-5 transition-colors ${
                        isLiked
                          ? 'fill-[#c084fc] text-[#c084fc]'
                          : 'text-[#b3b3b3] hover:text-white'
                      }`}
                    />
                  </motion.span>
                </button>
              </div>

              {/* Transport */}
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <IconBtn
                  label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                  title="Shuffle"
                  active={shuffle}
                  onClick={onToggleShuffle}
                  className="hidden sm:inline-flex"
                >
                  <Shuffle className="h-4.5 w-4.5" />
                </IconBtn>

                <IconBtn
                  label="Previous track"
                  title="Previous"
                  onClick={onSkipPrev}
                  className="hidden text-white md:inline-flex"
                >
                  <SkipBack className="h-5 w-5 fill-current" />
                </IconBtn>

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.07 }}
                  whileTap={{ scale: 0.94 }}
                  transition={CLOUD_SPRING}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  onClick={onTogglePlay}
                  className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[#c084fc] text-black shadow-[0_10px_28px_rgba(0,0,0,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c084fc]"
                >
                  {isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  )}
                </motion.button>

                <IconBtn label="Next track" title="Next" onClick={onSkipNext} className="text-white">
                  <SkipForward className="h-5 w-5 fill-current" />
                </IconBtn>

                <IconBtn
                  label={`Repeat mode: ${repeatMode}`}
                  title={`Repeat: ${repeatMode}`}
                  active={repeatMode !== 'off'}
                  onClick={onCycleRepeat}
                  className="hidden sm:inline-flex"
                >
                  {repeatMode === 'one' ? (
                    <Repeat1 className="h-4.5 w-4.5" />
                  ) : (
                    <Repeat className="h-4.5 w-4.5" />
                  )}
                </IconBtn>
              </div>

              {/* Right actions */}
              <div className="hidden min-w-0 flex-1 items-center justify-end gap-1.5 sm:flex">
                {onToggleFocus && (
                  <IconBtn
                    label={focusMode ? 'Exit focus lyrics' : 'Focus lyrics view'}
                    title="Focus lyrics (big kinetic themes)"
                    active={focusMode}
                    onClick={onToggleFocus}
                  >
                    <Focus className="h-4.5 w-4.5" />
                  </IconBtn>
                )}

                <IconBtn
                  label="Open now playing view"
                  title="Now playing view"
                  onClick={onOpenMusicCard}
                >
                  <Maximize2 className="h-4.5 w-4.5" />
                </IconBtn>

                <IconBtn
                  label="Up Next queue & lyrics"
                  title="Up Next queue"
                  active={isQueueActive}
                  onClick={onOpenQueue}
                >
                  <ListMusic className="h-5 w-5" />
                </IconBtn>

                <IconBtn
                  label={volume === 0 ? 'Unmute' : 'Mute'}
                  title={volume === 0 ? 'Unmute' : 'Mute'}
                  onClick={() => onChangeVolume(volume === 0 ? 0.75 : 0)}
                >
                  {volume === 0 ? (
                    <VolumeX className="h-5 w-5" />
                  ) : (
                    <Volume2 className="h-5 w-5" />
                  )}
                </IconBtn>

                <SliderBar
                  label="Playback volume"
                  value={volume}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={onChangeVolume}
                  className="hidden w-24 lg:flex"
                />
              </div>
            </div>

            {/* Progress row */}
            <div className="flex items-center gap-3 px-4 pt-1.5 pb-3 sm:px-5">
              <span className="w-10 shrink-0 text-right text-[11px] text-[#a7a7a7]">
                {formatTime(progressMs)}
              </span>
              <SliderBar
                label="Track progress"
                value={Math.min(progressMs, safeDuration)}
                min={0}
                max={safeDuration}
                onChange={onSeek}
                className="flex-1"
              />
              <span className="w-10 shrink-0 text-[11px] text-[#a7a7a7]">
                {formatTime(safeDuration)}
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
