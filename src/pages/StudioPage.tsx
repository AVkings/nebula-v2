import React from 'react';
import {
  AudioLines,
  Disc,
  Droplets,
  Flame,
  Shield,
  ShieldCheck,
  SkipForward,
  Zap,
} from 'lucide-react';
import type {
  AdBlockEvent,
  AdBlockerMode,
  AmbientConfig,
  ThemeId,
} from '../types/nimbus';
import { CloudButton, CloudCard } from '../components/cloud/CloudPrimitives';

interface StudioPageProps {
  mode: AdBlockerMode;
  onChangeMode: (m: AdBlockerMode) => void;
  muteWhileManualWaiting: boolean;
  onToggleMuteManual: (v: boolean) => void;
  adsBlockedTotal: number;
  recentEvents: AdBlockEvent[];
  hasActiveAd: boolean;
  onSkipAdNow: () => void;
  onSimulateAd: () => void;
  theme: ThemeId;
  onChangeTheme: (t: ThemeId) => void;
  ambient: AmbientConfig;
  onChangeAmbient: (a: AmbientConfig) => void;
  hasCustomBg: boolean;
  customBgName?: string;
  onUploadCustomBg: (file: File) => void;
  onClearCustomBg: () => void;
}

const LAYERS: Array<{
  id: 'rainLevel' | 'vinylLevel' | 'hearthLevel';
  label: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'rainLevel',
    label: 'Rain (~1100Hz)',
    icon: <Droplets className="h-4 w-4 text-[#ffd60a]" />,
  },
  {
    id: 'vinylLevel',
    label: 'Vinyl (~1600Hz)',
    icon: <Disc className="h-4 w-4 text-[#ffd60a]" />,
  },
  {
    id: 'hearthLevel',
    label: 'Hearth (~280Hz)',
    icon: <Flame className="h-4 w-4 text-[#ffd60a]" />,
  },
];

export const StudioPage: React.FC<StudioPageProps> = ({
  mode,
  onChangeMode,
  muteWhileManualWaiting,
  onToggleMuteManual,
  adsBlockedTotal,
  recentEvents,
  hasActiveAd,
  onSkipAdNow,
  onSimulateAd,
  ambient,
  onChangeAmbient,
}) => {
  const updateAmbient = (patch: Partial<AmbientConfig>) => {
    onChangeAmbient({ ...ambient, ...patch });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Studio</h1>
        <p className="mt-1 text-sm text-[#b3b3b3]">
          Configure client-side ad shielding and Web Audio ambience layers.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {/* Ad-Shield panel */}
        <CloudCard className="space-y-5 p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.10] text-[#ffd60a]">
                {hasActiveAd ? (
                  <Shield className="h-5 w-5" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Ad-Shield Control</h2>
                <p className="text-xs text-[#b3b3b3]">
                  Client-side mute, chord bridge &amp; skip
                </p>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[11px] text-[#b3b3b3]">Blocked total</div>
              <div className="text-2xl font-bold text-white">{adsBlockedTotal}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasActiveAd && (
              <CloudButton variant="primary" size="sm" onClick={onSkipAdNow}>
                <SkipForward className="h-4 w-4" />
                <span>Skip Ad Now</span>
              </CloudButton>
            )}
            <CloudButton variant="shield" size="sm" onClick={onSimulateAd}>
              <Zap className="h-3.5 w-3.5" />
              <span>Test Ad Skip</span>
            </CloudButton>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onChangeMode('auto')}
              aria-pressed={mode === 'auto'}
              className={`cursor-pointer rounded-2xl border p-4 text-left transition-colors ${
                mode === 'auto'
                  ? 'border-white/20 bg-white/[0.10]'
                  : 'border-white/10 bg-white/[0.07] hover:bg-white/[0.12]'
              }`}
            >
              <div className="text-sm font-bold text-white">Auto Blocker</div>
              <p className="mt-1 text-xs text-[#b3b3b3]">
                Mutes &amp; skips within 1s, continues music
              </p>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('manual')}
              aria-pressed={mode === 'manual'}
              className={`cursor-pointer rounded-2xl border p-4 text-left transition-colors ${
                mode === 'manual'
                  ? 'border-white/20 bg-white/[0.10]'
                  : 'border-white/10 bg-white/[0.07] hover:bg-white/[0.12]'
              }`}
            >
              <div className="text-sm font-bold text-white">Manual Blocker</div>
              <p className="mt-1 text-xs text-[#b3b3b3]">
                Flags ad, shows instant Skip Ad button
              </p>
            </button>
          </div>

          {mode === 'manual' && (
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] p-3.5">
              <input
                type="checkbox"
                checked={muteWhileManualWaiting}
                onChange={(e) => onToggleMuteManual(e.target.checked)}
                className="h-4 w-4 accent-[#ffd60a]"
              />
              <span className="text-xs font-medium text-white">
                Mute ad audio while waiting for Skip Ad
              </span>
            </label>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold text-[#b3b3b3]">
              Recent activity log
            </h3>
            {recentEvents.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-4 text-center text-xs text-[#b3b3b3]">
                No ads intercepted yet.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {recentEvents.slice(0, 5).map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.07] px-3.5 py-2 text-xs"
                  >
                    <span className="truncate text-white">
                      {ev.label} · <span className="text-[#b3b3b3]">{ev.action}</span>
                    </span>
                    <span className="shrink-0 text-[#b3b3b3]">{ev.timestamp}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CloudCard>

        {/* Ambience panel */}
        <CloudCard className="space-y-5 p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <AudioLines className="h-5 w-5 text-[#ffd60a]" />
            <span>Ambience &amp; Web Audio Mixer</span>
          </h2>

          <div className="space-y-3.5 rounded-2xl border border-white/10 bg-white/[0.07] p-4">
            {LAYERS.map((layer) => (
              <div key={layer.id} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs font-medium text-[#b3b3b3]">
                  {layer.icon}
                  <span>{layer.label}</span>
                </span>
                <div className="flex w-48 items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={ambient[layer.id]}
                    aria-label={layer.label}
                    onChange={(e) =>
                      updateAmbient({ [layer.id]: Number(e.target.value) })
                    }
                    className="flex-1 cursor-pointer accent-[#ffd60a]"
                  />
                  <span className="w-9 text-right text-xs text-[#b3b3b3]">
                    {Math.round(ambient[layer.id] * 100)}%
                  </span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-[#727272]">
            Ambience layers are generated locally with the Web Audio API and mix
            underneath any track. You can also toggle them quickly from the Home
            page chips.
          </p>
        </CloudCard>
      </div>
    </div>
  );
};
