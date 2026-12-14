import React from 'react';
import { passageWindow } from '../lyrics/passages';

const VISIT = Math.floor(Math.random() * 1e5); // new passages on every visit
type P = { words: string[]; i: number; line: number; hindi: boolean; latin: boolean };
const s = (n: number) => `min(${n}cqw, ${n * 1.7}cqh)`;
const rnd = (n: number) => Math.abs(Math.sin(n * 91.7) * 1000) % 1;
const base = 'relative flex h-full flex-col items-center justify-center overflow-hidden px-[5cqw] text-center font-bold';
const Line: React.FC<{ words: string[]; i: number; hot: React.CSSProperties }> = ({ words, i, hot }) => (
  <>{words.map((w, k) => <React.Fragment key={k}><span className="mx-[0.1em] inline-block" style={k === i ? hot : { opacity: k < i ? 1 : 0.35 }}>{w}</span>{' '}</React.Fragment>)}</>
);

export const MINE: Partial<Record<string, (p: P) => React.ReactElement>> = {
  rocket: ({ words, i }) => {
    const x = 8 + (i / Math.max(1, words.length - 1)) * 70;
    return (
      <div className={base} style={{ background: '#1b1440', color: '#fff3dc' }}>
        {Array.from({ length: 24 }, (_, k) => <span key={k} aria-hidden="true" className="my-twinkle absolute h-1 w-1 rounded-full bg-white" style={{ left: `${rnd(k) * 100}%`, top: `${rnd(k + 9) * 100}%`, animationDelay: `${k / 7}s` }} />)}
        <div aria-hidden="true" className="absolute top-[14%] transition-all duration-500" style={{ left: `${x}%`, width: s(14), rotate: '72deg' }}>
          <svg viewBox="0 0 60 100" className="my-float w-full"><path d="M30 2C50 20 50 55 44 70H16C10 55 10 20 30 2Z" fill="#fff3dc" /><circle cx="30" cy="34" r="10" fill="#7fd6ff" stroke="#ff8a65" strokeWidth="4" /><path d="M16 52L3 76l15-6M44 52l13 24-15-6" fill="#ff8a65" /><path className="my-twinkle" d="M20 73Q30 108 40 73Z" fill="#ffd166" /></svg>
        </div>
        <p className="mt-[22cqh]" style={{ fontSize: s(8) }}><Line words={words} i={i} hot={{ color: '#ffd166', transform: 'translateY(-0.2em)' }} /></p>
      </div>
    );
  },
  lowpoly: ({ words, i, line }) => (
    <div className={base} style={{ background: '#2a2a6c', color: '#fff', perspective: 700 }}>
      <svg aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute bottom-0 h-[55%] w-full">
        {Array.from({ length: 24 }, (_, k) => { const c = k % 12, r = Math.floor(k / 12), y = 12 + r * 14; return <polygon key={k} points={`${c * 10 - 10},40 ${c * 10},${y - rnd(k + line) * 12} ${c * 10 + 10},40`} fill={['#ff7e5f', '#c95b7b', '#6c5b9e', '#3d4a8c'][(k * 3) % 4]} />; })}
      </svg>
      <p key={i} className="my-spin3d relative mb-[14cqh]" style={{ fontSize: s(17), textShadow: Array.from({ length: 7 }, (_, k) => `${k + 1}px ${k + 1}px 0 #ff7e5f`).join(',') }}>{words[i]}</p>
      <p className="absolute top-[10%]" style={{ fontSize: s(4) }}><Line words={words} i={i} hot={{ color: '#ffd166' }} /></p>
    </div>
  ),
  paper: ({ words, i, line, latin }) => (
    <div className={base} style={{ background: '#6b4f3a', color: '#2b2118', perspective: 1200 }}>
      <div key={line} className="my-turn flex h-[84%] w-[90%] origin-left items-center justify-center rounded-r-xl px-6 shadow-2xl" style={{ background: 'repeating-linear-gradient(#fbf5e6 0 33px,#b9d3e6 33px 34px)', borderLeft: '10px double #c9a27a' }}>
        <p style={{ fontSize: s(8), fontFamily: latin ? 'cursive' : undefined }}>{words.slice(0, i + 1).map((w, k) => <span key={k} className="my-write mx-1 inline-block">{w}</span>)}</p>
      </div>
    </div>
  ),
  starburst: ({ words, i, line }) => {
    const [bg, fg] = [['#ff4d8d', '#fff'], ['#ffd23f', '#3a1d6e'], ['#3a1d6e', '#ffd23f']][line % 3];
    const star = 'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)';
    return (
      <div className={base} style={{ background: ['#3a1d6e', '#ff4d8d', '#ffd23f'][line % 3], color: fg }}>
        <span key={line} aria-hidden="true" className="my-burst absolute aspect-square w-[320%]" style={{ background: bg, clipPath: star }} />
        {Array.from({ length: 7 }, (_, k) => <span key={`${i}-${k}`} aria-hidden="true" className="my-pop absolute" style={{ left: `${rnd(k + i) * 92}%`, top: `${rnd(k + i + 5) * 85}%`, fontSize: s(5) }}>★</span>)}
        <p className="relative" style={{ fontSize: s(10) }}><Line words={words} i={i} hot={{ transform: 'scale(1.2) rotate(-4deg)' }} /></p>
      </div>
    );
  },
  romance: ({ words, i, latin }) => (
    <div className={base} style={{ background: 'radial-gradient(circle at 50% 110%,#ff9a8b,#7a1f4d 55%,#25082a)', color: '#ffe9ee' }}>
      {Array.from({ length: 12 }, (_, k) => <span key={k} aria-hidden="true" className="my-rise absolute bottom-[-10%]" style={{ left: `${rnd(k) * 100}%`, fontSize: s(3 + rnd(k + 3) * 5), animationDelay: `-${k * 0.8}s` }}>♥</span>)}
      <p className="italic" style={{ fontSize: s(9), fontFamily: latin ? "'Playfair Display', serif" : undefined }}><Line words={words} i={i} hot={{ color: '#ffd1dc', textShadow: '0 0 18px #ff5c8a', transform: 'scale(1.12)' }} /></p>
    </div>
  ),
  anchor: ({ words, i, line, hindi, latin }) => {
    const text = passageWindow(line * 6, 6, VISIT, hindi);
    return (
      <div className={base} style={{ background: '#e9e2d0', color: '#1c1a17', fontFamily: latin ? "'Playfair Display', serif" : undefined, justifyContent: 'flex-start' }}>
        <p className="w-full border-y-4 border-double border-current py-1" style={{ fontSize: s(7) }}>{hindi ? 'आज की धुन' : 'The Daily Verse'}</p>
        <p key={line} className="my-write py-[3cqh] leading-tight" style={{ fontSize: s(8) }}><Line words={words} i={i} hot={{ background: '#1c1a17', color: '#e9e2d0', padding: '0 .1em' }} /></p>
        <div aria-hidden="true" className="w-full columns-3 gap-4 border-t border-current pt-2 text-justify font-normal opacity-65" style={{ fontSize: s(2.4) }}>{text.join(' ')}</div>
      </div>
    );
  },
  book: ({ words, i, line, hindi, latin }) => {
    const t = passageWindow(line * 4, 4, VISIT, hindi);
    return (
      <div className={base} style={{ background: '#f4ecdc', color: '#33291d', fontFamily: latin ? "'Playfair Display', serif" : undefined }}>
        <div key={line} className="my-write leading-relaxed font-normal" style={{ fontSize: s(4.6) }}>
          <p className="opacity-40">{t[0]} {t[1]}</p>
          <p className="my-2 font-bold" style={{ fontSize: '1.4em' }}><Line words={words} i={i} hot={{ background: 'linear-gradient(transparent 55%,#ffd23f 55%)' }} /></p>
          <p className="opacity-40">{t[2]} {t[3]}</p>
        </div>
      </div>
    );
  },
  anchorword: ({ words, i, line, hindi }) => (
    <div className={base} style={{ background: '#101418', color: '#fff' }}>
      <p key={i} aria-hidden="true" className="my-scroll absolute inset-0 overflow-hidden p-3 text-justify font-normal opacity-25" style={{ fontSize: s(4) }}>{passageWindow(line * 9 + i * 3, 9, VISIT, hindi).join(' ')}</p>
      <p className="relative rounded-xl bg-[#d8ff3e] px-5 py-1 text-black" style={{ fontSize: s(13) }} aria-label={words.join(' ')}>{words[i]}</p>
    </div>
  ),
  sphere: ({ words, i }) => {
    const side = [[-36, 0], [36, 0], [0, -34], [0, 34]][Math.floor(rnd(i + 2) * 4)];
    return (
      <div className={base} style={{ background: '#030305', color: '#fff', perspective: 800 }}>
        <div aria-hidden="true" className="absolute aspect-square rounded-full" style={{ width: s(52), background: 'radial-gradient(circle at 32% 26%,#ffffff66,#ffffff0d 22%,#0b0d18 55%,#000 72%,#5a6cff66)', boxShadow: '0 0 60px #5a6cff55' }} />
        {[0, 60, 120].map((r) => <span key={r} aria-hidden="true" className="my-orbit absolute aspect-square rounded-full border border-white/20" style={{ width: s(64), ['--r' as string]: `${r}deg` }} />)}
        <p key={i} className="my-spin3d relative" style={{ fontSize: s(10) }}>{words[i]}</p>
        <p key={`n${i}`} className="my-pop absolute opacity-55" style={{ fontSize: s(5), translate: `${side[0]}cqw ${side[1]}cqh`, rotate: `y ${-side[0]}deg` }}>{words[i + 1]}</p>
      </div>
    );
  },
  mountain: ({ words, i, line }) => (
    <div className={base} style={{ background: '#f6c9a0', color: '#2d1b3d' }}>
      <svg aria-hidden="true" viewBox="0 0 100 50" preserveAspectRatio="none" className="absolute bottom-0 h-[70%] w-full">
        {['#c47a8a', '#7d4e78', '#2d1b3d'].map((c, l) => <path key={c} className="my-ridge" fill={c} style={{ d: `path("M0 50 ${Array.from({ length: 11 }, (_, k) => `L${k * 10} ${8 + l * 12 + rnd(k + l * 20 + line * 3 + i * (l + 1)) * 16}`).join(' ')} L100 50Z")` }} />)}
      </svg>
      <p className="absolute top-[12%] px-4" style={{ fontSize: s(9) }}><Line words={words} i={i} hot={{ transform: 'translateY(-0.25em) scale(1.15)' }} /></p>
    </div>
  ),
};
