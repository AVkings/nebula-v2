import type {
  ListeningHistoryEntry,
  SpotifyTrack,
  TrackTasteStats,
  UserTasteProfile,
} from '../types/nimbus';

export type TasteVibe =
  | 'lofi-chill'
  | 'hiphop-beat'
  | 'electronic-dance'
  | 'rock-indie'
  | 'pop-upbeat'
  | 'acoustic-calm';

export type ListeningSignal =
  | 'play_start'
  | 'full_listen'
  | 'early_skip'
  | 'repeat'
  | 'like'
  | 'unlike';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'you',
  'your',
  'feat',
  'ft',
  'official',
  'audio',
  'video',
  'lyrics',
  'lyric',
  'version',
  'track',
  'song',
  'single',
  'album',
  'spotify',
  'deezer',
  'youtube',
  'audius',
  'jiosaavn',
  'apple',
  'itunes',
  'metadata',
  '320k',
  'preview',
]);

const VIBE_QUERY_MAP: Record<TasteVibe, string[]> = {
  'lofi-chill': ['lofi chill beats study', 'dreamy ambient synth chill', 'late night chillhop'],
  'hiphop-beat': ['melodic hip hop rnb vibes', 'smooth r&b soul beats', 'chill rap groove'],
  'electronic-dance': ['synthwave electronic chill', 'melodic house dance', 'future bass upbeat'],
  'rock-indie': ['indie alternative dream pop', 'indie rock favorites', 'atmospheric guitar indie'],
  'pop-upbeat': ['feel good indie pop', 'top pop synth hits', 'daylight pop vibes'],
  'acoustic-calm': ['acoustic indie folk calm', 'warm piano instrumental', 'soft acoustic covers'],
};

const ALL_VIBES: TasteVibe[] = [
  'lofi-chill',
  'hiphop-beat',
  'electronic-dance',
  'rock-indie',
  'pop-upbeat',
  'acoustic-calm',
];

export const VIBE_DISPLAY_NAMES: Record<TasteVibe, string> = {
  'lofi-chill': 'Lo-Fi & Chill',
  'hiphop-beat': 'R&B / Hip-Hop',
  'electronic-dance': 'Electronic / Synth',
  'rock-indie': 'Indie / Alt',
  'pop-upbeat': 'Pop / Upbeat',
  'acoustic-calm': 'Acoustic / Piano',
};

/**
 * Recency decay: taste earned three weeks ago counts less than taste earned
 * today, so the mix follows the current mood instead of the whole history.
 */
function recencyFactor(updatedAt: number): number {
  const days = Math.max(0, (Date.now() - updatedAt) / 86400000);
  return 0.6 + 0.4 * Math.exp(-days / 12);
}

/** Time-of-day taste: mornings lean calm, evenings lean loud. */
export function timeOfDayVibes(now = new Date()): TasteVibe[] {
  const hour = now.getHours();
  if (hour < 6) return ['lofi-chill', 'acoustic-calm', 'electronic-dance'];
  if (hour < 12) return ['acoustic-calm', 'lofi-chill', 'pop-upbeat'];
  if (hour < 17) return ['pop-upbeat', 'rock-indie', 'electronic-dance'];
  if (hour < 21) return ['hiphop-beat', 'rock-indie', 'electronic-dance'];
  return ['lofi-chill', 'electronic-dance', 'hiphop-beat'];
}

export function createDefaultTasteProfile(): UserTasteProfile {
  return {
    artistWeights: {},
    vibeWeights: {},
    keywordWeights: {},
    trackStats: {},
    recentTrackIds: [],
    consecutiveSkips: 0,
    smartRadioEnabled: true,
    updatedAt: Date.now(),
  };
}

export function detectTrackVibe(track: SpotifyTrack): TasteVibe {
  const hay = `${track.name} ${track.album} ${track.artists.join(' ')}`.toLowerCase();
  if (/edm|house|techno|dubstep|electro|synth|trance|club|disco|nightcore|hyperpop|dance|electronic/.test(hay)) {
    return 'electronic-dance';
  }
  if (/hip[\s-]?hop|rap|trap|drill|phonk|r&b|rnb|soul|groove/.test(hay) && !/lofi|lo-fi/.test(hay)) {
    return 'hiphop-beat';
  }
  if (/rock|metal|punk|grunge|guitar|indie|alt|band/.test(hay)) {
    return 'rock-indie';
  }
  if (/acoustic|piano|unplugged|ballad|violin|cello|folk/.test(hay)) {
    return 'acoustic-calm';
  }
  if (/lofi|lo-fi|chill|ambient|sleep|rain|slowed|reverb|dream|calm|study|vapor|haze/.test(hay)) {
    return 'lofi-chill';
  }
  return 'pop-upbeat';
}

