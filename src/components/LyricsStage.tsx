import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LyricThemeId } from '../types/nimbus';
import type { LyricLine } from '../types/nimbus';
import { LYRIC_THEMES } from '../lyrics/lyricThemes';
import { computeTiming, flattenWords } from '../lyrics/timing';
import { detectLyricLanguage } from '../lyrics/language';
import { MINE } from './MyStages';
import { useLyricA11y } from '../lyrics/a11y';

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

const BG: Record<LyricThemeId, React.CSSProperties> = {
  royal: { background: '#1414c8', color: '#a6f01e' },
  lime: { background: '#cdea3c', color: '#1d2bd6' },
  book: { background: '#dfe8f5', color: '#26364d', fontFamily: "'Playfair Display', serif" },
  condensed: { background: '#cfe0ff', color: '#0b0f2e', fontFamily: "'Playfair Display', serif" },
  echo: { background: '#eef2fb', color: '#1c2030', fontWeight: 400 },
  beam: { background: 'radial-gradient(circle at 50% 40%, #1b2fb0, #070b45 75%)', color: '#d8f7c0' },
  glow: { background: 'radial-gradient(ellipse at 50% 100%, #4a1c55, #07060a 65%)', color: '#f4f2ff' },
  nebula: { background: 'radial-gradient(circle at 25% 20%, #9b4dff99, transparent 40%), radial-gradient(circle at 80% 60%, #6a2bd999, transparent 45%), #1c0b52', color: '#c9c2ff' },
  sunset: { background: 'radial-gradient(circle at 15% 15%, #ffa033, transparent 45%), radial-gradient(circle at 85% 90%, #2946e6, transparent 55%), #ee3f7d', color: '#fff' },
  retro: { background: '#f284a2', color: '#faebcd', fontFamily: "'Abril Fatface', serif" },
  street: { background: '#121011', color: '#ff2424', fontFamily: "'Anton', sans-serif" },
  map: { background: 'radial-gradient(circle, #0b4a47, #041b1c 80%)', color: '#7fd1bb' },
  rocket: { background: '#0b0d22', color: '#fff' },
  lowpoly: { background: '#1c2f52', color: '#fff' },
  paper: { background: '#e8ddc4', color: '#222' },
  starburst: { background: '#2a1a5e', color: '#fff' },
  romance: { background: '#3a1622', color: '#fff' },
  anchor: { background: '#efeee8', color: '#222' },
  sphere: { background: '#05060a', color: '#fff' },
  mountain: { background: '#10203d', color: '#fff' },
  thread: { background: '#160b2e', color: '#fff' },
  anchorword: { background: '#101418', color: '#d8ff3e' },
  soft: { background: 'radial-gradient(ellipse at center, #f4f4ff 40%, #aeb4ee)', color: '#1a1c70' },
};

