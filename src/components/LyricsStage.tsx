import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { VIBES, VibeStage } from '../lyrics/vibes';
import { useLyricA11y } from '../lyrics/a11y';
import { detectSongMood, MOOD_LOOK } from '../lyrics/songMood';
import type { LyricLine, LyricThemeId } from '../types/nimbus';
import { LYRIC_THEMES, getLyricTheme } from '../lyrics/lyricThemes';
import { parseSyncedLrc } from '../lyrics/lrc';
import {
  clamp01,
  computeTiming,
  flattenWords,
  splitLyricWords,
  type StageTiming,
} from '../lyrics/timing';
import { detectLyricLanguage } from '../lyrics/language';
import { passageSeed, passageWindow } from '../lyrics/passages';

// Re-exported for callers that only need the raw LRC parser.
export { parseSyncedLrc };

/**
 * Smoothly interpolates playback position between the player's ~350ms
 * updates so continuous animations (tunnel zoom, highlights) glide
 * instead of stepping. Snaps on seek (>1.2s discrepancy).
 */
function useSmoothProgress(progressMs: number, isPlaying: boolean): number {
  const [displayMs, setDisplayMs] = useState(progressMs);
  // Anchor the clock to every authoritative position report. The rAF loop
  // extrapolates from that anchor, so slow drift (buffering, seek latency,
  // tab throttling) is corrected instead of accumulating — a display that
  // quietly runs 1s ahead shows the *last* word of a line while the first one
  // is being sung.
  const anchorRef = useRef({ base: progressMs, at: performance.now() });

  useEffect(() => {
    anchorRef.current = { base: progressMs, at: performance.now() };
    setDisplayMs((prev) => (Math.abs(prev - progressMs) > 650 ? progressMs : prev));
  }, [progressMs]);

  useEffect(() => {
    if (!isPlaying) {
      anchorRef.current = { base: progressMs, at: performance.now() };
      setDisplayMs(progressMs);
      return;
    }
    let raf = 0;
    const loop = () => {
      const anchor = anchorRef.current;
      // Absolute interpolation from the latest authoritative report: every
      // frame lands exactly on the audio clock, so it can never run ahead of
      // (or lag behind) the singer. Small report-boundary jitter is invisible
      // at 60fps; real seeks are snapped by the effect above.
      setDisplayMs(anchor.base + (performance.now() - anchor.at));
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [isPlaying, progressMs]);

  return displayMs;
}


/* ------------------------------- Tunnel ------------------------------- */

const TunnelWord: React.FC<{
  text: string;
  scale: number;
  blurPx: number;
  opacity: number;
  color?: string;
  fontSize: string;
  fontWeight?: number;
}> = ({ text, scale, blurPx, opacity, color = '#ffffff', fontSize, fontWeight = 700 }) => (
  <div
    aria-hidden="true"
    className="font-display whitespace-nowrap"
    style={{
      fontSize,
      fontWeight,
      color,
      opacity,
      transform: `scale(${scale})`,
      filter: blurPx > 0.1 ? `blur(${blurPx}px)` : undefined,
      lineHeight: 1.05,
      letterSpacing: '-0.02em',
    }}
  >
    {text}
  </div>
);

const TunnelRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { words, globalWordIdx, wordPhase } = timing;
  const current = globalWordIdx >= 0 ? words[globalWordIdx] : words[0];
  if (!current) return null;
  const gi = Math.max(0, globalWordIdx);
  const inIntro = globalWordIdx < 0; // instrumental intro before the first word
  const phase = Math.max(0, wordPhase);
  const ease = 1 - Math.pow(1 - clamp01(phase), 3);
  let scale = 0.42 + ease * 0.95;
  if (phase > 1) scale += (phase - 1) * 1.15;
  let blurPx =
    phase < 0.15 ? (0.15 - phase) * 80 : phase > 1 ? Math.min(14, (phase - 1) * 16) : 0;
  let opacity = phase > 1.3 ? Math.max(0, 1 - (phase - 1.3) / 0.3) : 1;
  if (inIntro) {
    // First word waits in the distance — small but readable, gently pulsing.
    scale = 0.55;
    blurPx = 2.5;
    opacity = 0.75;
  }

  const prev1 = words[gi - 1];
  const prev2 = words[gi - 2];
  const next = words[gi + 1];
  const activeLineText = lines[current.lineIdx]?.text ?? '';
  const nextLineText = lines[current.lineIdx + 1]?.text ?? '';
  const nextGap = next ? next.start - (current.start + current.dur) : Infinity;
  const idle = !inIntro && phase >= 1 && nextGap > 1200;

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden"
      onClick={() => {
        const target = words[gi + 1];
        if (target) onSeek(target.start);
      }}
      role="button"
      aria-label="Seek to next word"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSeek(current.start);
      }}
    >
      {/* Converging light trails rushing from the vanishing point,
          like the streaks in the reference video */}
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
        {[-42, -24, -9, 9, 24, 42].map((deg, i) => (
          <div
            key={i}
            className="absolute top-[44%] left-1/2 w-[2px] rounded-full bg-white"
            style={{
              height: '52%',
              transform: `translateX(-50%) rotate(${deg}deg) scaleY(${0.45 + clamp01(phase) * 0.75})`,
              transformOrigin: 'top center',
              opacity: 0.05 + (i % 3) * 0.035,
              filter: 'blur(1px)',
            }}
          />
        ))}
        {/* Sparse stars */}
        {[
          [12, 18], [28, 66], [44, 12], [63, 24], [78, 58], [88, 16],
          [18, 82], [36, 38], [70, 80], [55, 70], [8, 46], [92, 42],
        ].map(([x, y], i) => (
          <span
            key={i}
            className="absolute h-[2px] w-[2px] rounded-full bg-white"
            style={{ left: `${x}%`, top: `${y}%`, opacity: 0.25 + (i % 4) * 0.12 }}
          />
        ))}
      </div>

      <div
        className="relative flex flex-col items-center"
        style={{ display: idle ? 'none' : undefined }}
      >
        {prev2 && (
          <div style={{ transform: 'translateY(-6px)' }}>
            <TunnelWord
              text={prev2.text}
              scale={1}
              blurPx={2}
              opacity={0.3}
              color="#a3e635"
              fontSize="clamp(15px,4cqw,24px)"
              fontWeight={600}
            />
          </div>
        )}
        {prev1 && (
          <div style={{ transform: 'translateY(-2px)' }}>
            <TunnelWord
              text={prev1.text}
              scale={1}
              blurPx={1}
              opacity={0.55}
              color="#bef264"
              fontSize="clamp(19px,5cqw,30px)"
              fontWeight={600}
            />
          </div>
        )}

        <div className="relative mt-3 flex items-center justify-center">
          {/* Flat-colour glow behind the sung word (blur, not a gradient) */}
          <div
            aria-hidden="true"
            className="animate-lyric-pulse pointer-events-none absolute h-[24cqw] w-[58cqw] rounded-full"
            style={{ backgroundColor: '#84cc16', opacity: 0.06, filter: 'blur(44px)' }}
          />
          {/* Motion-trail ghosts while the word rushes in */}
          {phase < 0.75 &&
            [1, 2, 3].map((k) => (
              <div key={k} className="absolute inset-0 flex items-center justify-center">
                <TunnelWord
                  text={current.text}
                  scale={scale * (1 - 0.13 * k)}
                  blurPx={blurPx + 2 * k}
                  opacity={0.3 / k}
                  fontSize="clamp(38px,min(17cqw,30cqh),150px)"
                />
              </div>
            ))}
          <TunnelWord
            text={current.text}
            scale={scale}
            blurPx={blurPx}
            opacity={opacity}
            fontSize="clamp(38px,min(17cqw,30cqh),150px)"
          />
        </div>

        <div className="mt-4">
          {next ? (
            <TunnelWord
              text={next.text}
              scale={1}
              blurPx={4}
              opacity={0.4}
              fontSize="clamp(17px,4.5cqw,26px)"
              fontWeight={600}
            />
          ) : (
            <span className="text-transparent">·</span>
          )}
        </div>
      </div>

      <div className="absolute inset-x-6 bottom-4 truncate text-center text-sm text-white/30">
        {activeLineText}
      </div>

      {/* During an instrumental gap the departing word is gone — preview the
          next line in the distance so the tunnel never reads as broken. */}
      {idle && nextLineText && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center px-10"
        >
          <p className="max-w-[26ch] text-center text-[clamp(16px,4.6cqw,30px)] leading-snug font-semibold text-white/25">
            {nextLineText}
          </p>
        </div>
      )}
    </div>
  );
};

/* ------------------------------ Blue Wall ----------------------------- */

const WallRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx } = timing;
  const active = lines[activeLineIdx];
  const prev = lines[activeLineIdx - 1];
  const next = lines[activeLineIdx + 1];
  const words = active ? splitLyricWords(active.text) : [];
  const wc = words.length;
  const fontSize =
    wc <= 1
      ? 'clamp(64px,26cqw,210px)'
      : wc <= 3
        ? 'clamp(40px,15cqw,130px)'
        : wc <= 6
          ? 'clamp(30px,10.5cqw,92px)'
          : 'clamp(24px,7cqw,64px)';

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-8 text-center">
      {prev && (
        <div aria-hidden="true" className="max-w-3xl text-xl font-bold text-[#d7f527]/30 sm:text-2xl">
          {prev.text}
        </div>
      )}

      {active ? (
        <button
          type="button"
          className="max-w-5xl cursor-pointer leading-[1.05] font-extrabold text-[#d7f527] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d7f527]"
          style={{ fontSize }}
          aria-label={`Seek to line: ${active.text}`}
          onClick={() => onSeek(active.timeMs)}
        >
          {words.map((word, wi) => {
            const isCurrent = wi === lineWordIdx;
            const isDone = lineWordIdx >= 0 && wi < lineWordIdx;
            return (
              <React.Fragment key={`${active.timeMs}-${wi}`}>
                <span
                  className={`inline-block ${
                    isCurrent ? 'animate-wall-pop' : ''
                  } ${!isDone && !isCurrent ? 'opacity-20' : ''}`}
                >
                  {word}
                </span>{' '}
              </React.Fragment>
            );
          })}
        </button>
      ) : (
        <p className="text-xl font-bold text-[#d7f527]/50">…</p>
      )}

      {next && (
        <div aria-hidden="true" className="max-w-3xl text-lg font-bold text-[#d7f527]/45 sm:text-xl">
          {next.text}
        </div>
      )}
    </div>
  );
};

/* ----------------------------- Yellow Word ---------------------------- */

const FittedWord: React.FC<{ word: string }> = ({ word }) => (
  <svg
    viewBox="0 0 1000 300"
    className="h-auto w-full"
    role="img"
    aria-label={word}
  >
    <text
      x="50%"
      y="54%"
      textAnchor="middle"
      dominantBaseline="middle"
      textLength={930}
      lengthAdjust="spacingAndGlyphs"
      style={{
        fontFamily: "'Space Grotesk','Noto Sans Devanagari','Noto Sans Arabic','Noto Sans JP','Noto Sans KR','Noto Sans SC','Noto Sans',sans-serif",
        fontWeight: 800,
        fontSize: word.length <= 3 ? 290 : word.length <= 6 ? 250 : 205,
        letterSpacing: '-4px',
      }}
      fill="#1e40af"
    >
      {word}
    </text>
  </svg>
);

const WordwallRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const { words, globalWordIdx } = timing;
  const gi = Math.max(0, globalWordIdx);
  const current = words[gi] ?? words[0];
  const prev = words[gi - 1];
  const next = words[gi + 1];
  if (!current) return null;

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center px-4 pb-[14cqh]"
      onClick={() => {
        const target = words[gi + 1];
        if (target) onSeek(target.start);
      }}
      role="button"
      aria-label="Seek to next word"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSeek(current.start);
      }}
    >
      {prev && (
        <span className="absolute top-4 left-5 text-sm font-bold text-[#1e40af]/50 lowercase">
          {prev.text}
        </span>
      )}
      {next && (
        <span className="absolute right-5 bottom-4 text-sm font-bold text-[#1e40af]/50 lowercase">
          {next.text}
        </span>
      )}

      {prev && (
        <div
          key={`ghost-${gi - 1}`}
          className="animate-ghost-exit pointer-events-none absolute inset-0 flex items-center justify-center px-6"
        >
          <div style={{ width: 'min(94cqw, 250cqh)' }}>
            <FittedWord word={prev.text} />
          </div>
        </div>
      )}
      <div key={`word-${gi}`} className="animate-settle-in flex w-full justify-center px-[2cqw]">
        <div className="relative" style={{ width: 'min(96cqw, 250cqh)' }}>
          {/* Offset echo for depth (flat fill, low opacity) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 translate-x-[10px] translate-y-[12px] opacity-[0.09]"
          >
            <FittedWord word={current.text} />
          </div>
          <FittedWord word={current.text} />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------- Book -------------------------------- */

// Decorative prose is dealt from a shuffled, per-track deck (see
// lyrics/passages.ts): six fresh passages per page, no repeats until the
// whole pool has been read — unlike the old 12-sentence cycle.
const BookRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
  hindi?: boolean;
  seed?: number;
}> = ({ timing, lines, onSeek, hindi = false, seed = 1 }) => {
  const { activeLineIdx, lineWordIdx } = timing;
  const active = lines[activeLineIdx];
  const pageGroup = Math.max(0, Math.floor(activeLineIdx / 2));
  const pagePassages = useMemo(
    () => passageWindow(pageGroup * 6, 7, seed, hindi),
    [pageGroup, seed, hindi],
  );
  const above = pagePassages.slice(0, 2);
  const below = pagePassages.slice(3, 5);
  const words = active ? splitLyricWords(active.text) : [];

  const proseLine = (text: string, dist: number, key: string) => (
    <p
      key={key}
      aria-hidden="true"
      className="font-serif leading-relaxed text-[#33506e]"
      style={{
        fontSize: 'clamp(11px, min(2.2cqw, 3.4cqh), 16px)',
        filter: `blur(${Math.min(3, dist * 0.9)}px)`,
        opacity: Math.max(0.35, 0.85 - dist * 0.18),
      }}
    >
      {text}
    </p>
  );

  return (
    <div className="flex h-full items-center justify-center px-6 py-8 sm:px-10">
      <div
        key={pageGroup}
        className="animate-page-flip flex w-full max-w-3xl flex-col gap-3"
      >
        {above.map((s, i) => proseLine(s, 3 - i, `above-${i}`))}
        {active ? (
          <button
            type="button"
            className="cursor-pointer py-1 text-left font-serif leading-relaxed font-bold text-[#16283f] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#16283f]"
            style={{ fontSize: 'clamp(16px, min(3.4cqw, 5.2cqh), 26px)' }}
            aria-label={`Seek to line: ${active.text}`}
            onClick={() => onSeek(active.timeMs)}
          >
            {words.map((word, wi) => {
              const sung = lineWordIdx < 0 ? false : wi <= lineWordIdx;
              return (
                <React.Fragment key={`${active.timeMs}-${wi}`}>
                  <span
                    className={
                      sung
                        ? 'rounded-[2px] bg-[#ffd60a] px-1 font-black shadow-[0_2px_0_rgba(22,40,63,0.35)] box-decoration-clone'
                        : ''
                    }
                  >
                    {word}
                  </span>{' '}
                </React.Fragment>
              );
            })}
          </button>
        ) : (
          proseLine(pagePassages[6] ?? '…', 1, 'rest')
        )}
        {below.map((s, i) => proseLine(s, i + 1, `below-${i}`))}
      </div>
    </div>
  );
};

/* ----------------------------- Serif Slam ----------------------------- */

const SerifRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx } = timing;
  const active = lines[activeLineIdx];
  const prev = lines[activeLineIdx - 1];
  const dark = activeLineIdx % 2 === 1;
  const words = active ? splitLyricWords(active.text) : [];
  const shown = words.filter((_, wi) => lineWordIdx < 0 || wi <= lineWordIdx);
  // Fit the WHOLE stacked line inside the stage (fullscreen too): size falls
  // with word count, capped by stage height via cqh so long lines shrink
  // instead of spilling off-screen.
  const wc = Math.max(1, words.length || (lines[0] ? splitLyricWords(lines[0].text).length : 1));
  const slamSize =
    wc <= 2
      ? 'clamp(38px, min(18cqw, 22cqh), 140px)'
      : wc <= 4
        ? 'clamp(30px, min(11cqw, 13cqh), 100px)'
        : wc <= 6
          ? 'clamp(24px, min(8cqw, 9.5cqh), 74px)'
          : wc <= 9
            ? 'clamp(19px, min(6cqw, 7.5cqh), 54px)'
            : 'clamp(15px, min(4.2cqw, 5.5cqh), 40px)';

  return (
    <div
      className="flex h-full flex-col justify-center px-6 pb-[16cqh] transition-colors duration-500 sm:px-10"
      style={{ backgroundColor: dark ? '#111110' : '#f2efe7' }}
    >
      <div className="mx-auto w-full max-w-3xl">
        {prev && (
          <div
            className={`mb-5 truncate font-serif-display text-lg ${
              dark ? 'text-white/25' : 'text-[#141310]/30'
            }`}
          >
            {prev.text}
          </div>
        )}
        {active ? (
          <button
            type="button"
            onClick={() => onSeek(active.timeMs)}
            className="block w-full cursor-pointer text-left"
            aria-label={`Seek to ${active.text}`}
          >

            {shown.map((word, wi) => (
              <div
                key={`${active.timeMs}-${wi}`}
                className={`animate-slam-in font-serif-display leading-[0.98] font-extrabold uppercase ${
                  dark ? 'text-[#f2efe7]' : 'text-[#141310]'
                } ${wi === lineWordIdx ? 'scale-[1.02]' : 'opacity-85'}`}
                style={{ fontSize: slamSize, letterSpacing: '-0.01em' }}
              >
                {word}
              </div>
            ))}
          </button>
        ) : (
          // Intro: preview the first line, waiting faded on the page.
          <div>
            {(lines[0] ? splitLyricWords(lines[0].text) : []).map((word, wi) => (
              <div
                key={wi}
                className={`font-serif-display leading-[0.98] font-extrabold uppercase ${
                  dark ? 'text-white/30' : 'text-[#141310]/30'
                }`}
                style={{ fontSize: slamSize, letterSpacing: '-0.01em' }}
              >
                {word}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------ Soft Trail ---------------------------- */

const TrailRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { words, globalWordIdx, wordPhase, activeLineIdx } = timing;
  if (words.length === 0) return null;
  const gi = Math.max(0, globalWordIdx);
  const current = words[gi];
  // Continuous float position of the singer along the whole word stream.
  // Every word's screen position is derived from it, so words glide along
  // the trail as the singer advances — sung words drift off to the left,
  // upcoming words stream in from the right, across line boundaries too.
  // Nothing ever respawns at a new layout position.
  const cf = globalWordIdx < 0 ? -0.6 : gi + clamp01(wordPhase);
  const SPACING = 15; // % of stage width per word-step
  const xFor = (idxF: number) => 50 + (idxF - cf) * SPACING;
  const yFor = (idxF: number) => 50 + Math.sin(idxF * 0.85 - cf * 0.45) * 13;

  const curvePath = (x0: number, x1: number) => {
    const pts: string[] = [];
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps;
      const idxF = cf + (x - 50) / SPACING;
      const y = yFor(idxF);
      pts.push(`${s === 0 ? 'M' : 'L'}${x.toFixed(1)},${((y / 100) * 62).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const visible = words
    .map((w, idx) => ({ w, idx, d: idx - cf }))
    .filter(({ idx }) => idx >= gi - 6 && idx <= gi + 8);

  const prevLine = lines[activeLineIdx - 1];
  const nextLine = lines[activeLineIdx + 1];

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      onClick={() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
        else onSeek(current.start);
      }}
      role="button"
      aria-label="Seek to next word"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSeek(current.start);
      }}
    >
      {globalWordIdx >= 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden font-serif text-[32cqh] leading-none font-bold whitespace-nowrap text-[#64748b]/[0.10] italic select-none"
        >
          {current.text}
        </div>
      )}

      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 62" preserveAspectRatio="none">
        <path d={curvePath(0, 100)} fill="none" stroke="#94a3b8" strokeWidth="0.45" strokeDasharray="1.6 1.3" opacity="0.5" />
        <path d={curvePath(0, 50)} fill="none" stroke="#d97706" strokeWidth="0.9" opacity="0.9" />
      </svg>

      {visible.map(({ w, idx, d }) => {
        const isCurrent = idx === gi && globalWordIdx >= 0;
        const opacity = isCurrent ? 1 : Math.max(0, 1 - Math.abs(d) / 4.4);
        if (opacity <= 0.02) return null;
        const sung = d < -0.15;
        return (
          <span
            key={`${w.start}-${idx}`}
            aria-hidden="true"
            className="absolute max-w-[32cqw] -translate-x-1/2 -translate-y-1/2 truncate whitespace-nowrap"
            style={{
              left: `${xFor(idx)}%`,
              top: `${yFor(idx)}%`,
              opacity,
              zIndex: isCurrent ? 20 : 10,
              transform: `translate(-50%,-50%) scale(${isCurrent ? 1.35 : 1})`,
            }}
          >
            <span
              className={`font-serif italic ${
                isCurrent
                  ? 'font-bold text-[#1e293b]'
                  : sung
                    ? 'font-semibold text-[#d97706]'
                    : 'text-[#64748b]'
              }`}
              style={{
                fontSize: isCurrent
                  ? 'clamp(26px, min(6cqw, 9cqh), 60px)'
                  : sung
                    ? 'clamp(13px, 2.4cqw, 19px)'
                    : 'clamp(12px, 2.1cqw, 17px)',
              }}
            >
              {w.text}
            </span>
          </span>
        );
      })}

      {prevLine && (
        <p aria-hidden="true" className="absolute top-[6%] left-1/2 max-w-md -translate-x-1/2 truncate font-serif text-sm text-[#64748b]/45 italic">
          {prevLine.text}
        </p>
      )}
      {nextLine && (
        <p aria-hidden="true" className="absolute right-[5%] bottom-[5%] max-w-[46%] truncate text-right font-serif text-sm text-[#64748b]/50 italic">
          {nextLine.text}
        </p>
      )}
      <span className="sr-only">{current.text}</span>
    </div>
  );
};


/* --------------------------- Shared helpers --------------------------- */

const currentAt = (timing: StageTiming) =>
  timing.globalWordIdx >= 0 ? timing.words[timing.globalWordIdx] : timing.words[0];

const SEEK_NEXT_LABEL = 'Seek to next word';

const seekBoxProps = (onSeekWord: () => void, label: string) => ({
  onClick: onSeekWord,
  role: 'button' as const,
  'aria-label': label,
  tabIndex: 0,
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') onSeekWord();
  },
});

/* ----------------------------- Cozy Rocket ---------------------------- */

const COZY_ROCKET_SVG: React.FC<{ flame: number }> = ({ flame }) => (
  <svg viewBox="0 0 120 168" className="h-[30cqh] max-h-52 min-h-24 w-auto" aria-hidden="true">
    {/* exhaust flame */}
    <polygon points="48,138 60,168 72,138" fill="#f97316" opacity={0.45 + flame * 0.55} />
    <polygon points="53,138 60,156 67,138" fill="#fde68a" />
    {/* fins (faceted) */}
    <polygon points="44,104 12,148 46,140" fill="#b91c1c" />
    <polygon points="44,104 26,130 46,140" fill="#ef4444" />
    <polygon points="76,104 108,148 74,140" fill="#b91c1c" />
    <polygon points="76,104 94,130 74,140" fill="#ef4444" />
    {/* body with chrome facets: light / mid / shade */}
    <polygon points="60,4 38,44 44,122 60,122" fill="#f4f8fc" />
    <polygon points="60,4 82,44 76,122 60,122" fill="#aebfd2" />
    <polygon points="60,4 72,26 48,26" fill="#dc2626" />
    <polygon points="48,26 72,26 76,52 44,52" fill="#fee2e2" opacity="0.85" />
    {/* window */}
    <circle cx="60" cy="70" r="14" fill="#7dd3fc" stroke="#475569" strokeWidth="5" />
    <circle cx="55" cy="65" r="4.5" fill="#e0f2fe" />
    {/* stripe + rivets */}
    <polygon points="43,96 77,96 76,110 44,110" fill="#f59e0b" />
    <circle cx="50" cy="126" r="2.4" fill="#64748b" />
    <circle cx="60" cy="128" r="2.4" fill="#64748b" />
    <circle cx="70" cy="126" r="2.4" fill="#64748b" />
    <polygon points="44,122 76,122 74,140 46,140" fill="#334155" />
  </svg>
);

const RocketRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase, lineFraction } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);
  const f = clamp01(lineFraction);
  // The rocket launches near the viewer and flies away up-right across the
  // line, shrinking into the distance; stars stream past the camera.
  const rocketX = 15 + f * 32;
  const rocketY = 36 - f * 16;
  const rocketScale = 1 - f * 0.5;
  const prev = words[gi - 1];
  const next = words[gi + 1];

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
        else onSeek(current.start);
      }, SEEK_NEXT_LABEL)}
    >
      {/* Stars rushing past the camera from the vanishing point */}
      <div aria-hidden="true" className="absolute inset-0">
        {Array.from({ length: 22 }).map((_, i) => {
          const ang = seeded(i, 51) * 360;
          const prog = (seeded(i, 52) + phase * 0.55 + f * 0.3) % 1;
          const dist = 6 + prog * 52;
          return (
            <span
              key={i}
              className="absolute h-[9cqw] w-[2px] rounded-full bg-white"
              style={{
                left: '42%',
                top: '30%',
                opacity: 0.1 + prog * 0.5,
                transform: `translate(-50%,-50%) rotate(${ang}deg) translateY(-${dist}cqw) scaleY(${0.5 + prog * 1.3})`,
              }}
            />
          );
        })}
        {/* distant moon */}
        <span className="absolute top-[10%] right-[8%] h-[7cqw] w-[7cqw] max-h-16 max-w-16 min-h-8 min-w-8 rounded-full bg-[#ece5c8]" />
      </div>

      {/* Rocket slanting away into space */}
      <div
        aria-hidden="true"
        className="absolute z-10"
        style={{
          left: `${rocketX}%`,
          top: `${rocketY}%`,
          transform: `translate(-50%,-50%) rotate(${-34 + f * 12}deg) scale(${rocketScale})`,
        }}
      >
        <COZY_ROCKET_SVG flame={phase} />
      </div>

      {/* Lyrics below the flight path, beside the rocket's journey */}
      <div className="absolute inset-x-[6%] bottom-[6%] text-center">
        {prev && (
          <p aria-hidden="true" className="mb-1 truncate text-base font-bold text-[#a3e635]/60 sm:text-lg">
            {prev.text}
          </p>
        )}
        <p
          key={`rocket-word-${gi}`}
          className="animate-word-pop font-display text-[clamp(34px,min(10cqw,14cqh),104px)] leading-[1.02] font-extrabold break-words text-white"
        >
          {current.text}
        </p>
        {next && (
          <p aria-hidden="true" className="mt-2 truncate text-base font-bold text-white/45 sm:text-lg">
            {next.text}
          </p>
        )}
        <p className="mx-auto mt-2 max-w-xl truncate text-sm font-semibold text-white/40">
          {lines[current.lineIdx]?.text ?? ''}
        </p>
      </div>
    </div>
  );
};

/* -------------------------- Low Poly (faceted text) ------------------- */

const LOWPOLY_TEXT_SHADES = ['#7dd3fc', '#38bdf8', '#0ea5e9', '#2563eb', '#60a5fa', '#1d4ed8', '#93c5fd'];

const LowPolyWord: React.FC<{ word: string; seedKey: number }> = ({ word, seedKey }) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `lpclip-${uid}`;
  const facets = useMemo(() => {
    const out: Array<{ points: string; fill: string; opacity: number }> = [];
    const cw = 58;
    const ch = 48;
    for (let y = 0; y < 300; y += ch) {
      for (let x = 0; x < 1000; x += cw) {
        const n = out.length;
        const diag = (Math.floor(x / cw) + Math.floor(y / ch)) % 2 === 0;
        const tris = diag
          ? [
              `${x},${y} ${x + cw},${y} ${x},${y + ch}`,
              `${x + cw},${y} ${x + cw},${y + ch} ${x},${y + ch}`,
            ]
          : [
              `${x},${y} ${x + cw},${y} ${x + cw},${y + ch}`,
              `${x},${y} ${x + cw},${y + ch} ${x},${y + ch}`,
            ];
        tris.forEach((points) => {
          const k = out.length;
          out.push({
            points,
            fill:
              (k * 17 + seedKey * 31) % 23 === 0
                ? '#d7f527'
                : (k * 11 + seedKey * 7) % 9 === 0
                  ? '#e0f2fe'
                  : LOWPOLY_TEXT_SHADES[(k * 7 + seedKey * 3) % LOWPOLY_TEXT_SHADES.length],
            opacity: 0.9 + seeded(n, seedKey % 97) * 0.1,
          });
        });
      }
    }
    return out;
  }, [seedKey]);

  const fontSize = word.length <= 4 ? 252 : word.length <= 7 ? 212 : 168;
  const fontFamily =
    "'Space Grotesk','Noto Sans Devanagari','Noto Sans Arabic','Noto Sans JP','Noto Sans KR','Noto Sans SC','Noto Sans',sans-serif";

  return (
    <svg viewBox="0 0 1000 300" className="h-auto w-full" role="img" aria-label={word}>
      <defs>
        <clipPath id={clipId}>
          <text
            x="500"
            y="152"
            textAnchor="middle"
            dominantBaseline="middle"
            textLength={930}
            lengthAdjust="spacingAndGlyphs"
            style={{ fontFamily, fontWeight: 800, fontSize, letterSpacing: '-4px' }}
          >
            {word}
          </text>
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {facets.map((facet, i) => (
          <polygon key={i} points={facet.points} fill={facet.fill} opacity={facet.opacity} />
        ))}
        <text
          x="500"
          y="152"
          textAnchor="middle"
          dominantBaseline="middle"
          textLength={930}
          lengthAdjust="spacingAndGlyphs"
          fill="none"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="3"
          style={{ fontFamily, fontWeight: 800, fontSize, letterSpacing: '-4px' }}
        >
          {word}
        </text>
      </g>
    </svg>
  );
};

const LowPolyRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx } = timing;
  const gi = Math.max(0, globalWordIdx);
  const hillPoints = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 10; i++) {
      pts.push(`${i * 10},${(56 - seeded(i, 61) * 14).toFixed(1)}`);
    }
    return `${pts.join(' ')} 100,62 0,62`;
  }, []);

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {/* Faceted hills along the bottom */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 62" preserveAspectRatio="none">
        <polygon points={hillPoints} fill="#0f1f3a" />
        <polygon points="0,62 20,50 40,62" fill="#16294c" />
        <polygon points="35,62 55,47 75,62" fill="#13263f" />
        <polygon points="70,62 88,51 100,62" fill="#1b3054" />
      </svg>
      {words[gi - 1] && (
        <span aria-hidden="true" className="absolute top-4 left-5 text-sm font-bold text-white/50">
          {words[gi - 1].text}
        </span>
      )}
      {words[gi + 1] && (
        <span aria-hidden="true" className="absolute right-5 bottom-4 text-sm font-bold text-white/50">
          {words[gi + 1].text}
        </span>
      )}
      <div className="relative flex h-full flex-col items-center justify-center px-[4cqw]">
        <div key={`lowpoly-${gi}`} className="animate-settle-in" style={{ width: 'min(94cqw, 250cqh)' }}>
          <LowPolyWord word={current.text} seedKey={gi} />
        </div>
        <p className="mt-3 max-w-xl truncate text-center text-sm font-semibold text-white/60">
          {lines[current.lineIdx]?.text ?? ''}
        </p>
      </div>
    </div>
  );
};

/* ------------------------- Paper Craft (torn pages) ------------------- */

const TORN_CLIP =
  'polygon(2% 3%, 12% 0%, 27% 2%, 44% 0%, 61% 2%, 78% 0%, 92% 2%, 100% 5%, 98% 22%, 100% 41%, 98% 63%, 100% 82%, 95% 98%, 79% 100%, 58% 98%, 39% 100%, 19% 98%, 4% 100%, 0% 88%, 2% 66%, 0% 44%, 2% 21%)';

const PaperRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
  hindi?: boolean;
  seed?: number;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction } = timing;
  const active = lines[activeLineIdx];
  const prevLine = lines[activeLineIdx - 1];
  const nextLine = lines[activeLineIdx + 1];
  const f = clamp01(lineFraction);
  const entry = clamp01(f / 0.3);
  const ease = 1 - Math.pow(1 - entry, 3);
  // Camera/entry direction cycles per line: right → bottom → left → top
  const dirIdx = ((activeLineIdx % 4) + 4) % 4;
  const dirs = [
    { x: 58, y: 0 },
    { x: 0, y: 58 },
    { x: -58, y: 0 },
    { x: 0, y: -58 },
  ];
  const dir = dirs[dirIdx];
  const words = active ? splitLyricWords(active.text) : [];
  const tearing = prevLine && f < 0.34;
  // Continuous camera: the desk offset/rotation interpolate FROM the
  // previous page's entry direction TO this page's — at a line boundary
  // the camera is exactly where the last line left it (no reset jump).
  const camOffsets = [
    { x: -16, y: 0 },
    { x: 0, y: -16 },
    { x: 16, y: 0 },
    { x: 0, y: 16 },
  ];
  const prevDirIdx = (((activeLineIdx - 1) % 4) + 4) % 4;
  const camEase = (() => {
    const m = clamp01(f / 0.35);
    return m < 0.5 ? 2 * m * m : 1 - Math.pow(-2 * m + 2, 2) / 2;
  })();
  const camOffX = camOffsets[prevDirIdx].x + (camOffsets[dirIdx].x - camOffsets[prevDirIdx].x) * camEase;
  const camOffY = camOffsets[prevDirIdx].y + (camOffsets[dirIdx].y - camOffsets[prevDirIdx].y) * camEase;
  const camRot =
    (seeded(Math.max(0, activeLineIdx - 1), 73) - 0.5) * 3 +
    ((seeded(activeLineIdx, 73) - 0.5) * 3 - (seeded(Math.max(0, activeLineIdx - 1), 73) - 0.5) * 3) * camEase;

  const paperContent = (line: LyricLine, highlightUntil: number, ghost: boolean) => (
    <div className="px-[7cqw] py-[5cqh] sm:px-10">
      <p
        className={`text-center font-serif leading-snug font-bold ${
          ghost ? 'text-[#2c2417]' : 'text-[#2c2417]'
        }`}
        style={{ fontSize: 'clamp(19px, min(5.2cqw, 6.4cqh), 40px)' }}
      >
        {splitLyricWords(line.text).map((word, wi) => {
          const sung = !ghost && highlightUntil >= 0 && wi <= highlightUntil;
          const isCurrent = !ghost && wi === highlightUntil;
          return (
            <React.Fragment key={wi}>
              <span
                className={
                  sung
                    ? 'rounded-[2px] bg-[#ffd60a] px-1 font-black shadow-[0_2px_0_rgba(44,36,23,0.35)] box-decoration-clone'
                    : ''
                }
                style={isCurrent ? { fontSize: '1.18em' } : undefined}
              >
                {word}
              </span>{' '}
            </React.Fragment>
          );
        })}
      </p>
    </div>
  );

  return (
    <div className="relative flex h-full cursor-pointer items-center justify-center overflow-hidden px-[4cqw]">
      {/* The previous page tears apart in the middle as the new one arrives */}
      {tearing && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className="animate-tear-top relative w-[82%] max-w-[680px] bg-[#fdf6e3]"
            style={{
              clipPath:
                'polygon(2% 3%, 12% 0%, 27% 2%, 44% 0%, 61% 2%, 78% 0%, 92% 2%, 100% 5%, 98% 22%, 100% 41%, 94% 47%, 84% 52%, 71% 48%, 58% 53%, 45% 48%, 32% 52%, 18% 48%, 6% 52%, 0% 47%, 2% 21%)',
            }}
          >
            {paperContent(prevLine, -1, true)}
          </div>
          <div
            className="animate-tear-bottom absolute w-[82%] max-w-[680px] bg-[#f7ecd2]"
            style={{
              clipPath:
                'polygon(0% 53%, 6% 48%, 18% 52%, 32% 48%, 45% 52%, 58% 47%, 71% 52%, 84% 48%, 94% 53%, 100% 58%, 98% 78%, 100% 95%, 95% 98%, 79% 100%, 58% 98%, 39% 100%, 19% 98%, 4% 100%, 0% 90%)',
            }}
          >
            {paperContent(prevLine, -1, true)}
          </div>
        </div>
      )}

      {/* Camera layer: the DESK/SCENERY moves, the paper never flies.
          At each line change the camera pans in from the seeded direction
          and settles, then slowly pushes in across the line — the current
          page stays anchored in place the whole time. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[14%]"
        style={{
          transform: `translate(${camOffX}%, ${camOffY}%) rotate(${camRot}deg) scale(1.06)`,
        }}
      >
        {/* scattered desk scraps with ruled lines to sell the camera move */}
        {[
          { left: '8%', top: '10%', r: -8 },
          { left: '78%', top: '14%', r: 6 },
          { left: '12%', top: '76%', r: 5 },
          { left: '80%', top: '78%', r: -6 },
          { left: '42%', top: '6%', r: 2 },
          { left: '44%', top: '84%', r: -3 },
        ].map((s, i) => (
          <div
            key={i}
            className="absolute w-[16%] bg-[#fdf6e3] p-2 opacity-50"
            style={{ left: s.left, top: s.top, transform: `rotate(${s.r}deg)`, clipPath: TORN_CLIP }}
          >
            {[82, 64, 74].map((w, k) => (
              <span key={k} className="mb-1 block h-[3px] rounded bg-[#8a774f]/40" style={{ width: `${w}%` }} />
            ))}
          </div>
        ))}
        {/* Next page peeking in from its edge (moves with the camera) */}
        {nextLine && (
          <div
            className="absolute hidden w-[30%] max-w-[320px] bg-[#fdf6e3] opacity-60 sm:block"
            style={{
              clipPath: TORN_CLIP,
              right: dirIdx === 0 ? '2%' : undefined,
              left: dirIdx === 2 ? '2%' : undefined,
              bottom: dirIdx === 1 ? '1%' : undefined,
              top: dirIdx === 3 ? '1%' : undefined,
              transform: `rotate(${(seeded(activeLineIdx + 1, 71) - 0.5) * 10}deg)`,
            }}
          >
            <p className="truncate px-5 py-4 font-serif text-sm text-[#8a774f] italic">{nextLine.text}</p>
          </div>
        )}
      </div>

      {/* Current page: anchored in place — only the camera settles around it */}
      {active ? (
        <button
          type="button"
          aria-label={`Seek to line: ${active.text}`}
          onClick={() => onSeek(active.timeMs)}
          className="relative z-10 w-[84%] max-w-[700px] cursor-pointer bg-[#fffdf5] shadow-[0_22px_44px_rgba(80,60,20,0.28)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2c2417]"
          style={{
            clipPath: TORN_CLIP,
            transform: `rotate(${(seeded(activeLineIdx, 72) - 0.5) * 3}deg) scale(${0.985 + ease * 0.015})`,
          }}
        >
          <span aria-hidden="true" className="absolute top-[-6px] left-[12%] z-10 h-5 w-16 -rotate-6 bg-[#ffd60a]/70" />
          <span aria-hidden="true" className="absolute top-[-6px] right-[14%] z-10 h-5 w-14 rotate-3 bg-[#ffd60a]/60" />
          {paperContent(active, lineWordIdx, false)}
          <span aria-hidden="true" className="block pb-3 text-center text-[10px] font-bold tracking-[0.3em] text-[#8a774f]/70 uppercase">
            nebula · torn fresh daily
          </span>
        </button>
      ) : (
        <p className="relative z-10 font-serif text-xl text-[#8a774f] italic">…</p>
      )}
    </div>
  );
};

/* -------------------- Starburst (shape-cover transitions) ------------- */

function starPoints(cx: number, cy: number, outer: number, inner: number, spikes: number, rot = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((rot + (i * 180) / spikes) * Math.PI) / 180;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

function coverShapePoints(kind: number): string {
  const cx = 50;
  const cy = 50;
  if (kind === 1) {
    // hexagon
    return Array.from({ length: 6 })
      .map((_, i) => {
        const a = ((i * 60 - 30) * Math.PI) / 180;
        return `${(cx + Math.cos(a) * 78).toFixed(1)},${(cy + Math.sin(a) * 78).toFixed(1)}`;
      })
      .join(' ');
  }
  if (kind === 2) return '50,-6 108,50 50,106 -8,50'; // diamond oversized
  if (kind === 3) {
    // triangle fan
    return '50,-8 112,104 -12,104';
  }
  if (kind === 4) {
    // irregular blob
    return Array.from({ length: 10 })
      .map((_, i) => {
        const a = (i / 10) * Math.PI * 2;
        const r = 62 + seeded(i, 83) * 26;
        return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
      })
      .join(' ');
  }
  return starPoints(cx, cy, 80, 50, 14);
}

const COVER_PALETTES = [
  { bg: '#ffd60a', fg: '#221447' },
  { bg: '#1d4ed8', fg: '#ffffff' },
  { bg: '#0ea5a4', fg: '#052e2b' },
  { bg: '#f8fafc', fg: '#141310' },
  { bg: '#fb7185', fg: '#2b0a1e' },
];

const StarburstRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction, globalWordIdx, wordPhase, words: allWords } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  const prevLine = lines[activeLineIdx - 1];
  if (!active) return null;
  const lineIdx = Math.max(0, activeLineIdx);
  const kind = lineIdx % 5;
  // Beat reaction: fast words (short sung duration) pop the palette to the
  // next flat colourway exactly on the hit.
  const gi = Math.max(0, globalWordIdx);
  const curWord = allWords[gi];
  const onBeat = Boolean(curWord && curWord.dur < 260);
  const palette = COVER_PALETTES[(lineIdx + (onBeat ? 1 : 0)) % COVER_PALETTES.length];
  const phase = clamp01(wordPhase);
  const prevKind = Math.max(0, lineIdx - 1) % 5;
  const prevPalette = COVER_PALETTES[Math.max(0, lineIdx - 1) % COVER_PALETTES.length];
  const words = splitLyricWords(active.text);
  const f = clamp01(lineFraction);
  const exiting = prevLine && f < 0.4;

  const shapeSvg = (k: number, fill: string, key: string) => (
    <svg key={key} aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon points={coverShapePoints(k)} fill={fill} />
    </svg>
  );

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      {/* Previous shape exits left/right/up with the line change */}
      {exiting && (
        <div
          key={`exitwrap-${lineIdx - 1}`}
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            animation: `${(lineIdx - 1) % 2 === 0 ? 'shapeExitX' : 'shapeExitY'} 0.55s ease-in both`,
          }}
        >
          {shapeSvg(prevKind, prevPalette.bg, `exit-${lineIdx - 1}`)}
        </div>
      )}

      {/* New shape drops from the top and covers the whole screen */}
      <div key={`cover-${lineIdx}`} className="animate-shape-drop absolute inset-0">
        {shapeSvg(kind, palette.bg, `cover-${lineIdx}`)}
      </div>

      {/* Word-reactive morph layer: spikes cycle and rotate per word, the
          shape pops on every word onset (phase→0) and settles as the word
          is sung; shards burst outward on each new word. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <svg
          viewBox="0 0 100 100"
          className="h-[82cqw] w-[82cqw] max-h-[560px] max-w-[560px]"
          style={{ transform: `scale(${1 + (1 - phase) * 0.13})` }}
        >
          <polygon
            points={starPoints(
              50,
              50,
              47 + Math.sin(phase * Math.PI) * 5,
              30,
              8 + (gi % 5) * 2,
              -90 + gi * 13 + phase * 9,
            )}
            fill={palette.fg}
            opacity="0.16"
          />
        </svg>
        <div key={`shard-${gi}`} className="absolute inset-0 flex items-center justify-center">
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="animate-burst-out absolute"
              style={{
                width: 0,
                height: 0,
                borderLeft: '11px solid transparent',
                borderRight: '11px solid transparent',
                borderBottom: `22px solid ${palette.fg}`,
                opacity: 0.55,
                transform: `rotate(${i * 45 + gi * 7}deg) translateY(-24cqw)`,
              }}
            />
          ))}
        </div>
      </div>

      <div className="relative flex h-full flex-col items-center justify-center px-[7cqw]">
        <button
          type="button"
          className="max-w-4xl cursor-pointer text-center font-display leading-[1.08] font-extrabold break-words focus-visible:outline-2 focus-visible:outline-offset-4"
          style={{ color: palette.fg, fontSize: 'clamp(28px, min(8.5cqw, 13cqh), 96px)' }}
          aria-label={`Seek to line: ${active.text}`}
          onClick={() => onSeek(active.timeMs)}
        >
          {words.map((word, wi) => {
            const isCurrent = wi === lineWordIdx;
            const sung = lineWordIdx >= 0 && wi <= lineWordIdx;
            return (
              <React.Fragment key={`${active.timeMs}-${wi}`}>
                <span
                  className="inline-block transition-all duration-200"
                  style={{
                    opacity: isCurrent ? 1 : sung ? 0.92 : 0.45,
                    transform: isCurrent ? 'scale(1.14)' : undefined,
                    textDecoration: isCurrent ? 'underline' : undefined,
                    textDecorationThickness: '0.09em',
                    textUnderlineOffset: '0.12em',
                  }}
                >
                  {word}
                </span>{' '}
              </React.Fragment>
            );
          })}
        </button>
        <p aria-hidden="true" className="mt-4 text-[11px] font-black tracking-[0.35em] uppercase" style={{ color: palette.fg, opacity: 0.55 }}>
          {['star drop', 'hex drop', 'diamond drop', 'triangle drop', 'blob drop'][kind]}
        </p>
      </div>
    </div>
  );
};


/* ------------------------------ Romance Live -------------------------- */

const ROMANTIC_WORD =
  /(love|kiss|heart|dil|pyaar|pyar|mohabbat|ishq|jaan|baby|darling|sweet|romance|chahat|tamanna|aashiqui|sanam|habibi|amour|amor|beautiful|gorgeous|pretty|tere|tera|teri|tu|you)/i;

const HEART_PATH =
  'M16 28 C6 20 1 13.5 1 8.5 C1 3.8 4.6 1 8.4 1 C11.8 1 14.8 3 16 5.6 C17.2 3 20.2 1 23.6 1 C27.4 1 31 3.8 31 8.5 C31 13.5 26 20 16 28 Z';

const RomanceRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineFraction, globalWordIdx, words: allWords } = timing;
  const active = lines[activeLineIdx];
  const lineWords = allWords.filter((w) => w.lineIdx === activeLineIdx);
  const currentSlot = Math.max(
    0,
    lineWords.findIndex((w) => allWords.indexOf(w) === globalWordIdx),
  );
  const currentWord = lineWords[currentSlot];
  const isRomanticCurrent = currentWord ? ROMANTIC_WORD.test(currentWord.text) : false;
  const slotW = 38; // cqw per checkpoint
  const cameraX = 50 - (currentSlot * slotW + slotW / 2);

  const heart = (cls: string, fill = '#fb7185', style?: React.CSSProperties) => (
    <svg aria-hidden="true" viewBox="0 0 32 30" className={`absolute ${cls}`} fill={fill} style={style}>
      <path d={HEART_PATH} />
    </svg>
  );

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      <div aria-hidden="true" className="animate-lyric-pulse absolute top-[14%] left-[10%] h-[24cqw] w-[24cqw] rounded-full bg-[#f59e0b] opacity-[0.12] blur-3xl" />
      <div aria-hidden="true" className="animate-lyric-pulse absolute right-[8%] bottom-[18%] h-[20cqw] w-[20cqw] rounded-full bg-[#fb7185] opacity-[0.12] blur-3xl" />
      {heart('top-[10%] left-[5%] h-7 w-7 opacity-25 animate-float-slow')}
      {heart('right-[6%] bottom-[24%] h-5 w-5 opacity-20 animate-float-slow-alt', '#f59e0b')}

      {lines[activeLineIdx - 1] && (
        <p aria-hidden="true" className="absolute top-[7%] left-1/2 max-w-md -translate-x-1/2 truncate font-serif text-base text-rose-200/40 italic">
          {lines[activeLineIdx - 1].text}
        </p>
      )}

      {/* Heart burst the moment a romantic word is being sung */}
      {isRomanticCurrent && currentWord && (
        <div key={`heartburst-${currentWord.start}`} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 z-20 h-0 w-0">
          {[0, 1, 2, 3, 4].map((i) => {
            const ang = (i / 5) * Math.PI * 2 + 0.4;
            return heart(
              'animate-heart-burst',
              i % 2 === 0 ? '#fb7185' : '#f59e0b',
              {
                width: 18 + (i % 3) * 6,
                height: 17 + (i % 3) * 6,
                left: Math.cos(ang) * 90 - 12,
                top: Math.sin(ang) * 54 - 40,
                animationDelay: `${i * 60}ms`,
              },
            );
          })}
        </div>
      )}

      {/* Camera track: the singer's timeline, checkpoints per word */}
      {active && lineWords.length > 0 ? (
        <div className="absolute top-1/2 right-0 left-0 -translate-y-1/2">
          <div
            className="relative flex w-max items-start transition-transform duration-700 ease-out"
            style={{ transform: `translateX(calc(${cameraX}cqw))` }}
          >
            {lineWords.map((w, wi) => {
              const isCurrent = wi === currentSlot && globalWordIdx >= 0;
              const sung = globalWordIdx >= 0 && wi < currentSlot;
              const romantic = ROMANTIC_WORD.test(w.text);
              return (
                <button
                  key={`${w.start}-${wi}`}
                  type="button"
                  aria-label={`Seek to word: ${w.text}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(w.start);
                  }}
                  className="cursor-pointer text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-200"
                  style={{ width: `${slotW}cqw` }}
                >
                  <span
                    className={`block font-serif italic ${
                      isCurrent
                        ? 'font-bold whitespace-nowrap text-[#ffe9d6]'
                        : sung
                          ? 'truncate text-[clamp(15px,3cqw,24px)] font-semibold text-rose-100/75'
                          : 'truncate text-[clamp(14px,2.6cqw,21px)] text-rose-200/40'
                    }`}
                    style={{
                      ...(isCurrent
                        ? { fontSize: `clamp(24px, min(${w.text.length > 8 ? 5.4 : 7}cqw, 10cqh), 64px)` }
                        : {}),
                      transform: isCurrent ? 'scale(1.12)' : undefined,
                      textDecoration: isCurrent ? 'underline' : undefined,
                      textDecorationColor: romantic ? '#fb7185' : '#f59e0b',
                      textDecorationThickness: '3px',
                      textUnderlineOffset: '8px',
                    }}
                  >
                    {w.text}
                  </span>
                  <span aria-hidden="true" className="relative mx-auto mt-3 block h-6 w-6">
                    {romantic ? (
                      <svg viewBox="0 0 32 30" className={`h-6 w-6 ${isCurrent ? 'animate-lyric-pulse' : ''}`} fill={isCurrent || sung ? '#fb7185' : '#fb7185' } opacity={isCurrent || sung ? 1 : 0.4}>
                        <path d={HEART_PATH} />
                      </svg>
                    ) : (
                      <span
                        className={`mx-auto block rounded-full ${
                          isCurrent ? 'mt-1.5 h-3.5 w-3.5 bg-[#f59e0b] ring-4 ring-[#f59e0b]/30' : sung ? 'mt-2 h-2.5 w-2.5 bg-[#ffe9d6]' : 'mt-2 h-2 w-2 bg-rose-200/40'
                        }`}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {/* the thread the camera rides on */}
          <div aria-hidden="true" className="absolute top-full right-[2%] left-[2%] mt-[52px] h-px bg-rose-200/25" />
        </div>
      ) : (
        <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-serif text-xl text-rose-100/60 italic">…</p>
      )}

      {/* Line timeline scrubber with word / romantic checkpoints */}
      {active && lineWords.length > 0 && (
        <div aria-hidden="true" className="absolute inset-x-[7%] bottom-[6%]">
          <div className="relative h-[3px] rounded-full bg-rose-200/20">
            <div className="h-full rounded-full bg-[#f59e0b]" style={{ width: `${clamp01(lineFraction) * 100}%` }} />
            {lineWords.map((w, wi) => {
              const leftPct = lineWords.length <= 1 ? 0 : (wi / (lineWords.length - 1)) * 100;
              const romantic = ROMANTIC_WORD.test(w.text);
              const sung = wi <= currentSlot && globalWordIdx >= 0;
              return romantic ? (
                <svg key={wi} viewBox="0 0 32 30" className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2" style={{ left: `${leftPct}%` }} fill={sung ? '#fb7185' : '#fb7185'} opacity={sung ? 1 : 0.35}>
                  <path d={HEART_PATH} />
                </svg>
              ) : (
                <span key={wi} className={`absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${sung ? 'bg-[#ffe9d6]' : 'bg-rose-200/40'}`} style={{ left: `${leftPct}%` }} />
              );
            })}
          </div>
          {lines[activeLineIdx + 1] && (
            <p className="mt-3 truncate text-center font-serif text-sm text-rose-200/45 italic">{lines[activeLineIdx + 1].text}</p>
          )}
        </div>
      )}
    </div>
  );
};

/* --------------------- Anchor Passage (camera page) ------------------- */

const AnchorRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
  hindi?: boolean;
  seed?: number;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction, globalWordIdx, words: allWords } = timing;
  const lineWords = allWords.filter((w) => w.lineIdx === activeLineIdx);
  const currentSlot = Math.max(
    0,
    lineWords.findIndex((w) => allWords.indexOf(w) === globalWordIdx),
  );
  const currentWord = allWords[Math.max(0, globalWordIdx)];

  // Old broadsheet layout: three newspaper columns, lines flow down them.
  const cols = 3;
  const rows = Math.max(1, Math.ceil(lines.length / cols));
  const posFor = (i: number) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: Math.min(94, Math.max(6, 17 + col * 33 + (seeded(i, 91) - 0.5) * 4)),
      y: Math.min(96, Math.max(9, 8 + ((row + 0.5) * 84) / rows + (seeded(i, 92) - 0.5) * 1.6)),
    };
  };
  const SECTIONS = ['The Front Page', 'City Desk', 'Arts & Sport'];

  const L = Math.max(0, activeLineIdx);
  const cp = posFor(L);
  const pp = posFor(Math.max(0, L - 1));
  const f = clamp01(lineFraction);
  // Continuous glide: the camera travels directly FROM the previous line's
  // position TO the new line's position over the first part of the line.
  // Scale barely breathes mid-flight — no zoom-out reset, no respawn. At a
  // line boundary the focus point is exactly where the previous line left
  // it (ease completed), so motion never jumps.
  const move = clamp01(f / 0.45);
  const ease = move < 0.5 ? 2 * move * move : 1 - Math.pow(-2 * move + 2, 2) / 2;
  const ipX = pp.x + (cp.x - pp.x) * ease;
  const ipY = pp.y + (cp.y - pp.y) * ease;
  const scale = 1.08 + Math.sin(ease * Math.PI) * 0.05;
  // Camera: page is 260cqw x 260cqh anchored at the stage origin. With
  // transform-origin 0 0, shifting by (50 - 2.6*ip*scale) cqw/cqh puts the
  // interpolated page point exactly at the stage centre.
  const camTx = 50 - 2.6 * ipX * scale;
  const camTy = 50 - 2.6 * ipY * scale;

  // Fast passages (short words) shake the camera a little, like a handheld
  // camera rushing to keep up with the singer.
  const fast = currentWord && currentWord.dur < 380;
  const shakeAmp = fast ? 2.4 : 0;
  const gi = Math.max(0, globalWordIdx);
  const shakeX = shakeAmp * (seeded(gi, 93) * 2 - 1) * Math.sin(clamp01(timing.wordPhase) * Math.PI);
  const shakeY = shakeAmp * (seeded(gi, 94) * 2 - 1) * Math.sin(clamp01(timing.wordPhase) * Math.PI);

  const windowLines = lines
    .map((line, i) => ({ line, i }))
    .filter(({ i }) => i >= L - 7 && i <= L + 7);

  // Words grouped per line; sung slot per line — sung words STAY bold until
  // their phrase leaves the screen (camera has moved past them).
  const wordsByLine = new Map<number, typeof allWords>();
  allWords.forEach((w) => {
    const arr = wordsByLine.get(w.lineIdx) ?? [];
    arr.push(w);
    wordsByLine.set(w.lineIdx, arr);
  });
  const sungSlotByLine = new Map<number, number>();
  if (globalWordIdx >= 0) {
    allWords.forEach((w, idx) => {
      if (idx <= globalWordIdx) sungSlotByLine.set(w.lineIdx, w.wordIdx);
    });
  }

  // Random-but-stable broadsheet filler (ticker, weather, ads) — seeded by
  // the song's line count so it doesn't reshuffle while reading.
  const tickerItems = ['NEBULA', 'ORBIT', 'WAVE', 'ECHO', 'LUMEN', 'PULSE'].map((name, k) => {
    const v = (seeded(k, 301 + lines.length) - 0.45) * 9;
    return `${name} ${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`;
  });
  const weatherRows = [
    { label: 'Today', temp: 21 + Math.round(seeded(3, 302 + lines.length) * 11) },
    { label: 'Tonight', temp: 14 + Math.round(seeded(4, 302 + lines.length) * 8) },
    { label: 'Tomorrow', temp: 19 + Math.round(seeded(5, 302 + lines.length) * 12) },
  ];

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      {...seekBoxProps(() => {
        const t = allWords[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {/* One continuous broadsheet newspaper page; the camera flies between
          its columns from line to line. Aged paper: flat colour + inset
          shadow (never a gradient). */}
      <div
        className="absolute top-0 left-0 bg-[#f4f4f1]"
        style={{
          width: '260cqw',
          height: '260cqh',
          transformOrigin: '0 0',
          transform: `translate(${camTx}cqw, ${camTy}cqh) scale(${scale}) translate(${shakeX}px, ${shakeY}px)`,
          boxShadow: 'inset 0 0 140px 40px rgba(0,0,0,0.16)',
        }}
      >
        {/* Masthead */}
        <div aria-hidden="true" className="absolute top-[1%] left-1/2 w-[76%] -translate-x-1/2 text-center">
          <p className="text-[0.9cqw] font-bold tracking-[0.4em] text-[#111111]/60 uppercase">
            Est. MMXXVI · Daily words · No. {lines.length}
          </p>
          <p
            className="font-serif-display leading-none font-black text-[#111111]"
            style={{ fontSize: '5.2cqw', letterSpacing: '-0.01em' }}
          >
            The Nebula Times
          </p>
          <span className="mx-auto mt-[0.8cqw] block h-[3px] w-full bg-[#111111]" />
          <span className="mx-auto mt-[2px] block h-px w-full bg-[#111111]/70" />
        </div>
        {/* Column rules */}
        <span aria-hidden="true" className="absolute inset-y-[3%] left-[33.4%] w-px bg-[#111111]/25" />
        <span aria-hidden="true" className="absolute inset-y-[3%] left-[66.7%] w-px bg-[#111111]/25" />
        <span aria-hidden="true" className="absolute inset-x-[3%] top-[9%] h-[3px] bg-[#111111]" />
        <span aria-hidden="true" className="absolute inset-x-[3%] top-[9.6%] h-px bg-[#111111]/60" />
        {/* Market ticker + weather box (random broadsheet filler) */}
        <div aria-hidden="true" className="absolute inset-x-[3%] top-[10.6%] flex items-center justify-between border-y border-[#111111]/70 py-[0.35cqw] font-mono text-[0.8cqw] font-bold text-[#111111]">
          {tickerItems.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
        <div aria-hidden="true" className="absolute top-[13%] right-[3%] w-[17%] border-2 border-[#111111] bg-white/40 p-[0.7cqw]">
          <p className="border-b border-[#111111] pb-0.5 text-center text-[0.9cqw] font-black tracking-[0.25em] uppercase">Weather</p>
          {weatherRows.map((r) => (
            <p key={r.label} className="flex justify-between text-[0.85cqw] font-bold">
              <span>{r.label}</span>
              <span>{r.temp}°</span>
            </p>
          ))}
          <p className="mt-0.5 text-center text-[0.7cqw] italic">Clear intervals<br />Light NW breeze</p>
        </div>
        {/* Advertisement columns in the left margin */}
        {[
          { top: '24%', title: 'NEBULA RADIO', body: 'Ad-free songs, all day. No interruptions ever.' },
          { top: '54%', title: 'THE DAILY WORD', body: 'Every lyric in print. Subscribe today.' },
          { top: '82%', title: 'ORBIT TOURS', body: 'See the stars nightly. Book at the desk.' },
        ].map((ad) => (
          <div key={ad.title} aria-hidden="true" className="absolute left-[1%] w-[9%] border-2 border-[#111111] p-[0.6cqw] text-center" style={{ top: ad.top }}>
            <p className="font-serif-display text-[1cqw] leading-none font-black">{ad.title}</p>
            <p className="mt-1 text-[0.72cqw] leading-snug">{ad.body}</p>
          </div>
        ))}
        {/* Filler paragraphs along the foot of the page */}
        <div aria-hidden="true" className="absolute inset-x-[3%] bottom-[1.2%] grid grid-cols-3 gap-[2%] text-justify">
          {[
            'The harbour bell had rung twice before the light failed, and the boats came in low against a blackening sea, their lanterns doubled in the water.',
            'She folded the letter once more, creased it hard with her thumbnail, and set it beneath the chipped cup. Outside, the wind worried the shutters all night.',
            'By morning the ferry had gone, and the gulls owned the empty pier without argument. Somewhere above the roofline a starling turned, alone, against the grey.',
          ].map((para, k) => (
            <p key={k} className="line-clamp-3 font-serif text-[0.78cqw] leading-snug text-black/55">{para}</p>
          ))}
        </div>
        {windowLines.map(({ line, i }) => {
          const p = posFor(i);
          const isActive = i === activeLineIdx;
          return (
            <div
              key={`${line.timeMs}-${i}`}
              aria-hidden={!isActive}
              className={`absolute w-[30%] ${isActive ? 'text-center' : ''}`}
              style={{ left: `${p.x}%`, top: `${p.y}%`, transform: 'translate(-50%,-50%)' }}
            >
              <p className={`mb-1 border-b pb-0.5 text-[0.95cqw] font-bold tracking-[0.22em] uppercase ${isActive ? 'border-[#111111]/50 text-[#111111]/70' : 'border-[#111111]/20 text-[#111111]/40'}`}>
                {SECTIONS[i % 3]} · ¶{Math.floor(i / 12) + 1} · Item {i + 1}
              </p>
              <p
                className={`leading-snug ${
                  isActive
                    ? 'font-serif-display font-black text-[#111111] uppercase'
                    : 'font-serif text-justify text-black/60'
                }`}
                style={{ fontSize: isActive ? '4cqw' : '1.9cqw' }}
              >
                {(() => {
                  const lw = wordsByLine.get(i);
                  const sungSlot = sungSlotByLine.get(i) ?? -1;
                  if (!lw || lw.length === 0) {
                    const fullySung = globalWordIdx >= 0 && line.timeMs < (currentWord?.start ?? 0);
                    return (
                      <span className={fullySung ? 'font-black text-black' : undefined}>{line.text}</span>
                    );
                  }
                  return lw.map((w, wi) => {
                    const isCurrent = isActive && wi === currentSlot && globalWordIdx >= 0;
                    const sung = wi <= sungSlot;
                    return (
                      <React.Fragment key={wi}>
                        <span
                          className={
                            sung || isCurrent
                              ? 'font-black text-black underline decoration-[#111111] decoration-[0.07em] underline-offset-[0.16em]'
                              : undefined
                          }
                          style={
                            isCurrent
                              ? {
                                  backgroundColor: '#111111',
                                  color: '#ffffff',
                                  padding: '0 0.12em',
                                  fontSize: '1.18em',
                                  display: 'inline-block',
                                  transform: `scale(${1 + Math.sin(clamp01(timing.wordPhase) * Math.PI) * 0.05})`,
                                }
                              : undefined
                          }
                        >
                          {w.text}
                        </span>{' '}
                      </React.Fragment>
                    );
                  });
                })()}
              </p>
            </div>
          );
        })}
      </div>
      <span className="sr-only">{currentWord?.text ?? ''}</span>
      <span aria-hidden="true" className="absolute right-4 bottom-3 text-[10px] font-bold tracking-[0.3em] text-black/40 uppercase">
        the nebula times · camera page
      </span>
    </div>
  );
};

/* ----------------- Orbit Sphere (printed steel ball) ------------------ */

const SphereRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase, lineFraction } = timing;
  const gi = Math.max(0, globalWordIdx);
  const next = words[gi + 1];
  const prev = words[gi - 1];
  const phase = clamp01(wordPhase);
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `sphereclip-${uid}`;
  const arcId = `spherarc-${uid}`;
  const arc2Id = `spherarc2-${uid}`;
  const wordFont = current.text.length <= 5 ? 46 : current.text.length <= 9 ? 37 : 29;

  // Facets on the ball surface, drifting as if the sphere slowly rotates.
  const facets = useMemo(() => {
    const out: Array<{ points: string; fill: string }> = [];
    const cw = 44;
    const ch = 40;
    for (let y = 52; y < 348; y += ch) {
      for (let x = 52; x < 348; x += cw) {
        const diag = (Math.floor(x / cw) + Math.floor(y / ch)) % 2 === 0;
        const tris = diag
          ? [`${x},${y} ${x + cw},${y} ${x},${y + ch}`, `${x + cw},${y} ${x + cw},${y + ch} ${x},${y + ch}`]
          : [`${x},${y} ${x + cw},${y} ${x + cw},${y + ch}`, `${x},${y} ${x + cw},${y + ch} ${x},${y + ch}`];
        tris.forEach((points) => {
          const k = out.length;
          out.push({
            points,
            fill:
              k % 11 === 0
                ? '#3d4658'
                : ['#1b1f28', '#232833', '#12141a', '#262c38', '#1e232e'][(k * 5 + 3) % 5],
          });
        });
      }
    }
    return out;
  }, []);

  const surfaceShift = ((gi % 28) / 28) * 34 - 17 + phase * 3;
  // Next word rides the accretion ring around the ball.
  const orbitAngle = seeded(gi, 95) * Math.PI * 2 + phase * 0.5;
  const orbitX = 200 + Math.cos(orbitAngle) * 188;
  const orbitY = 200 + Math.sin(orbitAngle) * 54;
  const orbitFront = Math.sin(orbitAngle) >= 0;

  return (
    <div
      className="relative flex h-full cursor-pointer items-center justify-center overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      <svg
        viewBox="0 0 400 400"
        role="img"
        aria-label={`Current lyric word ${current.text} printed on a spinning sphere`}
        className="aspect-square"
        style={{ width: 'min(94cqw, 88cqh)', height: 'auto' }}
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="200" cy="200" r="150" />
          </clipPath>
          <path id={arcId} d="M48,198 Q200,122 352,198" fill="none" />
          <path id={arc2Id} d="M74,266 Q200,300 326,266" fill="none" />
        </defs>

        {/* back half of the accretion ring (behind the ball) */}
        <ellipse cx="200" cy="200" rx="188" ry="54" fill="none" stroke="#8a6d1d" strokeWidth="7" opacity="0.4" strokeDasharray="3 9" />

        {/* the ball */}
        <circle cx="200" cy="200" r="150" fill="#14161c" stroke="#333a48" strokeWidth="1.5" />
        <g clipPath={`url(#${clipId})`}>
          <g transform={`translate(${surfaceShift.toFixed(1)},0)`}>
            {facets.map((facet, i) => (
              <polygon key={i} points={facet.points} fill={facet.fill} />
            ))}
          </g>
          {/* polished highlight patch */}
          <ellipse cx="148" cy="136" rx="46" ry="26" fill="#ffffff" opacity="0.1" transform="rotate(-22 148 136)" />
          <ellipse cx="136" cy="128" rx="20" ry="11" fill="#ffffff" opacity="0.14" transform="rotate(-22 136 128)" />

          {/* current word PRINTED on the curved surface */}
          <text
            key={`sphere-word-${gi}`}
            fontFamily="'Space Grotesk','Noto Sans Devanagari','Noto Sans Arabic','Noto Sans JP','Noto Sans KR','Noto Sans SC',sans-serif"
            fontWeight={800}
            fontSize={wordFont}
            letterSpacing="2"
            fill="#f8fafc"
          >
            <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
              {current.text}
            </textPath>
          </text>

          {/* next word printed faintly on the lower surface */}
          {next && (
            <text
              fontFamily="'Space Grotesk',sans-serif"
              fontWeight={700}
              fontSize="24"
              letterSpacing="1"
              fill="#d7f527"
              opacity="0.45"
            >
              <textPath href={`#${arc2Id}`} startOffset="50%" textAnchor="middle">
                {next.text}
              </textPath>
            </text>
          )}

          {/* previous word ghosted on the left limb */}
          {prev && (
            <text x="84" y="238" fontFamily="'Space Grotesk',sans-serif" fontWeight={700} fontSize="19" fill="#ffffff" opacity="0.28" transform="rotate(-9 84 238)">
              {prev.text}
            </text>
          )}
        </g>

        {/* front half of the accretion ring (passes in front) */}
        <path d="M12,200 A188,54 0 0 0 388,200" fill="none" stroke="#d7a614" strokeWidth="6" opacity="0.85" strokeLinecap="round" />
        <path d="M12,200 A188,54 0 0 0 388,200" fill="none" stroke="#ffd60a" strokeWidth="2" opacity="0.9" strokeDasharray="10 14" strokeDashoffset={-phase * 24} />

        {/* next word marker dot riding the ring (its label is printed on the ball) */}
        {next && (
          <circle cx={orbitX} cy={orbitY} r="6" fill="#ffd60a" stroke="#0a0a0b" strokeWidth="2" opacity={orbitFront ? 1 : 0.35} />
        )}
      </svg>
      <span className="sr-only">
        {prev ? `${prev.text} ` : ''}
        {current.text}
        {next ? ` ${next.text}` : ''}
      </span>
      <span aria-hidden="true" className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[10px] font-bold tracking-[0.3em] text-white/30 uppercase">
        line {Math.round(clamp01(lineFraction) * 100)}%
      </span>
    </div>
  );
};


/* --------------------------- Mountain Thread -------------------------- */

const MOUNTAIN_HEIGHTS = [14, 24, 10, 28, 16, 32, 12, 26, 18, 30, 15];

const MountainRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction, wordPhase, globalWordIdx, words } = timing;
  const active = lines[activeLineIdx];
  const lineWords = active ? splitLyricWords(active.text) : [];
  const gi = Math.max(0, globalWordIdx);
  const amp =
    0.72 +
    Math.sin(clamp01(lineFraction) * Math.PI) * 0.3 +
    Math.sin(clamp01(wordPhase) * Math.PI) * 0.08;
  const focusIdx = Math.round(
    (lineWordIdx < 0 ? 0 : lineWordIdx) * ((MOUNTAIN_HEIGHTS.length - 1) / Math.max(1, lineWords.length - 1 || 1)),
  );
  const ridge = MOUNTAIN_HEIGHTS.map((h, i) => ({
    x: i * 10,
    y: 60 - h * amp * (i === focusIdx ? 1.18 : 1),
  }));
  const ridgeAt = (x: number) => {
    const seg = Math.min(ridge.length - 2, Math.max(0, Math.floor(x / 10)));
    const a = ridge[seg];
    const b = ridge[seg + 1];
    const t = (x - a.x) / Math.max(1, b.x - a.x);
    return a.y + (b.y - a.y) * t;
  };
  const wordX = (wi: number) =>
    lineWords.length <= 1 ? 50 : 12 + (wi * 76) / (lineWords.length - 1);
  const threadPoints = lineWords.map((_, wi) => `${wordX(wi)},${ridgeAt(wordX(wi))}`).join(' ');
  const currentWi = Math.max(0, lineWordIdx);

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      <div aria-hidden="true" className="absolute top-[8%] right-[10%] h-[9cqw] w-[9cqw] max-h-20 max-w-20 min-h-10 min-w-10 rounded-full bg-[#f2e9c9]" />
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 62" preserveAspectRatio="none">
        <polygon points={`${ridge.map((p) => `${p.x},${p.y.toFixed(1)}`).join(' ')} 100,62 0,62`} fill="#243b5c" />
        {ridge.slice(0, -1).map((p, i) => {
          const q = ridge[i + 1];
          return i % 2 === 0 ? (
            <polygon key={i} points={`${p.x},${p.y} ${q.x},${q.y} ${p.x},62`} fill="#1b2f4a" opacity="0.75" />
          ) : (
            <polygon key={i} points={`${p.x},${p.y} ${q.x},${q.y} ${q.x},62`} fill="#2e4a6e" opacity="0.65" />
          );
        })}
        {lineWords.length > 1 && (
          <polyline points={threadPoints} fill="none" stroke="#ffd60a" strokeWidth="0.55" strokeDasharray="1.6 1.1" opacity="0.9" />
        )}
      </svg>
      {lineWords.map((word, wi) => {
        const x = wordX(wi);
        const yPct = (ridgeAt(x) / 62) * 100;
        const isCurrent = wi === lineWordIdx;
        const sung = lineWordIdx >= 0 && wi <= lineWordIdx;
        return (
          <span
            key={`${active?.timeMs}-${wi}`}
            aria-hidden="true"
            className={`absolute whitespace-nowrap ${
              isCurrent
                ? '-translate-x-1/2 font-display text-[clamp(22px,6cqw,64px)] font-extrabold text-white [text-shadow:4px_4px_0_rgba(255,214,10,0.9)]'
                : sung
                  ? 'max-w-[19cqw] -translate-x-1/2 truncate text-xs font-bold text-[#ffd60a] sm:text-sm'
                  : 'max-w-[19cqw] -translate-x-1/2 truncate text-xs font-semibold text-white/45 sm:text-sm'
            }`}
            style={{
              left: `${x}%`,
              top: `calc(${yPct}% - ${isCurrent ? 64 : 26}px)`,
              transform: `translateX(-50%) scale(${isCurrent ? 1 + Math.sin(clamp01(wordPhase) * Math.PI) * 0.06 : 1})`,
            }}
          >
            {word}
          </span>
        );
      })}
      <div className="absolute inset-x-6 top-4 truncate text-center text-sm font-semibold text-white/40">
        {active?.text ?? ''}
      </div>
      {lineWords.length === 0 && (
        <div className="relative flex h-full items-center justify-center px-6">
          <p className="font-display text-2xl font-bold text-white/50">…</p>
        </div>
      )}
      <span className="sr-only">{lineWords[currentWi] ?? ''}</span>
    </div>
  );
};


