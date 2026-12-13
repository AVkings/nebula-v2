import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clock,
  Heart,
  ListEnd,
  ListPlus,
  Mic2,
  Music,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type { CustomPlaylist, SpotifyTrack } from '../types/nimbus';
import { CLOUD_SPRING, EqualizerWave } from './cloud/CloudPrimitives';
import { cleanAlbum, cleanSourceTag } from '../utils/sourceLabel';

interface TrackListTableProps {
  tracks: SpotifyTrack[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  customPlaylists: CustomPlaylist[];
  emptyText: string;
  onPlayTrack: (track: SpotifyTrack, queue: SpotifyTrack[]) => void;
  onTogglePlay?: () => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onAddToQueue: (track: SpotifyTrack) => void;
  onPlayNext?: (track: SpotifyTrack) => void;
  onOpenLyricsForTrack: (track: SpotifyTrack) => void;
  onAddToPlaylist: (playlistId: string, track: SpotifyTrack) => void;
  onCreatePlaylistWithTrack?: (name: string, track: SpotifyTrack) => void;
  onSelectArtist?: (artistName: string, artistId?: string) => void;
  onRemoveTrack?: (track: SpotifyTrack, index: number) => void;
  removeTrackLabel?: string;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const RowAction: React.FC<{
  title: string;
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  alwaysVisible?: boolean;
  danger?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ title, label, onClick, alwaysVisible = false, danger = false, className = '', children }) => (
  <motion.button
    type="button"
    whileHover={{ scale: 1.12 }}
    whileTap={{ scale: 0.9 }}
    title={title}
    aria-label={label}
    onClick={onClick}
    className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
      danger
        ? 'text-[#b3b3b3] hover:text-[#f3727f]'
        : 'text-[#b3b3b3] hover:text-white'
    } ${alwaysVisible ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'} ${className}`}
  >
    {children}
  </motion.button>
);

export const TrackListTable: React.FC<TrackListTableProps> = ({
  tracks,
  currentTrackId,
  isPlaying,
  likedIds,
  customPlaylists,
  emptyText,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onAddToQueue,
  onPlayNext,
  onOpenLyricsForTrack,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onSelectArtist,
  onRemoveTrack,
  removeTrackLabel = 'Remove from playlist',
}) => {
  const [menuState, setMenuState] = useState<{
    rowKey: string;
    track: SpotifyTrack;
    top: number;
    left: number;
  } | null>(null);
  const [newPlName, setNewPlName] = useState('');

  useEffect(() => {
    if (!menuState) return;
    const onClose = () => setMenuState(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuState(null);
    };
    window.addEventListener('click', onClose);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [menuState]);

  if (tracks.length === 0) {
    return (
      <div className="px-4 py-16 text-center text-sm text-[#b3b3b3]">{emptyText}</div>
    );
  }

  const gridCols =
    'grid-cols-[16px_minmax(0,1fr)_auto] sm:grid-cols-[16px_minmax(0,4fr)_minmax(0,2fr)_minmax(120px,1fr)]';

  return (
    <div>
      {/* Header */}
      <div
        className={`grid ${gridCols} items-center gap-4 border-b border-white/10 px-4 pb-2 text-sm text-[#a7a7a7]`}
      >
        <span className="text-center">#</span>
        <span>Title</span>
        <span className="hidden sm:block">Album</span>
        <span className="flex items-center justify-end pr-1">
          <Clock className="h-4 w-4" aria-label="Duration" />
        </span>
      </div>

      <div className="mt-2">
        {tracks.map((track, idx) => {
          const isCurrent = currentTrackId === track.id;
          const liked = likedIds.has(track.id);
          const rowKey = `${track.id}_${idx}`;
          const menuOpen = menuState?.rowKey === rowKey;

          return (
            <motion.div
              key={rowKey}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15, delay: Math.min(idx * 0.015, 0.2) }}
              onClick={() => {
                if (isCurrent && onTogglePlay) {
                  onTogglePlay();
                } else {
                  onPlayTrack(track, tracks);
                }
              }}
              className={`group grid ${gridCols} h-14 cursor-pointer items-center gap-4 rounded px-4 transition-colors ${
                isCurrent ? 'bg-white/[0.07]' : 'hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex items-center justify-center text-base text-[#a7a7a7]">
                {isCurrent && isPlaying ? (
                  <>
                    <EqualizerWave active className="group-hover:hidden" />
                    <Pause className="hidden h-4 w-4 fill-white text-white group-hover:block" />
                  </>
                ) : (
                  <>
                    <span className="group-hover:hidden">{idx + 1}</span>
                    <Play className="hidden h-4 w-4 fill-white text-white group-hover:block" />
                  </>
                )}
              </div>

              <div className="flex min-w-0 items-center gap-3">
                {track.albumArt ? (
                  <img
                    src={track.albumArt}
                    alt={track.album}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded object-cover shadow"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-white/[0.10] text-[#b3b3b3]">
                    <Music className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <div
                    className={`truncate text-base font-medium ${
                      isCurrent ? 'text-[#ffd60a]' : 'text-white'
                    }`}
                  >
                    {track.name}
                  </div>
                  <div className="truncate text-sm text-[#b3b3b3]">
                    {onSelectArtist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectArtist(track.artists[0] || '', track.artistIds?.[0]);
                        }}
                        className="cursor-pointer hover:text-white hover:underline"
                      >
                        {track.artists.join(', ')}
                      </button>
                    ) : (
                      track.artists.join(', ')
                    )}
                    {cleanSourceTag(track.sourceTag) && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#ffd60a]">
                          {cleanSourceTag(track.sourceTag)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="hidden truncate text-sm text-[#b3b3b3] sm:block">
                <span className="hover:text-white hover:underline">
                  {cleanAlbum(track.album) ?? 'Single'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-0.5">
                <RowAction
                  title="View lyrics"
                    className="max-sm:hidden"
                  label="View lyrics"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLyricsForTrack(track);
                  }}
                >
                  <Mic2 className="h-4 w-4" />
                </RowAction>

                {onPlayNext && (
                  <RowAction
                    title="Play next"
                    className="max-sm:hidden"
                    label="Play next"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayNext(track);
                    }}
                  >
                    <ListEnd className="h-4 w-4" />
                  </RowAction>
                )}

                <RowAction
                  title="Add to queue"
                    className="max-sm:hidden"
                  label="Add to queue"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToQueue(track);
                  }}
                >
                  <ListPlus className="h-4 w-4" />
                </RowAction>

                <RowAction
                  title="Add to playlist"
                  className="max-sm:opacity-100"
                  label="Add to playlist"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (menuOpen) {
                      setMenuState(null);
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const menuWidth = 224;
                    const left = Math.max(
                      12,
                      Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth),
                    );
                    const prefersUpward = rect.bottom + 360 > window.innerHeight;
                    const top = prefersUpward
                      ? Math.max(12, rect.top - (window.innerWidth < 640 ? 330 : 210))
                      : rect.bottom + 8;
                    setMenuState({ rowKey, track, top, left });
                  }}
                >
                  <Plus className="h-4 w-4" />
                </RowAction>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.85 }}
                  aria-label="Toggle favorite"
                  title={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLike(track);
                  }}
                  className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
                    liked
                      ? 'opacity-100'
                      : 'opacity-0 max-sm:opacity-100 group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                >
                  <motion.span
                    key={liked ? 'liked' : 'unliked'}
                    initial={liked ? { scale: 0.65 } : false}
                    animate={{ scale: 1 }}
                    transition={CLOUD_SPRING}
                    className="inline-flex"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        liked
                          ? 'fill-[#ffd60a] text-[#ffd60a]'
                          : 'text-[#b3b3b3] hover:text-white'
                      }`}
                    />
                  </motion.span>
                </motion.button>

                {onRemoveTrack && (
                  <RowAction
                    title={removeTrackLabel}
                    label={removeTrackLabel}
                    danger
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveTrack(track, idx);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </RowAction>
                )}

                <span className="w-10 pl-2 text-right text-base text-[#b3b3b3]">
                  {formatDuration(track.durationMs)}
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {menuState && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -4 }}
                transition={CLOUD_SPRING}
                style={{ top: menuState.top, left: menuState.left }}
                onClick={(e) => e.stopPropagation()}
                className="fixed z-[120] w-56 space-y-1 rounded-2xl border border-white/15 bg-[#282828] p-1.5 shadow-[0_16px_32px_rgba(0,0,0,0.6)]"
              >
                <div className="border-b border-white/10 pb-1 sm:hidden">
                  {[
                    { text: 'View lyrics', run: onOpenLyricsForTrack },
                    { text: 'Play next', run: onPlayNext },
                    { text: 'Add to queue', run: onAddToQueue },
                  ].map(({ text, run }) =>
                    run ? (
                      <button
                        key={text}
                        type="button"
                        onClick={() => {
                          run(menuState.track);
                          setMenuState(null);
                        }}
                        className="w-full cursor-pointer rounded px-2.5 py-2 text-left text-sm text-white hover:bg-[#3d3d3d]"
                      >
                        {text}
                      </button>
                    ) : null,
                  )}
                </div>
                <div className="px-2.5 py-1 text-xs font-semibold text-[#b3b3b3]">
                  Save to playlist
                </div>
                {customPlaylists.map((cpl) => (
                  <button
                    key={cpl.id}
                    type="button"
                    onClick={() => {
                      onAddToPlaylist(cpl.id, menuState.track);
                      setMenuState(null);
                    }}
                    className="w-full cursor-pointer truncate rounded px-2.5 py-2 text-left text-sm text-white/90 transition-colors hover:bg-[#3d3d3d] hover:text-white"
                  >
                    {cpl.name}
                  </button>
                ))}
                {onCreatePlaylistWithTrack && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newPlName.trim()) return;
                      onCreatePlaylistWithTrack(newPlName.trim(), menuState.track);
                      setNewPlName('');
                      setMenuState(null);
                    }}
                    className="flex items-center gap-1.5 border-t border-white/10 px-1 pt-2 pb-1"
                  >
                    <input
                      value={newPlName}
                      onChange={(e) => setNewPlName(e.target.value)}
                      placeholder="New playlist"
                      className="min-w-0 flex-1 rounded-full bg-[#3d3d3d] px-3 py-1.5 text-xs text-white placeholder:text-[#a7a7a7] focus:outline-none focus:ring-1 focus:ring-white"
                    />
                    <button
                      type="submit"
                      className="shrink-0 cursor-pointer rounded-full bg-[#ffd60a] px-3 py-1.5 text-xs font-bold text-black transition-transform hover:scale-105"
                    >
                      Add
                    </button>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
};
