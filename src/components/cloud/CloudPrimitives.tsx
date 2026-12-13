import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, type HTMLMotionProps } from 'motion/react';
import { CheckCircle2, X } from 'lucide-react';

export const CLOUD_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
  mass: 0.7,
};

/** Aurora equalizer bars — the "now playing" indicator. */
export const EqualizerWave: React.FC<{ active?: boolean; className?: string }> = ({
  active = true,
  className = '',
}) => {
  const bars = [
    { delay: 0, h: ['30%', '95%', '45%', '80%', '30%'] },
    { delay: 0.14, h: ['75%', '35%', '100%', '40%', '75%'] },
    { delay: 0.28, h: ['45%', '85%', '30%', '95%', '45%'] },
    { delay: 0.42, h: ['60%', '40%', '85%', '35%', '60%'] },
  ];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end gap-[2px] h-3.5 w-4 ${className}`}
    >
      {bars.map((bar, i) => (
        <motion.span
          key={i}
          className="w-[3px] rounded-full bg-[#ffd60a]"
          animate={active ? { height: bar.h } : { height: '35%' }}
          transition={
            active
              ? {
                  repeat: Infinity,
                  duration: 1.05,
                  delay: bar.delay,
                  ease: 'easeInOut',
                }
              : { duration: 0.2 }
          }
        />
      ))}
    </span>
  );
};

interface CloudButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: 'primary' | 'soft' | 'ghost' | 'shield';
  shape?: 'cloud' | 'orb';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}

export const CloudButton: React.FC<CloudButtonProps> = ({
  variant = 'soft',
  shape = 'cloud',
  size = 'md',
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}) => {
  const variantStyles = {
    primary:
      'bg-[#ffd60a] text-black font-bold border border-transparent shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:shadow-[0_10px_32px_rgba(0,0,0,0.45)]',
    soft:
      shape === 'orb'
        ? 'bg-white/[0.07] text-white border border-white/10 backdrop-blur-md hover:bg-white/[0.14]'
        : 'bg-white/[0.08] text-white font-semibold border border-white/12 backdrop-blur-md hover:bg-white/[0.15]',
    ghost:
      'bg-transparent text-[#b3b3b3] border border-transparent hover:text-white hover:bg-white/[0.06]',
    shield:
      'bg-white/[0.07] text-white border border-white/10 backdrop-blur-md hover:bg-white/[0.13]',
  }[variant];

  const sizeStyles =
    shape === 'orb'
      ? {
          sm: 'w-8 h-8 p-0 text-sm',
          md: 'w-10 h-10 p-0 text-sm',
          lg: 'w-12 h-12 p-0 text-base',
        }[size]
      : {
          sm: 'px-4 py-1.5 text-sm min-h-[32px]',
          md: 'px-5 py-2.5 text-sm min-h-[40px]',
          lg: 'px-6 py-3 text-base min-h-[48px]',
        }[size];

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: shape === 'orb' ? 1.06 : 1.03 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={CLOUD_SPRING}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer select-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffd60a] disabled:opacity-40 disabled:cursor-not-allowed rounded-full ${variantStyles} ${sizeStyles} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

interface CloudInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  rightElement?: React.ReactNode;
  onClear?: () => void;
  containerClassName?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}

export const CloudInput: React.FC<CloudInputProps> = ({
  icon,
  rightElement,
  onClear,
  value,
  containerClassName = '',
  className = '',
  inputRef,
  ...rest
}) => {
  const hasValue = typeof value === 'string' && value.length > 0;

  return (
    <div
      className={`group relative flex items-center rounded-full border border-white/10 bg-white/[0.05] backdrop-blur-md transition-colors hover:border-white/25 focus-within:border-[#ffd60a] focus-within:bg-white/[0.08] ${containerClassName}`}
    >
      {icon && (
        <span className="pl-4 pr-1 text-[#a7a7a7] group-focus-within:text-white flex items-center shrink-0">
          {icon}
        </span>
      )}
      <input
        ref={inputRef}
        value={value}
        className={`w-full bg-transparent px-4 py-2.5 text-sm text-white placeholder:text-[#a7a7a7] focus:outline-none ${
          icon ? 'pl-2' : ''
        } ${rightElement || (onClear && hasValue) ? 'pr-2' : ''} ${className}`}
        {...rest}
      />
      {onClear && hasValue && (
        <motion.button
          type="button"
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.7 }}
          whileTap={{ scale: 0.85 }}
          aria-label="Clear text"
          onClick={onClear}
          className="mr-2 w-6 h-6 rounded-full text-[#b3b3b3] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </motion.button>
      )}
      {rightElement && <div className="pr-2 shrink-0">{rightElement}</div>}
    </div>
  );
};

interface CloudCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  interactive?: boolean;
  shape?: 'card' | 'cloud';
  staggerDelay?: number;
  children: React.ReactNode;
}

export const CloudCard: React.FC<CloudCardProps> = ({
  interactive = false,
  staggerDelay = 0,
  className = '',
  children,
  ...rest
}) => {
  const base = interactive
    ? 'border border-transparent bg-transparent hover:bg-white/[0.07]'
    : 'border border-white/[0.08] bg-white/[0.045] backdrop-blur-xl';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...CLOUD_SPRING, delay: Math.min(staggerDelay, 0.25) }}
      whileTap={interactive ? { scale: 0.99 } : undefined}
      className={`relative rounded-2xl transition-colors p-5 sm:p-6 ${base} ${
        interactive ? 'cursor-pointer' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface CloudModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  bobbing?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const CloudModal: React.FC<CloudModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const modalContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#0a0a0b]/70 p-4 backdrop-blur-sm sm:p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={CLOUD_SPRING}
            className={`relative w-full ${maxWidthClass} max-h-[86vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#151517]/95 p-6 text-white shadow-[0_24px_64px_rgba(0,0,0,0.6)] backdrop-blur-2xl sm:p-8`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl leading-tight font-bold text-white sm:text-2xl">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-1 text-sm text-[#b3b3b3]">{subtitle}</p>
                )}
              </div>
              <CloudButton
                shape="orb"
                size="sm"
                variant="ghost"
                aria-label={`Close ${title}`}
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </CloudButton>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
};

export const CloudToast: React.FC<{ message: string | null }> = ({ message }) => {
  const toastEl = (
    <AnimatePresence>
      {message && (
        <motion.div
          key={message}
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={CLOUD_SPRING}
          className="pointer-events-none fixed bottom-36 left-1/2 z-[130] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full bg-[#ffd60a] py-2.5 pr-5 pl-3.5 text-sm font-bold text-white shadow-[0_12px_36px_rgba(0,0,0,0.45)] sm:bottom-40"
        >
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
          <span className="truncate">{message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(toastEl, document.body);
};