/* ------------------------------ Spawn Cam ----------------------------- */

// 3x3 spawn grid in snake (reading) order: right along the top row, down,
// left along the middle row, down, right along the bottom row.
const SPAWN_ZONES = [
  { x: 20, y: 24 },
  { x: 50, y: 24 },
  { x: 80, y: 24 },
  { x: 80, y: 50 },
  { x: 50, y: 50 },
  { x: 20, y: 50 },
  { x: 20, y: 76 },
  { x: 50, y: 76 },
  { x: 80, y: 76 },
];

/**
 * Persistent camera memory: where the Spawn Cam camera (and its last spawn
 * zone) ended up last — across lines, theme switches, songs and reloads.
 * Every new flight starts FROM this remembered position, so the camera
 * always travels continuously from the previous text to the new one and
 * never snaps/resets to a default zoomed-out framing.
 */
interface SpawnCamMemory {
  zoneIdx: number;
  x: number;
  y: number;
  lineKey: string;
}
const SPAWN_CAM_MEMORY_KEY = 'nebula_spawncam_memory_v1';
function loadSpawnCamMemory(): SpawnCamMemory {
  try {
    const raw = window.localStorage.getItem(SPAWN_CAM_MEMORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SpawnCamMemory;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return { zoneIdx: parsed.zoneIdx ?? -1, x: parsed.x, y: parsed.y, lineKey: parsed.lineKey ?? '' };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { zoneIdx: -1, x: 50, y: 50, lineKey: '' };
}
const spawnCamMemory: SpawnCamMemory = loadSpawnCamMemory();
function saveSpawnCamMemory(): void {
  try {
    window.localStorage.setItem(SPAWN_CAM_MEMORY_KEY, JSON.stringify(spawnCamMemory));
  } catch {
    // Ignore storage errors
  }
}

const SpawnCamRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineFraction, globalWordIdx, words: allWords } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  const L = Math.max(0, activeLineIdx);
  const lineWords = allWords.filter((w) => w.lineIdx === L);
  const currentSlot = Math.max(
    0,
    lineWords.findIndex((w) => allWords.indexOf(w) === globalWordIdx),
  );
  const currentWord = allWords[Math.max(0, globalWordIdx)];

  // Route map (like a little character walking a grid): the camera follows a
  // fixed snake route through the spawn cells — right, right, down, left,
  // left, down, right... ping-ponging so it never teleports back to start.
  // The flight always begins from the remembered camera position.
  const lineKey = active ? `${active.timeMs}` : '';
  const ROUTE_CYCLE = [0, 1, 2, 5, 4, 3, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1];
  const zoneIdx = ROUTE_CYCLE[L % ROUTE_CYCLE.length];
  const prevZone = SPAWN_ZONES[ROUTE_CYCLE[Math.max(0, L - 1) % ROUTE_CYCLE.length]];
  const zone = SPAWN_ZONES[zoneIdx];

  // Continuous flight state (ref = survives re-renders; tick drives rAF).
  const camPosRef = useRef({ x: spawnCamMemory.x, y: spawnCamMemory.y });
  const flightRef = useRef<{
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    start: number;
    dur: number;
  } | null>(null);
  const [, setFlightTick] = useState(0);

  // When the target zone changes (new line / new song / theme re-entry),
  // start a flight FROM wherever the camera actually is right now.
  useEffect(() => {
    const from = camPosRef.current;
    flightRef.current = {
      fromX: from.x,
      fromY: from.y,
      toX: zone.x,
      toY: zone.y,
      start: performance.now(),
      dur: 750,
    };
    spawnCamMemory.zoneIdx = zoneIdx;
    spawnCamMemory.x = zone.x;
    spawnCamMemory.y = zone.y;
    spawnCamMemory.lineKey = lineKey;
    saveSpawnCamMemory();
    let raf = 0;
    const loop = () => {
      setFlightTick((t) => t + 1);
      const fl = flightRef.current;
      if (fl && performance.now() - fl.start < fl.dur) {
        raf = window.requestAnimationFrame(loop);
      }
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
    // zone.x/zone.y encode zoneIdx; lineKey changes per line
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneIdx, lineKey]);

  // Camera position NOW: smooth interpolation along the flight path.
  // Scale stays ~1 the whole way (tiny mid-flight push only) — no
  // zoom-out reset, no respawn jump between lines.
  let camX = zone.x;
  let camY = zone.y;
  let camScale = 1;
  const flight = flightRef.current;
  if (flight) {
    const t = clamp01((performance.now() - flight.start) / flight.dur);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    camX = flight.fromX + (flight.toX - flight.fromX) * e;
    camY = flight.fromY + (flight.toY - flight.fromY) * e;
    camScale = 1 + Math.sin(e * Math.PI) * 0.05;
    if (t >= 1) {
      camX = flight.toX;
      camY = flight.toY;
      camScale = 1;
    }
  }
  camPosRef.current = { x: camX, y: camY };
  void lineFraction;

  // Speed / beat-drop detection: SUSTAINED fast words (not one pickup word)
  // flip the whole theme into the yellow-screen black & white palette.
  const lineEnd = active
    ? (active.endMs ?? lines[L + 1]?.timeMs ?? active.timeMs + 4000)
    : 0;
  const avgWordMs =
    active && lineWords.length > 0 ? (lineEnd - active.timeMs) / lineWords.length : 9999;
  const fastShare =
    lineWords.length > 0
      ? lineWords.filter((w) => w.dur < 300).length / lineWords.length
      : 0;
  const intense = avgWordMs < 340 || fastShare >= 0.5;

  if (!active) return null;
  const words =
    lineWords.length > 0 ? lineWords.map((w) => w.text) : splitLyricWords(active.text);
  const wc = Math.max(1, words.length);
  const wordSize =
    wc <= 2
      ? 'clamp(34px, min(11cqw, 15cqh), 96px)'
      : wc <= 4
        ? 'clamp(28px, min(8cqw, 11.5cqh), 76px)'
        : wc <= 7
          ? 'clamp(22px, min(5.6cqw, 8.5cqh), 56px)'
          : 'clamp(17px, min(4cqw, 6cqh), 40px)';

  const gi = Math.max(0, globalWordIdx);
  const shake = intense ? Math.sin(clamp01(timing.wordPhase) * Math.PI) * 2 : 0;

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      {/* Palette flips (with a smooth colour transition) when the tempo
          spikes: normal = ink/lime, intense = yellow + black/white. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 transition-colors duration-300"
        style={{ backgroundColor: intense ? '#d3e021' : '#0a0a0b' }}
      />
      {/* Camera layer: translates so the CURRENT focus point (in flight
          between the remembered spawn and the new spawn) sits centre-stage. */}
      <div
        className="absolute inset-0"
        onClick={() => {
          const t = allWords[gi + 1];
          if (t) onSeek(t.start);
        }}
        role="button"
        aria-label="Seek to next word"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && currentWord) onSeek(currentWord.start);
        }}
        style={{
          transformOrigin: '50% 50%',
          transform: `translate(${50 - camX}%, ${50 - camY}%) scale(${camScale}) translate(${shake}px, ${-shake * 0.6}px)`,
        }}
      >
        {/* The route map the camera walks (snake path through every cell) */}
        <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline
            points={SPAWN_ZONES.map((z) => `${z.x},${z.y}`).join(' ')}
            fill="none"
            stroke={intense ? '#111111' : '#a3e635'}
            strokeWidth="0.7"
            strokeDasharray="2.2 1.8"
            opacity="0.35"
          />
          {SPAWN_ZONES.map((z, i) => (
            <circle
              key={i}
              cx={z.x}
              cy={z.y}
              r={i === zoneIdx ? 2.2 : 1.4}
              fill={i === zoneIdx ? (intense ? '#111111' : '#a3e635') : intense ? '#111111' : '#ffffff'}
              opacity={i === zoneIdx ? 1 : 0.3}
            />
          ))}
        </svg>
        {/* Burst ring at the spawn point, re-popping on every word */}
        <div
          key={`spawnring-${gi}`}
          aria-hidden="true"
          className="animate-burst-out absolute h-[34cqw] w-[34cqw] max-h-[320px] max-w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]"
          style={{
            left: `${zone.x}%`,
            top: `${zone.y}%`,
            borderColor: intense ? '#111111' : '#a3e635',
          }}
        />
        {/* Flat spawn polygon behind the text */}
        <svg
          aria-hidden="true"
          className="absolute h-[30cqw] w-[30cqw] max-h-[300px] max-w-[300px] -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
          viewBox="0 0 100 100"
        >
          <polygon
            points={starPoints(50, 50, 48, 34, 8)}
            fill={intense ? '#111111' : '#1e293b'}
            opacity={intense ? 0.14 : 0.9}
          />
        </svg>

        {/* Previous/next line ghosts at the mirrored corners (scenery the
            camera travels past) */}
        {lines[L - 1] && (
          <p
            aria-hidden="true"
            className="absolute max-w-[36%] -translate-x-1/2 -translate-y-1/2 truncate text-center text-sm font-bold"
            style={{
              left: `${prevZone.x}%`,
              top: `${prevZone.y}%`,
              color: intense ? 'rgba(17,17,17,0.4)' : 'rgba(255,255,255,0.35)',
            }}
          >
            {lines[L - 1].text}
          </p>
        )}
        {lines[L + 1] && (
          <p
            aria-hidden="true"
            className="absolute max-w-[36%] -translate-x-1/2 -translate-y-1/2 truncate text-center text-sm font-semibold"
            style={{
              left: `${zone.x}%`,
              top: `${zone.y > 50 ? 12 : 88}%`,
              color: intense ? 'rgba(17,17,17,0.55)' : 'rgba(255,255,255,0.45)',
            }}
          >
            {lines[L + 1].text}
          </p>
        )}

        {/* The spawned line itself */}
        <div
          className="absolute w-[62%] max-w-[720px] -translate-x-1/2 -translate-y-1/2 text-center"
          style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
        >
          <span
            aria-hidden="true"
            className="mb-2 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-[0.3em] uppercase"
            style={{
              backgroundColor: intense ? '#111111' : '#a3e635',
              color: intense ? '#ffffff' : '#0a0a0b',
            }}
          >
            {intense ? 'beat drop' : 'spawn cam'}
          </span>
          <p
            className="font-display leading-[1.08] font-extrabold break-words"
            style={{ fontSize: wordSize, color: intense ? '#111111' : '#ffffff' }}
          >
            {words.map((word, wi) => {
              const isCurrent = wi === currentSlot && globalWordIdx >= 0;
              const sung = globalWordIdx >= 0 && wi <= currentSlot;
              return (
                <React.Fragment key={`${active.timeMs}-${wi}`}>
                  <span
                    className="inline-block transition-all duration-200"
                    style={
                      isCurrent
                        ? intense
                          ? {
                              backgroundColor: '#111111',
                              color: '#ffffff',
                              padding: '0 0.14em',
                              transform: 'scale(1.16)',
                            }
                          : {
                              color: '#a3e635',
                              transform: 'scale(1.16)',
                              textDecoration: 'underline',
                              textDecorationThickness: '0.08em',
                              textUnderlineOffset: '0.14em',
                            }
                        : { opacity: sung ? 0.95 : 0.45 }
                    }
                  >
                    {word}
                  </span>{' '}
                </React.Fragment>
              );
            })}
          </p>
        </div>

        <span className="sr-only">{active.text}</span>
      </div>
    </div>
  );
};


