import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Music2,
  RotateCcw,
} from 'lucide-react';
import {
  type ExtractionErrorInfo,
  type ParsedFormat,
  type ParsedVideo,
  type SupportedPlatform,
  PLATFORM_NAMES,
  buildDownloadProxyUrl,
  buildThumbnailProxyUrl,
  formatDuration,
  formatFileSize,
  isSafeWebUrl,
} from '../types';
import { PlatformLogo } from './PlatformIcons';

function ResilientThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>(
    src && isSafeWebUrl(src) ? 'direct' : 'fallback'
  );

  useEffect(() => {
    setStage(src && isSafeWebUrl(src) ? 'direct' : 'fallback');
  }, [src]);

  if (!src || stage === 'fallback') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center tonal-surface text-[var(--text-muted)] p-4 text-center">
        <Film className="w-7 h-7 mb-1.5 opacity-70" strokeWidth={1.75} />
        <span className="text-xs line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={stage === 'direct' ? src : buildThumbnailProxyUrl(src)}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className="w-full h-full object-cover"
      onError={() => setStage((prev) => (prev === 'direct' ? 'proxy' : 'fallback'))}
    />
  );
}

type RowDownloadState =
  | { status: 'idle' }
  | { status: 'downloading'; percent: number | null; loadedBytes: number }
  | { status: 'done' }
  | { status: 'fallback'; note: string };

function buildShortFilename(title: string, ext: string): string {
  const safeExt = (ext || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'mp4';
  const cleaned = (title || 'sheru-video')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/#\S+/g, ' ')
    .replace(/^\s*[\d.,]+[KMB]?\s+views\s*[|·•-]\s*/i, '')
    .replace(/^\s*[\d.,]+[KMB]?\s+reactions\s*[|·•-]\s*/i, '')
    .replace(/[^A-Za-z0-9 _.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  let base = cleaned || 'sheru-video';
  if (base.length > 52) {
    const sliced = base.slice(0, 52);
    const lastSpace = sliced.lastIndexOf(' ');
    base = (lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim();
  }
  base = base.replace(/[.\s_-]+$/, '') || 'sheru-video';
  return base.toLowerCase().endsWith(`.${safeExt}`) ? base : `${base}.${safeExt}`;
}

function buildLine2Spec(fmt: ParsedFormat): string {
  const parts: string[] = [];
  if (fmt.kind === 'audio') {
    parts.push('Audio only');
    if (fmt.codec) parts.push(fmt.codec);
    if (fmt.tbrKbps) parts.push(`${fmt.tbrKbps} kbps`);
  } else {
    if (fmt.resolution) parts.push(fmt.resolution);
    if (fmt.codec) parts.push(fmt.codec);
    if (fmt.fps && fmt.fps >= 24) parts.push(`${fmt.fps} fps`);
    if (fmt.isHls) parts.push('HLS stream');
    else if (parts.length === 0) parts.push(fmt.kind === 'muxed' ? 'Direct file' : 'Video stream');
  }
  return parts.join(' · ');
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
}

async function fetchMediaAsBlob(
  url: string,
  credentials: RequestCredentials,
  onProgress: (loaded: number, total: number | null) => void,
  connectTimeoutMs = 10_000
): Promise<Blob | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), connectTimeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { method: 'GET', credentials, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) return null;

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml') || ct.includes('application/json')) {
    return null;
  }

  const totalHeader = res.headers.get('content-length');
  const totalBytes = totalHeader ? Number(totalHeader) : null;
  const validTotal = totalBytes && Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : null;

  if (!res.body) {
    const blob = await res.blob();
    if (blob.size === 0 || (blob.type && blob.type.includes('text/html'))) return null;
    return blob;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, validTotal);
    }
  }

  if (loaded === 0) return null;
  const firstSlice = chunks[0].slice(0, 64);
  const headText = new TextDecoder().decode(firstSlice).trimStart().toLowerCase();
  if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
    return null;
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }

  const mime = ct && ct !== 'application/octet-stream' ? ct : 'video/mp4';
  return new Blob([merged.buffer], { type: mime });
}

interface FormatRowProps {
  fmt: ParsedFormat;
  videoTitle: string;
  isCopied: boolean;
  dlState: RowDownloadState;
  onCopy: (fmt: ParsedFormat) => void;
  onDownload: (fmt: ParsedFormat, title: string) => void;
}

