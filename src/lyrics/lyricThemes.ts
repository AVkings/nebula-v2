import type { LyricThemeId } from '../types/nimbus';

export interface LyricThemeDef {
  id: LyricThemeId;
  name: string;
  swatch: string;
}

export const LYRIC_THEMES: LyricThemeDef[] = [
  { id: 'royal', name: 'Royal Lime', swatch: '#1414c8' },
  { id: 'lime', name: 'Lime Poster', swatch: '#cdea3c' },
  { id: 'book', name: 'Book Page', swatch: '#dfe8f5' },
  { id: 'condensed', name: 'Tall Serif', swatch: '#cfe0ff' },
  { id: 'echo', name: 'Big Echo', swatch: '#eef2fb' },
  { id: 'beam', name: 'Light Beam', swatch: '#0b1470' },
  { id: 'glow', name: 'Pink Glow', swatch: '#14080f' },
  { id: 'nebula', name: 'Comet Sky', swatch: '#2a1070' },
  { id: 'sunset', name: 'Sunset Mesh', swatch: '#ee3f7d' },
  { id: 'soft', name: 'Lilac Line', swatch: '#d9dcff' },
  { id: 'retro', name: 'Retro Pop', swatch: '#f284a2' },
  { id: 'street', name: 'Street Cut', swatch: '#121011' },
  { id: 'map', name: 'Night Map', swatch: '#06302f' },
  { id: 'rocket', name: 'Cozy Rocket', swatch: '#0b0d22' },
  { id: 'lowpoly', name: 'Low Poly 3D', swatch: '#1c2f52' },
  { id: 'paper', name: 'Paper Craft', swatch: '#e8ddc4' },
  { id: 'starburst', name: 'Star Burst', swatch: '#2a1a5e' },
  { id: 'romance', name: 'Romance Live', swatch: '#3a1622' },
  { id: 'anchor', name: 'Newspaper', swatch: '#efeee8' },
  { id: 'sphere', name: 'Glass Sphere', swatch: '#05060a' },
  { id: 'mountain', name: 'Mountain Thread', swatch: '#10203d' },
  { id: 'thread', name: 'Living Thread', swatch: '#160b2e' },
  { id: 'anchorword', name: 'Still Word', swatch: '#101418' },
  { id: 'code', name: 'Live Code', swatch: '#0b0e14' },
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
  return 'code';
}

export function saveLyricTheme(id: LyricThemeId): void {
  try {
    window.localStorage.setItem(LYRIC_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage errors
  }
}
