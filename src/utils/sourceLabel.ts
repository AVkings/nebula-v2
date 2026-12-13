/**
 * Display helpers: listeners should see one seamless music service ("Nebula"),
 * never the plumbing (YouTube / Audius / JioSaavn / previews). Provider tags are
 * still kept on the data objects for playback + ad-blocking logic.
 */
const PROVIDER_ONLY =
  /^(youtube(\s+(music|upload\s*&\s*edit))?|audius(\s+playlist)?|jio\s*saavn(\s*320k)?|saavn|itunes|apple\s+itunes(\s*\(30s(\s+preview)?\))?|apple\s+music|deezer|soundcloud|spotify(\s*\(30s\s+preview\))?|piped|direct\s+audio|nimbus\s+lofi\s+synth)$/i;

const PROVIDERS =
  /youtube(\s+music)?|audius|jio\s*saavn|saavn|itunes|apple\s+music|deezer|soundcloud|spotify|piped/gi;

/** Album column: hide provider names, keep real album titles. */
export function cleanAlbum(album?: string | null): string | null {
  if (!album) return null;
  const trimmed = album.trim();
  if (!trimmed || PROVIDER_ONLY.test(trimmed)) return null;
  return trimmed;
}

/** A single, consistent source badge instead of third-party provider names. */
export function cleanSourceTag(tag?: string | null): string | null {
  if (!tag) return null;
  return 'Nebula';
}

/** Playlist owner: strip provider prefixes ("Audius · Some Artist"). */
export function cleanOwner(owner?: string | null): string {
  if (!owner) return 'Nebula';
  const stripped = owner
    .replace(
      /^(youtube(\s+music)?|audius|jio\s*saavn|saavn|itunes|apple\s+(itunes|music)|deezer|soundcloud|spotify|piped)\s*[·•|—–-]\s*/i,
      '',
    )
    .replace(PROVIDERS, '')
    .replace(/^[·•|—–\-\s]+|[·•|—–\-\s]+$/g, '')
    .trim();
  return stripped || 'Nebula';
}

/** Human playback label for the dock / now-playing card. */
export function publicPlaybackLabel(label: string): string {
  if (/spotify connect/i.test(label)) return 'Playing from your Spotify library';
  return 'Nebula · High quality';
}
