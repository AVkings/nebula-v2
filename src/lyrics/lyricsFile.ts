import type { LyricLine } from '../types/nimbus';
import { finishLines } from './lrc';

/**
 * LRCLIB now ships a word-synced "lyricsfile" (YAML) for records it can align
 * (`hasWordSync: true`). It carries a true `end_ms` for every line — and often
 * for every word — which is exactly what removes the "words rush at the end of
 * the line" artefact of evenly divided LRC lines.
 *
 * The document is a fixed, shallow shape, so a tiny purpose-built reader is
 * safer than pulling in a YAML dependency:
 *
 *   lines:
 *   - text: "I've been tryna call "
 *     start_ms: 27139
 *     end_ms: 28198
 *     words:
 *     - text: 'I''ve '
 *       start_ms: 27139
 *       end_ms: 27320
 */
function unquote(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
      .replace(/\\\\/g, '\\');
  }
  return value;
}

function textFrom(row: string): string | null {
  const idx = row.indexOf('text:');
  if (idx < 0) return null;
  return unquote(row.slice(idx + 'text:'.length));
}

interface RawWord {
  text: string;
  timeMs: number;
  endMs?: number;
}

/**
 * Word-sync aligners sometimes split a word into syllables ("e" + "nough",
 * "may" + "be"). Those fragments must be re-joined or the giant-word themes
 * display stray syllables. Boundaries are recoverable from the raw spacing:
 * tokens only carry a trailing space when they end a real word.
 */
function mergeWordFragments(raw: RawWord[]): RawWord[] {
  const out: RawWord[] = [];
  let buffer: RawWord | null = null;

  // Fragments (no trailing space) belong to the same word in Latin and in
  // Indic/Arabic/etc. scripts alike. Spaceless CJK characters are each their
  // own timed unit, so never merge those.
  const isCjk = (value: string) => /[\u3040-\u30FF\u31F0-\u31FF\u4E00-\u9FFF\u3400-\u4DBF]/.test(value);

  for (const token of raw) {
    if (!buffer) {
      buffer = { ...token };
    } else if (
      !isCjk(buffer.text) &&
      !isCjk(token.text) &&
      !/\s$/.test(buffer.text) &&
      buffer.text.trim().length < 24
    ) {
      buffer.text += token.text;
      buffer.endMs = token.endMs ?? buffer.endMs;
    } else {
      out.push(buffer);
      buffer = { ...token };
    }

    const closesWord = /\s$/.test(token.text) || /[.!?,;:…]$/.test(token.text.trim());
    if (closesWord && buffer) {
      out.push(buffer);
      buffer = null;
    }
  }
  if (buffer) out.push(buffer);

  return out
    .map((w) => ({ ...w, text: w.text.replace(/\s+/g, ' ').trim() }))
    .filter((w) => w.text.length > 0);
}

export function parseLyricsFile(raw: string | null | undefined): LyricLine[] {
  if (!raw || !raw.includes('lines:')) return [];

  const out: LyricLine[] = [];
  let inLines = false;
  let line: LyricLine | null = null;
  let word: { text: string; timeMs: number; endMs?: number } | null = null;

  const commitWord = () => {
    if (line && word && word.text.trim()) {
      (line.words ||= []).push({
        text: word.text,
        timeMs: word.timeMs,
        endMs: word.endMs,
      });
    }
    word = null;
  };
  const commitLine = () => {
    commitWord();
    if (line && line.text.trim()) {
      if (line.words) line.words = mergeWordFragments(line.words);
      out.push(line);
    }
    line = null;
  };

  for (const row of raw.split(/\r?\n/)) {
    if (!inLines) {
      if (/^lines:\s*$/.test(row)) inLines = true;
      continue;
    }
    // A new top-level key ends the lines section.
    if (/^[A-Za-z_][\w-]*:\s*/.test(row)) break;

    // Line bullet: "- text: ..."
    if (/^- \s*text:/.test(row)) {
      commitLine();
      line = {
        text: textFrom(row) ?? '',
        timeMs: 0,
        words: undefined,
      };
      continue;
    }

    // Word bullet: "  - text: ..."
    if (/^ {2}- \s*text:/.test(row)) {
      commitWord();
      word = { text: textFrom(row) ?? '', timeMs: 0 };
      continue;
    }

    // Word timing fields (4-space indent).
    const wordTiming = /^ {4}(start_ms|end_ms):\s*(\d+)/.exec(row);
    if (wordTiming && word) {
      if (wordTiming[1] === 'start_ms') word.timeMs = Number(wordTiming[2]);
      else word.endMs = Number(wordTiming[2]);
      continue;
    }

    // Line timing fields (2-space indent).
    const lineTiming = /^ {2}(start_ms|end_ms):\s*(\d+)/.exec(row);
    if (lineTiming && line) {
      if (lineTiming[1] === 'start_ms') line.timeMs = Number(lineTiming[2]);
      else line.endMs = Number(lineTiming[2]);
      continue;
    }

    // Preserve multi-line plain text continuation if it ever appears.
    if (/^ {4}\S/.test(row) && line && !line.words && line.text) {
      line.text += ` ${unquote(row)}`;
    }
  }
  commitLine();

  return finishLines(out);
}
