import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Cloud,
  Disc3,
  Edit3,
  Heart,
  History,
  LayoutGrid,
  Link2,
  List,
  Mic2,
  Music,
  Pin,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  CustomPlaylist,
  ListeningHistoryEntry,
  SavedLinkPlaylist,
  SpotifyArtist,
  SpotifyPlaylist,
  SpotifyTrack,
} from '../types/nimbus';
import {
  CLOUD_SPRING,
  CloudButton,
  CloudCard,
  CloudInput,
} from '../components/cloud/CloudPrimitives';
import { TrackListTable } from '../components/TrackListTable';
import { cleanOwner } from '../utils/sourceLabel';

interface LibraryPageProps {
  spotifyConnected: boolean;
  userSpotifyPlaylists: SpotifyPlaylist[];
  savedAlbums?: SpotifyPlaylist[];
  topArtists?: SpotifyArtist[];
  savedLinks: SavedLinkPlaylist[];
  customPlaylists: CustomPlaylist[];
  pinnedIds: string[];
  likedTracks: SpotifyTrack[];
  history: ListeningHistoryEntry[];
  currentTrackId?: string | null;
  isPlaying: boolean;
  likedIds: Set<string>;
  onOpenPlaylist: (
    id: string,
    source: 'imported' | 'featured' | 'custom' | 'spotify',
  ) => void;
  onPlayPlaylist: (
    tracks: SpotifyTrack[],
    playlistId?: string,
    source?: 'imported' | 'featured' | 'custom' | 'spotify',
  ) => void;
  onOpenAlbum: (albumId: string) => void;
  onExploreHome: () => void;
  onTogglePinPlaylist: (id: string) => void;
  onCreateCustomPlaylist: (name: string) => void;
  onRenameCustomPlaylist: (id: string, nextName: string) => void;
  onDeleteCustomPlaylist: (id: string) => void;
  onRemoveSavedLink: (id: string) => void;
  onClearHistory: () => void;
  onImportSpotifyLink: (url: string) => Promise<{ ok: boolean; message: string }>;
  onPlayTrack: (track: SpotifyTrack, queue: SpotifyTrack[]) => void;
  onPlayAllTracks: (tracks: SpotifyTrack[], shuffled: boolean) => void;
  onTogglePlay: () => void;
  onToggleLike: (track: SpotifyTrack) => void;
  onAddToQueue: (track: SpotifyTrack) => void;
  onPlayNext: (track: SpotifyTrack) => void;
  onOpenLyricsForTrack: (track: SpotifyTrack) => void;
  onAddToPlaylist: (playlistId: string, track: SpotifyTrack) => void;
  onCreatePlaylistWithTrack: (name: string, track: SpotifyTrack) => void;
  onSelectArtist: (artistName: string, artistId?: string) => void;
}

type LibraryTab = 'all' | 'playlists' | 'albums' | 'artists' | 'liked' | 'history';
type SortMode = 'recents' | 'alpha' | 'tracks';
type ViewMode = 'grid' | 'list';

interface NormalizedCollectionItem {
  key: string;
  id: string;
  kind: 'spotify' | 'imported' | 'custom' | 'album';
  title: string;
  subtitle: string;
  imageUrl?: string;
  collageUrls?: string[];
  trackCount: number;
  tracks: SpotifyTrack[];
  pinned: boolean;
  recencyScore: number;
  albumSpotifyId?: string;
}

function formatTotalMinutes(tracks: SpotifyTrack[]): string {
  const mins = Math.round(
    tracks.reduce((sum, t) => sum + (t.durationMs || 180000), 0) / 60000,
  );
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} hr ${mins % 60} min`;
}

function getMosaicUrls(tracks: SpotifyTrack[]): string[] {
  const arts: string[] = [];
  for (const t of tracks) {
    if (t.albumArt && !arts.includes(t.albumArt)) {
      arts.push(t.albumArt);
      if (arts.length === 4) break;
    }
  }
  return arts;
}

const CollectionArtwork: React.FC<{
  item: NormalizedCollectionItem;
  sizeClass?: string;
}> = ({ item, sizeClass = 'w-14 h-14' }) => {
  if (item.imageUrl) {
    return (
      <img
        src={item.imageUrl}
        alt={item.title}
        referrerPolicy="no-referrer"
        className={`${sizeClass} object-cover rounded-2xl border border-white/10 shrink-0`}
      />
    );
  }
  if (item.collageUrls && item.collageUrls.length >= 4) {
    return (
      <div
        className={`${sizeClass} rounded-2xl overflow-hidden grid grid-cols-2 grid-rows-2 border border-white/10 shrink-0 bg-white/[0.10]`}
      >
        {item.collageUrls.map((u, idx) => (
          <img
            key={`${u}_${idx}`}
            src={u}
            alt={item.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }
  if (item.collageUrls && item.collageUrls.length > 0) {
    return (
      <img
        src={item.collageUrls[0]}
        alt={item.title}
        referrerPolicy="no-referrer"
        className={`${sizeClass} object-cover rounded-2xl border border-white/10 shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-2xl bg-[#26262b] text-[#ffd60a] flex items-center justify-center border border-white/10 shrink-0`}
    >
      {item.kind === 'custom' ? (
        <Cloud className="w-6 h-6" />
      ) : item.kind === 'album' ? (
        <Disc3 className="w-6 h-6" />
      ) : item.kind === 'imported' ? (
        <Link2 className="w-6 h-6" />
      ) : (
        <Music className="w-6 h-6" />
      )}
    </div>
  );
};

