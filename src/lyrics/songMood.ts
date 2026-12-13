/** Guesses a song's mood from its lyrics, and the look that goes with it. */
export type SongMood = 'romance' | 'heartbreak' | 'party' | 'devotional' | 'neutral';

const WORDS: Record<Exclude<SongMood, 'neutral'>, string> = {
  romance: 'love baby heart kiss darling pyaar pyar ishq mohabbat dil jaan sanam prem प्यार इश्क़ इश्क दिल जान सनम प्रेम जीव',
  heartbreak: 'cry tears alone goodbye broken hurt miss gone judaai dard aansu tanha bewafa दर्द आंसू आँसू तन्हा जुदाई बेवफा विरह रडू',
  party: 'party dance tonight club dj beat floor drink nach naach nacho thumka नाच नाचो पार्टी ठुमका डीजे',
  devotional: 'god lord pray amen ram krishna shiva ganpati bappa vitthal mauli allah maula waheguru राम कृष्ण शिव गणपती बाप्पा विठ्ठल माऊली भगवान',
};

export function detectSongMood(lines: string[]): SongMood {
  const tokens = lines.join(' ').toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
  let best: SongMood = 'neutral';
  let top = 2; // need at least 3 hits before restyling
  for (const [mood, list] of Object.entries(WORDS)) {
    const set = new Set(list.split(' '));
    const hits = tokens.filter((t) => set.has(t)).length;
    if (hits > top) [best, top] = [mood as SongMood, hits];
  }
  return best;
}

export const MOOD_LOOK: Record<SongMood, { filter?: string; tint?: string; font?: string }> = {
  romance: { filter: 'saturate(1.1) sepia(0.12)', tint: '#ff5c8a', font: "'Playfair Display', serif" },
  heartbreak: { filter: 'saturate(0.55) brightness(0.93)', tint: '#4668a8', font: "'Playfair Display', serif" },
  party: { filter: 'saturate(1.4) contrast(1.08)', tint: '#b026ff', font: "'Space Grotesk', sans-serif" },
  devotional: { filter: 'saturate(1.05) sepia(0.22)', tint: '#ff9d2e', font: "'Playfair Display', serif" },
  neutral: {},
};
