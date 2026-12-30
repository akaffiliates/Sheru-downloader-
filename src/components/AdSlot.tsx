import { useEffect, useRef } from 'react';
import { SITE_CONFIG, isAdSenseConfigured } from '../config/site';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

let scriptLoaded = false;

function ensureAdSenseScript(clientId: string) {
  if (scriptLoaded || typeof document === 'undefined') return;
  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-sheru-adsense="true"]'
  );
  if (existing) {
    scriptLoaded = true;
    return;
  }
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.dataset.sheruAdsense = 'true';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  document.head.appendChild(script);
  scriptLoaded = true;
}

interface AdSlotProps {
  slotId: string;
  label?: string;
  className?: string;
}

/**
 * AdSense-compliant responsive ad unit.
 * Renders nothing when AdSense IDs are not configured yet so the UI stays clean with zero empty boxes.
 * Keeps generous spacing away from buttons to comply with accidental-click policies.
 */
export function AdSlot({ slotId, label = 'Advertisement', className = '' }: AdSlotProps) {
  const pushedRef = useRef(false);
  const active = isAdSenseConfigured(slotId);

  useEffect(() => {
    if (!active || pushedRef.current) return;
    ensureAdSenseScript(SITE_CONFIG.adsenseClientId);
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Ignore adblocker or network errors gracefully.
    }
  }, [active]);

  if (!active) return null;

  return (
    <aside
      aria-label={label}
      className={`my-6 py-3 border-t border-b border-[var(--border)] ${className}`}
    >
      <p className="text-[11px] text-[var(--text-muted)] mb-2 text-center tracking-wide uppercase">
        {label}
      </p>
      <div className="min-h-[90px] w-full overflow-hidden flex justify-center">
        <ins
          className="adsbygoogle block w-full"
          style={{ display: 'block' }}
          data-ad-client={SITE_CONFIG.adsenseClientId}
          data-ad-slot={slotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
