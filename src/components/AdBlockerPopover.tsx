import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Shield, ShieldCheck, SkipForward, X, Zap } from 'lucide-react';
import type { AdBlockEvent, AdBlockerMode } from '../types/nimbus';
import { CLOUD_SPRING, CloudButton } from './cloud/CloudPrimitives';

export interface AdBlockerPopoverProps {
  open: boolean;
  onClose: () => void;
  mode: AdBlockerMode;
  onChangeMode: (m: AdBlockerMode) => void;
  muteWhileManualWaiting: boolean;
  onToggleMuteManual: (v: boolean) => void;
  adsBlockedTotal: number;
  recentEvents: AdBlockEvent[];
  hasActiveAd: boolean;
  onSkipAdNow: () => void;
  onSimulateAd: () => void;
}

export const AdBlockerPopover: React.FC<AdBlockerPopoverProps> = ({
  open,
  onClose,
  mode,
  onChangeMode,
  muteWhileManualWaiting,
  onToggleMuteManual,
  adsBlockedTotal,
  recentEvents,
  hasActiveAd,
  onSkipAdNow,
  onSimulateAd,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const visibleEvents = recentEvents.slice(0, 5);

  const popoverContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Ad-Shield Control Cloud"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[110] flex items-start justify-center sm:justify-end p-4 sm:pt-20 sm:pr-8 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -10 }}
            transition={CLOUD_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md max-h-[84vh] overflow-y-auto cloud-surface-solid cloud-blob-card p-6 sm:p-7 text-white"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full flex items-center justify-center bg-white/[0.10] text-[#ffd60a] border border-white/10 shadow-sm shrink-0">
                  {hasActiveAd ? (
                    <Shield className="w-5 h-5" />
                  ) : (
                    <ShieldCheck className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-white leading-tight">
                    Ad-Shield
                  </h2>
                  <p className="text-xs text-[#b3b3b3] mt-0.5">
                    Client-side mute, chord bridge &amp; skip
                  </p>
                </div>
              </div>

              <CloudButton
                shape="orb"
                size="sm"
                variant="soft"
                aria-label="Close Ad-Shield"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </CloudButton>
            </div>

            <div className="p-4 mb-5 bg-white/[0.10] border border-white/10 rounded-2xl flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#b3b3b3]">
                  Ads blocked &amp; skipped
                </div>
                <div className="font-display text-2xl font-bold text-white font-mono-tabular mt-0.5">
                  {adsBlockedTotal}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasActiveAd && (
                  <CloudButton variant="primary" size="sm" onClick={onSkipAdNow}>
                    <SkipForward className="w-4 h-4" />
                    <span>Skip Ad Now</span>
                  </CloudButton>
                )}
                <CloudButton variant="shield" size="sm" onClick={onSimulateAd}>
                  <Zap className="w-3.5 h-3.5" />
                  <span>Test Ad Skip</span>
                </CloudButton>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={CLOUD_SPRING}
                onClick={() => onChangeMode('auto')}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
                  mode === 'auto'
                    ? 'bg-white/[0.10] border-white/20 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 hover:bg-white/[0.12]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-display text-sm font-semibold text-white">
                    Auto Blocker
                  </span>
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      mode === 'auto' ? 'text-[#ffd60a]' : 'text-[#b3b3b3]'
                    }`}
                  />
                </div>
                <p className="text-xs text-[#b3b3b3] leading-relaxed">
                  Mutes &amp; skips within 1s, continues music
                </p>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                transition={CLOUD_SPRING}
                onClick={() => onChangeMode('manual')}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffd60a] ${
                  mode === 'manual'
                    ? 'bg-white/[0.10] border-white/20 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 hover:bg-white/[0.12]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-display text-sm font-semibold text-white">
                    Manual Blocker
                  </span>
                  <Shield
                    className={`w-4 h-4 shrink-0 ${
                      mode === 'manual' ? 'text-[#ffd60a]' : 'text-[#b3b3b3]'
                    }`}
                  />
                </div>
                <p className="text-xs text-[#b3b3b3] leading-relaxed">
                  Flags ad, shows instant Skip Ad button
                </p>
              </motion.button>
            </div>

            <AnimatePresence>
              {mode === 'manual' && (
                <motion.label
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={CLOUD_SPRING}
                  className="flex items-center gap-3 p-3.5 mb-4 rounded-2xl bg-white/[0.07] border border-white/10 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={muteWhileManualWaiting}
                    onChange={(e) => onToggleMuteManual(e.target.checked)}
                    className="w-4 h-4 accent-[#ffd60a] rounded cursor-pointer"
                  />
                  <span className="text-xs font-medium text-white">
                    Mute ad audio while waiting for Skip Ad
                  </span>
                </motion.label>
              )}
            </AnimatePresence>

            <div>
              <div className="flex items-center justify-between mb-2.5 px-1">
                <h3 className="text-xs font-semibold text-[#b3b3b3]">
                  Recent activity log
                </h3>
                <span className="text-xs text-[#b3b3b3]">Last 5 events</span>
              </div>

              {visibleEvents.length === 0 ? (
                <div className="p-4 rounded-2xl text-center text-xs text-[#b3b3b3] bg-white/[0.07] border border-white/10">
                  No ads intercepted yet. Use Test Ad Skip to preview Ad-Shield.
                </div>
              ) : (
                <ul className="space-y-2">
                  {visibleEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white/[0.07] border border-white/10 text-xs"
                    >
                      <span className="text-white truncate">
                        <span className="font-medium">{ev.label}</span>
                        <span className="mx-1.5 text-[#b3b3b3]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#b3b3b3]">{ev.action}</span>
                      </span>
                      <span className="font-mono-tabular text-[#b3b3b3] shrink-0">
                        {ev.timestamp}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(popoverContent, document.body);
};
