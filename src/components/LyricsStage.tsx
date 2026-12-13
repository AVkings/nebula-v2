import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const { activeLineIdx, lineWordIdx, lineFraction } = timing;
  const active = lines[activeLineIdx] ?? lines[0];
  const prevLine = lines[activeLineIdx - 1];
  if (!active) return null;
  const lineIdx = Math.max(0, activeLineIdx);
  const kind = lineIdx % 5;
  const palette = COVER_PALETTES[lineIdx % COVER_PALETTES.length];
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
        className="absolute top-0 left-0 bg-[#ece3c8]"
        style={{
          width: '260cqw',
          height: '260cqh',
          transformOrigin: '0 0',
          transform: `translate(${camTx}cqw, ${camTy}cqh) scale(${scale}) translate(${shakeX}px, ${shakeY}px)`,
          boxShadow: 'inset 0 0 140px 40px rgba(101,80,30,0.32)',
        }}
      >
        {/* Masthead */}
        <div aria-hidden="true" className="absolute top-[1%] left-1/2 w-[76%] -translate-x-1/2 text-center">
          <p className="text-[0.9cqw] font-bold tracking-[0.4em] text-[#171204]/60 uppercase">
            Est. MMXXVI · Daily words · No. {lines.length}
          </p>
          <p
            className="font-serif-display leading-none font-black text-[#171204]"
            style={{ fontSize: '5.2cqw', letterSpacing: '-0.01em' }}
          >
            The Nebula Times
          </p>
          <span className="mx-auto mt-[0.8cqw] block h-[3px] w-full bg-[#171204]" />
          <span className="mx-auto mt-[2px] block h-px w-full bg-[#171204]/70" />
        </div>
        {/* Column rules */}
        <span aria-hidden="true" className="absolute inset-y-[3%] left-[33.4%] w-px bg-[#171204]/25" />
        <span aria-hidden="true" className="absolute inset-y-[3%] left-[66.7%] w-px bg-[#171204]/25" />
        <span aria-hidden="true" className="absolute inset-x-[3%] top-[9%] h-[3px] bg-[#171204]" />
        <span aria-hidden="true" className="absolute inset-x-[3%] top-[9.6%] h-px bg-[#171204]/60" />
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
              <p className={`mb-1 border-b pb-0.5 text-[0.95cqw] font-bold tracking-[0.22em] uppercase ${isActive ? 'border-[#171204]/50 text-[#171204]/70' : 'border-[#171204]/20 text-[#171204]/40'}`}>
                {SECTIONS[i % 3]} · Item {i + 1}
              </p>
              <p
                className={`leading-snug font-bold ${
                  isActive
                    ? 'font-serif-display font-black text-[#171204] uppercase'
                    : 'font-serif text-justify text-[#4a3f22]/75'
                }`}
                style={{ fontSize: isActive ? '4cqw' : '1.9cqw' }}
              >
                {isActive && lineWords.length > 0
                  ? lineWords.map((w, wi) => {
                      const isCurrent = wi === currentSlot && globalWordIdx >= 0;
                      const sung = globalWordIdx >= 0 && wi <= currentSlot;
                      return (
                        <React.Fragment key={wi}>
                          <span
                            className={sung && !isCurrent ? 'underline decoration-[#b91c1c] decoration-[0.08em] underline-offset-[0.18em]' : ''}
                            style={
                              isCurrent
                                ? {
                                    backgroundColor: '#171204',
                                    color: '#f5d90a',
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
                    })
                  : line.text}
              </p>
            </div>
          );
        })}
      </div>
      <span className="sr-only">{currentWord?.text ?? ''}</span>
      <span aria-hidden="true" className="absolute right-4 bottom-3 text-[10px] font-bold tracking-[0.3em] text-[#33506e]/40 uppercase">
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

const SPAWN_ZONES = [
  { x: 22, y: 34 },
  { x: 78, y: 30 },
  { x: 50, y: 20 },
  { x: 24, y: 68 },
  { x: 76, y: 70 },
  { x: 18, y: 50 },
  { x: 82, y: 50 },
  { x: 50, y: 78 },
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

  // Spawn zone for this line (seeded), avoiding the remembered last zone.
  const lineKey = active ? `${active.timeMs}` : '';
  let zoneIdx = Math.floor(seeded(L, 101) * SPAWN_ZONES.length);
  if (
    spawnCamMemory.lineKey !== lineKey &&
    zoneIdx === spawnCamMemory.zoneIdx
  ) {
    zoneIdx = (zoneIdx + 3) % SPAWN_ZONES.length;
  }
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
              left: `${100 - zone.x}%`,
              top: `${100 - zone.y}%`,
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
};

const LIGHT_THEMES: LyricThemeId[] = ['wordwall', 'book', 'serif', 'trail', 'paper', 'anchor'];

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
    }
  } else if (plainLyrics) {
    body = (
      <div className="h-full overflow-y-auto px-6 py-8">
        <div className="flex min-h-full flex-col items-center justify-center gap-3 text-center">
          {plainLyrics.split('\n').map((line, i) => (
            <p key={i} className={FALLBACK_LINE_CLASS[themeId]}>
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
      className={`relative overflow-hidden ${flush ? 'rounded-none' : 'rounded-2xl'} [container-type:size] [touch-action:manipulation] ${theme.containerClass} ${className}`}
      role="region"
      lang={lyricLang.lang}
      dir={lyricLang.dir}
      data-lyric-lang={lyricLang.lang}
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
      {body}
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
            <span className={SWATCH_TEXT_CLASS[t.id]}>{SWATCH_TEXT[t.id]}</span>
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
