import React from 'react';

/**
 * Live Code lyric stage.
 *
 * The lyric is typed as a running Python script: every sung word appends a new
 * line of code, a blinking caret sits on the next line, and the camera (the
 * editor viewport) pans down and slightly rotates as the script grows, so the
 * caret stays framed. Nothing here is a real interpreter — the "code" is a
 * fixed set of statement templates wrapped around the lyric words, which keeps
 * the stage honest (every visible token comes from the song).
 */
export interface CodeStageProps {
  words: string[];
  i: number;
  line: number;
  latin: boolean;
}

const KEYWORDS = new Set([
  'import',
  'from',
  'as',
  'def',
  'return',
  'for',
  'in',
  'while',
  'if',
  'elif',
  'else',
  'print',
  'await',
  'async',
  'with',
  'lambda',
  'yield',
  'class',
  'try',
  'except',
  'True',
  'False',
  'None',
  'len',
  'range',
  'sum',
  'open',
  'raise',
  'pass',
  'break',
  'continue',
  'del',
  'assert',
  'global',
  'self',
  'not',
  'and',
  'or',
  'is',
]);

const KEYWORD_PATTERN =
  /(\b(?:import|from|as|def|return|for|in|while|if|elif|else|print|await|async|with|lambda|yield|class|try|except|True|False|None|len|range|sum|open|raise|pass|break|continue|del|assert|global|self|not|and|or|is)\b)/g;

/** Colours a code line the way an editor would: strings green, keywords violet. */
function paint(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const pieces = text.split(/("[^"]*")/g);
  pieces.forEach((piece, pIdx) => {
    if (piece.startsWith('"') && piece.endsWith('"')) {
      out.push(
        <span key={`${keyBase}s${pIdx}`} style={{ color: '#a3e86b' }}>
          {piece}
        </span>,
      );
      return;
    }
    const tokens = piece.split(KEYWORD_PATTERN);
    tokens.forEach((token, tIdx) => {
      if (!token) return;
      const isKeyword = KEYWORDS.has(token);
      out.push(
        <span
          key={`${keyBase}t${pIdx}_${tIdx}`}
          style={isKeyword ? { color: '#d8b4fe', fontWeight: 600 } : undefined}
        >
          {token}
        </span>,
      );
    });
  });
  return out;
}

function slug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'song';
}

function codeLine(word: string, idx: number): string {
  const w = word.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const id = slug(word);
  switch (idx % 10) {
    case 0:
      return `import lyrics as ${id}`;
    case 1:
      return `print("${w}", end=" ")`;
    case 2:
      return `def ${id}(beat=120):`;
    case 3:
      return `    volume = play("${w}")`;
    case 4:
      return 'for echo in range(4):';
    case 5:
      return `    mix["${id}"] += volume`;
    case 6:
      return `await nebula.sing("${w}")`;
    case 7:
      return `if heart.rate("${id}") > 120:`;
    case 8:
      return `    return len("${w}") * 2 + 1`;
    default:
      return `print(f"${id} on repeat")`;
  }
}

const ROW_CQH = 8.2;
const VISIBLE_ROWS = 6;

export const CodeStage: React.FC<CodeStageProps> = ({ words, i, line, latin }) => {
  const active = Math.max(0, Math.min(i, Math.max(0, words.length - 1)));
  const first = Math.max(0, active - 18);
  const rows: Array<{ idx: number; code: string }> = [];
  for (let k = first; k <= active; k++) {
    rows.push({ idx: k, code: codeLine(words[k] ?? '', k) });
  }

  // Camera: keep the newest line framed near the lower third of the viewport.
  const camRows = Math.max(0, rows.length - VISIBLE_ROWS);
  const camCqh = Math.min(camRows, 40) * ROW_CQH;
  const currentWord = words[active] ?? '';

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#0b0e14] text-[#d6dae2]"
      style={{ perspective: '1000px' }}
    >
      {/* Editor title bar */}
      <div className="relative z-10 flex h-[8.5cqh] shrink-0 items-center gap-2 border-b border-white/10 px-3">
        {['#ff5f57', '#febc2e', '#28c840'].map((dot) => (
          <span
            key={dot}
            aria-hidden="true"
            className="h-[1.3cqh] w-[1.3cqh] rounded-full"
            style={{ backgroundColor: dot }}
          />
        ))}
        <span className="ml-2 truncate font-mono text-[1.7cqh] tracking-wide text-white/50">
          lyrics.py — ~/nebula
        </span>
        <span className="ml-auto shrink-0 rounded-full border border-white/10 px-2 py-[0.3cqh] font-mono text-[1.3cqh] text-[#c084fc]">
          take {line + 1}
        </span>
      </div>

      {/* Code viewport — this is the camera */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: 'none',
            backgroundColor: '#c084fc',
            maskImage: 'none',
            height: '2px',
            top: `${(active % 6) * 16}%`,
          }}
        />
        <div
          className="code-camera absolute inset-x-0 top-[3cqh] px-2 transition-transform duration-700 ease-out"
          style={{ transform: `rotateX(3deg) translateY(-${camCqh}cqh)` }}
        >
          {rows.map((row) => (
            <div
              key={row.idx}
              className={`flex items-start gap-2 overflow-hidden whitespace-nowrap ${
                row.idx === active ? 'code-row-live' : ''
              }`}
              style={{ height: `${ROW_CQH}cqh` }}
            >
              <span className="w-[4cqh] shrink-0 text-right font-mono text-[1.7cqh] leading-[1.7] text-white/25">
                {row.idx + 1}
              </span>
              <span
                className={`pl-2 font-mono text-[2.5cqh] leading-[1.7] ${
                  row.idx === active ? 'code-type' : ''
                }`}
              >
                {paint(row.code, `r${row.idx}`)}
              </span>
            </div>
          ))}
          <div className="flex items-center gap-2" style={{ height: `${ROW_CQH}cqh` }}>
            <span className="w-[4cqh] shrink-0 text-right font-mono text-[1.7cqh] text-white/25">
              {active + 2}
            </span>
            <span
              aria-hidden="true"
              className="code-caret ml-2 h-[2.5cqh] w-[1.3cqh] bg-[#c084fc]"
            />
          </div>
        </div>
      </div>

      {/* Status bar */}
      <div className="relative z-10 flex h-[7cqh] shrink-0 items-center gap-2 border-t border-white/10 px-3 font-mono text-[1.5cqh] text-white/55">
        <span className="shrink-0 rounded bg-[#c084fc] px-1.5 py-[0.2cqh] font-bold text-black">
          RUN
        </span>
        <span className="truncate font-semibold text-white/85">{currentWord}</span>
        <span className="ml-auto hidden shrink-0 sm:inline">Ln {active + 1}, Col 8</span>
        <span className="hidden shrink-0 md:inline">{latin ? 'UTF-8' : 'UTF-8 · non-latin'}</span>
      </div>
    </div>
  );
};