function FormatRow({ fmt, videoTitle, isCopied, dlState, onCopy, onDownload }: FormatRowProps) {
  const sizeText = formatFileSize(fmt.filesizeBytes);
  const line2Spec = buildLine2Spec(fmt);
  const tagText = fmt.kind === 'audio' ? null : fmt.kind === 'muxed' ? 'With audio' : 'Video only';
  const saveLabel = `Save ${fmt.ext.toUpperCase()}`;

  const progressText =
    dlState.status === 'downloading'
      ? dlState.percent !== null
        ? `${dlState.percent}%`
        : formatFileSize(dlState.loadedBytes) || '...'
      : null;

  return (
    <div className="py-3.5 space-y-2">
      {/* Line 1: Quality + Format + Audio tag | Size / Orientation */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 min-w-0">
          <span className="text-[15px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
            {fmt.quality}
          </span>
          <span className="font-mono text-xs font-medium uppercase text-[var(--text-muted)] whitespace-nowrap">
            {fmt.ext}
          </span>
          {tagText && (
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                fmt.kind === 'muxed' ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'
              }`}
            >
              · {tagText}
            </span>
          )}
        </div>

        <span className="font-mono tabular-nums text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap shrink-0">
          {sizeText ?? (fmt.isVertical ? 'Vertical' : fmt.kind === 'audio' ? 'Audio' : '')}
        </span>
      </div>

      {/* Line 2: Spec | Copy + Save button */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-muted)] tabular-nums truncate min-w-0">
          {dlState.status === 'fallback'
            ? dlState.note
            : dlState.status === 'downloading'
              ? `Saving · ${formatFileSize(dlState.loadedBytes) || 'starting'}`
              : line2Spec}
        </p>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onCopy(fmt)}
            className="min-h-[38px] min-w-[38px] rounded-lg btn-secondary flex items-center justify-center text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            aria-label={`Copy ${fmt.quality} ${fmt.ext} URL`}
            title={isCopied ? 'Copied' : 'Copy URL'}
          >
            {isCopied ? (
              <Check className="w-4 h-4 text-[var(--success)]" strokeWidth={2} />
            ) : (
              <Copy className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>

          {fmt.isHls ? (
            <a
              href={fmt.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 rounded-lg btn-brand text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Play Stream</span>
            </a>
          ) : dlState.status === 'fallback' ? (
            <a
              href={fmt.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 rounded-lg btn-brand text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Play &amp; Save</span>
            </a>
          ) : (
            <button
              type="button"
              disabled={dlState.status === 'downloading'}
              onClick={() => onDownload(fmt, videoTitle)}
              className="min-h-[38px] min-w-[100px] px-3.5 rounded-lg btn-brand text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            >
              {dlState.status === 'downloading' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={2} />
                  <span className="font-mono tabular-nums">{progressText}</span>
                </>
              ) : dlState.status === 'done' ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>{saveLabel}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {dlState.status === 'downloading' && (
        <div className="h-1 w-full rounded-full tonal-surface overflow-hidden">
          {dlState.percent !== null ? (
            <motion.div
              className="h-full rounded-full bg-[var(--brand)]"
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(4, Math.min(100, dlState.percent))}%` }}
              transition={{ duration: 0.14 }}
            />
          ) : (
            <div className="h-full w-1/3 rounded-full bg-[var(--brand)] animate-bar-slide" />
          )}
        </div>
      )}
    </div>
  );
}

interface ResultViewProps {
  videos: ParsedVideo[];
  cached?: boolean;
  onReset: () => void;
}