const Stage: React.FC<{ id: LyricThemeId; text: string; prev: string; next: string; now: number; line: number; scale: number; latin: boolean }> = ({ line, id, text, prev, next, now, scale, latin }) => {
  const words = text.split(/\s+/).filter(Boolean);
  const i = Math.max(0, now);
  const word = words[i] ?? text;
  const size = (cq: number) => `calc(min(${cq}cqw, ${cq * 1.7}cqh) * ${scale})`;
  const sans = latin ? "'Jost', sans-serif" : undefined;
  const center = 'relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-[5cqw] text-center font-extrabold leading-[1.05]';
  const wrap = (children: React.ReactNode, style?: React.CSSProperties) => (
    <div className={center} style={{ ...BG[id], ...style, ...(latin ? { fontFamily: style?.fontFamily ?? BG[id].fontFamily ?? sans } : { fontFamily: 'inherit' }) }}>{children}</div>
  );

  if (id === 'royal') {
    const shown = words.slice(0, i + 1);
    return wrap(<p style={{ fontSize: size(shown.length < 3 ? 13 : 9) }}>{shown.map((w, k) => <span key={k} className="vibe-pop mx-[0.12em] inline-block">{w}</span>)}{i === words.length - 1 && <span className="vibe-pop inline-block">♡</span>}</p>);
  }
  if (id === 'lime') return wrap(<p key={i} className="vibe-pop" style={{ fontSize: size(word.length > 6 ? 17 : 27) }}>{word}</p>);
  if (id === 'condensed') return wrap(<p key={i} className="vibe-slam whitespace-nowrap uppercase" style={{ fontSize: size(word.length > 7 ? 18 : 30), transform: 'scaleX(.62)' }}>{word}</p>);
  if (id === 'echo') return wrap(<>
    <p key={`g${i}`} aria-hidden="true" className="vibe-blur absolute whitespace-nowrap opacity-10" style={{ fontSize: size(28) }}>{word}</p>
    <p key={i} className="vibe-blur relative" style={{ fontSize: size(9) }}>{word}</p>
  </>);
  if (id === 'soft') return wrap(<>
    <p className="font-medium opacity-60" style={{ fontSize: size(3.4) }}>{prev}</p>
    <p className="my-[2cqh]" style={{ fontSize: size(6) }}>{words.map((w, k) => <span key={k} className="mx-[0.14em] inline-block" style={k === i ? { color: '#2b2fe0', transform: 'scale(1.18)' } : { opacity: k < i ? 1 : 0.55 }}>{w}</span>)}</p>
    <p className="font-medium opacity-60" style={{ fontSize: size(3.4) }}>{next}</p>
  </>);
  if (id === 'glow') {
    const from = Math.floor(i / 4) * 4;
    return wrap(<p style={{ fontSize: size(11) }}>{words.slice(from, i + 1).map((w, k) => <span key={k} className="vibe-rise mx-[0.1em] inline-block" style={{ color: from + k === i ? '#ff5c9d' : '#b9c4ff' }}>{w}</span>)}</p>);
  }
  if (id === 'retro') {
    const [bg, fg, alt] = [['#faebcd', '#f284a2', '#e0d873'], ['#e0d873', '#f284a2', '#faebcd'], ['#f284a2', '#faebcd', '#e0d873']][line % 3];
    return wrap(<>
      <p key={`g${i}`} aria-hidden="true" className="vibe-slide absolute -bottom-[6cqh] whitespace-nowrap" style={{ fontSize: size(34), color: alt }}>{word}</p>
      <span aria-hidden="true" className="retro-spin absolute top-[8cqh] left-[6cqw]" style={{ color: alt, fontSize: size(16) }}>✺</span>
      <p className="relative self-start text-left leading-[0.9]" style={{ fontSize: size(10) }}>{words.slice(0, i).join(' ')}</p>
      <p key={i} className="vibe-pop relative self-end leading-[0.9]" style={{ fontSize: size(19) }}>{word}</p>
    </>, { background: bg, color: fg, fontFamily: latin ? "'Abril Fatface', serif" : undefined, fontWeight: 400 });
  }
  if (id === 'street') {
    const color = ['#ff2424', '#fff200', '#fff'][i % 3];
    return wrap(<>
      <p key={`o${i}`} aria-hidden="true" className="vibe-blur absolute whitespace-nowrap uppercase" style={{ fontSize: size(32), color: 'transparent', WebkitTextStroke: `1px ${color}`, opacity: 0.35, rotate: '-6deg' }}>{word}</p>
      <p className="relative uppercase" style={{ fontSize: size(6) }}>{words.slice(0, i).join(' ')}</p>
      <p key={i} className="vibe-slam relative whitespace-nowrap uppercase" style={{ fontSize: size(word.length > 7 ? 17 : 25), color, rotate: i % 2 ? '3deg' : '-4deg', transform: 'skewX(-8deg)' }}>{word}</p>
    </>, { background: '#121011', color: '#fff', fontFamily: latin ? "'Anton', sans-serif" : undefined, fontWeight: 400 });
  }
  if (id === 'map') {
    const road = 'repeating-linear-gradient(90deg,transparent 0 70px,#b4c964 70px 73px,transparent 73px 80px)';
    return wrap(<>
      {line % 2 === 1 ? (
        <span aria-hidden="true" className="map-drift absolute -inset-[40%]" style={{ background: `${road}, ${road.replace('90deg', '0deg')}, #1c2422` }} />
      ) : (
        ['top-[14%] left-[8%]', 'top-[20%] right-[10%]', 'bottom-[12%] left-[20%]'].map((pos) => <span key={pos} aria-hidden="true" className={`map-drift absolute ${pos} text-white/70`} style={{ fontSize: size(11) }}>☁</span>)
      )}
      <div key={line} className="vibe-rise relative -rotate-3 uppercase" style={{ textShadow: '0 3px 0 #06201f' }}>
        <p className="font-extralight" style={{ fontSize: size(6) }}>{words.slice(0, i).join(' ')}</p>
        <p key={i} className="vibe-pop" style={{ fontSize: size(15), color: i % 2 ? '#fff' : '#48b597' }}>{word}</p>
      </div>
    </>, { background: 'radial-gradient(circle, #0b4a47, #041b1c 80%)', color: '#7fd1bb' });
  }
  if (id === 'thread') {
    // The thread takes a new shape on every word, and the line is written along it.
    const y = (k: number) => 150 + Math.sin(k * 2.3 + i * 1.7 + line) * 90;
    const path = `M 20 ${y(0)} C 220 ${y(1)}, 320 ${y(2)}, 500 ${y(3)} S 820 ${y(4)}, 980 ${y(5)}`;
    return wrap(
      <svg viewBox="0 0 1000 300" className="h-full w-full" role="img" aria-label={text}>
        <path id="lyric-thread" d={path} fill="none" stroke="#ff7ac8" strokeWidth="3" />
        <text fontSize={Math.min(58, 1500 / Math.max(1, text.length))} fill="#fff" dy="-14">
          <textPath href="#lyric-thread" startOffset="50%" textAnchor="middle">
            {words.map((w, k) => <tspan key={k} fill={k === i ? '#ffe45c' : '#fff'} opacity={k <= i ? 1 : 0.4}>{w} </tspan>)}
          </textPath>
        </text>
      </svg>, { background: '#160b2e' });
  }
  // beam, nebula, sunset: small previous word, big current word, small next word
  const side = (w: string | undefined, x: string) => <p className="h-[1.2em] opacity-75" style={{ fontSize: size(5), transform: `translateX(${x})` }}>{w}</p>;
  return wrap(<>
    {id === 'nebula' && [['#d96bff', '58%', -22], ['#9dff6b', '68%', -28]].map(([c, top, r]) => <span key={String(c)} aria-hidden="true" className="absolute left-[-5%] h-[0.8cqh] w-[105%] rounded-full opacity-80" style={{ background: c as string, top: top as string, rotate: `${r}deg` }} />)}
    {side(words[i - 1], '-4cqw')}
    <p key={i} className="vibe-rise relative my-[1cqh]" style={{ fontSize: size(12) }}>
      <span className="inline-block px-[0.15em]" style={id === 'nebula' ? { background: '#7c6cf0', color: '#fff' } : undefined}>{word}</span>
      {id === 'beam' && <span aria-hidden="true" className="absolute top-full left-1/2 h-[34cqh] w-[80%] -translate-x-1/2 opacity-90 blur-sm" style={{ background: 'repeating-linear-gradient(90deg,#d6ff6a 0 8%,transparent 8% 16%)', maskImage: 'linear-gradient(#000,transparent)' }} />}
    </p>
    {side(words[i + 1], '4cqw')}
  </>);
};