export function extractTasteKeywords(track: SpotifyTrack): string[] {
  const text = `${track.name} ${track.album}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  const out: string[] = [];
  for (const token of text.split(/\s+/)) {
    if (token.length >= 3 && !STOP_WORDS.has(token) && !out.includes(token)) {
      out.push(token);
      if (out.length >= 6) break;
    }
  }
  return out;
}

function clampWeight(val: number): number {
  return Math.max(-25, Math.min(40, Number(val.toFixed(2))));
}

function addWeight(
  map: Record<string, number>,
  key: string,
  delta: number,
): Record<string, number> {
  if (!key) return map;
  const k = key.trim().toLowerCase();
  if (!k) return map;
  return {
    ...map,
    [k]: clampWeight((map[k] ?? 0) + delta),
  };
}

export function recordListeningSignal(
  profile: UserTasteProfile,
  track: SpotifyTrack,
  signal: ListeningSignal,
  completionRatio = 0,
): UserTasteProfile {
  if (!track || track.isLocalFallback) return profile;

  const primaryArtist = (track.artists[0] || '').trim().toLowerCase();
  const vibe = detectTrackVibe(track);
  const keywords = extractTasteKeywords(track);

  const prevStat: TrackTasteStats = profile.trackStats[track.id] ?? {
    plays: 0,
    fullListens: 0,
    earlySkips: 0,
    repeats: 0,
    liked: false,
    lastPlayedAt: 0,
    lastCompletionRatio: 0,
  };

  let artistWeights = { ...profile.artistWeights };
  let vibeWeights = { ...profile.vibeWeights };
  let keywordWeights = { ...profile.keywordWeights };
  let recentTrackIds = [...profile.recentTrackIds];
  let consecutiveSkips = profile.consecutiveSkips;
  let lastSkippedVibe = profile.lastSkippedVibe;
  let lastSkippedArtist = profile.lastSkippedArtist;

  const nextStat: TrackTasteStats = { ...prevStat };

  if (signal === 'play_start') {
    const isQuickRepeat =
      prevStat.plays >= 1 && Date.now() - prevStat.lastPlayedAt < 1000 * 60 * 90;
    nextStat.plays += 1;
    nextStat.lastPlayedAt = Date.now();
    if (isQuickRepeat) {
      nextStat.repeats += 1;
      artistWeights = addWeight(artistWeights, primaryArtist, 4.2);
      vibeWeights = addWeight(vibeWeights, vibe, 2.8);
      for (const kw of keywords) {
        keywordWeights = addWeight(keywordWeights, kw, 1.6);
      }
    } else {
      artistWeights = addWeight(artistWeights, primaryArtist, 0.7);
      vibeWeights = addWeight(vibeWeights, vibe, 0.5);
    }
    recentTrackIds = [
      track.id,
      ...recentTrackIds.filter((id) => id !== track.id),
    ].slice(0, 36);
  } else if (signal === 'repeat') {
    nextStat.repeats += 1;
    artistWeights = addWeight(artistWeights, primaryArtist, 4.5);
    vibeWeights = addWeight(vibeWeights, vibe, 3.2);
    for (const kw of keywords) {
      keywordWeights = addWeight(keywordWeights, kw, 2.0);
    }
  } else if (signal === 'full_listen') {
    nextStat.fullListens += 1;
    nextStat.lastCompletionRatio = Math.max(completionRatio, 0.75);
    consecutiveSkips = 0;
    if (lastSkippedVibe === vibe) lastSkippedVibe = undefined;
    if (lastSkippedArtist === primaryArtist) lastSkippedArtist = undefined;

    artistWeights = addWeight(artistWeights, primaryArtist, 4.5);
    vibeWeights = addWeight(vibeWeights, vibe, 3.6);
    for (const kw of keywords) {
      keywordWeights = addWeight(keywordWeights, kw, 2.2);
    }
  } else if (signal === 'early_skip') {
    nextStat.earlySkips += 1;
    nextStat.lastCompletionRatio = completionRatio;
    consecutiveSkips += 1;
    lastSkippedVibe = vibe;
    lastSkippedArtist = primaryArtist || undefined;

    artistWeights = addWeight(artistWeights, primaryArtist, -5.0);
    vibeWeights = addWeight(vibeWeights, vibe, -3.8);
    for (const kw of keywords) {
      keywordWeights = addWeight(keywordWeights, kw, -1.8);
    }
  } else if (signal === 'like') {
    nextStat.liked = true;
    consecutiveSkips = 0;
    artistWeights = addWeight(artistWeights, primaryArtist, 5.5);
    vibeWeights = addWeight(vibeWeights, vibe, 3.8);
    for (const kw of keywords) {
      keywordWeights = addWeight(keywordWeights, kw, 2.4);
    }
  } else if (signal === 'unlike') {
    nextStat.liked = false;
    artistWeights = addWeight(artistWeights, primaryArtist, -3.2);
    vibeWeights = addWeight(vibeWeights, vibe, -2.0);
  }

  // Keep trackStats compact (most recent 160 tracks)
  const nextTrackStats: Record<string, TrackTasteStats> = {
    ...profile.trackStats,
    [track.id]: nextStat,
  };
  const statKeys = Object.keys(nextTrackStats);
  if (statKeys.length > 160) {
    statKeys
      .sort(
        (a, b) =>
          (nextTrackStats[a].lastPlayedAt || 0) -
          (nextTrackStats[b].lastPlayedAt || 0),
      )
      .slice(0, statKeys.length - 160)
      .forEach((k) => {
        delete nextTrackStats[k];
      });
  }

  return {
    ...profile,
    artistWeights,
    vibeWeights,
    keywordWeights,
    trackStats: nextTrackStats,
    recentTrackIds,
    lastSkippedVibe,
    lastSkippedArtist,
    consecutiveSkips,
    updatedAt: Date.now(),
  };
}

export function buildDiscoveryQueries(
  profile: UserTasteProfile,
  likedTracks: SpotifyTrack[],
  history: ListeningHistoryEntry[],
  seedTrack?: SpotifyTrack | null,
): string[] {
  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    if (!queries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  // 1. If user just skipped early, prioritize a fresh contrasting vibe!
  if (profile.consecutiveSkips > 0 && profile.lastSkippedVibe) {
    const contrastVibes = ALL_VIBES.filter((v) => v !== profile.lastSkippedVibe).sort(
      (a, b) => (profile.vibeWeights[b] ?? 0) - (profile.vibeWeights[a] ?? 0),
    );
    const pick = contrastVibes[0] ?? 'pop-upbeat';
    const options = VIBE_QUERY_MAP[pick];
    pushUnique(options[profile.consecutiveSkips % options.length]);
  }

  // 2. If a seed track was loved, finished, or repeated, search related music
  if (seedTrack && !seedTrack.isLocalFallback) {
    const stat = profile.trackStats[seedTrack.id];
    const seedArtist = (seedTrack.artists[0] || '').trim().toLowerCase();
    const skippedSeed = seedArtist && seedArtist === profile.lastSkippedArtist;
    if (
      !skippedSeed &&
      (stat?.fullListens > 0 || stat?.repeats > 0 || stat?.liked)
    ) {
      const kws = extractTasteKeywords(seedTrack).slice(0, 2).join(' ');
      if (seedArtist) {
        pushUnique(`${seedArtist} ${kws || 'songs'}`.trim());
      }
    }
  }

  // 3. Top liked / repeatedly played artists (excluding recently skipped artist)
  const topArtists = Object.entries(profile.artistWeights)
    .filter(([artist, score]) => score > 1 && artist !== profile.lastSkippedArtist)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([artist]) => artist);

  for (const artist of topArtists) {
    pushUnique(`${artist} songs`);
  }

  // 4. Boosted artists from Favorites & Recent History if profile is still young
  if (topArtists.length < 2) {
    for (const lt of likedTracks.slice(0, 4)) {
      const a = (lt.artists[0] || '').trim();
      if (a && a.toLowerCase() !== profile.lastSkippedArtist) {
        pushUnique(`${a} songs`);
        if (queries.length >= 3) break;
      }
    }
    for (const h of history.slice(0, 5)) {
      const a = (h.track.artists[0] || '').trim();
      if (a && a.toLowerCase() !== profile.lastSkippedArtist) {
        pushUnique(`${a} chill`);
        if (queries.length >= 4) break;
      }
    }
  }

  // 5. Top preferred vibe + an exploration vibe so user always hears fresh discoveries
  const rankedVibes = [...ALL_VIBES]
    .filter((v) => v !== profile.lastSkippedVibe)
    .sort((a, b) => (profile.vibeWeights[b] ?? 0) - (profile.vibeWeights[a] ?? 0));

  const primaryVibe = rankedVibes[0] ?? 'lofi-chill';
  const primaryPool = VIBE_QUERY_MAP[primaryVibe];
  pushUnique(primaryPool[Math.floor(Date.now() / 60000) % primaryPool.length]);

  const exploreVibe = rankedVibes[2] ?? rankedVibes[1] ?? 'indie-pop';
  const explorePool =
    VIBE_QUERY_MAP[exploreVibe as TasteVibe] ?? VIBE_QUERY_MAP['pop-upbeat'];
  pushUnique(explorePool[Math.floor(Date.now() / 120000) % explorePool.length]);

  // 6. Words the listener keeps liking (title/album keywords) become queries.
  const topKeywords = Object.entries(profile.keywordWeights)
    .filter(([, score]) => score > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([kw]) => kw);
  if (topKeywords.length > 0) {
    pushUnique(`${topKeywords.join(' ')} songs`);
  }

  // 7. One query keyed to the current time of day.
  const dayPool = VIBE_QUERY_MAP[timeOfDayVibes()[0]];
  pushUnique(dayPool[new Date().getHours() % dayPool.length]);

  return queries.slice(0, 4);
}

export function scoreTrackForUser(
  track: SpotifyTrack,
  profile: UserTasteProfile,
  likedIds: Set<string>,
  seedTrack?: SpotifyTrack | null,
): number {
  if (track.isLocalFallback) return -100;

  let score = 2; // Baseline playable score
  const primaryArtist = (track.artists[0] || '').trim().toLowerCase();
  const vibe = detectTrackVibe(track);
  const keywords = extractTasteKeywords(track);

  // Artist & vibe learned affinity, decayed so stale taste fades out.
  const decay = recencyFactor(profile.updatedAt);
  score += (profile.artistWeights[primaryArtist] ?? 0) * 2.1 * decay;
  score += (profile.vibeWeights[vibe] ?? 0) * 1.7 * decay;
  for (const kw of keywords) {
    score += (profile.keywordWeights[kw] ?? 0) * 0.85 * decay;
  }

  // Time-of-day fit: small nudge, never enough to override real taste.
  const hourRank = timeOfDayVibes().indexOf(vibe);
  if (hourRank !== -1) score += [4.5, 2.5, 1][hourRank] ?? 0;

  // Novelty bonus for songs this listener has never started.
  if (!profile.trackStats[track.id]) score += 2.5;

  // Track-level engagement history
  const stat = profile.trackStats[track.id];
  if (stat) {
    if (stat.fullListens > 0) score += Math.min(8, stat.fullListens * 3);
    if (stat.repeats > 0) score += Math.min(7, stat.repeats * 2.5);
    if (stat.earlySkips > stat.fullListens) {
      score -= 16;
    }
    // Never pick the same song twice inside 90 seconds by itself.
    if (stat.lastPlayedAt && Date.now() - stat.lastPlayedAt < 90000) score -= 20;
  }

  // Favorites boost (mild if recently played so favorites don't hog slots back-to-back)
  if (likedIds.has(track.id)) {
    score += 3.5;
  }

  // Relation boost to loved/repeated seed track
  if (seedTrack && seedTrack.id !== track.id) {
    const seedArtist = (seedTrack.artists[0] || '').trim().toLowerCase();
    const seedVibe = detectTrackVibe(seedTrack);
    if (vibe === seedVibe) score += 3.8;
    if (primaryArtist === seedArtist && primaryArtist !== profile.lastSkippedArtist) {
      score += 3.2;
    }
    const seedKws = new Set(extractTasteKeywords(seedTrack));
    for (const kw of keywords) {
      if (seedKws.has(kw)) score += 1.5;
    }
  }

  // Early-skip avoidance: push away from just-skipped vibe/artist
  if (profile.lastSkippedArtist && primaryArtist === profile.lastSkippedArtist) {
    score -= 18;
  }
  if (profile.consecutiveSkips > 0 && profile.lastSkippedVibe === vibe) {
    score -= 14;
  }

  // Anti-repetition cooldown ring buffer
  const recentIdx = profile.recentTrackIds.indexOf(track.id);
  if (recentIdx !== -1) {
    if (recentIdx < 6) score -= 28;
    else if (recentIdx < 16) score -= 16;
    else score -= 8;
  }

  // Prefer tracks that already carry direct streams for zero-gap transitions
  if (track.streamUrl) score += 2.2;

  return score;
}

export function rankRecommendedTracks(
  candidates: SpotifyTrack[],
  profile: UserTasteProfile,
  likedIds: Set<string>,
  currentTrackId?: string | null,
  seedTrack?: SpotifyTrack | null,
  limit = 12,
): SpotifyTrack[] {
  const deduped = new Map<string, SpotifyTrack>();
  const seenSignatures = new Set<string>();

  for (const t of candidates) {
    if (!t || t.isLocalFallback) continue;
    if (currentTrackId && t.id === currentTrackId) continue;
    const sig = `${t.name.trim().toLowerCase()}::${(t.artists[0] || '').trim().toLowerCase()}`;
    if (deduped.has(t.id) || seenSignatures.has(sig)) continue;
    deduped.set(t.id, t);
    seenSignatures.add(sig);
  }

  const scored = Array.from(deduped.values())
    .map((track) => ({
      track,
      score: scoreTrackForUser(track, profile, likedIds, seedTrack),
    }))
    .sort((a, b) => b.score - a.score);

  // Artist diversity: one song per artist first, then a second pass fills the
  // shelf. A single prolific artist can no longer take over the list.
  const result: SpotifyTrack[] = [];
  const picked = new Set<string>();
  const artistCounts: Record<string, number> = {};

  const pass = (cap: number) => {
    for (const item of scored) {
      if (result.length >= limit) return;
      if (picked.has(item.track.id)) continue;
      const artistKey = (item.track.artists[0] || 'unknown').trim().toLowerCase();
      const count = artistCounts[artistKey] ?? 0;
      if (count >= cap) continue;
      artistCounts[artistKey] = count + 1;
      picked.add(item.track.id);
      result.push(item.track);
    }
  };

  pass(1);
  if (result.length < limit) pass(2);
  if (result.length < limit) pass(3);

  return result;
}

export function getTasteSummaryLabel(profile: UserTasteProfile): string {
  const likedCount = Object.values(profile.trackStats).filter((s) => s.liked).length;
  const fullCount = Object.values(profile.trackStats).reduce(
    (sum, s) => sum + s.fullListens,
    0,
  );
  const skipCount = Object.values(profile.trackStats).reduce(
    (sum, s) => sum + s.earlySkips,
    0,
  );

  const topVibeEntry = Object.entries(profile.vibeWeights)
    .filter(([, score]) => score > 0.5)
    .sort((a, b) => b[1] - a[1])[0];

  const topArtistEntry = Object.entries(profile.artistWeights)
    .filter(([artist, score]) => score > 1 && artist !== profile.lastSkippedArtist)
    .sort((a, b) => b[1] - a[1])[0];

  if (!topVibeEntry && !topArtistEntry && fullCount === 0 && likedCount === 0) {
    return 'Learning your taste — full listens, favorites, repeats, and early skips shape your mix.';
  }

  const parts: string[] = [];
  if (topVibeEntry) {
    const vibeLabel =
      VIBE_DISPLAY_NAMES[topVibeEntry[0] as TasteVibe] ?? topVibeEntry[0];
    parts.push(`Leaning ${vibeLabel}`);
  }
  if (topArtistEntry) {
    parts.push(
      `inspired by ${topArtistEntry[0].replace(/\b\w/g, (c) => c.toUpperCase())}`,
    );
  }
  if (profile.consecutiveSkips > 0 && profile.lastSkippedVibe) {
    const avoided =
      VIBE_DISPLAY_NAMES[profile.lastSkippedVibe as TasteVibe] ??
      profile.lastSkippedVibe;
    parts.push(`shifting away from ${avoided} after early skip`);
  } else if (fullCount > 0 || skipCount > 0) {
    parts.push(`${fullCount} full listens · ${skipCount} skips tracked`);
  }
  const topKeyword = Object.entries(profile.keywordWeights)
    .filter(([, score]) => score > 1)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  if (topKeyword) parts.push(`hearing ${topKeyword}`);

  return parts.join(' · ');
}
