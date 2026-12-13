import React from 'react';
import { motion } from 'motion/react';
import { Disc3, Pause, Play, Shuffle, UserCheck } from 'lucide-react';
import type {
  CustomPlaylist,
  SpotifyArtist,
  SpotifyPlaylist,
  SpotifyTrack,
} from '../types/nimbus';
import { TrackListTable } from '../components/TrackListTable';
import { cleanOwner } from '../utils/sourceLabel';

interface ArtistDetailPageProps {
  artist: SpotifyArtist | null;
  topTracks: SpotifyTrack[];
  albums: SpotifyPlaylist[];
  loading: boolean;
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  customPlaylists: CustomPlaylist[];
  onPlayAll: (tracks: SpotifyTrack[], shuffled: boolean) => void;
  onOpenAlbum: (albumId: string) => void;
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

export const ArtistDetailPage: React.FC<ArtistDetailPageProps> = ({
  artist,
  topTracks,
  albums,
  loading,
  currentTrackId,
  isPlaying,
  likedIds,
  customPlaylists,
  onPlayAll,
  onOpenAlbum,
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
  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[#b3b3b3]">
        Loading artist profile and discography…
      </div>
    );
  }

  const currentInList = Boolean(
    currentTrackId && topTracks.some((t) => t.id === currentTrackId),
  );

  return (
    <div>
      {/* Artist header */}
      <div className="relative -mx-4 overflow-hidden border-b border-white/[0.06] bg-[#131315] px-4 pt-8 pb-6 sm:-mx-6 sm:px-6">

        <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-end">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="shrink-0"
          >
            {artist?.imageUrl ? (
              <img
                src={artist.imageUrl}
                alt={artist.name}
                referrerPolicy="no-referrer"
                className="h-44 w-44 rounded-full object-cover shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-full bg-white/[0.10] text-[#b3b3b3] shadow-[0_8px_40px_rgba(0,0,0,0.6)] sm:h-56 sm:w-56">
                <UserCheck className="h-20 w-20" />
              </div>
            )}
          </motion.div>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="text-sm font-bold text-white">Artist</div>
            <h1 className="mt-1 truncate text-5xl leading-tight font-black text-white sm:text-7xl">
              {artist?.name || 'Artist'}
            </h1>
            <div className="mt-3 text-sm text-[#b3b3b3]">
              {artist?.followers
                ? `${artist.followers.toLocaleString()} followers`
                : `${topTracks.length} tracks`}
              {artist?.genres && artist.genres.length > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="capitalize">{artist.genres.join(', ')}</span>
                </>
              )}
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
          disabled={topTracks.length === 0}
          aria-label={currentInList && isPlaying ? 'Pause' : 'Play popular tracks'}
          title={currentInList && isPlaying ? 'Pause' : 'Play'}
          onClick={() => {
            if (currentInList) {
              onTogglePlay();
            } else {
              onPlayAll(topTracks, false);
            }
          }}
          className="inline-flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-[#ffd60a] text-black shadow-lg transition-colors hover:bg-[#ffe14d] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a]"
        >
          {currentInList && isPlaying ? (
            <Pause className="h-6 w-6 fill-current" />
          ) : (
            <Play className="ml-1 h-6 w-6 fill-current" />
          )}
        </motion.button>

        <button
          type="button"
          disabled={topTracks.length === 0}
          onClick={() => onPlayAll(topTracks, true)}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/[0.07] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Shuffle className="h-4 w-4" />
          <span>Shuffle</span>
        </button>
      </div>

      <section>
        <h2 className="mb-2 text-2xl font-bold text-white">Popular tracks</h2>
        <TrackListTable
          tracks={topTracks}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          likedIds={likedIds}
          customPlaylists={customPlaylists}
          emptyText="No top tracks found for this artist."
          onPlayTrack={onPlayTrack}
          onTogglePlay={onTogglePlay}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onPlayNext={onPlayNext}
          onOpenLyricsForTrack={onOpenLyricsForTrack}
          onAddToPlaylist={onAddToPlaylist}
          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
          onSelectArtist={onSelectArtist}
        />
      </section>

      {albums.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-bold text-white">Albums &amp; singles</h2>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-4">
            {albums.map((alb, idx) => (
              <motion.div
                key={alb.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                onClick={() => onOpenAlbum(alb.id)}
                className="group cursor-pointer rounded-2xl p-4 transition-colors hover:bg-white/[0.10]"
              >
                <div className="aspect-square w-full">
                  {alb.imageUrl ? (
                    <img
                      src={alb.imageUrl}
                      alt={alb.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-xl object-cover shadow-lg"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-white/[0.10] text-[#b3b3b3] shadow-lg">
                      <Disc3 className="h-12 w-12" />
                    </div>
                  )}
                </div>
                <div className="mt-4 min-w-0">
                  <div className="truncate text-base font-bold text-white">
                    {alb.name}
                  </div>
                  <div className="mt-1 truncate text-sm text-[#b3b3b3]">
                    {cleanOwner(alb.ownerName)} · {alb.trackCount} tracks
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
