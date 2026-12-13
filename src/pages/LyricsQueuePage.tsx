import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ListMusic,
  Maximize2,
  Mic2,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LyricThemeId,
  LyricsResult,
  RepeatMode,
  SpotifyTrack,
} from '../types/nimbus';
import { EqualizerWave } from '../components/cloud/CloudPrimitives';
import { LyricsStage, LyricSyncControl, LyricThemePicker } from '../components/LyricsStage';
import { parseLyricsResult } from '../lyrics/lyrics';
import { cleanAlbum } from '../utils/sourceLabel';

interface LyricsQueuePageProps {
  currentTrack: SpotifyTrack | null;
  isPlaying: boolean;
  progressMs: number;
  lyrics: LyricsResult | null;
  lyricsLoading: boolean;
  queue: SpotifyTrack[];
  shuffle: boolean;
  repeatMode: RepeatMode;
  smartRadioEnabled?: boolean;
  onToggleSmartRadio?: () => void;
  onTogglePlay: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (ms: number) => void;
  onPlayTrackFromQueue: (track: SpotifyTrack) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
  lyricTheme?: LyricThemeId;
  onChangeLyricTheme?: (theme: LyricThemeId) => void;
  lyricOffsetMs?: number;
  onChangeLyricOffset?: (ms: number) => void;
  onOpenFocus?: () => void;
  /** Off while the fullscreen lyric dialog owns the live region. */
  announceLyrics?: boolean;
}

