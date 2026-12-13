import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Edit3,
  ListPlus,
  Music2,
  Pause,
  Pin,
  Play,
  Search,
  Share2,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { CustomPlaylist, SpotifyTrack } from '../types/nimbus';
import { CloudButton, CloudInput } from '../components/cloud/CloudPrimitives';
import { TrackListTable } from '../components/TrackListTable';

interface PlaylistDetailPageProps {
  id: string;
  title: string;
  subtitle: string;
  owner: string;
  imageUrl?: string;
  tracks: SpotifyTrack[];
  loading?: boolean;
  source: 'featured' | 'imported' | 'custom' | 'starter' | 'spotify' | 'external';
  isPinned?: boolean;
  shareUrl?: string;
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  customPlaylists: CustomPlaylist[];
  onPlayAll: (tracks: SpotifyTrack[], shuffled: boolean) => void;
  onAddAllToQueue: (tracks: SpotifyTrack[]) => void;
  onTogglePin?: () => void;
  onRenamePlaylist?: (newName: string) => void;
  onRemoveTrackFromPlaylist?: (track: SpotifyTrack) => void;
  onRemovePlaylist?: () => void;
  onPlayTrack: (track: SpotifyTrack, queue: SpotifyTrack[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onAddToQueue: (track: SpotifyTrack) => void;
  onPlayNext?: (track: SpotifyTrack) => void;
  onOpenLyricsForTrack: (track: SpotifyTrack) => void;
  onAddToPlaylist: (playlistId: string, track: SpotifyTrack) => void;
  onCreatePlaylistWithTrack: (name: string, track: SpotifyTrack) => void;
  onSelectArtist?: (artistName: string, artistId?: string) => void;
}

function formatTotalDuration(tracks: SpotifyTrack[]): string {
  const totalMin = Math.round(
    tracks.reduce((sum, t) => sum + (t.durationMs || 180000), 0) / 60000,
  );
  if (totalMin < 60) return `${totalMin} min`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return `${hrs} hr ${mins} min`;
}

const ActionPill: React.FC<{
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}> = ({ label, onClick, active = false, danger = false, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
      active
        ? 'bg-[#ffd60a] text-black hover:bg-[#ffe14d]'
        : danger
          ? 'text-[#b3b3b3] hover:text-[#f3727f]'
          : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'
    }`}
  >
    {children}
    <span>{label}</span>
  </button>
);

export const PlaylistDetailPage: React.FC<PlaylistDetailPageProps> = ({
  id,
  title,
  subtitle,
  owner,
  imageUrl,
  tracks,
  loading = false,
  source,
  isPinned = false,
  shareUrl,
  currentTrackId,
  isPlaying,
  likedIds,
  customPlaylists,
  onPlayAll,
  onAddAllToQueue,
  onTogglePin,
  onRenamePlaylist,
  onRemoveTrackFromPlaylist,
  onRemovePlaylist,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onAddToQueue,
  onPlayNext,
  onOpenLyricsForTrack,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onSelectArtist,
}) => {
  const [filterText, setFilterText] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    setEditingTitle(false);
    setDraftTitle(title);
  }, [id, title]);

  const filteredTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.artists.some((a) => a.toLowerCase().includes(q)) ||
        t.album.toLowerCase().includes(q),
    );
  }, [tracks, filterText]);

  const collageArt = useMemo(() => {
    if (imageUrl) return [];
    const uniqueArts: string[] = [];
    for (const t of tracks) {
      if (t.albumArt && !uniqueArts.includes(t.albumArt)) {
        uniqueArts.push(t.albumArt);
        if (uniqueArts.length === 4) break;
      }
    }
    return uniqueArts;
  }, [imageUrl, tracks]);

  const headerArt = imageUrl || (collageArt.length > 0 ? collageArt[0] : undefined);
  const currentInPlaylist = Boolean(
    currentTrackId && tracks.some((t) => t.id === currentTrackId),
  );

  const handleCopyShare = () => {
    const fallbackUrl =
      shareUrl ||
      (source === 'spotify'
        ? `https://open.spotify.com/playlist/${id}`
        : `${title} · ${tracks.length} songs`);
    void navigator.clipboard?.writeText(fallbackUrl).catch(() => {});
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 1800);
  };

  const commitRename = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftTitle.trim();
    if (cleaned && onRenamePlaylist) {
      onRenamePlaylist(cleaned);
    }
    setEditingTitle(false);
  };

  return (
    <div>
      {/* Playlist header — flat solid panel */}
      <div className="relative -mx-4 overflow-hidden border-b border-white/[0.06] bg-[#131315] px-4 pt-6 pb-6 sm:-mx-6 sm:px-6">

        <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-end">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="shrink-0"
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="h-44 w-44 rounded-xl object-cover shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56"
              />
            ) : collageArt.length >= 4 ? (
              <div className="grid h-44 w-44 grid-cols-2 grid-rows-2 overflow-hidden rounded-xl shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56">
                {collageArt.map((art, i) => (
                  <img
                    key={`${art}_${i}`}
                    src={art}
                    alt={title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ))}
              </div>
            ) : headerArt ? (
              <img
                src={headerArt}
                alt={title}
                referrerPolicy="no-referrer"
                className="h-44 w-44 rounded-xl object-cover shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-white/[0.10] text-[#b3b3b3] shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56">
                <Music2 className="h-20 w-20" />
              </div>
            )}
          </motion.div>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-sm font-bold text-white">Playlist</div>

            {editingTitle && source === 'custom' && onRenamePlaylist ? (
              <form
                onSubmit={commitRename}
                className="my-2 flex items-center justify-center gap-2 sm:justify-start"
              >
                <CloudInput
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Playlist name"
                  containerClassName="max-w-xs"
                  autoFocus
                />
                <CloudButton type="submit" size="sm" variant="primary">
                  <Check className="h-3.5 w-3.5" />
                  <span>Save</span>
                </CloudButton>
                <CloudButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Cancel rename"
                  onClick={() => {
                    setDraftTitle(title);
                    setEditingTitle(false);
                  }}
                >
                  <X className="h-4 w-4" />
                </CloudButton>
              </form>
            ) : (
              <div className="flex items-center justify-center gap-2 sm:justify-start">
                <h1 className="text-4xl leading-tight font-black text-white sm:text-6xl lg:text-7xl">
                  {title}
                </h1>
                {source === 'custom' && onRenamePlaylist && (
                  <button
                    type="button"
                    aria-label="Rename playlist"
                    title="Rename playlist"
                    onClick={() => {
                      setDraftTitle(title);
                      setEditingTitle(true);
                    }}
                    className="cursor-pointer rounded-full p-2 text-[#b3b3b3] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#ffd60a]"
                  >
                    <Edit3 className="h-5 w-5" />
                  </button>
                )}
              </div>
            )}

            <p className="mx-auto mt-3 line-clamp-2 max-w-2xl text-sm text-white/70 sm:mx-0">
              {subtitle}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 text-sm sm:justify-start">
              <span className="font-bold text-white hover:underline">{owner}</span>
              <span className="text-[#b3b3b3]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#b3b3b3]">{tracks.length} songs</span>
              <span className="text-[#b3b3b3]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#b3b3b3]">{formatTotalDuration(tracks)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Action row */}
      <div className="flex flex-wrap items-center gap-3 py-5 sm:gap-4">
        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          disabled={tracks.length === 0}
          aria-label={
            currentInPlaylist && isPlaying ? 'Pause playlist' : 'Play playlist'
          }
          title={currentInPlaylist && isPlaying ? 'Pause' : 'Play'}
          onClick={() => {
            if (currentInPlaylist) {
              onTogglePlay();
            } else {
              onPlayAll(tracks, false);
            }
          }}
          className="inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#ffd60a] text-black shadow-lg transition-colors hover:bg-[#ffe14d] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a]"
        >
          {currentInPlaylist && isPlaying ? (
            <Pause className="h-6 w-6 fill-current" />
          ) : (
            <Play className="ml-1 h-6 w-6 fill-current" />
          )}
        </motion.button>

        <ActionPill
          label="Shuffle"
          onClick={() => onPlayAll(tracks, true)}
        >
          <Shuffle className="h-4 w-4" />
        </ActionPill>

        <ActionPill label="Queue all" onClick={() => onAddAllToQueue(tracks)}>
          <ListPlus className="h-4 w-4" />
        </ActionPill>

        {onTogglePin && (
          <ActionPill
            label={isPinned ? 'Pinned' : 'Pin'}
            active={isPinned}
            onClick={onTogglePin}
          >
            <Pin className={`h-4 w-4 ${isPinned ? 'fill-current' : ''}`} />
          </ActionPill>
        )}

        <ActionPill label={copiedShare ? 'Copied' : 'Share'} onClick={handleCopyShare}>
          {copiedShare ? (
            <Check className="h-4 w-4" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
        </ActionPill>

        {(source === 'imported' || source === 'custom') && onRemovePlaylist && (
          <ActionPill label="Remove" danger onClick={onRemovePlaylist}>
            <Trash2 className="h-4 w-4" />
          </ActionPill>
        )}

        {tracks.length > 5 && (
          <div className="ml-auto w-full max-w-56 sm:w-56">
            <CloudInput
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              onClear={() => setFilterText('')}
              placeholder="Filter songs"
              icon={<Search className="h-4 w-4" />}
            />
          </div>
        )}
      </div>

      <TrackListTable
        tracks={filteredTracks}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        likedIds={likedIds}
        customPlaylists={customPlaylists}
        emptyText={
          loading
            ? 'Loading tracks from Spotify…'
            : filterText
              ? 'No songs in this playlist match your filter.'
              : 'This playlist has no tracks available yet.'
        }
        onPlayTrack={onPlayTrack}
        onTogglePlay={onTogglePlay}
        onToggleLike={onToggleLike}
        onAddToQueue={onAddToQueue}
        onPlayNext={onPlayNext}
        onOpenLyricsForTrack={onOpenLyricsForTrack}
        onAddToPlaylist={onAddToPlaylist}
        onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
        onSelectArtist={onSelectArtist}
        onRemoveTrack={
          source === 'custom' && onRemoveTrackFromPlaylist
            ? (track) => onRemoveTrackFromPlaylist(track)
            : undefined
        }
        removeTrackLabel="Remove from custom playlist"
      />
    </div>
  );
};
