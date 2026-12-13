/**
 * Script/language detection for lyric text.
 *
 * A Hindi (Devanagari), Arabic, Japanese or Korean lyric should not be forced
 * through a Latin display font with Latin syllable maths. We detect the
 * dominant script from the lyric text itself and expose the BCP-47 `lang`,
 * text `dir`, and a font stack that actually contains the glyphs — the stage
 * stamps `lang`/`dir` on its container so screen readers pronounce it right
 * and browsers pick the correct shaping/font fallback per glyph.
 */

export interface LyricLanguage {
  /** BCP-47 tag for the `lang` attribute. */
  lang: string;
  dir: 'ltr' | 'rtl';
  /** Font stack (first families that carry the script). */
  fontFamily: string;
  /** True when the text is not plain Latin. */
  nonLatin: boolean;
}

interface ScriptRule {
  lang: string;
  dir: 'ltr' | 'rtl';
  pattern: RegExp;
  fontFamily: string;
}

const RULES: ScriptRule[] = [
  { lang: 'hi', dir: 'ltr', pattern: /[\u0900-\u097F]/, fontFamily: "'Noto Serif Devanagari','Noto Sans Devanagari','Space Grotesk',sans-serif" },
  { lang: 'bn', dir: 'ltr', pattern: /[\u0980-\u09FF]/, fontFamily: "'Noto Sans Bengali','Space Grotesk',sans-serif" },
  { lang: 'pa', dir: 'ltr', pattern: /[\u0A00-\u0A7F]/, fontFamily: "'Noto Sans Gurmukhi','Space Grotesk',sans-serif" },
  { lang: 'gu', dir: 'ltr', pattern: /[\u0A80-\u0AFF]/, fontFamily: "'Noto Sans Gujarati','Space Grotesk',sans-serif" },
  { lang: 'ta', dir: 'ltr', pattern: /[\u0B80-\u0BFF]/, fontFamily: "'Noto Sans Tamil','Space Grotesk',sans-serif" },
  { lang: 'te', dir: 'ltr', pattern: /[\u0C00-\u0C7F]/, fontFamily: "'Noto Sans Telugu','Space Grotesk',sans-serif" },
  { lang: 'kn', dir: 'ltr', pattern: /[\u0C80-\u0CFF]/, fontFamily: "'Noto Sans Kannada','Space Grotesk',sans-serif" },
  { lang: 'ml', dir: 'ltr', pattern: /[\u0D00-\u0D7F]/, fontFamily: "'Noto Sans Malayalam','Space Grotesk',sans-serif" },
  { lang: 'th', dir: 'ltr', pattern: /[\u0E00-\u0E7F]/, fontFamily: "'Noto Sans Thai','Space Grotesk',sans-serif" },
  { lang: 'ar', dir: 'rtl', pattern: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/, fontFamily: "'Noto Naskh Arabic','Noto Sans Arabic','Space Grotesk',sans-serif" },
  { lang: 'he', dir: 'rtl', pattern: /[\u0590-\u05FF\uFB1D-\uFB4F]/, fontFamily: "'Noto Sans Hebrew','Space Grotesk',sans-serif" },
  { lang: 'fa', dir: 'rtl', pattern: /[\u06A0-\u06FF]/, fontFamily: "'Noto Naskh Arabic','Noto Sans Arabic',sans-serif" },
  { lang: 'ko', dir: 'ltr', pattern: /[\uAC00-\uD7AF\u1100-\u11FF]/, fontFamily: "'Noto Sans KR','Space Grotesk',sans-serif" },
  { lang: 'ja', dir: 'ltr', pattern: /[\u3040-\u30FF\u31F0-\u31FF]/, fontFamily: "'Noto Sans JP','Space Grotesk',sans-serif" },
  { lang: 'zh', dir: 'ltr', pattern: /[\u4E00-\u9FFF\u3400-\u4DBF]/, fontFamily: "'Noto Sans SC','Space Grotesk',sans-serif" },
  { lang: 'ru', dir: 'ltr', pattern: /[\u0400-\u04FF]/, fontFamily: "'Noto Sans','Space Grotesk',sans-serif" },
  { lang: 'el', dir: 'ltr', pattern: /[\u0370-\u03FF]/, fontFamily: "'Noto Sans','Space Grotesk',sans-serif" },
];

const LATIN_FONT = "'Space Grotesk','Inter',sans-serif";

/** Detect the dominant script across a set of lyric lines. */
export function detectLyricLanguage(texts: string[]): LyricLanguage {
  const sample = texts.join(' ').slice(0, 4000);
  if (!sample.trim()) return { lang: 'en', dir: 'ltr', fontFamily: LATIN_FONT, nonLatin: false };

  let best: ScriptRule | null = null;
  let bestCount = 0;
  for (const rule of RULES) {
    const count = sample.split(rule.pattern).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = rule;
    }
  }
  const latinCount = sample.split(/[A-Za-z]/).length - 1;
  // Arabic-script `fa` must win over `ar` only when Persian-specific letters show.
  if (best && bestCount >= 4 && bestCount >= latinCount * 0.5) {
    return { lang: best.lang, dir: best.dir, fontFamily: best.fontFamily, nonLatin: true };
  }
  return { lang: 'en', dir: 'ltr', fontFamily: LATIN_FONT, nonLatin: false };
}

const CJK = /[\u3040-\u30FF\u31F0-\u31FF\u4E00-\u9FFF\u3400-\u4DBF\uAC00-\uD7AF]/;

/** True when the text is dominated by scripts written without word spaces. */
export function isSpacelessScript(text: string): boolean {
  const letters = text.replace(/[\s\d.,!?;:'"()[\]{}—–\-]/g, '');
  if (!letters) return false;
  const cjk = letters.split(CJK).length - 1;
  return cjk / letters.length > 0.6;
}