const QueueIconBtn: React.FC<{
  label: string;
  title: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, title, active = false, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    title={title}
    aria-pressed={active}
    onClick={onClick}
    className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
      active
        ? 'text-[#ffd60a]'
        : 'text-[#b3b3b3] hover:bg-white/[0.08] hover:text-white'
    }`}
  >
    {children}
    {active && (
      <span
        aria-hidden="true"
        className="absolute -bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#ffd60a]"
      />
    )}
  </button>
);

export const LyricsQueuePage: React.FC<LyricsQueuePageProps> = ({
  currentTrack,
  isPlaying,
  progressMs,
  lyrics,
  lyricsLoading,
  queue,
  shuffle,
  repeatMode,
  smartRadioEnabled = true,
  onToggleSmartRadio,
  onTogglePlay,
  onToggleShuffle,
  onCycleRepeat,
  onSeek,
  onPlayTrackFromQueue,
  onRemoveFromQueue,
  onClearQueue,
  lyricTheme = 'tunnel',
  onChangeLyricTheme,
  lyricOffsetMs = 0,
  onChangeLyricOffset,
  onOpenFocus,
  announceLyrics = true,
}) => {
  const syncedLines = useMemo(() => parseLyricsResult(lyrics), [lyrics]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.35fr_0.95fr]">
      {/* Lyrics stage */}
      <section className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl sm:p-6">
        {currentTrack ? (
          <>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                {currentTrack.albumArt ? (
                  <img
                    src={currentTrack.albumArt}
                    alt={cleanAlbum(currentTrack.album) ?? currentTrack.name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg sm:h-16 sm:w-16"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-[#b3b3b3] sm:h-16 sm:w-16">
                    <Music className="h-7 w-7" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#ffd60a] uppercase">
                    <Mic2 className="h-3.5 w-3.5" />
                    <span>{syncedLines.length > 0 ? 'Synced lyrics' : 'Lyrics'}</span>
                  </div>
                  <h1 className="truncate text-xl font-bold text-white sm:text-2xl">
                    {currentTrack.name}
                  </h1>
                  <p className="truncate text-sm text-[#b3b3b3]">
                    {currentTrack.artists.join(', ')}
                    {cleanAlbum(currentTrack.album) ? (
                      <> · {cleanAlbum(currentTrack.album)}</>
                    ) : null}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {onOpenFocus && (
                  <button
                    type="button"
                    aria-label="Open fullscreen lyrics"
                    title="Fullscreen lyrics"
                    onClick={onOpenFocus}
                    className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white transition-colors hover:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a]"
                  >
                    <Maximize2 className="h-5 w-5" />
                  </button>
                )}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  onClick={onTogglePlay}
                  className="inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#ffd60a] text-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a]"
                >
                  {isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  )}
                </motion.button>
              </div>
            </div>

            {onChangeLyricTheme && (
              <div className="mb-3">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wider text-[#a7a7a7] uppercase">
                    Lyrics theme
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {onChangeLyricOffset && (
                      <LyricSyncControl
                        offsetMs={lyricOffsetMs}
                        onChange={onChangeLyricOffset}
                      />
                    )}
                    <span className="hidden text-[11px] text-[#727272] sm:inline">
                      Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-white">T</kbd> to cycle
                    </span>
                  </div>
                </div>
                <LyricThemePicker value={lyricTheme} onChange={onChangeLyricTheme} />
              </div>
            )}

            <LyricsStage
              syncedLines={syncedLines}
              plainLyrics={lyrics?.plainLyrics ?? null}
              loading={lyricsLoading}
              progressMs={progressMs}
              isPlaying={isPlaying}
              syncOffsetMs={lyricOffsetMs}
              theme={lyricTheme}
              onSeek={onSeek}
              backdropUrl={currentTrack.albumArt}
              emptyText="No lyrics found for this version — enjoy the music."
              className="h-[420px] sm:h-[480px]"
              announce={announceLyrics}
            />
          </>
        ) : (
          <div className="py-24 text-center text-sm text-[#b3b3b3]">
            Play any song to view live synced lyrics here — in any theme you like.
          </div>
        )}
      </section>

      {/* Up next queue */}
      <section className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ListMusic className="h-5 w-5 text-white" />
            <h2 className="text-lg font-bold text-white">Up Next ({queue.length})</h2>
          </div>

          <div className="flex items-center gap-0.5">
            {onToggleSmartRadio && (
              <QueueIconBtn
                label="Toggle Auto Radio"
                title={`Auto Radio: ${smartRadioEnabled ? 'On' : 'Off'}`}
                active={smartRadioEnabled}
                onClick={onToggleSmartRadio}
              >
                <Radio className="h-4.5 w-4.5" />
              </QueueIconBtn>
            )}
            <QueueIconBtn
              label="Toggle shuffle"
              title="Shuffle"
              active={shuffle}
              onClick={onToggleShuffle}
            >
              <Shuffle className="h-4.5 w-4.5" />
            </QueueIconBtn>
            <QueueIconBtn
              label="Cycle repeat"
              title={`Repeat: ${repeatMode}`}
              active={repeatMode !== 'off'}
              onClick={onCycleRepeat}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="h-4.5 w-4.5" />
              ) : (
                <Repeat className="h-4.5 w-4.5" />
              )}
            </QueueIconBtn>
            {queue.length > 0 && (
              <QueueIconBtn label="Clear queue" title="Clear queue" onClick={onClearQueue}>
                <Trash2 className="h-4.5 w-4.5" />
              </QueueIconBtn>
            )}
          </div>
        </div>

        {queue.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#727272]">
            Queue is empty. Play a song or use “Queue all” on any playlist.
          </div>
        ) : (
          <div className="max-h-[480px] space-y-0.5 overflow-y-auto pr-1">
            {queue.map((t, idx) => {
              const isCurrent = currentTrack?.id === t.id;
              return (
                <motion.div
                  key={`q_${t.id}_${idx}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.15, delay: Math.min(idx * 0.015, 0.2) }}
                  onClick={() => onPlayTrackFromQueue(t)}
                  className={`group flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 transition-colors ${
                    isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isCurrent && isPlaying ? (
                      <EqualizerWave active className="shrink-0" />
                    ) : (
                      <span className="w-4 shrink-0 text-center text-sm text-[#a7a7a7]">
                        {idx + 1}
                      </span>
                    )}
                    {t.albumArt ? (
                      <img
                        src={t.albumArt}
                        alt={t.album}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-[#b3b3b3]">
                        <Music className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div
                        className={`truncate text-sm font-medium ${
                          isCurrent ? 'text-[#ffd60a]' : 'text-white'
                        }`}
                      >
                        {t.name}
                      </div>
                      <div className="truncate text-sm text-[#b3b3b3]">
                        {t.artists.join(', ')}
                      </div>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.85 }}
                    aria-label={`Remove ${t.name} from queue`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveFromQueue(idx);
                    }}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] opacity-0 transition-opacity group-hover:opacity-100 hover:text-white focus-visible:opacity-100"
                  >
                    <X className="h-4 w-4" />
                  </motion.button>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