/* ---------------------------- Vapor Grid ------------------------------ */

const GridRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase } = timing;
  const gi = Math.max(0, globalWordIdx);
  const cf = gi + clamp01(wordPhase);
  const scroll = (cf * 9) % 10;

  return (
    <div
      className="relative h-full cursor-pointer overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {/* Flat striped sun on the horizon */}
      <div
        aria-hidden="true"
        className="absolute top-[5%] left-1/2 -translate-x-1/2 overflow-hidden rounded-full bg-[#ff9e00]"
        style={{ width: 'min(20cqw, 34cqh)', height: 'min(20cqw, 34cqh)' }}
      >
        {[52, 64, 76, 88].map((top) => (
          <span key={top} className="absolute inset-x-0 bg-[#0b1026]" style={{ top: `${top}%`, height: top === 88 ? '14%' : '5%' }} />
        ))}
      </div>
      {/* Perspective floor grid, scrolling under the singer */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {Array.from({ length: 9 }).map((_, i) => {
          const y = 56 + (((i * 10 + scroll) % 46) + 46) % 46;
          return <line key={`h${i}`} x1="0" y1={y} x2="100" y2={y} stroke="#22d3ee" strokeWidth="0.55" opacity={0.25 + (y - 56) / 46 * 0.6} />;
        })}
        {[-60, -38, -20, -8, 0, 8, 20, 38, 60].map((off) => (
          <line key={off} x1={50 + off * 0.08} y1="56" x2={50 + off * 2.4} y2="100" stroke="#f472b6" strokeWidth="0.5" opacity="0.55" />
        ))}
        <line x1="0" y1="56" x2="100" y2="56" stroke="#22d3ee" strokeWidth="0.8" opacity="0.8" />
      </svg>
      <div className="relative flex h-full flex-col items-center justify-center px-6 pt-[10cqh]">
        <p
          key={`grid-${gi}`}
          className="animate-word-pop max-w-full text-center font-display text-[clamp(34px,min(10cqw,14cqh),100px)] leading-none font-extrabold break-words text-white [text-shadow:4px_4px_0_#f472b6,8px_8px_0_#22d3ee]"
        >
          {current.text}
        </p>
        <p className="mt-3 max-w-xl truncate text-center text-sm font-semibold text-cyan-200/70">
          {lines[current.lineIdx]?.text ?? ''}
        </p>
      </div>
    </div>
  );
};

