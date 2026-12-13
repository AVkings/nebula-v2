import type { LyricThemeId } from '../types/nimbus';
import { VIBES } from './vibes';

/**
 * Lyric themes modeled frame-by-frame on the reference video:
 * flat solid colors only — every theme is a distinct motion system
 * (fly-through tunnel, phrase wall, single-word wall, book page,
 * serif slam, soft trail), not just a recolor.
 */
export interface LyricThemeDef {
  id: LyricThemeId;
  name: string;
  tagline: string;
  /** Flat picker swatch background. */
  swatch: string;
  /** Stage container classes (solid colors only). */
  containerClass: string;
}

export const LYRIC_THEMES: LyricThemeDef[] = [
  {
    id: 'tunnel',
    name: 'Fly-Through',
    tagline: 'Words rush out of the dark past you, one at a time',
    swatch: '#0a0a0a',
    containerClass: 'bg-[#0a0a0a]',
  },
  {
    id: 'wall',
    name: 'Blue Wall',
    tagline: 'Lime words pop in and build a phrase that fills the screen',
    swatch: '#1b1bb8',
    containerClass: 'bg-[#1b1bb8]',
  },
  {
    id: 'wordwall',
    name: 'Yellow Word',
    tagline: 'One huge blue word fills the whole yellow screen',
    swatch: '#d3e021',
    containerClass: 'bg-[#d3e021]',
  },
  {
    id: 'book',
    name: 'Book Page',
    tagline: 'The line hides in a serif book, highlighted as it is sung',
    swatch: '#dde8f4',
    containerClass: 'bg-[#dde8f4]',
  },
  {
    id: 'serif',
    name: 'Serif Slam',
    tagline: 'Condensed serif caps slam in word by word',
    swatch: '#f2efe7',
    containerClass: 'bg-[#f2efe7]',
  },
  {
    id: 'trail',
    name: 'Soft Trail',
    tagline: 'Thin italic words accumulate, older words fade to ghosts',
    swatch: '#e9eef6',
    containerClass: 'bg-[#e9eef6]',
  },
  {
    id: 'rocket',
    name: 'Cozy Rocket',
    tagline: 'A little rocket flies the song, trailing stars word by word',
    swatch: '#12122b',
    containerClass: 'bg-[#12122b]',
  },
  {
    id: 'lowpoly',
    name: 'Low Poly 3D',
    tagline: 'Faceted polygon landscape that shifts with every word',
    swatch: '#1d2f52',
    containerClass: 'bg-[#1d2f52]',
  },
  {
    id: 'paper',
    name: 'Paper Craft',
    tagline: 'Torn paper scraps and flipping pages assemble around the word',
    swatch: '#f1e6cb',
    containerClass: 'bg-[#f1e6cb]',
  },
  {
    id: 'starburst',
    name: 'Star Burst',
    tagline: 'Polygon stars explode outward on every word change',
    swatch: '#221447',
    containerClass: 'bg-[#221447]',
  },
  {
    id: 'romance',
    name: 'Romance Live',
    tagline: 'Warm candlelight mood for slow romantic songs',
    swatch: '#33182a',
    containerClass: 'bg-[#33182a]',
  },
  {
    id: 'anchor',
    name: 'Anchor Passage',
    tagline: 'A black-and-white broadsheet: sung phrases stay bold until they leave the page',
    swatch: '#f4f4f1',
    containerClass: 'bg-[#f4f4f1]',
  },
  {
    id: 'sphere',
    name: 'Orbit Sphere',
    tagline: '360° glass sphere: current word centre-stage, next word orbits in',
    swatch: '#05070d',
    containerClass: 'bg-[#05070d]',
  },
  {
    id: 'mountain',
    name: 'Mountain Thread',
    tagline: 'A ridge and thread reacting to the song, words riding the peaks',
    swatch: '#132540',
    containerClass: 'bg-[#132540]',
  },
  {
    id: 'spawncam',
    name: 'Spawn Cam',
    tagline: 'The camera walks a snake route map to each spawn (right, right, down, left…); fast parts flip to yellow black-and-white',
    swatch: '#0a0a0b',
    containerClass: 'bg-[#0a0a0b]',
  },
  {
    id: 'grid',
    name: 'Vapor Grid',
    tagline: 'A striped sun over a scrolling perspective grid floor',
    swatch: '#0b1026',
    containerClass: 'bg-[#0b1026]',
  },
  {
    id: 'typewriter',
    name: 'Typewriter',
    tagline: 'The line is typed letter by letter on a torn sheet, caret blinking',
    swatch: '#f2ede1',
    containerClass: 'bg-[#f2ede1]',
  },
  {
    id: 'bounce',
    name: 'Follow Ball',
    tagline: 'A karaoke ball arcs from word to word as each word bounces when sung',
    swatch: '#1b3a5c',
    containerClass: 'bg-[#1b3a5c]',
  },
  {
    id: 'rings',
    name: 'Echo Rings',
    tagline: 'Rings ripple outward from every word like drops in dark water',
    swatch: '#0d0d12',
    containerClass: 'bg-[#0d0d12]',
  },
  {
    id: 'spotlight',
    name: 'Spotlight',
    tagline: 'Twin theatre spotlights sweep across the stage to follow the verse',
    swatch: '#050505',
    containerClass: 'bg-[#050505]',
  },
  {
    id: 'pixel',
    name: 'Pixel Arcade',
    tagline: 'Chunky arcade letters with hard block shadows on a pixel grid',
    swatch: '#12261c',
    containerClass: 'bg-[#12261c]',
  },
  {
    id: 'waveform',
    name: 'Waveform',
    tagline: 'The line rides a dancing bar waveform that spikes on each word',
    swatch: '#151020',
    containerClass: 'bg-[#151020]',
  },
  {
    id: 'domino',
    name: 'Dominoes',
    tagline: 'Words are tiles: sung ones topple, the current tile stands bright',
    swatch: '#241a12',
    containerClass: 'bg-[#241a12]',
  },
  {
    id: 'origami',
    name: 'Origami',
    tagline: 'The word folds in as faceted paper, unfolding with the line',
    swatch: '#f6efe3',
    containerClass: 'bg-[#f6efe3]',
  },
  {
    id: 'constellation',
    name: 'Constellation',
    tagline: 'Words are stars joined by a golden thread drawn as they are sung',
    swatch: '#070d1f',
    containerClass: 'bg-[#070d1f]',
  },
  {
    id: 'brush',
    name: 'Ink Brush',
    tagline: 'A thick ink brush stroke paints itself across the sung word',
    swatch: '#faf7ef',
    containerClass: 'bg-[#faf7ef]',
  },
  {
    id: 'credits',
    name: 'Roll Credits',
    tagline: 'The whole lyric sheet rolls like film credits, current line in gold',
    swatch: '#050505',
    containerClass: 'bg-[#050505]',
  },
  {
    id: 'snowfall',
    name: 'Snowfall',
    tagline: 'Words drift down through falling snow and settle on the ground',
    swatch: '#16283f',
    containerClass: 'bg-[#16283f]',
  },
  {
    id: 'kaleidoscope',
    name: 'Kaleidoscope',
    tagline: 'The word mirrors six ways around a slowly turning mandala',
    swatch: '#1c1033',
    containerClass: 'bg-[#1c1033]',
  },
  {
    id: 'tetris',
    name: 'Tetris Stack',
    tagline: 'Words drop in as blocks and lock into a colourful stack',
    swatch: '#101418',
    containerClass: 'bg-[#101418]',
  },
];

LYRIC_THEMES.push(
  ...VIBES.map((v) => ({ id: v.id, name: v.name, tagline: `${v.name} lyric look`, swatch: v.bg, containerClass: '' })),
);

export function getLyricTheme(id: LyricThemeId): LyricThemeDef {
  return LYRIC_THEMES.find((t) => t.id === id) ?? LYRIC_THEMES[0];
}

export const LYRIC_THEME_STORAGE_KEY = 'nebula_lyric_theme_v2';

export function loadLyricTheme(): LyricThemeId {
  try {
    const raw = window.localStorage.getItem(LYRIC_THEME_STORAGE_KEY);
    if (raw && LYRIC_THEMES.some((t) => t.id === raw)) return raw as LyricThemeId;
  } catch {
    // Ignore storage errors
  }
  return 'tunnel';
}

export function saveLyricTheme(id: LyricThemeId): void {
  try {
    window.localStorage.setItem(LYRIC_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}
