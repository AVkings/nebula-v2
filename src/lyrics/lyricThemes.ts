import type { LyricThemeId } from '../types/nimbus';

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
    tagline: 'Only the sung word stays put — the passage around it keeps changing',
    swatch: '#ece3c8',
    containerClass: 'bg-[#ece3c8]',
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
    tagline: 'Text spawns at random corners and the camera flies there; fast parts flip to yellow black-and-white',
    swatch: '#0a0a0b',
    containerClass: 'bg-[#0a0a0b]',
  },
];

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