/* ----------------------------- Typewriter ----------------------------- */

const TypewriterRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, wordPhase } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text);
  const phase = clamp01(wordPhase);
  // Characters typed so far: whole sung words + a fraction of the current one
  const typedWords = words.map((word, wi) => {
    if (lineWordIdx < 0 || wi < lineWordIdx) return word;
    if (wi > lineWordIdx) return '';
    return word.slice(0, Math.max(1, Math.ceil(word.length * phase)));
  });
  const typed = typedWords.filter((w) => w.length > 0).join(' ');
  const prevLines = lines.slice(Math.max(0, activeLineIdx - 2), activeLineIdx);

  return (
    <div className="flex h-full items-center justify-center px-[6cqw]">
      <div className="w-full max-w-[880px] rotate-[-0.6deg] bg-[#fffdf5] p-[4cqw] shadow-[0_18px_40px_rgba(60,50,20,0.25)] sm:p-8" style={{ clipPath: TORN_CLIP }}>
        <p aria-hidden="true" className="mb-3 border-b border-dashed border-[#8a774f]/40 pb-2 font-mono text-[10px] tracking-[0.3em] text-[#8a774f] uppercase">
          nebula · typed live
        </p>
        {prevLines.map((l) => (
          <p key={l.timeMs} aria-hidden="true" className="mb-1 truncate font-mono text-[13px] text-[#8a774f]/55">
            {l.text}
          </p>
        ))}
        <button
          type="button"
          aria-label={`Seek to line: ${active.text}`}
          onClick={() => onSeek(active.timeMs)}
          className="block min-h-[3.2em] cursor-pointer text-left font-mono leading-snug font-bold text-[#2c2417] focus-visible:outline-2 focus-visible:outline-[#2c2417]"
          style={{ fontSize: 'clamp(17px, min(4.4cqw, 6cqh), 34px)' }}
        >
          {typed}
          <span aria-hidden="true" className="animate-pulse ml-0.5 inline-block h-[0.95em] w-[0.55em] translate-y-[0.12em] bg-[#b91c1c]" />
        </button>
        <p aria-hidden="true" className="mt-2 font-mono text-[11px] text-[#8a774f]/60">
          {words.filter((_, wi) => wi > lineWordIdx).join('  ')}
        </p>
      </div>
    </div>
  );
};

/* ------------------------------ Follow Ball --------------------------- */

const BounceRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, wordPhase } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text);
  const n = Math.max(1, words.length);
  const slot = lineWordIdx < 0 ? 0 : lineWordIdx;
  const bounce = Math.sin(clamp01(wordPhase) * Math.PI) * 26;
  const ballX = ((slot + 0.5) / n) * 100;

  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden px-[5cqw]">
      <p aria-hidden="true" className="absolute top-[10%] max-w-lg truncate font-serif text-base text-white/35 italic">
        {lines[activeLineIdx - 1]?.text ?? ''}
      </p>
      <div className="relative flex w-full max-w-4xl items-start justify-center">
        {words.map((word, wi) => {
          const isCurrent = wi === lineWordIdx;
          const sung = lineWordIdx >= 0 && wi <= lineWordIdx;
          return (
            <button
              key={`${active.timeMs}-${wi}`}
              type="button"
              aria-label={`Seek to word: ${word}`}
              onClick={() => onSeek(active.timeMs)}
              className="cursor-pointer text-center font-display leading-tight font-extrabold break-words focus-visible:outline-2 focus-visible:outline-white"
              style={{
                flex: '1 1 0',
                fontSize: 'clamp(15px, min(4.2cqw, 6.5cqh), 40px)',
                color: isCurrent ? '#ffd60a' : sung ? '#ffffff' : 'rgba(255,255,255,0.4)',
                transform: isCurrent ? `translateY(${-bounce}px) scale(1.18)` : undefined,
                transition: 'transform 120ms linear',
              }}
            >
              {word}
            </button>
          );
        })}
        {/* the bouncing ball, arcing from word to word */}
        <span
          aria-hidden="true"
          className="absolute top-full mt-2 h-4 w-4 -translate-x-1/2 rounded-full bg-[#ffd60a] shadow-[0_0_0_3px_rgba(255,214,10,0.25)]"
          style={{ left: `${ballX}%`, transform: `translate(-50%, ${-bounce * 0.7}px)` }}
        />
      </div>
      <div aria-hidden="true" className="mt-10 h-px w-3/4 bg-white/25" />
      <p aria-hidden="true" className="mt-3 max-w-lg truncate font-serif text-base text-white/40 italic">
        {lines[activeLineIdx + 1]?.text ?? ''}
      </p>
    </div>
  );
};

