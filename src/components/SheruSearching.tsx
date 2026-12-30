import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

export type SearchPhase = 'creating' | 'pending' | 'active';

interface SheruSearchingProps {
  phase: SearchPhase;
  onCancel: () => void;
}

const SHERU_LINES: Record<SearchPhase, string[]> = {
  creating: [
    'Sheru Bhai link sungh rahe hain...',
    'Ruko boss, link ka scan chalu hai...',
  ],
  pending: [
    'Line mein lage hain, chai sip maaro...',
    'Server ko bola hai — Sheru aaya hai!',
    'Bas aa rahi hai bhai, sabar rakho...',
  ],
  active: [
    'Video mil gayi lagta hai, HD nikaal rahe...',
    'Video aur Audio alag-alag kar rahe hain...',
    'Chasma lagake quality check chal rahi...',
    'Packet baandh rahe hain boss, ready hone wala hai...',
  ],
};

function SheruMascot() {
  return (
    <div className="relative w-16 h-16 shrink-0 select-none flex items-center justify-center" aria-hidden="true">
      {/* Subtle scanning radar ring */}
      <motion.span
        className="absolute inset-0 rounded-full border-2 border-[var(--brand)]/40"
        animate={{ scale: [0.9, 1.18], opacity: [0.6, 0] }}
        transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
      />
      <motion.div
        className="relative w-16 h-16"
        animate={{ y: [0, -3.5, 0], rotate: [-1.5, 1.5, -1.5] }}
        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <svg viewBox="0 0 80 80" fill="none" className="w-full h-full">
          {/* Lion mane */}
          <path
            d="M40 8C46 8 50 12 55 12C61 12 65 17 65 23C69 27 71 33 69 39C72 45 69 52 64 56C63 62 58 66 52 66C48 70 42 72 36 70C30 71 24 68 21 63C15 62 11 57 12 51C8 46 8 39 12 34C11 28 14 22 20 19C23 13 29 10 35 12C37 9 38.5 8 40 8Z"
            fill="#D97706"
          />
          <circle cx="40" cy="41" r="21" fill="#F59E0B" />
          {/* Ears */}
          <circle cx="26" cy="24" r="5" fill="#FBBF24" />
          <circle cx="54" cy="24" r="5" fill="#FBBF24" />
          {/* Face */}
          <ellipse cx="40" cy="42" rx="16.5" ry="15.5" fill="#FDE68A" />
          {/* Animated sunglasses looking left-right */}
          <motion.g
            animate={{ x: [-2, 2, -2] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <rect x="26" y="34" width="12.5" height="8" rx="3.5" fill="#0F172A" />
            <rect x="41.5" y="34" width="12.5" height="8" rx="3.5" fill="#0F172A" />
            <rect x="38.2" y="36.5" width="3.6" height="2" rx="1" fill="#0F172A" />
            <path d="M29 36.5L32.5 40" stroke="white" strokeOpacity="0.5" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M44.5 36.5L48 40" stroke="white" strokeOpacity="0.5" strokeWidth="1.4" strokeLinecap="round" />
          </motion.g>
          {/* Nose & smirk */}
          <path d="M36.5 45.5C38 44.5 42 44.5 43.5 45.5C43 47.8 41.2 49 40 49C38.8 49 37 47.8 36.5 45.5Z" fill="#78350F" />
          <path d="M34 51.5C36.6 54.4 43.4 54.4 46 51.5" stroke="#78350F" strokeWidth="2.1" strokeLinecap="round" />
          {/* Whiskers */}
          <path d="M23 46.5L29 47.5M23.5 50.5L29.5 49.5M57 46.5L51 47.5M56.5 50.5L50.5 49.5" stroke="#B45309" strokeWidth="1.3" strokeLinecap="round" />
        </svg>

        {/* Moving magnifying glass */}
        <motion.div
          className="absolute -right-1 -bottom-1 w-7 h-7 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shadow-sm"
          animate={{ x: [0, 3, -2, 0], y: [0, -3, -1, 0], rotate: [0, 14, -10, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <svg viewBox="0 0 20 20" fill="none" className="w-4 h-4">
            <circle cx="9" cy="9" r="5" stroke="var(--brand)" strokeWidth="2" />
            <path d="M13 13L17 17" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </motion.div>
      </motion.div>
    </div>
  );
}

export function SheruSearching({ phase, onCancel }: SheruSearchingProps) {
  const [lineIndex, setLineIndex] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const lines = SHERU_LINES[phase];

  useEffect(() => {
    setLineIndex(0);
  }, [phase]);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      setLineIndex((prev) => (prev + 1) % lines.length);
    }, 1900);
    return () => clearInterval(id);
  }, [lines.length]);

  const stepIdx = phase === 'creating' ? 0 : phase === 'pending' ? 1 : 2;
  const steps = ['Scan link', 'Queue', 'Formats'];
  const elapsedSec = (elapsedMs / 1000).toFixed(1);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="panel-surface rounded-2xl p-4 sm:p-5"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-4">
        <SheruMascot />

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                Sheru Bhai searching
              </p>
              <span className="font-mono tabular-nums text-xs text-[var(--text-muted)] shrink-0">
                {elapsedSec}s
              </span>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition-colors whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" strokeWidth={2} />
              Cancel
            </button>
          </div>

          <div className="min-h-[20px] overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.p
                key={`${phase}-${lineIndex}`}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.16 }}
                className="text-sm text-[var(--text-secondary)]"
              >
                {lines[lineIndex]}
              </motion.p>
            </AnimatePresence>
          </div>

          <div className="pt-1.5 space-y-2">
            <div className="h-1.5 w-full rounded-full tonal-surface overflow-hidden">
              <div className="h-full w-2/5 rounded-full bg-[var(--brand)] animate-bar-slide" />
            </div>

            <div className="flex items-center gap-4 text-xs">
              {steps.map((label, idx) => {
                const isDone = idx < stepIdx;
                const isCurrent = idx === stepIdx;
                return (
                  <span
                    key={label}
                    className={
                      isCurrent
                        ? 'font-semibold text-[var(--brand)]'
                        : isDone
                          ? 'text-[var(--success)] font-medium'
                          : 'text-[var(--text-muted)]'
                    }
                  >
                    {idx + 1}. {label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
