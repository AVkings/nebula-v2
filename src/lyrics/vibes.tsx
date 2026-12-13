import React from 'react';
import type { LyricLine } from '../types/nimbus';
import type { StageTiming } from './timing';

const F = {
  s: "'Playfair Display', serif",
  g: "'Space Grotesk', sans-serif",
  i: 'Inter, sans-serif',
  m: 'ui-monospace, monospace',
};
// name | background | text | accent | font | animation | layout
const ROWS = `Midnight Film|#0d0d0f|#f4efe6|#e8b04b|s|rise|line
Rose Letter|#f7dfe1|#4a1c2b|#d6336c|s|blur|line
Matcha|#dfe8d0|#27361f|#5c8a32|g|pop|line
Lo-fi Desk|#2b2433|#f1e6d8|#ff9e7a|m|rise|stack
Ocean Glass|#08303d|#d9f6f5|#3ee6d2|g|blur|stack
Peach Soda|#ffd9c2|#5a2412|#ff5d2e|g|pop|solo
Ink Poetry|#f3f0e8|#151515|#b3261e|s|blur|solo
Cyber Lime|#070a07|#e7ffe0|#b6ff2e|m|slide|line
Lavender Haze|#d9d0f5|#2a1d52|#6c46d9|s|rise|stack
Cherry Cola|#3a0710|#ffe9e2|#ff3b52|g|slam|solo
Old Money|#10261c|#eee3c6|#c8a24a|s|rise|line
Polaroid|#eee9df|#2d2a26|#2f6fb3|m|tilt|line
Neon Diner|#140a24|#ffe6fb|#ff4fd8|g|pop|solo
Desert Dusk|#4a2418|#ffe4c4|#ff9f45|s|slide|stack
Arctic|#e8f3fa|#0f2a3d|#0077c8|i|blur|line
Vinyl Sleeve|#161412|#f6e7c9|#e4572e|g|tilt|solo
Sticky Note|#ffe866|#1f1a00|#e0245e|g|tilt|line
Terminal|#020804|#9dffb0|#ffffff|m|none|stack
Blush Minimal|#fbf1ee|#3b2b28|#c4705a|i|rise|solo
Royal Night|#141450|#eef0ff|#ffd166|s|slam|line
Street Poster|#e63b1f|#fff6e8|#111111|g|slam|solo
Forest Rain|#0f231f|#d8efe4|#7fd8a4|i|blur|stack
Chrome Pop|#c9ced6|#10131a|#2b35ff|g|slam|line
Sunday Paper|#efe7d6|#222019|#8a5a2b|s|slide|line
Galaxy Diary|#0a0820|#e8e4ff|#9d8cff|s|blur|solo
Bubblegum|#ff9fce|#3b0a2a|#ffffff|g|pop|line
Monochrome|#000000|#ffffff|#ffffff|i|none|solo
Saffron Glow|#3b1a05|#fff0d6|#ffb000|s|rise|solo
Indigo Denim|#1d2f57|#e6ecfa|#ff8a5b|g|slide|line
Paper Moon|#1b1b2a|#f5f1d8|#f5d76e|s|pop|stack`;

export const VIBES = ROWS.split('\n').map((row) => {
  const [name, bg, fg, accent, font, anim, layout] = row.split('|');
  const id = `v-${name.toLowerCase().replace(/[^a-z]+/g, '-')}` as const;
  return { id, name, bg, fg, accent, font: F[font as keyof typeof F], anim, layout };
});

export const VibeStage: React.FC<{
  vibe: (typeof VIBES)[number];
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
  scale: number;
  nonLatin: boolean;
}> = ({ vibe, timing, lines, onSeek, scale, nonLatin }) => {
  const at = Math.max(0, timing.activeLineIdx);
  const line = lines[at];
  const words = line.text.split(/\s+/).filter(Boolean);
  const now = timing.activeLineIdx < 0 ? -1 : timing.lineWordIdx;
  const solo = vibe.layout === 'solo';
  const near = (i: number) =>
    lines[i] && (
      <button type="button" onClick={() => onSeek(lines[i].timeMs)} className="cursor-pointer opacity-55 hover:opacity-100" style={{ fontSize: `${0.45 * scale}em`, minHeight: 32 }}>
        {lines[i].text}
      </button>
    );
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-3 overflow-hidden px-6 text-center font-bold"
      style={{ background: vibe.bg, color: vibe.fg, fontFamily: nonLatin ? undefined : vibe.font, fontSize: 'clamp(22px, min(7cqw, 11cqh), 72px)' }}
    >
      {vibe.layout === 'stack' && near(at - 1)}
      <button
        type="button"
        key={solo ? `${at}-${now}` : at}
        onClick={() => onSeek(line.timeMs)}
        className="max-w-full cursor-pointer leading-tight break-words"
        style={{ fontSize: `${(solo ? 1.6 : 1) * scale}em` }}
      >
        {solo ? (
          <span className={`inline-block vibe-${vibe.anim}`} style={{ color: vibe.accent }}>{words[Math.max(0, now)] ?? line.text}</span>
        ) : (
          words.map((w, i) => (
            <React.Fragment key={i}>
              <span
                className={`inline-block vibe-${vibe.anim}`}
                style={{ color: i === now ? vibe.accent : vibe.fg, opacity: i <= now ? 1 : 0.4, textDecoration: i === now ? 'underline' : undefined, textUnderlineOffset: '0.18em', textDecorationThickness: '0.06em', animationDelay: `${i * 40}ms` }}
              >
                {w}
              </span>{' '}
            </React.Fragment>
          ))
        )}
      </button>
      {vibe.layout === 'stack' && near(at + 1)}
    </div>
  );
};