interface LyricsStageProps {
  syncedLines: LyricLine[];
  plainLyrics: string | null;
  loading: boolean;
  progressMs: number;
  isPlaying?: boolean;
  syncOffsetMs?: number;
  theme: LyricThemeId;
  onSeek: (ms: number) => void;
  backdropUrl?: string;
  emptyText?: string;
  announce?: boolean;
  flush?: boolean;
  className?: string;
}

export const LyricsStage: React.FC<LyricsStageProps> = ({ syncedLines, plainLyrics, loading, progressMs, isPlaying = false, syncOffsetMs = 0, theme, onSeek, emptyText = 'No lyrics found for this version.', announce = true, flush = false, className = '' }) => {
  const progress = useSmoothProgress(progressMs, isPlaying);
  const words = useMemo(() => flattenWords(syncedLines), [syncedLines]);
  const timing = computeTiming(syncedLines, words, progress + syncOffsetMs);
  const lang = useMemo(() => detectLyricLanguage(syncedLines.length ? syncedLines.map((l) => l.text) : (plainLyrics?.split('\n') ?? [])), [syncedLines, plainLyrics]);
  const [a11y, setA11y] = useLyricA11y();
  const at = Math.max(0, timing.activeLineIdx);
  const line = syncedLines[at];
  const buttons = [
    { text: 'A−', label: 'Smaller text', run: () => setA11y({ scale: Math.max(0.7, a11y.scale - 0.15) }) },
    { text: 'A+', label: 'Larger text', run: () => setA11y({ scale: Math.min(1.3, a11y.scale + 0.15) }) },
    { text: a11y.calm ? 'Motion off' : 'Motion on', label: 'Toggle motion', run: () => setA11y({ calm: !a11y.calm }) },
  ];

  return (
    <div
      role="region"
      aria-label="Lyrics"
      lang={lang.lang}
      dir={lang.dir}
      style={{ fontFamily: lang.nonLatin ? lang.fontFamily : undefined }}
      className={`group relative overflow-hidden [container-type:size] ${flush ? '' : 'rounded-2xl'} ${a11y.calm ? 'lyric-calm' : ''} ${className}`}
    >
      <span className="sr-only" aria-live="polite">{announce ? line?.text : ''}</span>
      {line && !loading ? (
        <div className="h-full cursor-pointer" onClick={() => onSeek(syncedLines[at + 1]?.timeMs ?? line.timeMs)}>
          {MINE[theme] ? <div className="h-full" style={{ zoom: a11y.scale }}>{MINE[theme]!({ words: line.text.split(/\s+/).filter(Boolean), i: Math.max(0, timing.lineWordIdx), line: at, hindi: lang.lang === 'hi', latin: !lang.nonLatin })}</div> : <Stage id={theme} text={line.text} prev={syncedLines[at - 1]?.text ?? ''} next={syncedLines[at + 1]?.text ?? ''} now={timing.activeLineIdx < 0 ? 0 : timing.lineWordIdx} line={at} scale={a11y.scale} latin={!lang.nonLatin} />}
        </div>
      ) : (
        <div className="h-full overflow-y-auto px-6 py-8 text-center text-lg font-bold whitespace-pre-line" style={BG[theme]}>
          {loading ? 'Fetching lyrics…' : (plainLyrics ?? emptyText)}
        </div>
      )}
      <div className="absolute top-2 right-2 flex gap-1 opacity-40 group-hover:opacity-100 focus-within:opacity-100">
        {buttons.map((b) => (
          <button key={b.label} type="button" aria-label={b.label} onClick={b.run} className="h-8 min-w-8 cursor-pointer rounded-full bg-black/70 px-2 text-xs font-bold text-white">{b.text}</button>
        ))}
      </div>
    </div>
  );
};

export const LyricThemePicker: React.FC<{ value: LyricThemeId; onChange: (theme: LyricThemeId) => void }> = ({ value, onChange }) => (
  <div className="grid max-h-[40vh] w-full grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-5" role="group" aria-label="Lyrics style. Press T to cycle.">
    {LYRIC_THEMES.map((t) => (
      <button key={t.id} type="button" aria-pressed={t.id === value} onClick={() => onChange(t.id)} className={`cursor-pointer overflow-hidden rounded-xl text-left ring-2 transition ${t.id === value ? 'ring-[#ffd60a]' : 'ring-transparent hover:ring-white/40'}`}>
        <span aria-hidden="true" className="flex aspect-video items-center justify-center text-2xl font-extrabold" style={{ ...BG[t.id], fontFamily: BG[t.id].fontFamily ?? "'Jost', sans-serif" }}>why</span>
        <span className="block truncate bg-black/60 px-2 py-1.5 text-xs font-bold text-white">{t.name}</span>
      </button>
    ))}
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