/* ------------------------------ Echo Rings ---------------------------- */

const RingsRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);

  return (
    <div
      className="relative flex h-full cursor-pointer items-center justify-center overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {[0, 1, 2].map((k) => {
        const p = (phase + k / 3) % 1;
        return (
          <span
            key={k}
            aria-hidden="true"
            className="absolute rounded-full border-2"
            style={{
              width: `${18 + p * 85}cqw`,
              height: `${18 + p * 85}cqw`,
              maxWidth: '620px',
              maxHeight: '620px',
              borderColor: '#ffd60a',
              opacity: (1 - p) * 0.55,
            }}
          />
        );
      })}
      <p
        key={`rings-${gi}`}
        className="animate-word-pop relative z-10 max-w-[80%] text-center font-display text-[clamp(36px,min(11cqw,15cqh),110px)] leading-none font-extrabold break-words text-white"
      >
        {current.text}
      </p>
      {words[gi - 1] && (
        <span aria-hidden="true" className="absolute top-4 left-5 text-sm font-bold text-white/40">{words[gi - 1].text}</span>
      )}
      {words[gi + 1] && (
        <span aria-hidden="true" className="absolute right-5 bottom-4 text-sm font-bold text-[#ffd60a]/80">{words[gi + 1].text}</span>
      )}
    </div>
  );
};

/* ------------------------------ Spotlight ----------------------------- */

const SpotlightRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const lineWords = timing.words.filter((w) => w.lineIdx === activeLineIdx);
  const spots = [
    { x: 24, y: 38 },
    { x: 76, y: 34 },
    { x: 50, y: 58 },
    { x: 28, y: 68 },
    { x: 72, y: 66 },
  ];
  const spotFor = (i: number) => spots[Math.abs(Math.floor(seeded(i, 401) * spots.length)) % spots.length];
  const cur = spotFor(activeLineIdx);
  const prev = spotFor(Math.max(0, activeLineIdx - 1));
  const f = clamp01(lineFraction);
  const m = clamp01(f / 0.4);
  const e = m < 0.5 ? 2 * m * m : 1 - Math.pow(-2 * m + 2, 2) / 2;
  const sx = prev.x + (cur.x - prev.x) * e;
  const sy = prev.y + (cur.y - prev.y) * e;
  const words = lineWords.length > 0 ? lineWords.map((w) => w.text) : splitLyricWords(active.text);
  const slot = lineWords.length > 0 ? Math.max(0, lineWords.findIndex((w) => timing.words.indexOf(w) === timing.globalWordIdx)) : lineWordIdx;

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      {/* marquee bulbs */}
      <div aria-hidden="true" className="absolute inset-x-0 top-3 flex justify-between px-4">
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${i % 2 === 0 ? 'bg-[#ffd60a]' : 'bg-white/25'}`} />
        ))}
      </div>
      {/* twin spotlight cones sweeping to the word block */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points={`4,0 14,0 ${sx + 6},${sy} ${sx - 6},${sy}`} fill="#ffffff" opacity="0.10" />
        <polygon points={`96,0 86,0 ${sx + 6},${sy} ${sx - 6},${sy}`} fill="#ffffff" opacity="0.07" />
        <circle cx={sx} cy={sy} r="17" fill="#ffffff" opacity="0.10" />
      </svg>
      <div
        className="absolute w-[62%] max-w-[680px] -translate-x-1/2 -translate-y-1/2 text-center"
        style={{ left: `${sx}%`, top: `${sy}%` }}
        {...seekBoxProps(() => onSeek(active.timeMs), `Seek to line: ${active.text}`)}
      >
        <p
          className="font-display leading-[1.08] font-extrabold break-words text-white"
          style={{ fontSize: 'clamp(26px, min(7.5cqw, 11cqh), 84px)' }}
        >
          {words.map((word, wi) => {
            const isCurrent = wi === slot && timing.globalWordIdx >= 0;
            const sung = timing.globalWordIdx >= 0 && wi <= slot;
            return (
              <React.Fragment key={wi}>
                <span
                  className="inline-block transition-all duration-200"
                  style={
                    isCurrent
                      ? { color: '#ffd60a', transform: 'scale(1.18)', textDecoration: 'underline', textUnderlineOffset: '0.12em' }
                      : { opacity: sung ? 0.95 : 0.4 }
                  }
                >
                  {word}
                </span>{' '}
              </React.Fragment>
            );
          })}
        </p>
      </div>
      <p aria-hidden="true" className="absolute bottom-4 left-1/2 max-w-md -translate-x-1/2 truncate text-sm font-semibold text-white/35">
        {lines[activeLineIdx + 1]?.text ?? ''}
      </p>
    </div>
  );
};

/* ----------------------------- Pixel Arcade --------------------------- */

const PixelRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx } = timing;
  const gi = Math.max(0, globalWordIdx);
  const cells = useMemo(
    () =>
      Array.from({ length: 60 }).map((_, i) => ({
        fill: seeded(i, 501 + gi) > 0.86 ? '#4ade80' : seeded(i, 502) > 0.5 ? '#14532d' : '#0b2016',
        on: seeded(i, 503 + gi) > 0.82,
      })),
    [gi],
  );

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden px-6"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      <div aria-hidden="true" className="absolute inset-0 grid grid-cols-10 grid-rows-6 opacity-70">
        {cells.map((c, i) => (
          <span key={i} style={{ backgroundColor: c.fill, opacity: c.on ? 0.9 : 0.45 }} />
        ))}
      </div>
      <p
        key={`pixel-${gi}`}
        className="animate-word-pop relative text-center font-display text-[clamp(38px,min(13cqw,18cqh),130px)] leading-none font-black tracking-tight break-words text-[#4ade80] uppercase [text-shadow:5px_0_0_#166534,0_5px_0_#166534,5px_5px_0_#052e16]"
      >
        {current.text}
      </p>
      <p aria-hidden="true" className="relative mt-4 font-mono text-xs font-bold tracking-[0.35em] text-[#4ade80]/70 uppercase">
        {`> ${words[gi - 1]?.text ?? '..'} ${words[gi + 1]?.text ?? ''} _`}
      </p>
    </div>
  );
};

/* ------------------------------- Waveform ----------------------------- */

const WaveformRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase, lineFraction } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);
  const bars = 36;

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden px-6"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      <div aria-hidden="true" className="absolute inset-x-[6%] top-1/2 flex h-[46cqh] -translate-y-1/2 items-center justify-between">
        {Array.from({ length: bars }).map((_, i) => {
          const centre = 0.5;
          const dist = Math.abs(i / (bars - 1) - centre);
          const env = 1 - dist * 1.1;
          const h = Math.max(4, seeded(i, 601) * 0.5 + env * (0.35 + Math.abs(Math.sin(phase * Math.PI + i * 0.7)) * 0.65) * 100);
          return (
            <span
              key={i}
              className="w-[1.6%] rounded-full"
              style={{
                height: `${h}%`,
                backgroundColor: i === Math.round(clamp01(lineFraction) * (bars - 1)) ? '#ffd60a' : '#7c5cff',
                opacity: 0.35 + env * 0.6,
              }}
            />
          );
        })}
      </div>
      <p
        key={`wave-${gi}`}
        className="animate-word-pop relative z-10 max-w-[86%] text-center font-display text-[clamp(34px,min(10cqw,14cqh),100px)] leading-none font-extrabold break-words text-white"
      >
        {current.text}
      </p>
      <p className="relative z-10 mt-3 max-w-xl truncate text-center text-sm font-semibold text-white/55">
        {lines[current.lineIdx]?.text ?? ''}
      </p>
    </div>
  );
};

/* ------------------------------- Dominoes ----------------------------- */

const DominoRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text);

  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden px-[5cqw]">
      <div className="flex max-w-4xl flex-wrap items-end justify-center gap-[1.2cqw]">
        {words.map((word, wi) => {
          const isCurrent = wi === lineWordIdx;
          const fallen = lineWordIdx >= 0 && wi < lineWordIdx;
          const upcoming = lineWordIdx >= 0 && wi > lineWordIdx;
          return (
            <button
              key={`${active.timeMs}-${wi}`}
              type="button"
              aria-label={`Seek to word: ${word}`}
              onClick={() => onSeek(active.timeMs)}
              className="cursor-pointer border-2 px-[1.4cqw] py-[1cqw] font-display leading-none font-extrabold break-words focus-visible:outline-2 focus-visible:outline-[#ffd60a]"
              style={{
                fontSize: 'clamp(14px, min(3.4cqw, 5.5cqh), 34px)',
                color: isCurrent ? '#111111' : fallen ? '#f5e6c8' : '#cbb590',
                backgroundColor: isCurrent ? '#ffd60a' : fallen ? '#6b4f2a' : '#3a2c1c',
                borderColor: isCurrent ? '#ffd60a' : '#8a6d3b',
                transform: upcoming
                  ? 'rotate(24deg) translateY(10px)'
                  : fallen
                    ? 'rotate(-16deg) translateY(16px)'
                    : 'rotate(0deg) scale(1.18)',
                transition: 'transform 260ms cubic-bezier(0.2,0.9,0.3,1.3), background-color 200ms',
              }}
            >
              {word}
            </button>
          );
        })}
      </div>
      <p aria-hidden="true" className="mt-6 max-w-lg truncate font-serif text-base text-[#cbb590]/50 italic">
        {lines[activeLineIdx + 1]?.text ?? ''}
      </p>
    </div>
  );
};


/* ------------------------------- Origami ------------------------------ */

const ORIGAMI_SHADES = ['#8a5a2b', '#a8435a', '#2f7377', '#7d3f66', '#557a33', '#b06a12'];

const OrigamiRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const clipId = `origclip-${uid}`;
  const facets = useMemo(() => {
    const out: Array<{ points: string; fill: string }> = [];
    const cw = 92;
    const ch = 74;
    for (let y = 0; y < 300; y += ch) {
      for (let x = 0; x < 1000; x += cw) {
        const diag = (Math.floor(x / cw) + Math.floor(y / ch)) % 2 === 0;
        const tris = diag
          ? [`${x},${y} ${x + cw},${y} ${x},${y + ch}`, `${x + cw},${y} ${x + cw},${y + ch} ${x},${y + ch}`]
          : [`${x},${y} ${x + cw},${y} ${x + cw},${y + ch}`, `${x},${y} ${x + cw},${y + ch} ${x},${y + ch}`];
        tris.forEach((points) => {
          const k = out.length;
          out.push({ points, fill: ORIGAMI_SHADES[(k * 5 + gi * 2) % ORIGAMI_SHADES.length] });
        });
      }
    }
    return out;
  }, [gi]);
  const fontSize = current.text.length <= 4 ? 252 : current.text.length <= 7 ? 212 : 168;
  const fontFamily = "'Space Grotesk','Noto Sans Devanagari','Noto Sans Arabic','Noto Sans JP','Noto Sans KR','Noto Sans',sans-serif";

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden px-[4cqw]"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {/* folded paper backdrop facets */}
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full opacity-60" viewBox="0 0 100 100" preserveAspectRatio="none">
        <polygon points="0,0 34,0 12,42" fill="#e8b4b8" />
        <polygon points="100,0 64,0 88,36" fill="#a8d8d8" />
        <polygon points="0,100 30,100 10,62" fill="#d9e8c8" />
        <polygon points="100,100 72,100 92,64" fill="#f2d5e0" />
      </svg>
      <svg
        key={`origami-${gi}`}
        viewBox="0 0 1000 300"
        role="img"
        aria-label={current.text}
        className="animate-settle-in relative h-auto"
        style={{ width: 'min(92cqw, 240cqh)', transform: `perspective(900px) rotateX(${(1 - phase) * 22}deg)` }}
      >
        <defs>
          <clipPath id={clipId}>
            <text x="500" y="152" textAnchor="middle" dominantBaseline="middle" textLength={930} lengthAdjust="spacingAndGlyphs" style={{ fontFamily, fontWeight: 800, fontSize, letterSpacing: '-4px' }}>
              {current.text}
            </text>
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          {facets.map((f, i) => (
            <polygon key={i} points={f.points} fill={f.fill} />
          ))}
        </g>
      </svg>
      <p aria-hidden="true" className="relative mt-2 text-sm font-bold text-[#7a6a4f]">
        {words[gi - 1]?.text ?? ''} {words[gi + 1] ? `· ${words[gi + 1].text} ·` : ''}
      </p>
    </div>
  );
};

/* ---------------------------- Constellation --------------------------- */

const ConstellationRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text).slice(0, 8);
  const points = words.map((_, wi) => ({
    x: 14 + (words.length <= 1 ? 36 : (wi * 72) / Math.max(1, words.length - 1)) + (seeded(wi, 701 + activeLineIdx) - 0.5) * 7,
    y: 34 + Math.sin(wi * 1.35 + activeLineIdx) * 15 + (seeded(wi, 702 + activeLineIdx) - 0.5) * 9,
  }));
  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const f = clamp01(lineFraction);
  const sungCount = lineWordIdx < 0 ? 0 : lineWordIdx + 1;

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {Array.from({ length: 26 }).map((_, i) => (
          <circle key={i} cx={seeded(i, 703) * 100} cy={seeded(i, 704) * 100} r="0.55" fill="#ffffff" opacity={0.25 + seeded(i, 705) * 0.5} />
        ))}
        {points.length > 1 && (
          <>
            <path d={pathD} fill="none" stroke="#ffffff" strokeWidth="0.45" strokeDasharray="1.6 1.4" opacity="0.35" />
            <path
              d={points.slice(0, Math.max(2, sungCount)).map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill="none"
              stroke="#ffd60a"
              strokeWidth="0.8"
              opacity="0.95"
            />
          </>
        )}
      </svg>
      {words.map((word, wi) => {
        const p = points[wi];
        const isCurrent = wi === lineWordIdx && lineWordIdx >= 0;
        const sung = lineWordIdx >= 0 && wi <= lineWordIdx;
        return (
          <button
            key={`${active.timeMs}-${wi}`}
            type="button"
            aria-label={`Seek to word: ${word}`}
            onClick={() => onSeek(active.timeMs)}
            className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer text-center font-display font-bold break-words focus-visible:outline-2 focus-visible:outline-white"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              fontSize: isCurrent ? 'clamp(24px,min(6cqw,9cqh),58px)' : 'clamp(13px,2.6cqw,22px)',
              color: isCurrent ? '#ffd60a' : sung ? '#ffffff' : 'rgba(255,255,255,0.45)',
              maxWidth: '24cqw',
            }}
          >
            {isCurrent && <span aria-hidden="true" className="animate-twinkle absolute -top-3 -right-2 text-lg text-[#ffd60a]">✦</span>}
            {word}
          </button>
        );
      })}
      <p aria-hidden="true" className="absolute bottom-[6%] left-1/2 max-w-md -translate-x-1/2 truncate text-sm font-semibold text-white/40">
        {lines[activeLineIdx + 1]?.text ?? ''}
      </p>
      <span className="sr-only">{words[Math.max(0, lineWordIdx)] ?? ''}</span>
      <span aria-hidden="true" className="hidden">{f}</span>
    </div>
  );
};

/* ------------------------------ Ink Brush ----------------------------- */

const BrushRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden px-6"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      <svg aria-hidden="true" className="absolute inset-x-[4%] top-[62%] h-[14cqh] w-[92%]" viewBox="0 0 1000 220" preserveAspectRatio="none">
        <path
          key={`brush-${gi}`}
          d="M30,132 C220,72 420,162 640,98 C780,58 900,112 970,82"
          fill="none"
          stroke="#171717"
          strokeWidth="52"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={100 - phase * 100}
          opacity="0.92"
        />
        <path
          d="M30,140 C260,84 480,168 700,104 C820,70 920,116 965,92"
          fill="none"
          stroke="#171717"
          strokeWidth="10"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={100}
          strokeDashoffset={100 - Math.max(0, phase - 0.08) * 100}
          opacity="0.75"
        />
        {Array.from({ length: 9 }).map((_, i) => (
          <circle key={i} cx={80 + seeded(i, 801 + gi) * 850} cy={40 + seeded(i, 802 + gi) * 150} r={2 + seeded(i, 803 + gi) * 5} fill="#171717" opacity={0.5 * phase} />
        ))}
      </svg>
      <p
        key={`brushword-${gi}`}
        className="relative max-w-[88%] text-center font-serif-display text-[clamp(36px,min(11cqw,15cqh),110px)] leading-none font-black break-words text-[#171717]"
      >
        {current.text}
      </p>
      <p className="relative mt-4 max-w-xl truncate text-center text-sm font-semibold text-[#171717]/55">
        {lines[current.lineIdx]?.text ?? ''}
      </p>
    </div>
  );
};

/* ----------------------------- Roll Credits --------------------------- */

const CreditsRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineFraction } = timing;
  const f = clamp01(lineFraction);
  const itemH = 7; // cqh per credit line
  const offset = 50 - (Math.max(0, activeLineIdx) + f) * itemH;

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[22cqh] bg-[#050505]/70 [mask-image:none]" style={{ opacity: 0.55 }} />
      <div
        className="absolute inset-x-0 top-0 flex flex-col items-center"
        style={{ transform: `translateY(calc(${offset}cqh - ${itemH / 2}cqh))` }}
      >
        <p aria-hidden="true" className="mb-[3cqh] font-serif-display text-[clamp(20px,4cqw,36px)] font-black tracking-wide text-white/80 uppercase">
          Nebula · Lyrical Credits
        </p>
        {lines.map((line, i) => {
          const isActive = i === activeLineIdx;
          return (
            <button
              key={`${line.timeMs}-${i}`}
              type="button"
              aria-label={`Seek to line: ${line.text}`}
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSeek(line.timeMs)}
              className="cursor-pointer truncate px-4 text-center font-display font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#ffd60a]"
              style={{
                height: `${itemH}cqh`,
                lineHeight: `${itemH}cqh`,
                fontSize: isActive ? 'clamp(22px,4.6cqw,44px)' : 'clamp(14px,2.6cqw,24px)',
                color: isActive ? '#ffd60a' : 'rgba(255,255,255,0.5)',
                maxWidth: '92cqw',
              }}
            >
              {line.text || '·'}
            </button>
          );
        })}
        <p aria-hidden="true" className="mt-[4cqh] font-serif text-lg text-white/50 italic">
          Finn. Nebula thanks you for listening.
        </p>
      </div>
    </div>
  );
};

/* ------------------------------- Snowfall ----------------------------- */

const SnowfallRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, lineFraction } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text);
  const f = clamp01(lineFraction);

  return (
    <div className="relative h-full cursor-pointer overflow-hidden">
      {/* drifting snow */}
      {Array.from({ length: 30 }).map((_, i) => {
        const fall = (seeded(i, 901) + f * (0.5 + seeded(i, 902) * 0.7)) % 1;
        return (
          <span
            key={i}
            aria-hidden="true"
            className="absolute rounded-full bg-white"
            style={{
              left: `${seeded(i, 903) * 98 + Math.sin(f * 6 + i) * 1.5}%`,
              top: `${fall * 104 - 2}%`,
              width: 2 + seeded(i, 904) * 3,
              height: 2 + seeded(i, 904) * 3,
              opacity: 0.35 + seeded(i, 905) * 0.5,
            }}
          />
        );
      })}
      {/* snow ground */}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[13cqh] bg-white/90 [border-radius:50%_50%_0_0/100%_100%_0_0]" />
      {words.map((word, wi) => {
        const isCurrent = wi === lineWordIdx;
        const prog = clamp01(f * 1.5 - wi * 0.13);
        const x = 8 + seeded(wi, 906 + activeLineIdx) * 80;
        const y = -6 + prog * 82;
        const landed = prog >= 1;
        return (
          <button
            key={`${active.timeMs}-${wi}`}
            type="button"
            aria-label={`Seek to word: ${word}`}
            onClick={() => onSeek(active.timeMs)}
            className="absolute -translate-x-1/2 cursor-pointer text-center font-display font-extrabold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-white"
            style={{
              left: `${x}%`,
              top: `${y}%`,
              fontSize: isCurrent ? 'clamp(24px,min(6.5cqw,10cqh),64px)' : 'clamp(13px,2.6cqw,22px)',
              color: isCurrent ? '#ffd60a' : landed ? '#e2e8f0' : 'rgba(255,255,255,0.55)',
              transform: `translateX(-50%) rotate(${(seeded(wi, 907 + activeLineIdx) - 0.5) * 14}deg)`,
              maxWidth: '30cqw',
            }}
          >
            {word}
          </button>
        );
      })}
      {words.length === 0 && (
        <p className="absolute top-1/2 left-1/2 -translate-x-1/2 font-display text-2xl font-bold text-white/60">…</p>
      )}
    </div>
  );
};

/* ----------------------------- Kaleidoscope --------------------------- */

const KaleidoscopeRenderer: React.FC<{
  timing: StageTiming;
  onSeek: (ms: number) => void;
}> = ({ timing, onSeek }) => {
  const current = currentAt(timing);
  if (!current) return null;
  const { words, globalWordIdx, wordPhase } = timing;
  const gi = Math.max(0, globalWordIdx);
  const phase = clamp01(wordPhase);
  const copies = 6;
  const palette = ['#f472b6', '#22d3ee', '#ffd60a', '#4ade80', '#a78bfa', '#fb923c'];
  const rot = gi * 7 + phase * 10;

  return (
    <div
      className="relative flex h-full cursor-pointer items-center justify-center overflow-hidden"
      {...seekBoxProps(() => {
        const t = words[gi + 1];
        if (t) onSeek(t.start);
      }, SEEK_NEXT_LABEL)}
    >
      {Array.from({ length: copies }).map((_, k) => (
        <span
          key={k}
          aria-hidden="true"
          className="absolute top-1/2 left-1/2 font-display font-extrabold whitespace-nowrap"
          style={{
            fontSize: 'clamp(20px, min(6cqw, 9cqh), 58px)',
            color: palette[k % palette.length],
            opacity: 0.75,
            transform: `translate(-50%,-50%) rotate(${k * (360 / copies) + rot}deg) translateY(-19cqw)`,
          }}
        >
          {current.text}
        </span>
      ))}
      <span
        key={`kale-centre-${gi}`}
        className="animate-word-pop relative z-10 max-w-[70%] text-center font-display text-[clamp(30px,min(9cqw,13cqh),84px)] leading-none font-black break-words text-white"
      >
        {current.text}
      </span>
      <span aria-hidden="true" className="absolute bottom-4 left-1/2 -translate-x-1/2 text-sm font-bold text-white/40">
        {words[gi - 1]?.text ?? ''} → {words[gi + 1]?.text ?? ''}
      </span>
    </div>
  );
};
/* ------------------------------- Tetris -------------------------------- */

const TETRIS_COLORS = ['#22d3ee', '#f472b6', '#ffd60a', '#4ade80', '#a78bfa', '#fb923c'];

const TetrisRenderer: React.FC<{
  timing: StageTiming;
  lines: LyricLine[];
  onSeek: (ms: number) => void;
}> = ({ timing, lines, onSeek }) => {
  const { activeLineIdx, lineWordIdx, wordPhase } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  if (!active) return null;
  const words = splitLyricWords(active.text);
  const phase = clamp01(wordPhase);
  const slot = Math.max(0, lineWordIdx);
  const locked = words.filter((_, wi) => wi < slot || (wi === slot && phase > 0.75));

  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden px-[5cqw]">
      <div className="relative flex h-[52cqh] w-full max-w-[640px] items-end justify-center gap-[0.8cqw]">
        {words.map((word, wi) => {
          const isCurrent = wi === slot && lineWordIdx >= 0;
          const isLocked = wi < slot || (wi === slot && phase > 0.75);
          const col = TETRIS_COLORS[wi % TETRIS_COLORS.length];
          const fallY = isCurrent ? -(1 - phase) * 34 : 0;
          return (
            <div
              key={`${active.timeMs}-${wi}`}
              className="flex flex-1 items-center justify-center border-2 px-1 text-center"
              style={{
                height: `${34 + (wi % 3) * 9}cqh`,
                minWidth: 0,
                backgroundColor: isLocked ? col : isCurrent ? col : 'rgba(255,255,255,0.06)',
                borderColor: col,
                opacity: isLocked || isCurrent ? 1 : 0.4,
                transform: `translateY(${fallY}cqh)`,
                transition: 'transform 140ms linear',
              }}
            >
              <span
                className="font-display font-extrabold break-words"
                style={{
                  fontSize: 'clamp(11px, min(2.6cqw, 4cqh), 24px)',
                  color: isLocked || isCurrent ? '#111111' : 'rgba(255,255,255,0.55)',
                  writingMode: word.length > 6 ? 'vertical-rl' : undefined,
                }}
              >
                {word}
              </span>
            </div>
          );
        })}
      </div>
      <div aria-hidden="true" className="h-[3px] w-full max-w-[640px] bg-white/60" />
      <p aria-hidden="true" className="mt-3 max-w-lg truncate text-sm font-semibold text-white/45">
        {lines[activeLineIdx + 1]?.text ?? ''}
      </p>
    </div>
  );
};


/* ------------------------------- Stage FX ----------------------------- */

/** Deterministic pseudo-random so decorations never flicker between renders. */
function seeded(seed: number, salt: number): number {
  const x = Math.sin((seed + 1) * (salt + 3) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const DUST: Record<LyricThemeId, { count: number; color: string; opacity: number }> = {
  tunnel: { count: 18, color: '#ffffff', opacity: 0.5 },
  wall: { count: 14, color: '#d7f527', opacity: 0.45 },
  wordwall: { count: 12, color: '#1e40af', opacity: 0.22 },
  book: { count: 10, color: '#33506e', opacity: 0.18 },
  serif: { count: 14, color: '#141310', opacity: 0.22 },
  trail: { count: 12, color: '#475569', opacity: 0.22 },
  rocket: { count: 20, color: '#ffffff', opacity: 0.55 },
  lowpoly: { count: 10, color: '#ffffff', opacity: 0.35 },
  paper: { count: 8, color: '#8a774f', opacity: 0.25 },
  starburst: { count: 16, color: '#ffd60a', opacity: 0.5 },
  romance: { count: 14, color: '#fda4af', opacity: 0.45 },
  anchor: { count: 8, color: '#33506e', opacity: 0.2 },
  sphere: { count: 18, color: '#ffffff', opacity: 0.4 },
  mountain: { count: 12, color: '#ffffff', opacity: 0.4 },
  spawncam: { count: 10, color: '#a3e635', opacity: 0.4 },
  grid: { count: 10, color: '#22d3ee', opacity: 0.4 },
  typewriter: { count: 6, color: '#8a774f', opacity: 0.25 },
  bounce: { count: 10, color: '#ffffff', opacity: 0.35 },
  rings: { count: 12, color: '#ffd60a', opacity: 0.35 },
  spotlight: { count: 8, color: '#ffffff', opacity: 0.3 },
  pixel: { count: 10, color: '#4ade80', opacity: 0.35 },
  waveform: { count: 10, color: '#a78bfa', opacity: 0.35 },
  domino: { count: 8, color: '#cbb590', opacity: 0.3 },
  origami: { count: 8, color: '#7a6a4f', opacity: 0.25 },
  constellation: { count: 16, color: '#ffffff', opacity: 0.5 },
  brush: { count: 6, color: '#171717', opacity: 0.25 },
  credits: { count: 8, color: '#ffffff', opacity: 0.3 },
  snowfall: { count: 14, color: '#ffffff', opacity: 0.5 },
  kaleidoscope: { count: 12, color: '#f472b6', opacity: 0.35 },
  tetris: { count: 8, color: '#22d3ee', opacity: 0.35 },
};

const FX: Record<
  LyricThemeId,
  {
    tint: string;
    vignette: string;
    scanlines: boolean;
    grain: number;
    blend: React.CSSProperties['mixBlendMode'];
  }
> = {
  tunnel: {
    tint: '#a3e635',
    vignette: 'rgba(0,0,0,0.75)',
    scanlines: true,
    grain: 0.07,
    blend: 'overlay',
  },
  wall: {
    tint: '#d7f527',
    vignette: 'rgba(4,14,40,0.72)',
    scanlines: true,
    grain: 0.06,
    blend: 'soft-light',
  },
  wordwall: {
    tint: '#1e40af',
    vignette: 'rgba(37,58,120,0.28)',
    scanlines: false,
    grain: 0.05,
    blend: 'multiply',
  },
  book: {
    tint: '#16283f',
    vignette: 'rgba(64,48,22,0.22)',
    scanlines: false,
    grain: 0.05,
    blend: 'multiply',
  },
  serif: {
    tint: '#f2efe7',
    vignette: 'rgba(0,0,0,0.4)',
    scanlines: false,
    grain: 0.06,
    blend: 'overlay',
  },
  trail: {
    tint: '#1e293b',
    vignette: 'rgba(15,23,42,0.24)',
    scanlines: false,
    grain: 0.04,
    blend: 'multiply',
  },
  rocket: { tint: '#ffd60a', vignette: 'rgba(4,4,20,0.7)', scanlines: false, grain: 0.05, blend: 'overlay' },
  lowpoly: { tint: '#d7f527', vignette: 'rgba(3,8,24,0.55)', scanlines: false, grain: 0.04, blend: 'overlay' },
  paper: { tint: '#8a774f', vignette: 'rgba(90,70,30,0.25)', scanlines: false, grain: 0.06, blend: 'multiply' },
  starburst: { tint: '#ffd60a', vignette: 'rgba(10,4,32,0.65)', scanlines: false, grain: 0.05, blend: 'overlay' },
  romance: { tint: '#f59e0b', vignette: 'rgba(30,6,16,0.6)', scanlines: false, grain: 0.05, blend: 'soft-light' },
  anchor: { tint: '#16283f', vignette: 'rgba(64,48,22,0.2)', scanlines: false, grain: 0.05, blend: 'multiply' },
  sphere: { tint: '#d7f527', vignette: 'rgba(0,0,0,0.8)', scanlines: true, grain: 0.05, blend: 'overlay' },
  mountain: { tint: '#ffd60a', vignette: 'rgba(4,10,22,0.55)', scanlines: false, grain: 0.05, blend: 'overlay' },
  spawncam: { tint: '#a3e635', vignette: 'rgba(0,0,0,0.6)', scanlines: false, grain: 0.05, blend: 'overlay' },
  grid: { tint: '#22d3ee', vignette: 'rgba(2,4,18,0.65)', scanlines: true, grain: 0.05, blend: 'overlay' },
  typewriter: { tint: '#8a774f', vignette: 'rgba(90,70,30,0.22)', scanlines: false, grain: 0.06, blend: 'multiply' },
  bounce: { tint: '#ffd60a', vignette: 'rgba(4,14,30,0.55)', scanlines: false, grain: 0.05, blend: 'overlay' },
  rings: { tint: '#ffd60a', vignette: 'rgba(0,0,0,0.75)', scanlines: false, grain: 0.05, blend: 'overlay' },
  spotlight: { tint: '#ffffff', vignette: 'rgba(0,0,0,0.88)', scanlines: false, grain: 0.04, blend: 'overlay' },
  pixel: { tint: '#4ade80', vignette: 'rgba(2,12,6,0.65)', scanlines: true, grain: 0.05, blend: 'overlay' },
  waveform: { tint: '#a78bfa', vignette: 'rgba(8,4,20,0.6)', scanlines: false, grain: 0.05, blend: 'overlay' },
  domino: { tint: '#cbb590', vignette: 'rgba(16,10,4,0.55)', scanlines: false, grain: 0.06, blend: 'multiply' },
  origami: { tint: '#7a6a4f', vignette: 'rgba(90,70,30,0.2)', scanlines: false, grain: 0.05, blend: 'multiply' },
  constellation: { tint: '#ffffff', vignette: 'rgba(2,6,16,0.7)', scanlines: false, grain: 0.04, blend: 'overlay' },
  brush: { tint: '#171717', vignette: 'rgba(60,50,20,0.18)', scanlines: false, grain: 0.06, blend: 'multiply' },
  credits: { tint: '#ffd60a', vignette: 'rgba(0,0,0,0.7)', scanlines: false, grain: 0.05, blend: 'overlay' },
  snowfall: { tint: '#ffffff', vignette: 'rgba(6,14,26,0.5)', scanlines: false, grain: 0.05, blend: 'overlay' },
  kaleidoscope: { tint: '#f472b6', vignette: 'rgba(10,4,20,0.6)', scanlines: false, grain: 0.05, blend: 'overlay' },
  tetris: { tint: '#22d3ee', vignette: 'rgba(2,6,10,0.6)', scanlines: false, grain: 0.05, blend: 'overlay' },
};

const Grain: React.FC<{ opacity: number; blend: React.CSSProperties['mixBlendMode'] }> = ({
  opacity,
  blend,
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = `nebula-grain-${uid}`;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ opacity, mixBlendMode: blend }}
    >
      <filter id={id}>
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.9"
          numOctaves="3"
          stitchTiles="stitch"
        />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${id})`} />
    </svg>
  );
};

