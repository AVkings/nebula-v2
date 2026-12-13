export type TimeAromaId = 'morning' | 'afternoon' | 'evening' | 'night';
export type TimeAromaMode = 'auto' | TimeAromaId;

export interface TimeAromaProfile {
  id: TimeAromaId;
  label: string;
  subtitle: string;
  skyGradient: string;
  fogColor: string;
  fogVeilTop: string;
  fogVeilBottom: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  cloudPrimary: string;
  cloudEmissive: string;
  cloudAccent: string;
  cloudAccentEmissive: string;
  ringEmissive: string;
  ringAccentEmissive: string;
  pearlEmissive: string;
  spriteTint: string;
}

export const TIME_AROMA_PROFILES: Record<TimeAromaId, TimeAromaProfile> = {
  morning: {
    id: 'morning',
    label: 'Morning Dawn',
    subtitle: 'Rose-gold sunrise & fresh misty sky',
    skyGradient: 'linear-gradient(180deg, #6BBCEB 0%, #B8E5FA 48%, #FFE7D6 100%)',
    fogColor: '#fde8dc',
    fogVeilTop: 'rgba(255, 248, 240, 0.38)',
    fogVeilBottom: 'rgba(255, 229, 212, 0.72)',
    hemiSky: '#fff4eb',
    hemiGround: '#ffd4b8',
    hemiIntensity: 1.32,
    keyColor: '#ffd4a8',
    keyIntensity: 1.72,
    keyPosition: [14, 7, 10],
    rimColor: '#98dcff',
    rimIntensity: 0.9,
    cloudPrimary: '#fffaf5',
    cloudEmissive: '#ffe6d4',
    cloudAccent: '#f2f7ff',
    cloudAccentEmissive: '#ffd2ba',
    ringEmissive: '#ffb88c',
    ringAccentEmissive: '#75cbf6',
    pearlEmissive: '#ffe4cc',
    spriteTint: '#fff5ec',
  },
  afternoon: {
    id: 'afternoon',
    label: 'Sunlit Afternoon',
    subtitle: 'Bright cerulean sky & crisp daylight clouds',
    skyGradient: 'linear-gradient(180deg, #4CA8DF 0%, #9CDDFF 54%, #E6F6FF 100%)',
    fogColor: '#d8f1ff',
    fogVeilTop: 'rgba(255, 255, 255, 0.42)',
    fogVeilBottom: 'rgba(235, 248, 255, 0.85)',
    hemiSky: '#ffffff',
    hemiGround: '#8ed5f8',
    hemiIntensity: 1.38,
    keyColor: '#fff6e5',
    keyIntensity: 1.65,
    keyPosition: [10, 14, 12],
    rimColor: '#80d4ff',
    rimIntensity: 0.85,
    cloudPrimary: '#ffffff',
    cloudEmissive: '#e4f5ff',
    cloudAccent: '#e6f6ff',
    cloudAccentEmissive: '#bfefff',
    ringEmissive: '#75cbf6',
    ringAccentEmissive: '#3ea2e3',
    pearlEmissive: '#b8e8ff',
    spriteTint: '#ffffff',
  },
  evening: {
    id: 'evening',
    label: 'Golden Sunset',
    subtitle: 'Amber coral dusk & violet twilight glow',
    skyGradient: 'linear-gradient(180deg, #4B63A6 0%, #C77C9A 46%, #FFBA84 100%)',
    fogColor: '#f5be9f',
    fogVeilTop: 'rgba(246, 186, 174, 0.28)',
    fogVeilBottom: 'rgba(255, 198, 152, 0.62)',
    hemiSky: '#ffd6e0',
    hemiGround: '#f5986e',
    hemiIntensity: 1.28,
    keyColor: '#ff9d5c',
    keyIntensity: 1.9,
    keyPosition: [-14, 4.5, 9],
    rimColor: '#9b82e8',
    rimIntensity: 1.05,
    cloudPrimary: '#ffe8dc',
    cloudEmissive: '#ffb48a',
    cloudAccent: '#f2d9f2',
    cloudAccentEmissive: '#e88fb0',
    ringEmissive: '#ffab76',
    ringAccentEmissive: '#c484e8',
    pearlEmissive: '#ffc499',
    spriteTint: '#ffe3d1',
  },
  night: {
    id: 'night',
    label: 'Moonlit Night',
    subtitle: 'Deep twilight indigo & silver cloudlight',
    skyGradient: 'linear-gradient(180deg, #16284C 0%, #274878 52%, #4D74A6 100%)',
    fogColor: '#2c4c7c',
    fogVeilTop: 'rgba(30, 52, 92, 0.25)',
    fogVeilBottom: 'rgba(72, 110, 162, 0.45)',
    hemiSky: '#a8ccff',
    hemiGround: '#2e4a7a',
    hemiIntensity: 1.05,
    keyColor: '#c4e0ff',
    keyIntensity: 1.35,
    keyPosition: [8, 12, 10],
    rimColor: '#6aa4f5',
    rimIntensity: 1.1,
    cloudPrimary: '#dceaff',
    cloudEmissive: '#4d77b8',
    cloudAccent: '#c4dcff',
    cloudAccentEmissive: '#385c99',
    ringEmissive: '#8cc2ff',
    ringAccentEmissive: '#6e8ef5',
    pearlEmissive: '#a8d4ff',
    spriteTint: '#d6e8ff',
  },
};

export function resolveTimeAroma(
  mode: TimeAromaMode = 'auto',
  date = new Date(),
): TimeAromaId {
  if (mode !== 'auto') return mode;
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}
