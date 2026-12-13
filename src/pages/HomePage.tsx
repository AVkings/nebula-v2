import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Clock3,
  CloudRain,
  Disc3,
  Flame,
  Music2,
  Play,
  Radio,
  RefreshCw,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type {
  AmbientConfig,
  CustomPlaylist,
  ListeningHistoryEntry,
  SpotifyArtist,
  SpotifyCategory,
  SpotifyPlaylist,
  SpotifyTrack,
} from '../types/nimbus';
import { TrackListTable } from '../components/TrackListTable';
import { type TimeAromaId } from '../utils/timeAroma';
import { cleanOwner } from '../utils/sourceLabel';

interface HomePageProps {
  displayName: string;
  spotifyConnected: boolean;
  quickPlayPlaylists: Array<
    SpotifyPlaylist & { sourceKind: 'imported' | 'featured' | 'starter' | 'spotify' }
  >;
  shelfPlaylists: Array<
    SpotifyPlaylist & { sourceKind: 'imported' | 'featured' | 'starter' | 'spotify' }
  >;
  shelfTitle: string;
  topArtists: SpotifyArtist[];
  categories: SpotifyCategory[];
  loadingFeatured: boolean;
  starterTracks: SpotifyTrack[];
  recentHistory: ListeningHistoryEntry[];
  spotifyRecentTracks: SpotifyTrack[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  customPlaylists: CustomPlaylist[];
  onOpenPlaylist: (
    id: string,
    source: 'imported' | 'featured' | 'starter' | 'spotify',
  ) => void;
  onPlayPlaylist: (
    tracks: SpotifyTrack[],
    playlistId?: string,
    source?: 'imported' | 'featured' | 'starter' | 'spotify',
  ) => void;
  onOpenArtist: (artistName: string, artistId?: string) => void;
  onBrowseCategory: (categoryName: string) => void;
  onPlayTrack: (track: SpotifyTrack, queue: SpotifyTrack[]) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onAddToQueue: (track: SpotifyTrack) => void;
  onPlayNext: (track: SpotifyTrack) => void;
  onOpenLyricsForTrack: (track: SpotifyTrack) => void;
  onAddToPlaylist: (playlistId: string, track: SpotifyTrack) => void;
  onCreatePlaylistWithTrack: (name: string, track: SpotifyTrack) => void;
  onOpenLibrary: () => void;
  ambient?: AmbientConfig;
  activeAroma?: TimeAromaId;
  onToggleAmbientLayer?: (layer: 'rain' | 'vinyl' | 'hearth' | 'clear') => void;
  recommendedTracks?: SpotifyTrack[];
  loadingRecommendations?: boolean;
  tasteSummary?: string;
  smartRadioEnabled?: boolean;
  onToggleSmartRadio?: () => void;
  onRefreshRecommendations?: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const CATEGORY_COLORS = [
  '#27856a',
  '#1e3264',
  '#e13300',
  '#7358ff',
  '#e8115b',
  '#148a08',
  '#0d73ec',
  '#ba5d07',
];

const SectionHeader: React.FC<{
  title: string;
  hint?: string;
  children?: React.ReactNode;
}> = ({ title, hint, children }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 className="text-2xl font-bold text-white">{title}</h2>
      {hint && <p className="mt-1 text-sm text-[#b3b3b3]">{hint}</p>}
    </div>
    {children}
  </div>
);

const GreenPlayButton: React.FC<{
  label: string;
  className?: string;
  onClick: () => void;
}> = ({ label, className = '', onClick }) => (
  <motion.button
    type="button"
    whileHover={{ scale: 1.06 }}
    whileTap={{ scale: 0.94 }}
    aria-label={label}
    onClick={onClick}
    className={`sp-card-play inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#ffd60a] text-black shadow-[0_8px_16px_rgba(0,0,0,0.5)] transition-colors hover:bg-[#ffe14d] focus-visible:outline-2 focus-visible:outline-white ${className}`}
  >
    <Play className="ml-0.5 h-5 w-5 fill-current" />
  </motion.button>
);

export const HomePage: React.FC<HomePageProps> = ({
  displayName,
  spotifyConnected,
  quickPlayPlaylists,
  shelfPlaylists,
  shelfTitle,
  topArtists,
  categories,
  loadingFeatured,
  starterTracks,
  recentHistory,
  spotifyRecentTracks,
  currentTrackId,
  isPlaying,
  likedIds,
  customPlaylists,
  onOpenPlaylist,
  onPlayPlaylist,
  onOpenArtist,
  onBrowseCategory,
  onPlayTrack,
  onTogglePlay,
  onToggleLike,
  onAddToQueue,
  onPlayNext,
  onOpenLyricsForTrack,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onOpenLibrary,
  ambient,
  onToggleAmbientLayer,
  recommendedTracks = [],
  loadingRecommendations = false,
  tasteSummary,
  smartRadioEnabled = true,
  onToggleSmartRadio,
  onRefreshRecommendations,
}) => {
  const jumpBackTracks =
    recentHistory.length > 0
      ? recentHistory
          .map((h) => h.track)
          .filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)
          .slice(0, 8)
      : spotifyRecentTracks.length > 0
        ? spotifyRecentTracks.slice(0, 8)
        : starterTracks;

  const hasAnyAmbience = Boolean(
    ambient &&
      (ambient.rainLevel > 0.02 ||
        ambient.vinylLevel > 0.02 ||
        ambient.hearthLevel > 0.02),
  );

  // Orbit stats — original Nebula summary of the last 7 days of listening.
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const weekEntries = recentHistory.filter((h) => h.playedAt >= weekAgo);
  const weekMinutes = Math.round(
    weekEntries.reduce((sum, h) => sum + (h.track.durationMs || 0), 0) / 60000,
  );
  const artistPlayCounts = new Map<string, number>();
  for (const h of weekEntries) {
    const name = h.track.artists[0];
    if (name) artistPlayCounts.set(name, (artistPlayCounts.get(name) ?? 0) + 1);
  }
  const topArtistOfWeek =
    [...artistPlayCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const ambienceChips: Array<{
    id: 'rain' | 'vinyl' | 'hearth';
    label: string;
    icon: React.ReactNode;
    active: boolean;
  }> = [
    {
      id: 'rain',
      label: 'Rain',
      icon: <CloudRain className="h-3.5 w-3.5" />,
      active: Boolean(ambient && ambient.rainLevel > 0.02),
    },
    {
      id: 'vinyl',
      label: 'Vinyl',
      icon: <Disc3 className="h-3.5 w-3.5" />,
      active: Boolean(ambient && ambient.vinylLevel > 0.02),
    },
    {
      id: 'hearth',
      label: 'Hearth',
      icon: <Flame className="h-3.5 w-3.5" />,
      active: Boolean(ambient && ambient.hearthLevel > 0.02),
    },
  ];

  return (
    <div className="space-y-10">
      {/* Greeting + quick picks */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[32px] leading-tight font-bold text-white">
            {getTimeGreeting()}
            {displayName ? (
              <span className="text-[#ffd60a]">
                , {displayName.split(' ')[0]}
              </span>
            ) : null}
          </h1>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="cursor-pointer rounded-full bg-white px-4 py-2 text-sm font-bold text-black transition-transform hover:scale-105"
          >
            Your Library
          </button>
        </div>
        <p className="-mt-2 mb-4 text-sm text-[#b3b3b3]">
          {spotifyConnected
            ? 'Synced with your Spotify library — plays record straight to your account.'
            : 'Connect Spotify to stream full songs from your account, or import any public playlist.'}
        </p>

        {weekEntries.length > 0 && (
          <div className="mb-5 flex flex-wrap gap-2" aria-label="Your orbit stats this week">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-sm text-[#b3b3b3] backdrop-blur-md">
              <Activity className="h-4 w-4 text-[#ffd60a]" />
              <span>
                <b className="text-white">{weekMinutes} min</b> listened this week
              </span>
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-sm text-[#b3b3b3] backdrop-blur-md">
              <Clock3 className="h-4 w-4 text-[#ffd60a]" />
              <span>
                <b className="text-white">{weekEntries.length}</b> plays in orbit
              </span>
            </span>
            {topArtistOfWeek && (
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-sm text-[#b3b3b3] backdrop-blur-md">
                <Trophy className="h-4 w-4 text-[#ffd60a]" />
                <span>
                  Top artist · <b className="text-white">{topArtistOfWeek}</b>
                </span>
              </span>
            )}
          </div>
        )}

        {ambient && onToggleAmbientLayer && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-[#a7a7a7]">
              Background ambience:
            </span>
            {ambienceChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => onToggleAmbientLayer(chip.id)}
                aria-pressed={chip.active}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition-colors ${
                  chip.active
                    ? 'bg-[#ffd60a] text-black hover:bg-[#ffe14d]'
                    : 'bg-white/[0.07] text-white hover:bg-white/[0.12]'
                }`}
              >
                {chip.icon}
                <span>{chip.label}</span>
              </button>
            ))}
            {hasAnyAmbience && (
              <button
                type="button"
                onClick={() => onToggleAmbientLayer('clear')}
                className="cursor-pointer rounded-full px-2 py-1.5 text-sm font-bold text-[#b3b3b3] transition-colors hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-4">
          {quickPlayPlaylists.map((pl, idx) => (
            <motion.div
              key={`quick_${pl.sourceKind}_${pl.id}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              onClick={() => onOpenPlaylist(pl.id, pl.sourceKind)}
              className="group flex h-16 cursor-pointer items-center gap-3 overflow-hidden rounded bg-white/[0.08] pr-2 transition-colors hover:bg-white/[0.16]"
            >
              {pl.imageUrl ? (
                <img
                  src={pl.imageUrl}
                  alt={pl.name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 shrink-0 object-cover shadow"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center bg-white/[0.10] text-[#b3b3b3]">
                  <Music2 className="h-6 w-6" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-bold text-white">
                  {pl.name}
                </div>
                <div className="truncate text-sm text-[#b3b3b3]">
                  {pl.trackCount} songs · {cleanOwner(pl.ownerName)}
                </div>
              </div>
              <GreenPlayButton
                label={`Play ${pl.name}`}
                className="mr-1 h-12 w-12"
                onClick={() =>
                  onPlayPlaylist(
                    pl.tracks && pl.tracks.length > 0 ? pl.tracks : starterTracks,
                    pl.id,
                    pl.sourceKind,
                  )
                }
              />
            </motion.div>
          ))}
        </div>
      </section>

      {/* Top artists */}
      {topArtists.length > 0 && (
        <section>
          <SectionHeader title="Your top artists" hint="Click an artist to explore their music" />
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {topArtists.slice(0, 6).map((artist, idx) => (
              <motion.div
                key={artist.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                onClick={() => onOpenArtist(artist.name, artist.id)}
                className="group flex cursor-pointer flex-col items-center gap-3 rounded-2xl p-4 text-center transition-colors hover:bg-white/[0.10]"
              >
                {artist.imageUrl ? (
                  <img
                    src={artist.imageUrl}
                    alt={artist.name}
                    referrerPolicy="no-referrer"
                    className="aspect-square w-full rounded-full object-cover shadow-lg"
                  />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-full bg-white/[0.10] text-[#b3b3b3]">
                    <UserCheck className="h-10 w-10" />
                  </div>
                )}
                <div className="min-w-0 w-full">
                  <div className="truncate text-base font-bold text-white">
                    {artist.name}
                  </div>
                  <div className="truncate text-sm text-[#b3b3b3] capitalize">
                    {artist.genres?.[0] || 'Artist'}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Playlist shelf */}
      {shelfPlaylists.length > 0 && (
        <section>
          <SectionHeader
            title={shelfTitle}
            hint={loadingFeatured ? 'Refreshing playlists…' : 'Click a playlist to see its songs'}
          />
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
            {shelfPlaylists.map((pl, idx) => (
              <motion.div
                key={`shelf_${pl.sourceKind}_${pl.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                onClick={() => onOpenPlaylist(pl.id, pl.sourceKind)}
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
                  <GreenPlayButton
                    label={`Play ${pl.name}`}
                    className="absolute right-2 bottom-2"
                    onClick={() =>
                      onPlayPlaylist(
                        pl.tracks && pl.tracks.length > 0 ? pl.tracks : starterTracks,
                        pl.id,
                        pl.sourceKind,
                      )
                    }
                  />
                </div>
                <div className="mt-4 min-w-0">
                  <div className="truncate text-base font-bold text-white">
                    {pl.name}
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm text-[#b3b3b3]">
                    {pl.trackCount} songs · {cleanOwner(pl.ownerName)}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Browse categories */}
      {categories.length > 0 && (
        <section>
          <SectionHeader title="Browse by genre & mood" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {categories.slice(0, 8).map((cat, idx) => (
              <motion.button
                key={cat.id}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03 }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onBrowseCategory(cat.name)}
                className="relative h-28 cursor-pointer overflow-hidden rounded-2xl p-4 text-left shadow"
                style={{
                  backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                }}
              >
                <span className="relative z-10 text-xl font-bold text-white">
                  {cat.name}
                </span>
                {cat.imageUrl && (
                  <img
                    src={cat.imageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute -right-4 -bottom-2 h-20 w-20 rotate-[24deg] rounded object-cover shadow-[-4px_4px_12px_rgba(0,0,0,0.4)]"
                  />
                )}
              </motion.button>
            ))}
          </div>
        </section>
      )}

      {/* Picked for you */}
      <section>
        <SectionHeader
          title="Picked for you"
          hint={
            tasteSummary ||
            'Based on what you play, finish, repeat and skip early'
          }
        >
          <div className="flex shrink-0 items-center gap-2">
            {onToggleSmartRadio && (
              <button
                type="button"
                onClick={onToggleSmartRadio}
                aria-pressed={smartRadioEnabled}
                title="Automatically queue fresh related songs and adapt away from early skips"
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition-colors ${
                  smartRadioEnabled
                    ? 'bg-[#ffd60a] text-black hover:bg-[#ffe14d]'
                    : 'border border-[#727272] text-white hover:border-white'
                }`}
              >
                <Radio className="h-4 w-4" />
                <span>Auto Radio {smartRadioEnabled ? 'On' : 'Off'}</span>
              </button>
            )}
            {onRefreshRecommendations && (
              <button
                type="button"
                onClick={onRefreshRecommendations}
                disabled={loadingRecommendations}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-black transition-transform hover:scale-105 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loadingRecommendations ? 'animate-spin' : ''}`}
                />
                <span>{loadingRecommendations ? 'Finding…' : 'Fresh Mix'}</span>
              </button>
            )}
          </div>
        </SectionHeader>

        <TrackListTable
          tracks={
            recommendedTracks.length > 0 ? recommendedTracks : jumpBackTracks
          }
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          likedIds={likedIds}
          customPlaylists={customPlaylists}
          emptyText="No tracks available."
          onPlayTrack={onPlayTrack}
          onTogglePlay={onTogglePlay}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onPlayNext={onPlayNext}
          onOpenLyricsForTrack={onOpenLyricsForTrack}
          onAddToPlaylist={onAddToPlaylist}
          onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
          onSelectArtist={onOpenArtist}
        />
      </section>

      {/* Recently played */}
      {(recentHistory.length > 0 || spotifyRecentTracks.length > 0) && (
        <section>
          <SectionHeader title="Jump back in" hint="Recently played tracks" />
          <TrackListTable
            tracks={jumpBackTracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            likedIds={likedIds}
            customPlaylists={customPlaylists}
            emptyText="No recent tracks yet."
            onPlayTrack={onPlayTrack}
            onTogglePlay={onTogglePlay}
            onToggleLike={onToggleLike}
            onAddToQueue={onAddToQueue}
            onPlayNext={onPlayNext}
            onOpenLyricsForTrack={onOpenLyricsForTrack}
            onAddToPlaylist={onAddToPlaylist}
            onCreatePlaylistWithTrack={onCreatePlaylistWithTrack}
            onSelectArtist={onOpenArtist}
          />
        </section>
      )}
    </div>
  );
};
