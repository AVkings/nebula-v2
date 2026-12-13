import { useState } from 'react';

const KEY = 'nebula_lyric_a11y';
const DEFAULTS = { scale: 1, contrast: false, calm: false };

/** Viewer's reading preferences for lyrics, remembered on this device. */
export function useLyricA11y() {
  const [prefs, setPrefs] = useState<typeof DEFAULTS>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      return DEFAULTS;
    }
  });
  const update = (patch: Partial<typeof DEFAULTS>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  };
  return [prefs, update] as const;
}
