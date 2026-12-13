import type { LyricLine, LyricWordTiming } from '../types/nimbus';

/**
 * Parses standard + enhanced LRC.
 *
 * Standard LRC gives one timestamp per line. Enhanced LRC adds inline
 * `<mm:ss.xx>` tags that mark the start of each word, which is the only way a
 * client can follow a singer word-by-word without forced alignment.
 */
export function parseSyncedLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]\s*(.*)/;
  const wordTagRegex = /<(\d{2}):(\d{2})(?:\.(\d{2,3}))?>([^<]*)/g;

  // Some LRC files carry a global [offset:±ms] correction.
  let offsetMs = 0;
  const offsetMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(lrc);
  if (offsetMatch) offsetMs = Number(offsetMatch[1]) || 0;

  for (const raw of lrc.split('\n')) {
    const trimmed = raw.trim();
    if (!trimmed || /^\[offset:/i.test(trimmed)) continue;
    const m = regex.exec(trimmed);
    if (!m) continue;
    const min = Number(m[1]);
    const sec = Number(m[2]);
    const msPart = m[3] ? Number(m[3].padEnd(3, '0')) : 0;
    const timeMs = min * 60000 + sec * 1000 + msPart;
    const rest = m[4];

    // Enhanced LRC: embedded <mm:ss.xx> word tags give true per-word timing.
    const words: LyricWordTiming[] = [];
    let wm: RegExpExecArray | null;
    wordTagRegex.lastIndex = 0;
    while ((wm = wordTagRegex.exec(rest)) !== null) {
      const wMin = Number(wm[1]);
      const wSec = Number(wm[2]);
      const wMs = wm[3] ? Number(wm[3].padEnd(3, '0')) : 0;
      const text = wm[4].trim();
      if (text) {
        words.push({ text, timeMs: wMin * 60000 + wSec * 1000 + wMs });
      }
    }

    if (words.length > 0) {
      lines.push({ timeMs, text: words.map((w) => w.text).join(' '), words });
    } else {
      const text = rest.trim();
      if (text) lines.push({ timeMs, text });
    }
  }

  return finishLines(lines, offsetMs);
}

/** Normalises order and fills in missing end times. */
export function finishLines(lines: LyricLine[], offsetMs = 0): LyricLine[] {
  const sorted = lines
    .map((line) => ({
      ...line,
      timeMs: line.timeMs + offsetMs,
      words: line.words?.map((w) => ({
        ...w,
        timeMs: w.timeMs + offsetMs,
        endMs: typeof w.endMs === 'number' ? w.endMs + offsetMs : undefined,
      })),
    }))
    .sort((a, b) => a.timeMs - b.timeMs);

  for (let i = 0; i < sorted.length; i++) {
    const line = sorted[i];
    const next = sorted[i + 1];
    if (typeof line.endMs !== 'number' || line.endMs <= line.timeMs) {
      line.endMs = next ? next.timeMs : line.timeMs + 4500;
    }
    if (line.words) {
      for (let wi = 0; wi < line.words.length; wi++) {
        const word = line.words[wi];
        if (typeof word.endMs !== 'number' || word.endMs <= word.timeMs) {
          word.endMs = line.words[wi + 1]?.timeMs ?? line.endMs;
        }
      }
    }
  }
  return sorted;
}
