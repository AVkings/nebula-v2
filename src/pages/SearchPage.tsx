import React from 'react';
import { motion } from 'motion/react';
import { Music2, Play } from 'lucide-react';
import type {
  CustomPlaylist,
  SearchScope,
  SpotifyPlaylist,
  SpotifyTrack,
} from '../types/nimbus';
import { TrackListTable } from '../components/TrackListTable';
import { cleanOwner } from '../utils/sourceLabel';

interface SearchPageProps {
  query: string;
  scope: SearchScope;
  loading: boolean;
  results: SpotifyTrack[];
  playlistResults: SpotifyPlaylist[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  customPlaylists: CustomPlaylist[];
  onChangeQuery: (q: string) => void;
  onChangeScope: (s: SearchScope) => void;
  onSelectMood: (moodQuery: string) => void;
  onOpenPlaylist: (playlist: SpotifyPlaylist) => void;
  onPlayPlaylist: (playlist: SpotifyPlaylist) => void;
  onPlayTrack: (track: SpotifyTrack, queue: SpotifyTrack[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onAddToQueue: (track: SpotifyTrack) => void;
  onPlayNext: (track: SpotifyTrack) => void;
  onOpenLyricsForTrack: (track: SpotifyTrack) => void;
  onAddToPlaylist: (playlistId: string, track: SpotifyTrack) => void;
  onCreatePlaylistWithTrack: (name: string, track: SpotifyTrack) => void;
  onSelectArtist: (artistName: string, artistId?: string) => void;
}

const SEARCH_SCOPES: Array<{ id: SearchScope; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'creators', label: 'Covers, edits & remixes' },
  { id: 'official', label: 'Official releases' },
];

const VERSION_MODIFIERS = [
  'slowed reverb',
  'remix',
  'cover',
  'acoustic',
  'piano cover',
  'nightcore',
  'instrumental',
];

const DISCOVERY_MOODS = [
  { title: 'Lo-Fi', query: 'lofi chill beats', color: '#7358ff' },
  { title: 'Slowed + Reverb', query: 'slowed reverb chill edit', color: '#27856a' },
  { title: 'Indie Covers', query: 'acoustic indie song cover', color: '#e13300' },
  { title: 'Fan Remixes', query: 'electronic chill remix edit', color: '#e8115b' },
  { title: 'Piano', query: 'piano cover soundtrack', color: '#0d73ec' },
  { title: 'Pop Hits', query: 'top pop hits', color: '#148a08' },
];

export const SearchPage: React.FC<SearchPageProps> = ({
  query,
  scope,
  loading,
  results,
  playlistResults,
  currentTrackId,
  isPlaying,
  likedIds,
  customPlaylists,
  onChangeQuery,
  onChangeScope,
  onSelectMood,
  onOpenPlaylist,
  onPlayPlaylist,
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
  const applyVersionModifier = (modifier: string) => {
    const base = query.trim() || 'blinding lights';
    if (base.toLowerCase().includes(modifier.toLowerCase())) return;
    onChangeScope('creators');
    onChangeQuery(`${base} ${modifier}`);
  };

  return (
    <div className="space-y-10">
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-white">
            {query.trim() ? `Results for “${query.trim()}”` : 'Search'}
          </h1>

          {/* Scope chips — like Spotify's filter pills */}
          <div className="flex flex-wrap items-center gap-2">
            {SEARCH_SCOPES.map((tab) => {
              const active = scope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeScope(tab.id)}
                  aria-pressed={active}
                  className={`cursor-pointer rounded-full px-4 py-2 text-sm font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <p className="mb-4 text-sm text-[#b3b3b3]">
          Use the search box above (press{' '}
          <kbd className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-xs text-white">
            /
          </kbd>{' '}
          to focus) to find playlists, official songs, fan edits, covers and
          remixes — or paste a Spotify playlist link to import it.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-[#a7a7a7]">Quick versions:</span>
          {VERSION_MODIFIERS.map((mod) => (
            <button
              key={mod}
              type="button"
              onClick={() => applyVersionModifier(mod)}
              className="cursor-pointer rounded-full bg-white/[0.07] px-3.5 py-1.5 text-sm font-medium text-white capitalize transition-colors hover:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-[#ffd60a]"
            >
              + {mod}
            </button>
          ))}
        </div>
      </section>

      {/* Browse moods */}
      <section>
        <h2 className="mb-4 text-2xl font-bold text-white">Browse by mood</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {DISCOVERY_MOODS.map((mood, idx) => (
            <motion.button
              key={mood.title}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSelectMood(mood.query)}
              className="relative h-28 cursor-pointer overflow-hidden rounded-2xl p-4 text-left shadow"
              style={{ backgroundColor: mood.color }}
            >
              <span className="relative z-10 text-xl font-bold text-white">
                {mood.title}
              </span>
              <Music2
                aria-hidden="true"
                className="absolute -right-3 -bottom-3 h-20 w-20 rotate-[24deg] text-black/25"
              />
            </motion.button>
          ))}
        </div>
      </section>

      {/* Matching playlists */}
      {!loading && playlistResults.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 className="text-2xl font-bold text-white">
              {query.trim() ? 'Playlists' : 'Featured playlists'}
            </h2>
            <span className="text-sm text-[#b3b3b3]">
              {playlistResults.length} playlists
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-4">
            {playlistResults.map((pl, idx) => (
              <motion.div
                key={`search_pl_${pl.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                onClick={() => onOpenPlaylist(pl)}
                className="group cursor-pointer rounded-2xl p-4 transition-colors hover:bg-white/[0.10]"
              >
                <div className="relative aspect-square w-full">
                  {pl.imageUrl ? (
                    <img
                      src={pl.imageUrl}
                      alt={pl.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-xl object-cover shadow-lg"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-xl bg-white/[0.10] text-[#b3b3b3] shadow-lg">
                      <Music2 className="h-12 w-12" />
                    </div>
                  )}
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    aria-label={`Play ${pl.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayPlaylist(pl);
                    }}
                    className="sp-card-play absolute right-2 bottom-2 inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-[#ffd60a] text-black shadow-[0_8px_16px_rgba(0,0,0,0.5)] transition-colors hover:bg-[#ffe14d] focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <Play className="ml-0.5 h-5 w-5 fill-current" />
                  </motion.button>
                </div>

                <div className="mt-4 min-w-0">
                  <div className="truncate text-base font-bold text-white">
                    {pl.name}
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm text-[#b3b3b3]">
                    {pl.trackCount > 0 ? `${pl.trackCount} songs · ` : ''}
                    {cleanOwner(pl.ownerName)}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Songs */}
      <section>
        <div className="mb-2 flex items-end justify-between gap-3">
          <h2 className="text-2xl font-bold text-white">
            {query.trim() ? 'Songs' : 'Trending picks'}
          </h2>
          <span className="text-sm text-[#b3b3b3]">
            {loading ? 'Searching…' : `${results.length} songs`}
          </span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-[#b3b3b3]">
            Searching playlists, official releases, and creator edits…
          </div>
        ) : (
          <TrackListTable
            tracks={results}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            likedIds={likedIds}
            customPlaylists={customPlaylists}
            emptyText="Try a song title, artist, cover or remix in the search box above — or paste a Spotify playlist link."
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
        )}
      </section>
    </div>
  );
};