export function ResultView({ videos, cached, onReset }: ResultViewProps) {
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dlStates, setDlStates] = useState<Record<string, RowDownloadState>>({});

  const video = videos[activeVideoIndex] ?? videos[0];

  useEffect(() => {
    setActiveVideoIndex(0);
    setDlStates({});
  }, [videos]);

  const { videoFormats, audioFormats } = useMemo(() => {
    const all = video?.formats ?? [];
    return {
      videoFormats: all.filter((f) => f.kind !== 'audio'),
      audioFormats: all.filter((f) => f.kind === 'audio'),
    };
  }, [video]);

  if (!video) return null;

  const durationLabel = formatDuration(video.durationSec);
  const platformName = PLATFORM_NAMES[video.platform] ?? 'Video';

  const handleCopy = async (fmt: ParsedFormat) => {
    try {
      await navigator.clipboard.writeText(fmt.url);
      setCopiedId(fmt.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === fmt.id ? null : prev));
      }, 2000);
    } catch {
      // Ignore restricted clipboard contexts.
    }
  };

  const handleDownload = async (fmt: ParsedFormat, title: string) => {
    if (!isSafeWebUrl(fmt.url)) return;

    const filename = buildShortFilename(title, fmt.ext);
    const updateProgress = (loaded: number, total: number | null) => {
      const percent = total ? Math.round((loaded / total) * 100) : null;
      setDlStates((prev) => ({
        ...prev,
        [fmt.id]: { status: 'downloading', percent, loadedBytes: loaded },
      }));
    };

    setDlStates((prev) => ({
      ...prev,
      [fmt.id]: { status: 'downloading', percent: null, loadedBytes: 0 },
    }));

    // Step 1 (FASTEST): Fetch directly from CDN straight to device (no server hop!)
    try {
      const directBlob = await fetchMediaAsBlob(fmt.url, 'omit', updateProgress, 7000);
      if (directBlob) {
        triggerBlobDownload(directBlob, filename);
        setDlStates((prev) => ({ ...prev, [fmt.id]: { status: 'done' } }));
        setTimeout(() => {
          setDlStates((prev) =>
            prev[fmt.id]?.status === 'done' ? { ...prev, [fmt.id]: { status: 'idle' } } : prev
          );
        }, 3000);
        return;
      }
    } catch {
      // CORS blocked or timeout — fall through to authenticated server proxy.
    }

    // Step 2: Authenticated same-origin proxy (carries iframe cookie, blocks HTML pages).
    const proxyUrl = buildDownloadProxyUrl(fmt, title);
    try {
      const blob = await fetchMediaAsBlob(proxyUrl, 'same-origin', updateProgress, 15_000);
      if (blob) {
        triggerBlobDownload(blob, filename);
        setDlStates((prev) => ({ ...prev, [fmt.id]: { status: 'done' } }));
        setTimeout(() => {
          setDlStates((prev) =>
            prev[fmt.id]?.status === 'done' ? { ...prev, [fmt.id]: { status: 'idle' } } : prev
          );
        }, 3000);
        return;
      }
    } catch {
      // Fall through to direct open.
    }

    // Step 3: Clean Play & Save link — never saves an HTML error page.
    setDlStates((prev) => ({
      ...prev,
      [fmt.id]: {
        status: 'fallback',
        note: 'Tap Play & Save, then menu → Download',
      },
    }));
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="panel-surface rounded-2xl overflow-hidden"
      aria-label="Available download formats"
    >
      {videos.length > 1 && (
        <div className="flex items-center gap-2 px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--border)] overflow-x-auto">
          {videos.map((v, idx) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setActiveVideoIndex(idx)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                idx === activeVideoIndex ? 'btn-brand' : 'btn-secondary text-[var(--text-secondary)]'
              }`}
            >
              Clip {idx + 1}
            </button>
          ))}
        </div>
      )}

      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-[192px_1fr] gap-4 border-b border-[var(--border)]">
        <div className="relative aspect-video rounded-xl overflow-hidden tonal-surface shrink-0">
          <ResilientThumbnail src={video.thumbnail} alt={video.title} />
          {durationLabel && (
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 font-mono tabular-nums text-[11px] font-medium text-white">
              {durationLabel}
            </span>
          )}
        </div>

        <div className="flex flex-col justify-between min-w-0 gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] truncate">
              <PlatformLogo platform={video.platform} className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {platformName}
                {video.uploader ? ` · ${video.uploader}` : ''}
                {cached ? ' · Cached' : ''}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)] leading-snug line-clamp-2">
              {video.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSafeWebUrl(video.webpageUrl) && (
              <a
                href={video.webpageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 rounded-lg btn-secondary text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                Source
              </a>
            )}
            <button
              type="button"
              onClick={onReset}
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              Clear
            </button>
          </div>
        </div>
      </div>

      {videoFormats.length > 0 && (
        <div className="px-4 sm:px-5 pt-4 pb-2">
          <div className="flex items-center gap-2 pb-2 border-b border-[var(--border)]">
            <Film className="w-4 h-4 text-[var(--brand)] shrink-0" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Video</h3>
            <span className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
              {videoFormats.length}
            </span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {videoFormats.map((fmt) => (
              <FormatRow
                key={fmt.id}
                fmt={fmt}
                videoTitle={video.title}
                isCopied={copiedId === fmt.id}
                dlState={dlStates[fmt.id] ?? { status: 'idle' }}
                onCopy={handleCopy}
                onDownload={(f, t) => void handleDownload(f, t)}
              />
            ))}
          </div>
        </div>
      )}

      {audioFormats.length > 0 && (
        <div
          className={`px-4 sm:px-5 pt-4 pb-2 ${
            videoFormats.length > 0 ? 'border-t border-[var(--border)]' : ''
          }`}
        >
          <div className="flex items-center gap-2 pb-2 border-b border-[var(--border)]">
            <Music2 className="w-4 h-4 text-[var(--brand)] shrink-0" strokeWidth={1.75} />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Audio</h3>
            <span className="font-mono tabular-nums text-xs text-[var(--text-muted)]">
              {audioFormats.length}
            </span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {audioFormats.map((fmt) => (
              <FormatRow
                key={fmt.id}
                fmt={fmt}
                videoTitle={video.title}
                isCopied={copiedId === fmt.id}
                dlState={dlStates[fmt.id] ?? { status: 'idle' }}
                onCopy={handleCopy}
                onDownload={(f, t) => void handleDownload(f, t)}
              />
            ))}
          </div>
        </div>
      )}
    </motion.section>
  );
}

interface ErrorResultViewProps {
  error: ExtractionErrorInfo;
  platform: SupportedPlatform;
  onRetry?: () => void;
  onReset: () => void;
}

export function ErrorResultView({ error, platform, onRetry, onReset }: ErrorResultViewProps) {
  const platformName = PLATFORM_NAMES[platform] ?? 'Video';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="panel-surface rounded-2xl p-4 sm:p-5 space-y-4"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--warning)] shrink-0 mt-0.5" strokeWidth={1.75} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">{platformName}</p>
          <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
            {error.message}
          </h3>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {error.suggestion}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--border)]">
        {error.retryable && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="min-h-[40px] px-4 rounded-xl btn-brand text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
            Try Again
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          className="min-h-[40px] px-4 rounded-xl btn-secondary text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Clear link
        </button>
      </div>
    </motion.section>
  );
}
