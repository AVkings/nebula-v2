import type { LyricLine } from '../types/nimbus';
import { isSpacelessScript } from './language';

/** Small lookahead (ms) so highlights land ON the word, not behind it. */
export const WORD_LOOKAHEAD_MS = 90;

/**
 * Splits a lyric line into display "words".
 *
 * Space-separated scripts split on whitespace. Scripts written without word
 * spaces (Chinese/Japanese/Korean) would arrive as one giant token, so they
 * are segmented per grapheme — karaoke-style character highlighting, which is
 * also how those lyric sources are timed.
 */
export function splitLyricWords(text: string): string[] {
  const bySpace = text.split(/\s+/).filter(Boolean);
  if (bySpace.length >= 2 || !isSpacelessScript(text)) return bySpace;
  const chars = graphemes(text.replace(/\s+/g, ''));
  return chars.length ? chars : bySpace;
}

function graphemes(text: string): string[] {
  try {
    const intl = Intl as unknown as {
      Segmenter?: new (
        locale: string | undefined,
        options: { granularity: string },
      ) => { segment: (t: string) => Iterable<{ segment: string }> };
    };
    if (intl.Segmenter) {
      const segmenter = new intl.Segmenter(undefined, { granularity: 'grapheme' });
      return Array.from(segmenter.segment(text), (s) => s.segment);
    }
  } catch {
    // Fall through to code-point split.
  }
  return Array.from(text);
}

/** Rough syllable estimate (vowel groups, silent-e aware) for word weighting. */
export function estimateSyllables(word: string): number {
  const latin = word.toLowerCase().replace(/[^a-z]/g, '');
  if (latin.length >= 2) {
    let count = 0;
    let prevVowel = false;
    for (const ch of latin) {
      const isVowel = 'aeiouy'.includes(ch);
      if (isVowel && !prevVowel) count++;
      prevVowel = isVowel;
    }
    if (count > 1 && latin.endsWith('e') && !latin.endsWith('le')) count--;
    return Math.max(1, count);
  }
  // Non-Latin (Devanagari, Arabic, Thai, …): estimate from grapheme clusters.
  // Indic aksharas and Arabic syllables are roughly one sung beat per 1–2
  // clusters, so weight by cluster count rather than treating every word
  // as one beat (which rushed long Hindi words).
  const clusters = graphemes(word.replace(/[^\p{L}\p{M}]/gu, '')).length;
  if (clusters === 0) return 1;
  return Math.max(1, Math.round(clusters * 0.6));
}

/**
 * Weight for a word's share of its line's duration. Singing is NOT uniform:
 * pickup words rush, long words linger, and the final word of a phrase is
 * held (phrase-final lengthening). Uniform splits audibly lag the singer.
 */
export function wordWeight(word: string, idx: number, total: number): number {
  let weight = 0.45 + estimateSyllables(word) * 0.5;
  if (/[,;:—-]$/.test(word)) weight *= 1.18;
  if (idx === total - 1 && total > 1) weight *= 1.55;
  if (idx === 0 && total > 2) weight *= 0.82;
  return weight;
}

export interface WordTiming {
  text: string;
  lineIdx: number;
  wordIdx: number;
  /** Word start on the track clock. */
  start: number;
  /** How long the word is sung (from the source when it has word timings). */
  dur: number;
}

/**
 * Flattens every line into one chronological word stream.
 *
 * With word-synced sources the durations are copied verbatim, so a held note
 * stays highlighted for its real length and the remaining words never rush to
 * the line end. Line-only sources get syllable-weighted durations inside the
 * line's true span (or an estimate when the source has no line end).
 */
export function flattenWords(lines: LyricLine[]): WordTiming[] {
  const out: WordTiming[] = [];
  lines.forEach((line, i) => {
    const next = lines[i + 1];
    const gap = next ? Math.max(400, next.timeMs - line.timeMs) : 4500;

    if (line.words && line.words.length > 0) {
      line.words.forEach((w, wi) => {
        const endAt =
          w.endMs ?? line.words![wi + 1]?.timeMs ?? line.endMs ?? line.timeMs + gap;
        out.push({
          text: w.text,
          lineIdx: i,
          wordIdx: wi,
          start: w.timeMs,
          dur: Math.max(90, endAt - w.timeMs),
        });
      });
      return;
    }

    let span: number;
    if (typeof line.endMs === 'number') {
      span = Math.max(500, line.endMs - line.timeMs);
    } else {
      const syllables = splitLyricWords(line.text).reduce(
        (sum, word) => sum + estimateSyllables(word),
        0,
      );
      const sungEstimate = Math.max(1100, syllables * 520 + 350);
      span = Math.min(gap, sungEstimate);
    }

    const words = splitLyricWords(line.text);
    const weights = words.map((w, wi) => wordWeight(w, wi, words.length));
    const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
    let cursor = line.timeMs;
    words.forEach((text, wi) => {
      const dur = Math.max(90, (span * weights[wi]) / totalWeight);
      out.push({ text, lineIdx: i, wordIdx: wi, start: cursor, dur });
      cursor += dur;
    });
  });
  // A few sources place ad-libs over the following line, so raw source order
  // isn't strictly chronological. Everything downstream assumes sorted starts.
  out.sort(
    (a, b) => a.start - b.start || a.lineIdx - b.lineIdx || a.wordIdx - b.wordIdx,
  );
  return out;
}

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export interface StageTiming {
  words: WordTiming[];
  activeLineIdx: number;
  /** Global flattened word index currently being sung (-1 before start). */
  globalWordIdx: number;
  /** 0..~1.6 phase within the current word (>1 = flown past). */
  wordPhase: number;
  /** Current word index within the active line. */
  lineWordIdx: number;
  /** 0..1 progress through the active line. */
  lineFraction: number;
}

/**
 * Maps a playback position to the word/line being sung.
 *
 * The active line is derived from the active word so the line and highlight can
 * never disagree (a new line used to render with the previous line's last word
 * highlighted for ~150ms).
 */
export function computeTiming(
  lines: LyricLine[],
  words: WordTiming[],
  progress: number,
): StageTiming {
  const wordProgress = progress + WORD_LOOKAHEAD_MS;

  let globalWordIdx = -1;
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (wordProgress >= words[mid].start) {
      globalWordIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const current = globalWordIdx >= 0 ? words[globalWordIdx] : null;

  let activeLineIdx = current ? current.lineIdx : -1;
  if (!current) {
    let lineLo = 0;
    let lineHi = lines.length - 1;
    while (lineLo <= lineHi) {
      const mid = (lineLo + lineHi) >> 1;
      if (progress >= lines[mid].timeMs) {
        activeLineIdx = mid;
        lineLo = mid + 1;
      } else {
        lineHi = mid - 1;
      }
    }
  }

  const wordPhase = current
    ? Math.min(3, (wordProgress - current.start) / current.dur)
    : 0;

  let lineFraction = 0;
  if (activeLineIdx >= 0) {
    const line = lines[activeLineIdx];
    const next = lines[activeLineIdx + 1];
    const end = next ? next.timeMs : line.timeMs + 4500;
    lineFraction = clamp01((progress - line.timeMs) / Math.max(800, end - line.timeMs));
  }

  return {
    words,
    activeLineIdx,
    globalWordIdx,
    wordPhase,
    lineWordIdx: current ? current.wordIdx : -1,
    lineFraction,
  };
}
