import type { SpotifyPlaylist, SpotifyTrack } from '../types/nimbus';

export const SKY_STARTER_TRACKS: SpotifyTrack[] = [
  {
    id: 'nimbus-cirrus-drift',
    uri: 'nimbus:track:cirrus-drift',
    name: 'Cirrus Drift (Fmaj7 Cloudscape)',
    artists: ['Nimbus Synth Ensemble'],
    album: 'Upper Troposphere',
    durationMs: 184000,
    isLocalFallback: true,
  },
  {
    id: 'nimbus-stratus-haze',
    uri: 'nimbus:track:stratus-haze',
    name: 'Morning Stratus Haze',
    artists: ['Skyline Keys'],
    album: 'Daylight Reverie',
    durationMs: 202000,
    isLocalFallback: true,
  },
  {
    id: 'nimbus-cumulus-pillow',
    uri: 'nimbus:track:cumulus-pillow',
    name: 'Cumulus Pillowtop',
    artists: ['Linen & Vapor'],
    album: 'Soft Horizon',
    durationMs: 176000,
    isLocalFallback: true,
  },
  {
    id: 'nimbus-altocumulus-glow',
    uri: 'nimbus:track:altocumulus-glow',
    name: 'Altocumulus Sunbeam',
    artists: ['Mellow Aero'],
    album: 'Pastel Stratosphere',
    durationMs: 215000,
    isLocalFallback: true,
  },
  {
    id: 'nimbus-vapor-echo',
    uri: 'nimbus:track:vapor-echo',
    name: 'Vapor Trail Echoes',
    artists: ['Cirrostratus'],
    album: 'Silent Drift',
    durationMs: 192000,
    isLocalFallback: true,
  },
  {
    id: 'nimbus-baby-blue-noon',
    uri: 'nimbus:track:baby-blue-noon',
    name: 'Baby Blue Noon',
    artists: ['Sky Listener Collective'],
    album: 'Sunlit Canopy',
    durationMs: 168000,
    isLocalFallback: true,
  },
];

export const SKY_STARTER_PLAYLISTS: SpotifyPlaylist[] = [
  {
    id: 'nimbus-playlist-daylight',
    uri: 'nimbus:playlist:daylight',
    name: 'Daylight Cloud Sanctuary',
    description: 'Warm lo-fi seventh chords synthesized in real time for sunlit focus.',
    trackCount: 4,
    ownerName: 'Nimbus',
    tracks: SKY_STARTER_TRACKS.slice(0, 4),
  },
  {
    id: 'nimbus-playlist-fog',
    uri: 'nimbus:playlist:fog',
    name: 'Soft Horizon Drift',
    description: 'Slow-moving atmospheric progressions paired with rain and hearth ambience.',
    trackCount: 4,
    ownerName: 'Nimbus',
    tracks: SKY_STARTER_TRACKS.slice(2, 6),
  },
];

export interface ParsedSpotifyLink {
  type: 'track' | 'playlist' | 'album';
  id: string;
  canonicalUrl: string;
}

export function extractShortSpotifyUrl(rawInput: string): string | null {
  const match = rawInput.match(/https?:\/\/(?:spotify\.link|spoti\.fi|spotify\.app\.link)\/[^\s<>"']+/i);
  return match ? match[0] : null;
}

export function parseSpotifyLink(rawInput: string): ParsedSpotifyLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Handle spotify:track:ID / spotify:playlist:ID / spotify:album:ID anywhere in string
  const uriMatch = /spotify:(track|playlist|album):([A-Za-z0-9]{10,40})/i.exec(trimmed);
  if (uriMatch) {
    const type = uriMatch[1].toLowerCase() as 'track' | 'playlist' | 'album';
    const id = uriMatch[2];
    return {
      type,
      id,
      canonicalUrl: `https://open.spotify.com/${type}/${id}`,
    };
  }

  // Extract open.spotify.com URL even if user pasted extra share text around it
  const urlMatch = trimmed.match(/https?:\/\/open\.spotify\.com\/[^\s<>"']+/i);
  const candidateUrl = urlMatch ? urlMatch[0] : trimmed;

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.hostname.toLowerCase() !== 'open.spotify.com') {
      return null;
    }
    const rawSegments = parsed.pathname.split('/').filter(Boolean);
    let idx = 0;
    if (rawSegments[idx]?.toLowerCase().startsWith('intl-')) idx++;
    if (rawSegments[idx]?.toLowerCase() === 'embed') idx++;
    if (rawSegments[idx]?.toLowerCase() === 'user' && rawSegments[idx + 1]) idx += 2;

    const typeRaw = rawSegments[idx]?.toLowerCase();
    const id = rawSegments[idx + 1];

    if (
      (typeRaw === 'track' || typeRaw === 'playlist' || typeRaw === 'album') &&
      id &&
      /^[A-Za-z0-9]{10,40}$/.test(id)
    ) {
      return {
        type: typeRaw,
        id,
        canonicalUrl: `https://open.spotify.com/${typeRaw}/${id}`,
      };
    }
  } catch {
    return null;
  }

  return null;
}