const Scanlines: React.FC<{ color: string }> = ({ color }) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = `nebula-scan-${uid}`;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ opacity: 0.045, color }}
    >
      <pattern id={id} width="3" height="3" patternUnits="userSpaceOnUse">
        <rect width="3" height="1" fill="currentColor" />
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
};

/** Per-theme decorative furniture — flat shapes only, no gradients. */
const ThemeFlair: React.FC<{ themeId: LyricThemeId; currentWord?: string }> = ({
  themeId,
  currentWord,
}) => {
  if (themeId === 'wall') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {[
          'top-4 left-4 border-t-2 border-l-2',
          'top-4 right-4 border-t-2 border-r-2',
          'bottom-4 left-4 border-b-2 border-l-2',
          'bottom-4 right-4 border-b-2 border-r-2',
        ].map((cls) => (
          <span key={cls} className={`absolute h-6 w-6 border-[#d7f527]/40 ${cls}`} />
        ))}
      </div>
    );
  }
  if (themeId === 'wordwall') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute top-1/2 left-3 -translate-y-1/2 rotate-180 text-[10px] font-black tracking-[0.42em] text-[#1e40af]/30 uppercase [writing-mode:vertical-rl]">
          Nebula · live lyrics
        </span>
        <span className="absolute top-1/2 right-3 -translate-y-1/2 text-[10px] font-black tracking-[0.42em] text-[#1e40af]/30 uppercase [writing-mode:vertical-rl]">
          {currentWord?.slice(0, 14) ?? 'now playing'}
        </span>
        <span className="absolute inset-x-[14%] bottom-5 h-px bg-[#1e40af]/20" />
      </div>
    );
  }
  if (themeId === 'book') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute inset-y-0 left-[7%] w-px bg-[#33506e]/20" />
        <span className="absolute inset-y-6 left-[6.4%] w-[2px] bg-[#33506e]/12" />
        <span className="absolute top-6 left-3 text-[9px] font-serif tracking-[0.35em] text-[#33506e]/40 uppercase [writing-mode:vertical-rl]">
          Nebula · lyrics
        </span>
      </div>
    );
  }
  if (themeId === 'trail') {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {[18, 42, 66, 88].map((top, i) => (
          <span
            key={top}
            className="absolute inset-x-6 h-px bg-[#475569]"
            style={{ top: `${top}%`, opacity: 0.06 + i * 0.015 }}
          />
        ))}
      </div>
    );
  }
  if (themeId === 'serif' && currentWord) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <span className="font-serif-display rotate-[-6deg] text-[42cqw] leading-none font-extrabold whitespace-nowrap text-white/[0.045] uppercase select-none">
          {currentWord}
        </span>
      </div>
    );
  }
  return null;
};

