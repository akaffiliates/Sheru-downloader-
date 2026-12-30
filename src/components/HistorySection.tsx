import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Film, Trash2 } from 'lucide-react';
import {
  type HistoryItem,
  type SupportedPlatform,
  PLATFORM_NAMES,
  buildThumbnailProxyUrl,
  formatRelativeTime,
  isSafeWebUrl,
} from '../types';
import { PlatformLogo } from './PlatformIcons';

interface HistorySectionProps {
  items: HistoryItem[];
  onRefetch: (url: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

function HistoryThumb({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed || !isSafeWebUrl(src)) {
    return (
      <div className="w-[72px] aspect-[16/10] rounded-lg tonal-surface flex items-center justify-center shrink-0 text-[var(--text-muted)]">
        <Film className="w-4 h-4" strokeWidth={1.75} />
      </div>
    );
  }
  return (
    <img
      src={buildThumbnailProxyUrl(src)}
      alt={title}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className="w-[72px] aspect-[16/10] rounded-lg object-cover shrink-0 tonal-surface"
    />
  );
}

export function HistorySection({ items, onRefetch, onRemove, onClearAll }: HistorySectionProps) {
  if (items.length === 0) return null;

  return (
    <section id="history" className="scroll-mt-20 pt-8 border-t border-[var(--border)] space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Recent
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Saved on this device only
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors whitespace-nowrap shrink-0"
        >
          Clear
        </button>
      </div>

      <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
        <AnimatePresence mode="popLayout">
          {items.map((item) => {
            const plat = (item.platform as SupportedPlatform) in PLATFORM_NAMES
              ? (item.platform as SupportedPlatform)
              : 'other';
            const platformName = PLATFORM_NAMES[plat];
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.16 }}
                className="flex items-center justify-between gap-3 py-3"
              >
                <button
                  type="button"
                  onClick={() => onRefetch(item.sourceUrl)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left group min-h-[44px]"
                >
                  <HistoryThumb src={item.thumbnail} title={item.title} />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate group-hover:text-[var(--brand)] transition-colors">
                      {item.title}
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] truncate tabular-nums">
                      <PlatformLogo platform={plat} className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {platformName} · {item.formatCount}{' '}
                        {item.formatCount === 1 ? 'format' : 'formats'} ·{' '}
                        {formatRelativeTime(item.savedAt)}
                      </span>
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRefetch(item.sourceUrl)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--brand)] transition-colors"
                    aria-label={`Open ${item.title} again`}
                  >
                    <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] transition-colors"
                    aria-label={`Remove ${item.title}`}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </section>
  );
}