export const LibraryPage: React.FC<LibraryPageProps> = ({
  spotifyConnected,
  userSpotifyPlaylists,
  savedAlbums = [],
  topArtists = [],
  savedLinks,
  customPlaylists,
  pinnedIds,
  likedTracks,
  history,
  currentTrackId,
  isPlaying,
  likedIds,
  onOpenPlaylist,
  onPlayPlaylist,
  onOpenAlbum,
  onExploreHome,
  onTogglePinPlaylist,
  onCreateCustomPlaylist,
  onRenameCustomPlaylist,
  onDeleteCustomPlaylist,
  onRemoveSavedLink,
  onClearHistory,
  onImportSpotifyLink,
  onPlayTrack,
  onPlayAllTracks,
  onTogglePlay,
  onToggleLike,
  onAddToQueue,
  onPlayNext,
  onOpenLyricsForTrack,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
  onSelectArtist,
}) => {
  const [tab, setTab] = useState<LibraryTab>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recents');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filterText, setFilterText] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const importedAlbumsCount = useMemo(
    () => savedLinks.filter((l) => l.spotifyType === 'album').length,
    [savedLinks],
  );
  const totalAlbumsCount = savedAlbums.length + importedAlbumsCount;

  const mergedArtists = useMemo(() => {
    const map = new Map<
      string,
      { name: string; id?: string; imageUrl?: string; subtitle: string }
    >();

    for (const a of topArtists) {
      const key = a.name.trim().toLowerCase();
      if (!key || map.has(key)) continue;
      map.set(key, {
        name: a.name,
        id: a.id,
        imageUrl: a.imageUrl,
        subtitle: a.genres?.[0] || 'Top Spotify Artist',
      });
    }

    const extractFromTrack = (t: SpotifyTrack, origin: string) => {
      const primary = t.artists[0]?.trim();
      if (!primary || primary.toLowerCase() === 'artist') return;
      const key = primary.toLowerCase();
      if (map.has(key)) return;
      map.set(key, {
        name: primary,
        id: t.artistIds?.[0],
        imageUrl: t.albumArt,
        subtitle: origin,
      });
    };

    for (const t of likedTracks) extractFromTrack(t, 'From Liked Songs');
    for (const h of history) extractFromTrack(h.track, 'Recently Played');
    for (const l of savedLinks) {
      for (const t of l.tracks ?? []) {
        extractFromTrack(t, l.title);
      }
    }

    return Array.from(map.values());
  }, [topArtists, likedTracks, history, savedLinks]);

  const collectionItems = useMemo(() => {
    const items: NormalizedCollectionItem[] = [];
    const seenImportedIds = new Set<string>();

    userSpotifyPlaylists.forEach((pl, idx) => {
      items.push({
        key: `sp_${pl.id}`,
        id: pl.id,
        kind: 'spotify',
        title: pl.name,
        subtitle: `Playlist · ${cleanOwner(pl.ownerName)} · ${pl.trackCount} songs`,
        imageUrl: pl.imageUrl,
        trackCount: pl.trackCount,
        tracks: pl.tracks ?? [],
        pinned: pinnedSet.has(pl.id),
        recencyScore: 10000 - idx,
      });
    });

    savedLinks.forEach((l) => {
      seenImportedIds.add(l.spotifyId);
      const isAlbum = l.spotifyType === 'album';
      items.push({
        key: `imp_${l.id}`,
        id: l.id,
        kind: isAlbum ? 'album' : 'imported',
        title: l.title,
        subtitle: `${isAlbum ? 'Album' : 'Playlist'} · Imported · ${l.tracks?.length ?? 0} songs`,
        imageUrl: l.imageUrl,
        trackCount: l.tracks?.length ?? 0,
        tracks: l.tracks ?? [],
        pinned: pinnedSet.has(l.id),
        recencyScore: l.addedAt,
        albumSpotifyId: isAlbum ? l.spotifyId : undefined,
      });
    });

    savedAlbums.forEach((alb, idx) => {
      if (seenImportedIds.has(alb.id)) return;
      items.push({
        key: `alb_${alb.id}`,
        id: alb.id,
        kind: 'album',
        title: alb.name,
        subtitle: `Album · ${cleanOwner(alb.ownerName)} · ${alb.trackCount} songs`,
        imageUrl: alb.imageUrl,
        trackCount: alb.trackCount,
        tracks: alb.tracks ?? [],
        pinned: pinnedSet.has(alb.id),
        recencyScore: 8000 - idx,
        albumSpotifyId: alb.id,
      });
    });

    customPlaylists.forEach((cpl) => {
      items.push({
        key: `cust_${cpl.id}`,
        id: cpl.id,
        kind: 'custom',
        title: cpl.name,
        subtitle: `Custom Mix · ${cpl.tracks.length} songs`,
        collageUrls: getMosaicUrls(cpl.tracks),
        trackCount: cpl.tracks.length,
        tracks: cpl.tracks,
        pinned: pinnedSet.has(cpl.id),
        recencyScore: cpl.createdAt,
      });
    });

    const q = filterText.trim().toLowerCase();
    const filtered = items.filter((item) => {
      if (tab === 'playlists' && item.kind === 'album') return false;
      if (tab === 'albums' && item.kind !== 'album') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });

    filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortMode === 'alpha') return a.title.localeCompare(b.title);
      if (sortMode === 'tracks') return b.trackCount - a.trackCount;
      return b.recencyScore - a.recencyScore;
    });

    return filtered;
  }, [
    userSpotifyPlaylists,
    savedLinks,
    savedAlbums,
    customPlaylists,
    pinnedSet,
    filterText,
    tab,
    sortMode,
  ]);

  const filteredArtists = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = q
      ? mergedArtists.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.subtitle.toLowerCase().includes(q),
        )
      : mergedArtists;
    if (sortMode === 'alpha') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [mergedArtists, filterText, sortMode]);

  const filteredLikedTracks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return likedTracks;
    return likedTracks.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.artists.some((a) => a.toLowerCase().includes(q)) ||
        t.album.toLowerCase().includes(q),
    );
  }, [likedTracks, filterText]);

  const filteredHistoryTracks = useMemo(() => {
    const list = history.map((h) => h.track);
    const q = filterText.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.artists.some((a) => a.toLowerCase().includes(q)) ||
        t.album.toLowerCase().includes(q),
    );
  }, [history, filterText]);

  const showLikedHeroCard =
    (tab === 'all' || tab === 'playlists') &&
    (!filterText.trim() || 'liked songs'.includes(filterText.trim().toLowerCase()));

  const tabs: Array<{ id: LibraryTab; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'All', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'playlists', label: 'Playlists', icon: <Music className="w-3.5 h-3.5" /> },
    {
      id: 'albums',
      label: totalAlbumsCount > 0 ? `Albums (${totalAlbumsCount})` : 'Albums',
      icon: <Disc3 className="w-3.5 h-3.5" />,
    },
    {
      id: 'artists',
      label: mergedArtists.length > 0 ? `Artists (${mergedArtists.length})` : 'Artists',
      icon: <Mic2 className="w-3.5 h-3.5" />,
    },
    {
      id: 'liked',
      label: `Liked (${likedTracks.length})`,
      icon: <Heart className="w-3.5 h-3.5" />,
    },
    {
      id: 'history',
      label: `Recents (${history.length})`,
      icon: <History className="w-3.5 h-3.5" />,
    },
  ];

  const sortLabel =
    sortMode === 'recents' ? 'Recents' : sortMode === 'alpha' ? 'A–Z' : 'Most Songs';

  const cycleSortMode = () => {
    setSortMode((prev) =>
      prev === 'recents' ? 'alpha' : prev === 'alpha' ? 'tracks' : 'recents',
    );
  };

  const handleOpenItem = (item: NormalizedCollectionItem) => {
    if (item.kind === 'album' && item.albumSpotifyId && !item.id.startsWith('link_')) {
      onOpenAlbum(item.albumSpotifyId);
      return;
    }
    const source =
      item.kind === 'spotify'
        ? 'spotify'
        : item.kind === 'custom'
          ? 'custom'
          : 'imported';
    onOpenPlaylist(item.id, source);
  };

  const handlePlayItem = (e: React.MouseEvent, item: NormalizedCollectionItem) => {
    e.stopPropagation();
    if (item.kind === 'album' && item.albumSpotifyId && item.tracks.length === 0) {
      onOpenAlbum(item.albumSpotifyId);
      return;
    }
    const source =
      item.kind === 'spotify'
        ? 'spotify'
        : item.kind === 'custom'
          ? 'custom'
          : 'imported';
    onPlayPlaylist(item.tracks, item.id, source);
  };

  return (
    <div className="space-y-5">
      {/* Header & Spotify-Style Filter Strip */}
      <CloudCard shape="cloud" className="p-5 sm:p-7 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Your Library
            </h1>
            <p className="text-xs sm:text-sm text-[#b3b3b3] mt-1">
              {spotifyConnected
                ? 'Your synced Spotify playlists, saved albums, artists, and custom mixes.'
                : 'Pin playlists, import public Spotify URLs, collect liked songs, and build custom mixes.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <CloudButton
              variant={showCreateForm ? 'primary' : 'soft'}
              size="sm"
              onClick={() => {
                setShowCreateForm((v) => !v);
                setShowImportForm(false);
              }}
            >
              <Plus className="w-4 h-4" />
              <span>Create Playlist</span>
            </CloudButton>
            <CloudButton
              variant={showImportForm ? 'primary' : 'soft'}
              size="sm"
              onClick={() => {
                setShowImportForm((v) => !v);
                setShowCreateForm(false);
              }}
            >
              <Link2 className="w-4 h-4" />
              <span>Import Link</span>
            </CloudButton>
          </div>
        </div>

        {/* Inline Create / Import Panels */}
        <AnimatePresence>
          {showCreateForm && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={CLOUD_SPRING}
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                onCreateCustomPlaylist(newName.trim());
                setNewName('');
                setShowCreateForm(false);
              }}
              className="flex items-center gap-2 overflow-hidden pt-1"
            >
              <CloudInput
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onClear={() => setNewName('')}
                placeholder="Name your new cloud playlist..."
                containerClassName="flex-1"
              />
              <CloudButton type="submit" variant="primary" disabled={!newName.trim()}>
                <Plus className="w-4 h-4" />
                <span>Create</span>
              </CloudButton>
            </motion.form>
          )}

          {showImportForm && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={CLOUD_SPRING}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!linkUrl.trim()) return;
                setImporting(true);
                const res = await onImportSpotifyLink(linkUrl.trim());
                setImporting(false);
                setFeedback(res.message);
                if (res.ok) {
                  setLinkUrl('');
                  setShowImportForm(false);
                }
              }}
              className="flex items-center gap-2 overflow-hidden pt-1"
            >
              <CloudInput
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onClear={() => setLinkUrl('')}
                placeholder="Paste https://open.spotify.com/playlist/... or /album/..."
                icon={<Link2 className="w-4 h-4" />}
                containerClassName="flex-1"
              />
              <CloudButton
                type="submit"
                variant="primary"
                disabled={importing || !linkUrl.trim()}
              >
                <span>{importing ? 'Importing...' : 'Import'}</span>
              </CloudButton>
            </motion.form>
          )}
        </AnimatePresence>

        {feedback && <p className="text-xs text-[#ffd60a]">{feedback}</p>}

        {/* Interactive Filter Tabs + Search + Sort + Grid/List Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-white/[0.07] border border-white/10 shadow-xs">
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-[#b3b3b3] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nimbus-library-tab-pill"
                      transition={CLOUD_SPRING}
                      className="absolute inset-0 rounded-xl bg-[#ffd60a] shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CloudInput
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              onClear={() => setFilterText('')}
              placeholder="Search in Your Library..."
              icon={<Search className="w-3.5 h-3.5" />}
              containerClassName="w-full sm:w-56"
            />

            {(tab === 'all' ||
              tab === 'playlists' ||
              tab === 'albums' ||
              tab === 'artists') && (
              <>
                <CloudButton
                  variant="soft"
                  size="sm"
                  onClick={cycleSortMode}
                  title="Change sort order"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#ffd60a]" />
                  <span>{sortLabel}</span>
                </CloudButton>

                {tab !== 'artists' && (
                  <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.07] border border-white/10 shadow-xs">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-label="Grid view"
                      title="Grid view"
                      className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                        viewMode === 'grid'
                          ? 'bg-[#ffd60a] text-black'
                          : 'text-[#b3b3b3] hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="List view"
                      title="Compact list view"
                      className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                        viewMode === 'list'
                          ? 'bg-[#ffd60a] text-black'
                          : 'text-[#b3b3b3] hover:text-white'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </CloudCard>

      {/* ALL / PLAYLISTS / ALBUMS COLLECTIONS */}
      {(tab === 'all' || tab === 'playlists' || tab === 'albums') && (
        <div className="space-y-6">
          {/* Spotify-Style Featured Liked Songs Card + Top Collections */}
          {showLikedHeroCard && viewMode === 'grid' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <motion.div
                whileHover={{ y: -3, scale: 1.008 }}
                transition={CLOUD_SPRING}
                onClick={() => setTab('liked')}
                className="lg:col-span-5 relative group rounded-2xl p-6 bg-[#2f5cff] text-white shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] cursor-pointer flex flex-col justify-between min-h-[192px] overflow-hidden"
              >
                <div className="space-y-2 relative z-10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white/85">
                    <Heart className="w-3.5 h-3.5 fill-current" />
                    <span>Pinned Collection</span>
                  </div>
                  <p className="text-sm text-white/90 line-clamp-3 leading-relaxed">
                    {likedTracks.length > 0
                      ? likedTracks
                          .slice(0, 3)
                          .map((t) => `${t.artists[0] || 'Artist'} · ${t.name}`)
                          .join('  •  ')
                      : 'Tap the heart on any song while listening to collect your favorites here.'}
                  </p>
                </div>

                <div className="flex items-end justify-between gap-3 pt-4 relative z-10">
                  <div>
                    <h2 className="font-display text-2xl font-bold">Liked Songs</h2>
                    <p className="text-xs text-white/85 mt-0.5">
                      {likedTracks.length} {likedTracks.length === 1 ? 'song' : 'songs'}
                    </p>
                  </div>

                  {likedTracks.length > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      aria-label="Play Liked Songs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayAllTracks(likedTracks, false);
                      }}
                      className="w-12 h-12 rounded-full bg-[#ffd60a] text-black flex items-center justify-center shadow-lg cursor-pointer shrink-0"
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </motion.button>
                  )}
                </div>
              </motion.div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {collectionItems.slice(0, 4).map((item, idx) => (
                  <CollectionCard
                    key={item.key}
                    item={item}
                    index={idx}
                    renaming={renamingId === item.id}
                    renameDraft={renameDraft}
                    onChangeRename={setRenameDraft}
                    onStartRename={() => {
                      setRenamingId(item.id);
                      setRenameDraft(item.title);
                    }}
                    onCancelRename={() => setRenamingId(null)}
                    onCommitRename={() => {
                      if (renameDraft.trim()) {
                        onRenameCustomPlaylist(item.id, renameDraft.trim());
                      }
                      setRenamingId(null);
                    }}
                    onOpen={() => handleOpenItem(item)}
                    onPlay={(e) => handlePlayItem(e, item)}
                    onTogglePin={(e) => {
                      e.stopPropagation();
                      onTogglePinPlaylist(item.id);
                    }}
                    onDelete={(e) => {
                      e.stopPropagation();
                      if (item.kind === 'custom') onDeleteCustomPlaylist(item.id);
                      else onRemoveSavedLink(item.id);
                    }}
                  />
                ))}
                {collectionItems.length === 0 && (
                  <CloudCard className="sm:col-span-2 p-6 flex flex-col justify-center items-start gap-2.5">
                    <div className="font-display text-base font-semibold text-white">
                      Start building your rotation
                    </div>
                    <p className="text-xs text-[#b3b3b3]">
                      Create a custom playlist or import any public Spotify playlist or album URL above.
                    </p>
                    <CloudButton variant="soft" size="sm" onClick={onExploreHome}>
                      Explore Featured Mixes
                    </CloudButton>
                  </CloudCard>
                )}
              </div>
            </div>
          )}

          {/* Remaining Grid Items or Full Filtered Grid / List */}
          {(() => {
            const visibleItems =
              showLikedHeroCard && viewMode === 'grid'
                ? collectionItems.slice(4)
                : collectionItems;

            if (visibleItems.length === 0 && (!showLikedHeroCard || viewMode === 'list')) {
              return (
                <CloudCard className="p-8 text-center space-y-3">
                  <p className="text-sm text-[#b3b3b3]">
                    {filterText.trim()
                      ? `No library items match "${filterText}".`
                      : tab === 'albums'
                        ? 'No saved or imported albums yet. Import any Spotify album link or sign in with Spotify.'
                        : 'Your personal library is ready — create a custom playlist, import a Spotify link, or explore Home.'}
                  </p>
                  {!filterText.trim() && (
                    <div className="flex justify-center">
                      <CloudButton variant="soft" size="sm" onClick={onExploreHome}>
                        Explore Featured Mixes
                      </CloudButton>
                    </div>
                  )}
                </CloudCard>
              );
            }

            if (visibleItems.length === 0) return null;

            return (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-lg font-semibold text-white">
                    {tab === 'albums'
                      ? 'Saved & Imported Albums'
                      : showLikedHeroCard && viewMode === 'grid'
                        ? 'All Playlists & Mixes'
                        : 'Your Collection'}
                  </h2>
                  <span className="text-xs text-[#b3b3b3]">
                    {collectionItems.length} items
                  </span>
                </div>

                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {visibleItems.map((item, idx) => (
                      <CollectionCard
                        key={item.key}
                        item={item}
                        index={idx}
                        renaming={renamingId === item.id}
                        renameDraft={renameDraft}
                        onChangeRename={setRenameDraft}
                        onStartRename={() => {
                          setRenamingId(item.id);
                          setRenameDraft(item.title);
                        }}
                        onCancelRename={() => setRenamingId(null)}
                        onCommitRename={() => {
                          if (renameDraft.trim()) {
                            onRenameCustomPlaylist(item.id, renameDraft.trim());
                          }
                          setRenamingId(null);
                        }}
                        onOpen={() => handleOpenItem(item)}
                        onPlay={(e) => handlePlayItem(e, item)}
                        onTogglePin={(e) => {
                          e.stopPropagation();
                          onTogglePinPlaylist(item.id);
                        }}
                        onDelete={(e) => {
                          e.stopPropagation();
                          if (item.kind === 'custom') onDeleteCustomPlaylist(item.id);
                          else onRemoveSavedLink(item.id);
                        }}
                      />
                    ))}
                  </div>
                ) : (
                  <CloudCard className="p-2 sm:p-3 divide-y divide-white/10">
                    {showLikedHeroCard && (
                      <div
                        onClick={() => setTab('liked')}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-white/[0.07] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-[#ffd60a] text-black flex items-center justify-center shrink-0">
                            <Heart className="w-5 h-5 fill-current" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              Liked Songs
                            </div>
                            <div className="text-xs text-[#b3b3b3] truncate">
                              Pinned · Playlist · {likedTracks.length} songs
                            </div>
                          </div>
                        </div>
                        {likedTracks.length > 0 && (
                          <CloudButton
                            shape="orb"
                            size="sm"
                            variant="primary"
                            aria-label="Play Liked Songs"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPlayAllTracks(likedTracks, false);
                            }}
                          >
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </CloudButton>
                        )}
                      </div>
                    )}

                    {visibleItems.map((item) => (
                      <div
                        key={item.key}
                        onClick={() => handleOpenItem(item)}
                        className="group flex items-center justify-between gap-3 p-2.5 rounded-2xl hover:bg-white/[0.07] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <CollectionArtwork item={item} sizeClass="w-11 h-11" />
                          <div className="min-w-0 flex-1">
                            {renamingId === item.id ? (
                              <form
                                onClick={(e) => e.stopPropagation()}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (renameDraft.trim()) {
                                    onRenameCustomPlaylist(item.id, renameDraft.trim());
                                  }
                                  setRenamingId(null);
                                }}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  className="px-2.5 py-1 rounded-xl bg-white/[0.07] text-xs text-white border border-white/10 focus:outline-none"
                                  autoFocus
                                />
                                <button
                                  type="submit"
                                  className="p-1 rounded-2xl bg-[#ffd60a] text-black cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingId(null)}
                                  className="p-1 rounded-2xl text-[#b3b3b3] hover:bg-white/[0.12] cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : (
                              <>
                                <div className="text-sm font-semibold text-white truncate">
                                  {item.title}
                                </div>
                                <div className="text-xs text-[#b3b3b3] truncate">
                                  {item.pinned ? 'Pinned · ' : ''}
                                  {item.subtitle}
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <CloudButton
                            shape="orb"
                            size="sm"
                            variant={item.pinned ? 'primary' : 'ghost'}
                            aria-label={item.pinned ? 'Unpin' : 'Pin to top'}
                            title={item.pinned ? 'Unpin' : 'Pin to top'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePinPlaylist(item.id);
                            }}
                          >
                            <Pin className={`w-3.5 h-3.5 ${item.pinned ? 'fill-current' : ''}`} />
                          </CloudButton>

                          {item.kind === 'custom' && (
                            <CloudButton
                              shape="orb"
                              size="sm"
                              variant="ghost"
                              aria-label="Rename playlist"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingId(item.id);
                                setRenameDraft(item.title);
                              }}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </CloudButton>
                          )}

                          {(item.kind === 'custom' ||
                            item.id.startsWith('link_')) && (
                            <CloudButton
                              shape="orb"
                              size="sm"
                              variant="ghost"
                              aria-label={`Delete ${item.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (item.kind === 'custom') {
                                  onDeleteCustomPlaylist(item.id);
                                } else {
                                  onRemoveSavedLink(item.id);
                                }
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </CloudButton>
                          )}

                          {(item.tracks.length > 0 || item.kind === 'spotify' || item.kind === 'album') && (
                            <CloudButton
                              shape="orb"
                              size="sm"
                              variant="soft"
                              aria-label={`Play ${item.title}`}
                              onClick={(e) => handlePlayItem(e, item)}
                            >
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5 text-[#ffd60a]" />
                            </CloudButton>
                          )}
                        </div>
                      </div>
                    ))}
                  </CloudCard>
                )}
              </section>
            );
          })()}

          {/* Artists Strip in All View */}
          {tab === 'all' && filteredArtists.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-lg font-semibold text-white">
                  Artists in Your Orbit
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('artists')}
                  className="text-xs font-semibold text-[#ffd60a] hover:underline cursor-pointer"
                >
                  See all
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3.5">
                {filteredArtists.slice(0, 6).map((artist, idx) => (
                  <CloudCard
                    key={`all_art_${artist.name}_${idx}`}
                    interactive
                    staggerDelay={idx * 0.02}
                    onClick={() => onSelectArtist(artist.name, artist.id)}
                    className="p-4 flex flex-col items-center text-center gap-2.5"
                  >
                    {artist.imageUrl ? (
                      <img
                        src={artist.imageUrl}
                        alt={artist.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-full object-cover border-2 border-white/10 shadow-sm"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-full bg-[#26262b] text-[#ffd60a] flex items-center justify-center font-display text-xl font-bold border-2 border-white/10 shadow-sm">
                        {artist.name[0]?.toUpperCase() || 'A'}
                      </div>
                    )}
                    <div className="min-w-0 w-full">
                      <div className="font-display text-sm font-semibold text-white truncate">
                        {artist.name}
                      </div>
                      <div className="text-[11px] text-[#b3b3b3] truncate">
                        {artist.subtitle}
                      </div>
                    </div>
                  </CloudCard>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ARTISTS TAB */}
      {tab === 'artists' && (
        <section>
          {filteredArtists.length === 0 ? (
            <CloudCard className="p-8 text-center text-sm text-[#b3b3b3]">
              {filterText.trim()
                ? `No artists match "${filterText}".`
                : 'Play or like songs — or sign in with Spotify — to populate your favorite artists.'}
            </CloudCard>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {filteredArtists.map((artist, idx) => (
                <CloudCard
                  key={`art_tab_${artist.name}_${idx}`}
                  interactive
                  staggerDelay={Math.min(idx * 0.025, 0.25)}
                  onClick={() => onSelectArtist(artist.name, artist.id)}
                  className="p-5 flex flex-col items-center text-center gap-3"
                >
                  {artist.imageUrl ? (
                    <img
                      src={artist.imageUrl}
                      alt={artist.name}
                      referrerPolicy="no-referrer"
                      className="w-24 h-24 rounded-full object-cover border-2 border-white/10 shadow-md"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-full bg-[#26262b] text-[#ffd60a] flex items-center justify-center font-display text-2xl font-bold border-2 border-white/10 shadow-md">
                      {artist.name[0]?.toUpperCase() || 'A'}
                    </div>
                  )}
                  <div className="min-w-0 w-full">
                    <div className="font-display text-sm font-semibold text-white truncate">
                      {artist.name}
                    </div>
                    <div className="text-xs text-[#b3b3b3] truncate mt-0.5">
                      {artist.subtitle}
                    </div>
                  </div>
                </CloudCard>
              ))}
            </div>
          )}
        </section>
      )}

      {/* LIKED SONGS TAB */}
      {tab === 'liked' && (
        <div className="space-y-4">
          <CloudCard shape="cloud" className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#ffd60a] text-black flex items-center justify-center shadow-md shrink-0">
                <Heart className="w-8 h-8 fill-current" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#ffd60a]">Playlist</div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Liked Songs
                </h2>
                <div className="text-xs text-[#b3b3b3] mt-0.5">
                  {likedTracks.length} {likedTracks.length === 1 ? 'song' : 'songs'}
                  {likedTracks.length > 0 && ` · ${formatTotalMinutes(likedTracks)}`}
                </div>
              </div>
            </div>

            {likedTracks.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <CloudButton
                  variant="primary"
                  onClick={() => onPlayAllTracks(filteredLikedTracks, false)}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play All</span>
                </CloudButton>
                <CloudButton
                  variant="soft"
                  onClick={() => onPlayAllTracks(filteredLikedTracks, true)}
                >
                  <Shuffle className="w-4 h-4 text-[#ffd60a]" />
                  <span>Shuffle</span>
                </CloudButton>
              </div>
            )}
          </CloudCard>

          <TrackListTable
            tracks={filteredLikedTracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            likedIds={likedIds}
            customPlaylists={customPlaylists}
            emptyText={
              filterText.trim()
                ? `No liked songs match "${filterText}".`
                : 'Tap the heart icon on any song to save it here.'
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
          />
        </div>
      )}

      {/* HISTORY / RECENTS TAB */}
      {tab === 'history' && (
        <div className="space-y-4">
          <CloudCard shape="cloud" className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#26262b] text-[#ffd60a] flex items-center justify-center shadow-sm border border-white/10 shrink-0">
                <History className="w-8 h-8" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#ffd60a]">History</div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Recently Played
                </h2>
                <div className="text-xs text-[#b3b3b3] mt-0.5">
                  {history.length} played sessions
                </div>
              </div>
            </div>

            {history.length > 0 && (
              <div className="flex items-center gap-2 shrink-0">
                <CloudButton
                  variant="primary"
                  size="sm"
                  onClick={() => onPlayAllTracks(filteredHistoryTracks, false)}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Play Recents</span>
                </CloudButton>
                <CloudButton variant="soft" size="sm" onClick={onClearHistory}>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear History</span>
                </CloudButton>
              </div>
            )}
          </CloudCard>

          <TrackListTable
            tracks={filteredHistoryTracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            likedIds={likedIds}
            customPlaylists={customPlaylists}
            emptyText={
              filterText.trim()
                ? `No recent songs match "${filterText}".`
                : 'No listening history yet.'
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
          />
        </div>
      )}
    </div>
  );
};

interface CollectionCardProps {
  item: NormalizedCollectionItem;
  index: number;
  renaming: boolean;
  renameDraft: string;
  onChangeRename: (val: string) => void;
  onStartRename: () => void;
  onCancelRename: () => void;
  onCommitRename: () => void;
  onOpen: () => void;
  onPlay: (e: React.MouseEvent) => void;
  onTogglePin: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
}

const CollectionCard: React.FC<CollectionCardProps> = ({
  item,
  index,
  renaming,
  renameDraft,
  onChangeRename,
  onStartRename,
  onCancelRename,
  onCommitRename,
  onOpen,
  onPlay,
  onTogglePin,
  onDelete,
}) => {
  const canDelete = item.kind === 'custom' || item.id.startsWith('link_');

  return (
    <CloudCard
      interactive
      staggerDelay={Math.min(index * 0.025, 0.25)}
      onClick={onOpen}
      className="group p-4 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="relative shrink-0">
          <CollectionArtwork item={item} sizeClass="w-14 h-14" />
          {(item.tracks.length > 0 ||
            item.kind === 'spotify' ||
            item.kind === 'album') && (
            <button
              type="button"
              aria-label={`Play ${item.title}`}
              onClick={onPlay}
              className="absolute inset-0 rounded-2xl bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
            >
              <span className="w-8 h-8 rounded-full bg-white/[0.07] text-[#ffd60a] flex items-center justify-center shadow-md">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {renaming ? (
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                onCommitRename();
              }}
              className="flex items-center gap-1"
            >
              <input
                value={renameDraft}
                onChange={(e) => onChangeRename(e.target.value)}
                className="w-full min-w-0 px-2 py-1 rounded-xl bg-white/[0.07] text-xs text-white border border-white/10 focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                className="p-1 rounded-2xl bg-[#ffd60a] text-black cursor-pointer shrink-0"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onCancelRename}
                className="p-1 rounded-2xl text-[#b3b3b3] hover:bg-white/[0.12] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </form>
          ) : (
            <>
              <div className="font-display text-sm font-semibold text-white truncate">
                {item.title}
              </div>
              <div className="text-xs text-[#b3b3b3] mt-0.5 truncate">
                {item.pinned ? 'Pinned · ' : ''}
                {item.subtitle}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <CloudButton
          shape="orb"
          size="sm"
          variant={item.pinned ? 'primary' : 'ghost'}
          aria-label={item.pinned ? 'Unpin' : 'Pin to top'}
          title={item.pinned ? 'Unpin' : 'Pin to top'}
          onClick={onTogglePin}
          className={item.pinned ? '' : 'sm:opacity-0 sm:group-hover:opacity-100 transition-opacity'}
        >
          <Pin className={`w-3.5 h-3.5 ${item.pinned ? 'fill-current' : ''}`} />
        </CloudButton>

        {item.kind === 'custom' && (
          <CloudButton
            shape="orb"
            size="sm"
            variant="ghost"
            aria-label={`Rename ${item.title}`}
            title="Rename playlist"
            onClick={(e) => {
              e.stopPropagation();
              onStartRename();
            }}
            className="sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </CloudButton>
        )}

        {canDelete && (
          <CloudButton
            shape="orb"
            size="sm"
            variant="ghost"
            aria-label={`Remove ${item.title}`}
            onClick={onDelete}
            className="sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </CloudButton>
        )}
      </div>
    </CloudCard>
  );
};
