export type SupportedPlatform =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'twitter'
  | 'vimeo'
  | 'dailymotion'
  | 'other';

export type FormatKind = 'muxed' | 'video' | 'audio';

export interface ParsedFormat {
  id: string;
  url: string;
  downloadUrl?: string;
  downloadToken?: string;
  ext: string;
  label: string;
  quality: string;
  resolution: string | null;
  height: number | null;
  width: number | null;
  fps: number | null;
  tbrKbps: number | null;
  filesizeBytes: number | null;
  codec?: string | null;
  isVertical?: boolean;
  protocol: string;
  isHls: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  kind: FormatKind;
  formatId: string | null;
  rawFormat: string | null;
}

export interface ParsedVideo {
  id: string;
  title: string;
  url: string | null;
  ext: string | null;
  format: string | null;
  formatId: string | null;
  thumbnail: string | null;
  description: string | null;
  uploader: string | null;
  durationSec: number | null;
  webpageUrl: string;
  platform: SupportedPlatform;
  formats: ParsedFormat[];
}

export interface ExtractionErrorInfo {
  code: string;
  upstreamCode?: number;
  message: string;
  suggestion: string;
  retryable: boolean;
  httpStatus?: number;
}

export interface ExtractionSuccessPayload {
  success: true;
  task_id: string;
  source_url: string;
  platform: SupportedPlatform;
  count: number;
  videos: ParsedVideo[];
  cached?: boolean;
}

export interface HistoryItem {
  id: string;
  sourceUrl: string;
  title: string;
  platform: SupportedPlatform;
  thumbnail: string | null;
  formatCount: number;
  savedAt: number;
}

export function isYouTubeClientUrl(urlStr: string): boolean {
  const trimmed = urlStr.trim();
  if (!trimmed) return false;
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
    return host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com');
  } catch {
    return false;
  }
}

export function detectClientPlatform(urlStr: string): SupportedPlatform {
  const trimmed = urlStr.trim();
  if (!trimmed) return 'other';
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
    if (host.endsWith('instagram.com') || host === 'instagr.am') return 'instagram';
    if (host.endsWith('facebook.com') || host === 'fb.watch' || host.endsWith('fb.com')) return 'facebook';
    if (host.endsWith('tiktok.com')) return 'tiktok';
    if (host === 'x.com' || host.endsWith('twitter.com') || host === 't.co') return 'twitter';
    if (host.endsWith('vimeo.com')) return 'vimeo';
    if (host.endsWith('dailymotion.com') || host === 'dai.ly') return 'dailymotion';
    return 'other';
  } catch {
    return 'other';
  }
}

export const PLATFORM_NAMES: Record<SupportedPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  twitter: 'X',
  vimeo: 'Vimeo',
  dailymotion: 'Dailymotion',
  other: 'Direct MP4',
};

export function formatDuration(seconds: number | null): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number | null): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function buildDownloadProxyUrl(format: ParsedFormat, title: string): string {
  if (format.downloadUrl) return format.downloadUrl;
  const params = new URLSearchParams({
    url: format.url,
    filename: title || 'sheru-video',
    ext: format.ext || 'mp4',
  });
  return `/api/download?${params.toString()}`;
}

export function buildThumbnailProxyUrl(url: string): string {
  return `/api/thumbnail?url=${encodeURIComponent(url)}`;
}

export function isSafeWebUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