const StageEffects: React.FC<{
  themeId: LyricThemeId;
  lineFraction: number;
  currentWord?: string;
}> = ({ themeId, lineFraction, currentWord }) => {
  if (themeId.startsWith('v-')) return null;
  const dust = DUST[themeId];
  const fx = FX[themeId];
  return (
    <>
      <ThemeFlair themeId={themeId} currentWord={currentWord} />
      {/* Floating dust motes, drifting at different speeds */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {Array.from({ length: dust.count }).map((_, i) => {
          const size = 1 + Math.round(seeded(i, 1) * 2);
          return (
            <span
              key={i}
              className="animate-dust absolute rounded-full"
              style={{
                left: `${seeded(i, 2) * 100}%`,
                top: `${seeded(i, 3) * 100}%`,
                width: size,
                height: size,
                backgroundColor: dust.color,
                opacity: dust.opacity * (0.4 + seeded(i, 4) * 0.6),
                animationDelay: `-${seeded(i, 5) * 12}s`,
                animationDuration: `${9 + seeded(i, 6) * 10}s`,
              }}
            />
          );
        })}
      </div>

      {fx.scanlines && <Scanlines color={fx.tint} />}

      {/* Soft edge falloff without a gradient: inset shadow. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ boxShadow: `inset 0 0 90px 18px ${fx.vignette}` }}
      />

      <Grain opacity={fx.grain} blend={fx.blend} />

      {/* Line progress hairline: a quiet cue for where the line is. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-black/10">
        <div
          className="h-full origin-left"
          style={{
            backgroundColor: fx.tint,
            opacity: 0.75,
            transform: `scaleX(${lineFraction})`,
          }}
        />
      </div>
    </>
  );
};

/* -------------------------------- Stage ------------------------------- */


interface LyricsStageProps {
  syncedLines: LyricLine[];
  plainLyrics: string | null;
  loading: boolean;
  progressMs: number;
  isPlaying?: boolean;
  /** User-calibrated lyric sync shift in ms (streams differ from lyric sources). */
  syncOffsetMs?: number;
  theme: LyricThemeId;
  onSeek: (ms: number) => void;
  backdropUrl?: string;
  emptyText?: string;
  /** Announce line changes to screen readers (off for duplicate/background stages). */
  announce?: boolean;
  /** Edge-to-edge rendering for the fullscreen dialog (no rounding). */
  flush?: boolean;
  className?: string;
}

const FALLBACK_LINE_CLASS: Record<LyricThemeId, string> = {
  tunnel: 'text-xl font-bold text-white/70',
  wall: 'text-2xl font-extrabold text-[#d7f527]',
  wordwall: 'text-2xl font-extrabold text-[#1e40af]',
  book: 'font-serif text-lg text-[#33506e]',
  serif: 'font-serif-display text-2xl font-bold text-[#141310]',
  trail: 'font-serif text-xl italic text-[#475569]',
  rocket: 'text-xl font-bold text-white/75',
  lowpoly: 'text-2xl font-extrabold text-white',
  paper: 'font-serif text-lg text-[#6b5b3e]',
  starburst: 'text-2xl font-extrabold text-[#ffd60a]',
  romance: 'font-serif text-xl italic text-rose-100/80',
  anchor: 'font-serif text-lg text-[#33506e]',
  sphere: 'text-xl font-bold text-white/75',
  mountain: 'text-xl font-bold text-white/75',
  spawncam: 'text-xl font-bold text-white',
  grid: 'text-xl font-bold text-white',
  typewriter: 'font-mono text-lg text-[#2c2417]',
  bounce: 'text-xl font-bold text-white',
  rings: 'text-xl font-bold text-white',
  spotlight: 'text-xl font-bold text-white',
  pixel: 'font-mono text-xl font-black uppercase text-[#4ade80]',
  waveform: 'text-xl font-bold text-white',
  domino: 'font-serif text-xl text-[#cbb590]',
  origami: 'font-serif text-xl text-[#7a6a4f]',
  constellation: 'text-xl font-bold text-white',
  brush: 'font-serif-display text-2xl font-black text-[#171717]',
  credits: 'text-lg font-bold text-white/70',
  snowfall: 'text-xl font-bold text-white',
  kaleidoscope: 'text-xl font-bold text-white',
  tetris: 'text-xl font-bold text-white',
};

const LIGHT_THEMES: LyricThemeId[] = [
  'wordwall',
  'book',
  'serif',
  'trail',
  'paper',
  'anchor',
  'typewriter',
  'origami',
  'brush',
];

export const LyricsStage: React.FC<LyricsStageProps> = ({
  syncedLines,
  plainLyrics,
  loading,
  progressMs,
  isPlaying = false,
  syncOffsetMs = 0,
  theme: themeId,
  onSeek,
  emptyText = 'No lyrics found for this version — enjoy the music.',
  announce = true,
  flush = false,
  className = '',
}) => {
  const theme = getLyricTheme(themeId);
  const vibe = VIBES.find((v) => v.id === themeId);
  const [a11y, setA11y] = useLyricA11y();
  const [showA11y, setShowA11y] = useState(false);
  const displayProgress = useSmoothProgress(progressMs, isPlaying);
  const flatWords = useMemo(() => flattenWords(syncedLines), [syncedLines]);
  const timing = useMemo(
    () => computeTiming(syncedLines, flatWords, displayProgress + syncOffsetMs),
    [syncedLines, flatWords, displayProgress, syncOffsetMs],
  );

  const isLight = LIGHT_THEMES.includes(themeId);

  // Script detection: Hindi/Arabic/CJK/Korean lyrics get the right lang, dir
  // and font stack instead of being squeezed through a Latin font.
  const lyricLang = useMemo(
    // The synced lines are what is actually displayed, so they decide the
    // language (plainLyrics can be a different script for the same song).
    () =>
      detectLyricLanguage(
        syncedLines.length > 0
          ? syncedLines.map((l) => l.text)
          : plainLyrics
            ? plainLyrics.split('\n')
            : [],
      ),
    [syncedLines, plainLyrics],
  );
  const passageHindi = lyricLang.lang === 'hi';
  const mood = useMemo(
    () =>
      detectSongMood(
        syncedLines.length > 0
          ? syncedLines.map((l) => l.text)
          : (plainLyrics?.split('\n') ?? []),
      ),
    [syncedLines, plainLyrics],
  );
  const look = MOOD_LOOK[mood];
  // Only restyle plain sans themes: serif/mono themes keep their identity,
  // and non-Latin lyrics keep their script fonts.
  const moodFont =
    !vibe && !lyricLang.nonLatin && !/font-(serif|mono)/.test(FALLBACK_LINE_CLASS[themeId])
      ? look.font
      : undefined;
  const trackSeed = useMemo(
    () => passageSeed(syncedLines[0]?.text ?? plainLyrics?.slice(0, 80) ?? 'nebula'),
    [syncedLines, plainLyrics],
  );

  let body: React.ReactNode;
  if (loading) {
    body = (
      <div
        className={`flex h-full items-center justify-center text-sm ${
          isLight ? 'text-[#475569]/70' : 'text-white/50'
        }`}
      >
        <span className="animate-pulse">Fetching lyrics…</span>
      </div>
    );
  } else if (syncedLines.length > 0 && vibe) {
    body = (
      <VibeStage vibe={vibe} timing={timing} lines={syncedLines} onSeek={onSeek} scale={a11y.scale} nonLatin={lyricLang.nonLatin} />
    );
  } else if (syncedLines.length > 0) {
    switch (themeId) {
      case 'tunnel':
        body = <TunnelRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'wall':
        body = <WallRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'wordwall':
        body = <WordwallRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'book':
        body = (
          <BookRenderer
            timing={timing}
            lines={syncedLines}
            onSeek={onSeek}
            hindi={passageHindi}
            seed={trackSeed}
          />
        );
        break;
      case 'serif':
        body = <SerifRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'trail':
        body = <TrailRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'rocket':
        body = <RocketRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'lowpoly':
        body = <LowPolyRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'paper':
        body = (
          <PaperRenderer
            timing={timing}
            lines={syncedLines}
            onSeek={onSeek}
            hindi={passageHindi}
            seed={trackSeed}
          />
        );
        break;
      case 'starburst':
        body = <StarburstRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'romance':
        body = <RomanceRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'anchor':
        body = (
          <AnchorRenderer
            timing={timing}
            lines={syncedLines}
            onSeek={onSeek}
            hindi={passageHindi}
            seed={trackSeed}
          />
        );
        break;
      case 'sphere':
        body = <SphereRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'mountain':
        body = <MountainRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'spawncam':
        body = <SpawnCamRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'grid':
        body = <GridRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'typewriter':
        body = <TypewriterRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'bounce':
        body = <BounceRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'rings':
        body = <RingsRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'spotlight':
        body = <SpotlightRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'pixel':
        body = <PixelRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'waveform':
        body = <WaveformRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'domino':
        body = <DominoRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'origami':
        body = <OrigamiRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'constellation':
        body = <ConstellationRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'brush':
        body = <BrushRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'credits':
        body = <CreditsRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'snowfall':
        body = <SnowfallRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
      case 'kaleidoscope':
        body = <KaleidoscopeRenderer timing={timing} onSeek={onSeek} />;
        break;
      case 'tetris':
        body = <TetrisRenderer timing={timing} lines={syncedLines} onSeek={onSeek} />;
        break;
    }
  } else if (plainLyrics) {
    body = (
      <div className="h-full overflow-y-auto px-6 py-8" style={{ background: vibe?.bg }}>
        <div className="flex min-h-full flex-col items-center justify-center gap-3 text-center">
          {plainLyrics.split('\n').map((line, i) => (
            <p key={i} className={FALLBACK_LINE_CLASS[themeId] ?? 'text-xl font-bold'} style={{ color: vibe?.fg }}>
              {line || ' '}
            </p>
          ))}
        </div>
      </div>
    );
  } else {
    body = (
      <div
        className={`flex h-full items-center justify-center px-6 text-center text-sm ${
          isLight ? 'text-[#475569]/80' : 'text-white/50'
        }`}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden ${a11y.calm ? 'lyric-calm' : ''} ${flush ? 'rounded-none' : 'rounded-2xl'} [container-type:size] [touch-action:manipulation] ${theme.containerClass} ${className}`}
      role="region"
      lang={lyricLang.lang}
      dir={lyricLang.dir}
      data-lyric-lang={lyricLang.lang}
      data-lyric-mood={mood}
      style={lyricLang.nonLatin ? { fontFamily: lyricLang.fontFamily } : undefined}
      data-lyric-clock={Math.round(displayProgress)}
      data-lyric-word={
        timing.globalWordIdx >= 0 ? timing.words[timing.globalWordIdx]?.text : ''
      }
      data-lyric-word-start={
        timing.globalWordIdx >= 0 ? Math.round(timing.words[timing.globalWordIdx].start) : 0
      }
      data-lyric-word-end={
        timing.globalWordIdx >= 0
          ? Math.round(
              timing.words[timing.globalWordIdx].start +
                timing.words[timing.globalWordIdx].dur,
            )
          : 0
      }
      aria-label={`Lyrics — ${theme.name} theme${
        syncedLines[timing.activeLineIdx]?.words?.length ? ', word-synced' : ''
      }`}
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announce ? syncedLines[timing.activeLineIdx]?.text ?? '' : ''}
      </span>
      <div
        className={`absolute inset-0 ${moodFont ? 'lyric-mood-font' : ''}`}
        style={{ filter: [look.filter, a11y.contrast && 'contrast(1.35)'].filter(Boolean).join(' ') || undefined, '--mood-font': moodFont } as React.CSSProperties}
      >
        <MotionConfig reducedMotion={a11y.calm ? 'always' : 'user'}>{body}</MotionConfig>
      </div>
      {look.tint && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-40 mix-blend-soft-light"
          style={{ backgroundColor: look.tint }}
        />
      )}
      <div className="absolute top-2 right-2 z-30 flex gap-1 text-xs font-bold text-white" onClick={(e) => e.stopPropagation()}>
        {showA11y &&
          [
            { text: 'A−', label: 'Smaller text', off: !vibe, run: () => setA11y({ scale: Math.max(0.7, a11y.scale - 0.15) }) },
            { text: 'A+', label: 'Larger text', off: !vibe, run: () => setA11y({ scale: Math.min(1.6, a11y.scale + 0.15) }) },
            { text: 'Contrast', label: 'High contrast', on: a11y.contrast, run: () => setA11y({ contrast: !a11y.contrast }) },
            { text: 'Calm', label: 'Reduce motion', on: a11y.calm, run: () => setA11y({ calm: !a11y.calm }) },
          ].map((b) =>
            b.off ? null : (
              <button key={b.label} type="button" aria-label={b.label} aria-pressed={b.on} onClick={b.run} className={`h-8 min-w-8 cursor-pointer rounded-full px-2 ${b.on ? 'bg-[#ffd60a] text-black' : 'bg-black/70'}`}>
                {b.text}
              </button>
            ),
          )}
        <button type="button" aria-label="Lyric accessibility options" aria-expanded={showA11y} onClick={() => setShowA11y(!showA11y)} className="h-8 w-8 cursor-pointer rounded-full bg-black/70">
          Aa
        </button>
      </div>
      <StageEffects
        themeId={themeId}
        lineFraction={timing.lineFraction}
        currentWord={
          timing.globalWordIdx >= 0 ? timing.words[timing.globalWordIdx]?.text : undefined
        }
      />
    </div>
  );
};

/* ------------------------------- Picker ------------------------------- */

interface LyricThemePickerProps {
  value: LyricThemeId;
  onChange: (theme: LyricThemeId) => void;
}

const SWATCH_TEXT_CLASS: Record<LyricThemeId, string> = {
  tunnel: 'font-bold text-white',
  wall: 'font-extrabold text-[#d7f527]',
  wordwall: 'font-extrabold text-[#1e40af] lowercase',
  book: 'font-serif text-[#33506e]',
  serif: 'font-serif-display font-extrabold text-[#141310] uppercase',
  trail: 'font-serif italic text-[#475569]',
  rocket: 'font-bold text-white',
  lowpoly: 'font-extrabold text-white',
  paper: 'font-serif text-[#6b5b3e]',
  starburst: 'font-extrabold text-[#ffd60a]',
  romance: 'font-serif italic text-rose-100',
  anchor: 'font-extrabold text-[#16283f]',
  sphere: 'font-bold text-white',
  mountain: 'font-extrabold text-[#ffd60a]',
  spawncam: 'font-extrabold text-[#a3e635]',
  grid: 'font-extrabold text-white',
  typewriter: 'font-mono font-bold text-[#2c2417]',
  bounce: 'font-extrabold text-white',
  rings: 'font-extrabold text-white',
  spotlight: 'font-extrabold text-[#ffd60a]',
  pixel: 'font-mono font-black text-[#4ade80] uppercase',
  waveform: 'font-extrabold text-white',
  domino: 'font-extrabold text-[#f5e6c8]',
  origami: 'font-serif font-bold text-[#7a6a4f]',
  constellation: 'font-bold text-white',
  brush: 'font-serif-display font-black text-[#171717]',
  credits: 'font-bold text-white/80',
  snowfall: 'font-extrabold text-white',
  kaleidoscope: 'font-extrabold text-white',
  tetris: 'font-extrabold text-white',
};

const SWATCH_TEXT: Record<LyricThemeId, string> = {
  tunnel: 'Aa',
  wall: 'Aa',
  wordwall: 'word',
  book: 'Aa',
  serif: 'Aa',
  trail: 'Aa',
  rocket: 'Aa',
  lowpoly: 'Aa',
  paper: 'Aa',
  starburst: 'Aa',
  romance: 'Aa',
  anchor: 'word',
  sphere: 'Aa',
  mountain: 'Aa',
  spawncam: 'Aa',
  grid: 'Aa',
  typewriter: 'Aa_',
  bounce: 'Aa',
  rings: 'Aa',
  spotlight: 'Aa',
  pixel: 'Aa',
  waveform: 'Aa',
  domino: 'Aa',
  origami: 'Aa',
  constellation: 'Aa',
  brush: 'Aa',
  credits: 'Aa',
  snowfall: 'Aa',
  kaleidoscope: 'Aa',
  tetris: 'Aa',
};

export const LyricThemePicker: React.FC<LyricThemePickerProps> = ({ value, onChange }) => (
  <div
    className="flex gap-2 overflow-x-auto px-1 py-1"
    role="group"
    aria-label="Lyrics theme. Press T to cycle."
  >
    {LYRIC_THEMES.map((t) => {
      const active = t.id === value;
      return (
        <button
          key={t.id}
          type="button"
          aria-pressed={active}
          aria-keyshortcuts="T"
          title={`${t.name} — ${t.tagline}`}
          onClick={() => onChange(t.id)}
          className={`w-[118px] shrink-0 cursor-pointer rounded-xl border p-2 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a] ${
            active
              ? 'border-[#ffd60a] bg-white/[0.08] ring-1 ring-[#ffd60a]'
              : 'border-white/10 bg-white/[0.03] hover:border-white/30'
          }`}
        >
          <span
            aria-hidden="true"
            className="flex h-11 items-center justify-center overflow-hidden rounded-lg text-lg shadow-inner"
            style={{ background: t.swatch }}
          >
            <span className={SWATCH_TEXT_CLASS[t.id]} style={{ color: VIBES.find((v) => v.id === t.id)?.fg }}>{SWATCH_TEXT[t.id] ?? 'Aa'}</span>
          </span>
          <span className="mt-1.5 block truncate text-xs font-bold text-white">
            {t.name}
          </span>
        </button>
      );
    })}
  </div>
);

/* ----------------------------- Sync offset ---------------------------- */

function formatOffset(ms: number): string {
  const sec = Math.abs(ms / 1000).toFixed(1);
  return `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${sec}s`;
}

interface LyricSyncControlProps {
  offsetMs: number;
  onChange: (ms: number) => void;
  tone?: 'dark' | 'light';
  className?: string;
}

/**
 * Streams, Bluetooth headsets and lyric sources never start on the same
 * millisecond. A small persisted offset lets the listener land the highlight
 * exactly on the syllable without touching any timestamps.
 */
export const LyricSyncControl: React.FC<LyricSyncControlProps> = ({
  offsetMs,
  onChange,
  tone = 'dark',
  className = '',
}) => {
  const btn =
    tone === 'dark'
      ? 'bg-white/[0.07] text-white hover:bg-white/[0.16] focus-visible:outline-[#ffd60a]'
      : 'bg-black/[0.08] text-[#141310] hover:bg-black/[0.16] focus-visible:outline-[#141310]';
  const nudge = (delta: number) =>
    onChange(Math.max(-3000, Math.min(3000, Math.round((offsetMs + delta) / 100) * 100)));
  const step = (delta: number) => (
    <button
      type="button"
      aria-label={`Shift lyrics ${delta < 0 ? 'earlier' : 'later'} by ${
        Math.abs(delta) / 1000
      } seconds`}
      title={`Lyrics ${delta < 0 ? 'earlier' : 'later'} (${delta > 0 ? '+' : '−'}${
        Math.abs(delta) / 1000
      }s)`}
      onClick={() => nudge(delta)}
      className={`inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold tabular-nums transition-colors focus-visible:outline-2 ${btn}`}
    >
      {delta > 0 ? '+' : '−'}
      {Math.abs(delta) / 1000}
    </button>
  );
  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${className}`}
      role="group"
      aria-label="Lyric sync offset"
    >
      <span
        className={`mr-0.5 text-[11px] font-bold tracking-wider uppercase ${
          tone === 'dark' ? 'text-[#a7a7a7]' : 'text-black/50'
        }`}
      >
        Sync
      </span>
      {step(-500)}
      {step(-100)}
      <button
        type="button"
        aria-label={`Lyric sync offset ${formatOffset(offsetMs)}. Activate to reset to zero.`}
        title="Reset sync offset"
        onClick={() => onChange(0)}
        className={`min-w-[58px] cursor-pointer rounded-full px-2 py-1.5 text-center font-mono text-[11px] font-bold tabular-nums transition-colors focus-visible:outline-2 ${btn}`}
      >
        {formatOffset(offsetMs)}
      </button>
      {step(100)}
      {step(500)}
    </div>
  );
};
