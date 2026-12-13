import React from 'react';
import { AudioLines, Disc, Droplets, Flame } from 'lucide-react';
import type { AmbientConfig, ThemeId } from '../types/nimbus';
import { CloudModal } from './cloud/CloudPrimitives';

interface AtmosphereModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  ambient: AmbientConfig;
  onChangeAmbient: (next: AmbientConfig) => void;
  hasCustomBg: boolean;
  customBgName?: string;
  onUploadCustomBg: (file: File) => void;
  onClearCustomBg: () => void;
}

const LAYERS = [
  {
    id: 'rainLevel' as const,
    label: 'Soft rain',
    hint: '~1100Hz filtered noise',
    icon: <Droplets className="h-4 w-4 text-[#ffd60a]" />,
  },
  {
    id: 'vinylLevel' as const,
    label: 'Vinyl crackle',
    hint: '~1600Hz warm hiss',
    icon: <Disc className="h-4 w-4 text-[#ffd60a]" />,
  },
  {
    id: 'hearthLevel' as const,
    label: 'Hearth rumble',
    hint: '~280Hz low warmth',
    icon: <Flame className="h-4 w-4 text-[#ffd60a]" />,
  },
];

export const AtmosphereModal: React.FC<AtmosphereModalProps> = ({
  open,
  onClose,
  ambient,
  onChangeAmbient,
}) => {
  const update = (patch: Partial<AmbientConfig>) => {
    onChangeAmbient({ ...ambient, ...patch });
  };

  return (
    <CloudModal
      open={open}
      onClose={onClose}
      title="Ambience & Sound"
      subtitle="Layer subtle Web Audio ambience under your music. Changes apply instantly."
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white">
          <AudioLines className="h-4 w-4 text-[#ffd60a]" />
          <span>Background layers</span>
        </h3>

        <div className="space-y-4 rounded-2xl bg-white/[0.07] p-4">
          {LAYERS.map((layer) => (
            <div key={layer.id} className="flex items-center justify-between gap-4">
              <label
                htmlFor={`ambience-${layer.id}`}
                className="flex items-center gap-2.5 text-sm text-[#b3b3b3]"
              >
                {layer.icon}
                <span>
                  <span className="block font-medium text-white">{layer.label}</span>
                  <span className="block text-xs text-[#727272]">{layer.hint}</span>
                </span>
              </label>
              <div className="flex w-44 shrink-0 items-center gap-3 sm:w-52">
                <input
                  id={`ambience-${layer.id}`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={ambient[layer.id]}
                  onChange={(e) => update({ [layer.id]: Number(e.target.value) })}
                  className="flex-1 cursor-pointer accent-[#ffd60a]"
                />
                <span className="w-10 text-right text-xs text-[#b3b3b3]">
                  {Math.round(ambient[layer.id] * 100)}%
                </span>
              </div>
            </div>
          ))}
        </div>

        <p className="text-xs text-[#727272]">
          Tip: you can also toggle these layers from the chips on the Home page.
        </p>
      </div>
    </CloudModal>
  );
};
