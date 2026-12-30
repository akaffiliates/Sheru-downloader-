import crypto from 'node:crypto';
import { assertPublicResolvableUrl, parseSafeHttpUrl, sanitizeTaskId } from './security.ts';

const UPSTREAM_BASE = 'https://api.v02.savethevideo.com';
const UPSTREAM_ORIGIN = 'https://www.savethevideo.com';

const UPSTREAM_HEADERS: Record<string, string> = {
  accept: 'application/json',
  'content-type': 'application/json',
  origin: UPSTREAM_ORIGIN,
  referer: `${UPSTREAM_ORIGIN}/`,
  'sec-fetch-site': 'same-site',
  'sec-fetch-mode': 'cors',
  'sec-fetch-dest': 'empty',
  'sec-gpc': '1',
  'accept-language': 'en-GB,en;q=0.9',
  'user-agent':
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};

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
  downloadUrl: string;
  downloadToken: string;
  ext: string;
  label: string;
  quality: string;
  resolution: string | null;
  height: number | null;
  width: number | null;
  fps: number | null;
  tbrKbps: number | null;
  filesizeBytes: number | null;
  codec: string | null;
  isVertical: boolean;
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
  httpStatus: number;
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

export interface TaskStatusPayload {
  taskId: string;
  state: 'pending' | 'active' | 'completed' | 'failed';
  platform: SupportedPlatform;
  sourceUrl?: string;
  result?: ExtractionSuccessPayload;
  error?: ExtractionErrorInfo;
}

export interface DownloadTokenRecord {
  url: string;
  filename: string;
  ext: string;
  sourceUrl: string;
  platform: SupportedPlatform;
  httpHeaders: Record<string, string>;
  expiresAt: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const TOKEN_TTL_MS = 30 * 60 * 1000;
const TASK_META_TTL_MS = 10 * 60 * 1000;

const resultCache = new Map<string, { expiresAt: number; payload: ExtractionSuccessPayload }>();
const taskMetaMap = new Map<string, { sourceUrl: string; platform: SupportedPlatform; createdAt: number }>();
const downloadTokens = new Map<string, DownloadTokenRecord>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of resultCache) {
    if (v.expiresAt <= now) resultCache.delete(k);
  }
  for (const [k, v] of taskMetaMap) {
    if (now - v.createdAt > TASK_META_TTL_MS) taskMetaMap.delete(k);
  }
  for (const [k, v] of downloadTokens) {
    if (v.expiresAt <= now) downloadTokens.delete(k);
  }
}, 60_000);
if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

const ALLOWED_FORWARD_HEADERS = new Set([
  'referer',
  'origin',
  'user-agent',
  'accept',
  'accept-language',
]);

function extractSafeHttpHeaders(raw: unknown): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (!ALLOWED_FORWARD_HEADERS.has(lower)) continue;
    if (typeof value !== 'string') continue;
    const trimmed = value.replace(/[\r\n]/g, '').trim();
    if (trimmed && trimmed.length <= 512) clean[lower] = trimmed;
  }
  return clean;
}

function registerDownloadToken(record: Omit<DownloadTokenRecord, 'expiresAt'>): string {
  const token = crypto.randomBytes(12).toString('base64url');
  downloadTokens.set(token, { ...record, expiresAt: Date.now() + TOKEN_TTL_MS });
  return token;
}

export function getDownloadToken(token: string): DownloadTokenRecord | null {
  const cleaned = String(token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(cleaned)) return null;
  const entry = downloadTokens.get(cleaned);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    downloadTokens.delete(cleaned);
    return null;
  }
  return entry;
}

export function inferPlatformReferer(urlStr: string, platform: SupportedPlatform): string | null {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.includes('cdninstagram.com') || host.includes('instagram.com') || platform === 'instagram') {
      return 'https://www.instagram.com/';
    }
    if (host.includes('fbcdn.net') || host.includes('facebook.com') || platform === 'facebook') {
      return 'https://www.facebook.com/';
    }
    if (host.includes('tiktokcdn') || host.includes('tiktok.com') || platform === 'tiktok') {
      return 'https://www.tiktok.com/';
    }
    if (host.includes('twimg.com') || host.includes('twitter.com') || host.includes('x.com') || platform === 'twitter') {
      return 'https://x.com/';
    }
    if (host.includes('vimeocdn.com') || host.includes('vimeo.com') || platform === 'vimeo') {
      return 'https://vimeo.com/';
    }
    if (host.includes('dmcdn.net') || host.includes('dailymotion.com') || platform === 'dailymotion') {
      return 'https://www.dailymotion.com/';
    }
    return null;
  } catch {
    return null;
  }
}

export function isYouTubeHost(urlStr: string): boolean {
  try {
    const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
    return (
      host === 'youtu.be' ||
      host.endsWith('youtube.com') ||
      host.endsWith('youtube-nocookie.com') ||
      host.endsWith('googlevideo.com')
    );
  } catch {
    return false;
  }
}

export function detectPlatform(urlStr: string): SupportedPlatform {
  let host = '';
  try {
    host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return 'other';
  }
  if (host.endsWith('instagram.com') || host === 'instagr.am') return 'instagram';
  if (host.endsWith('facebook.com') || host === 'fb.watch' || host.endsWith('fb.com')) return 'facebook';
  if (host.endsWith('tiktok.com')) return 'tiktok';
  if (host === 'x.com' || host.endsWith('twitter.com') || host === 't.co') return 'twitter';
  if (host.endsWith('vimeo.com')) return 'vimeo';
  if (host.endsWith('dailymotion.com') || host === 'dai.ly') return 'dailymotion';
  return 'other';
}

function safeHttpsUrlOrNull(value: unknown, baseUrl = UPSTREAM_BASE): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const raw = value.trim();
    const resolved = raw.startsWith('//')
      ? new URL(`https:${raw}`)
      : raw.startsWith('/')
        ? new URL(raw, baseUrl)
        : new URL(raw);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseQualityTier(width: number | null, height: number | null, rawFormat: string | null): number | null {
  if (width && height && width > 0 && height > 0) {
    return Math.round(Math.min(width, height));
  }
  if (height && Number.isFinite(height) && height > 0) return Math.round(height);
  if (rawFormat) {
    const resMatch = rawFormat.match(/\b(\d{3,4})x(\d{3,4})\b/i);
    if (resMatch) return Math.min(Number(resMatch[1]), Number(resMatch[2]));
    const match = rawFormat.match(/(\d{3,4})p/i);
    if (match) return Number(match[1]);
    if (/\bhd\b/i.test(rawFormat)) return 720;
    if (/\bsd\b/i.test(rawFormat)) return 480;
  }
  return null;
}

function formatQualityLabel(tier: number | null, kind: FormatKind, ext: string): string {
  if (kind === 'audio') {
    const upper = ext.toUpperCase();
    return upper && upper !== 'UNKNOWN' ? `${upper} Audio` : 'Audio';
  }
  if (!tier) return 'Standard';
  if (tier >= 2160) return '4K UHD';
  if (tier >= 1440) return '2K QHD';
  if (tier >= 1080) return '1080p HD';
  if (tier >= 720) return '720p HD';
  if (tier >= 540) return '540p';
  if (tier >= 480) return '480p SD';
  if (tier >= 360) return '360p';
  if (tier >= 240) return '240p';
  return `${tier}p`;
}

function parseCodecLabel(vcodec: unknown, acodec: unknown, kind: FormatKind): string | null {
  const raw = kind === 'audio' ? acodec : vcodec;
  if (typeof raw !== 'string') return null;
  const c = raw.toLowerCase();
  if (!c || c === 'none') return null;
  if (c.startsWith('avc') || c.includes('h264')) return 'H.264';
  if (c.startsWith('hvc') || c.startsWith('hev') || c.includes('h265')) return 'HEVC';
  if (c.startsWith('av01') || c.includes('av1')) return 'AV1';
  if (c.includes('vp9') || c.includes('vp09')) return 'VP9';
  if (c.includes('mp4a') || c.includes('aac')) return 'AAC';
  if (c.includes('opus')) return 'Opus';
  if (c.includes('mp3')) return 'MP3';
  return null;
}

function inferFormatKind(f: Record<string, unknown>, ext: string): { kind: FormatKind; hasVideo: boolean; hasAudio: boolean } {
  const vcodec = typeof f.vcodec === 'string' ? f.vcodec.toLowerCase() : '';
  const acodec = typeof f.acodec === 'string' ? f.acodec.toLowerCase() : '';
  const rawFormat = typeof f.format === 'string' ? f.format.toLowerCase() : '';

  const isAudioExt = ['mp3', 'm4a', 'aac', 'opus', 'ogg', 'wav', 'flac'].includes(ext);
  let hasVideo = !isAudioExt;
  let hasAudio = true;

  if (vcodec === 'none') hasVideo = false;
  else if (vcodec) hasVideo = true;

  if (acodec === 'none') hasAudio = false;
  else if (acodec) hasAudio = true;
  else if (rawFormat.includes('video only')) hasAudio = false;

  if (rawFormat.includes('audio only') || (!hasVideo && hasAudio)) {
    return { kind: 'audio', hasVideo: false, hasAudio: true };
  }
  if (hasVideo && !hasAudio) {
    return { kind: 'video', hasVideo: true, hasAudio: false };
  }
  return { kind: 'muxed', hasVideo: true, hasAudio: true };
}

function cleanDisplayTitle(raw: string): string {
  const trimmed = raw
    .replace(/\s*#\S+/g, '')
    .replace(/^\s*[\d.,]+[KMB]?\s+views\s*[|·•-]\s*/i, '')
    .replace(/^\s*[\d.,]+[KMB]?\s+reactions\s*[|·•-]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return trimmed || raw.trim() || 'Untitled Video';
}

function extractFormats(
  item: Record<string, unknown>,
  title: string,
  sourceUrl: string,
  platform: SupportedPlatform
): ParsedFormat[] {
  const rawFormats = Array.isArray(item.formats) ? (item.formats as Array<Record<string, unknown>>) : [];
  const itemHeaders = extractSafeHttpHeaders(item.http_headers);
  const seenUrls = new Set<string>();
  const candidates: Array<ParsedFormat & { score: number; dedupeKey: string }> = [];

  for (let i = 0; i < rawFormats.length; i++) {
    const f = rawFormats[i];
    if (!f || typeof f !== 'object') continue;

    const url = safeHttpsUrlOrNull(f.url);
    if (!url || seenUrls.has(url)) continue;

    const protocol = typeof f.protocol === 'string' ? f.protocol.toLowerCase() : 'https';
    if (protocol === 'rtmp' || protocol === 'rtsp') continue;

    const extRaw = typeof f.ext === 'string' ? f.ext.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    const ext = extRaw || (url.includes('.m3u8') ? 'm3u8' : 'mp4');
    if (ext === 'mhtml' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'png') continue;

    const isHls = protocol.includes('m3u8') || ext === 'm3u8' || url.toLowerCase().includes('.m3u8');
    const rawFormat = typeof f.format === 'string' ? f.format : null;
    const rawHeight = typeof f.height === 'number' && f.height > 0 ? Math.round(f.height) : null;
    const rawWidth = typeof f.width === 'number' && f.width > 0 ? Math.round(f.width) : null;
    const tier = parseQualityTier(rawWidth, rawHeight, rawFormat);
    const isVertical = Boolean(rawWidth && rawHeight && rawHeight > rawWidth);
    const fps = typeof f.fps === 'number' && Number.isFinite(f.fps) ? Math.round(f.fps) : null;
    const tbrKbps = typeof f.tbr === 'number' && Number.isFinite(f.tbr) ? Math.round(f.tbr) : null;

    const filesizeRaw =
      typeof f.filesize === 'number' && Number.isFinite(f.filesize) && f.filesize > 0
        ? f.filesize
        : typeof f.filesize_approx === 'number' && Number.isFinite(f.filesize_approx) && f.filesize_approx > 0
          ? f.filesize_approx
          : null;

    const { kind, hasVideo, hasAudio } = inferFormatKind(f, ext);
    const quality = formatQualityLabel(tier, kind, ext);
    const codec = parseCodecLabel(f.vcodec, f.acodec, kind);
    const resolution =
      kind !== 'audio' && rawWidth && rawHeight
        ? `${rawWidth}×${rawHeight}`
        : typeof f.resolution === 'string' && f.resolution !== 'audio only'
          ? f.resolution
          : null;

    const finalExt = isHls ? 'm3u8' : ext;
    const fmtHeaders = { ...itemHeaders, ...extractSafeHttpHeaders(f.http_headers) };
    const downloadToken = registerDownloadToken({
      url,
      filename: title,
      ext: finalExt,
      sourceUrl,
      platform,
      httpHeaders: fmtHeaders,
    });

    const score =
      (isHls ? 0 : 1000) +
      (codec === 'H.264' ? 120 : codec === 'AAC' ? 80 : 0) +
      (finalExt === 'mp4' || finalExt === 'm4a' ? 60 : 0) +
      (filesizeRaw ? 40 : 0) +
      Math.min(tbrKbps ?? 0, 10000) / 100;

    const dedupeKey =
      kind === 'audio'
        ? `audio|${finalExt}|${tbrKbps ? Math.round(tbrKbps / 32) * 32 : 'std'}`
        : `${kind}|${quality}|${finalExt}|${isHls ? 'hls' : 'direct'}`;

    seenUrls.add(url);
    candidates.push({
      id: `${String(f.format_id ?? i)}-${i}`,
      url,
      downloadUrl: `/api/dl/${downloadToken}`,
      downloadToken,
      ext: finalExt,
      label: `${quality} · ${finalExt.toUpperCase()}`,
      quality,
      resolution,
      height: tier,
      width: rawWidth,
      fps,
      tbrKbps,
      filesizeBytes: filesizeRaw,
      codec,
      isVertical,
      protocol,
      isHls,
      hasVideo,
      hasAudio,
      kind,
      formatId: typeof f.format_id === 'string' || typeof f.format_id === 'number' ? String(f.format_id) : null,
      rawFormat,
      score,
      dedupeKey,
    });
  }

  const bestByKey = new Map<string, typeof candidates[number]>();
  for (const c of candidates) {
    const existing = bestByKey.get(c.dedupeKey);
    if (!existing || c.score > existing.score) {
      bestByKey.set(c.dedupeKey, c);
    }
  }

  const formats: ParsedFormat[] = Array.from(bestByKey.values()).map(
    ({ score: _s, dedupeKey: _d, ...rest }) => rest
  );

  const topUrl = safeHttpsUrlOrNull(item.url);
  if (topUrl && formats.length === 0) {
    const extRaw = typeof item.ext === 'string' ? item.ext.toLowerCase().replace(/[^a-z0-9]/g, '') : 'mp4';
    const isHls = topUrl.toLowerCase().includes('.m3u8') || extRaw === 'm3u8';
    const finalExt = isHls ? 'm3u8' : extRaw || 'mp4';
    const tier = parseQualityTier(
      typeof item.width === 'number' ? item.width : null,
      typeof item.height === 'number' ? item.height : null,
      typeof item.format === 'string' ? item.format : null
    );
    const quality = formatQualityLabel(tier, 'muxed', finalExt);
    const downloadToken = registerDownloadToken({
      url: topUrl,
      filename: title,
      ext: finalExt,
      sourceUrl,
      platform,
      httpHeaders: itemHeaders,
    });
    formats.push({
      id: 'primary-0',
      url: topUrl,
      downloadUrl: `/api/dl/${downloadToken}`,
      downloadToken,
      ext: finalExt,
      label: `${quality} · ${finalExt.toUpperCase()}`,
      quality,
      resolution: tier ? `${tier}p` : null,
      height: tier,
      width: typeof item.width === 'number' ? Math.round(item.width) : null,
      fps: null,
      tbrKbps: null,
      filesizeBytes: null,
      codec: null,
      isVertical: false,
      protocol: isHls ? 'm3u8' : 'https',
      isHls,
      hasVideo: true,
      hasAudio: true,
      kind: 'muxed',
      formatId: typeof item.format_id === 'string' ? item.format_id : null,
      rawFormat: typeof item.format === 'string' ? item.format : null,
    });
  }

  const kindRank: Record<FormatKind, number> = { muxed: 0, video: 1, audio: 2 };
  formats.sort((a, b) => {
    if (kindRank[a.kind] !== kindRank[b.kind]) return kindRank[a.kind] - kindRank[b.kind];
    if (a.isHls !== b.isHls) return a.isHls ? 1 : -1;
    const hDiff = (b.height ?? 0) - (a.height ?? 0);
    if (hDiff !== 0) return hDiff;
    const tDiff = (b.tbrKbps ?? 0) - (a.tbrKbps ?? 0);
    if (tDiff !== 0) return tDiff;
    return (b.filesizeBytes ?? 0) - (a.filesizeBytes ?? 0);
  });

  const videosOut = formats.filter((f) => f.kind !== 'audio').slice(0, 6);
  const audiosOut = formats.filter((f) => f.kind === 'audio').slice(0, 4);
  return [...videosOut, ...audiosOut];
}

export function parseUpstreamTaskResult(
  task: Record<string, unknown>,
  taskId: string,
  sourceUrl: string,
  platform: SupportedPlatform
): ExtractionSuccessPayload {
  const rawList = Array.isArray(task.result) ? (task.result as Array<Record<string, unknown>>) : [];
  const videos: ParsedVideo[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const hasMedia =
      item._type === 'video' || Boolean(item.url) || (Array.isArray(item.formats) && item.formats.length > 0);
    if (!hasMedia) continue;

    const webpageUrl = safeHttpsUrlOrNull(item.webpage_url) ?? sourceUrl;
    const resolvedPlatform = detectPlatform(webpageUrl) !== 'other' ? detectPlatform(webpageUrl) : platform;
    const rawTitle = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Untitled Video';
    const title = cleanDisplayTitle(rawTitle);
    const formats = extractFormats(item, title, webpageUrl, resolvedPlatform);
    const bestUrl = safeHttpsUrlOrNull(item.url) ?? formats[0]?.url ?? null;
    if (!bestUrl && formats.length === 0) continue;

    videos.push({
      id: typeof item.id === 'string' && item.id ? item.id : `${taskId}-${i}`,
      title,
      url: bestUrl,
      ext: typeof item.ext === 'string' ? item.ext.toLowerCase() : formats[0]?.ext ?? 'mp4',
      format: typeof item.format === 'string' ? item.format : null,
      formatId: typeof item.format_id === 'string' ? item.format_id : null,
      thumbnail: safeHttpsUrlOrNull(item.thumbnail),
      description: typeof item.description === 'string' ? item.description.slice(0, 320) : null,
      uploader:
        typeof item.uploader === 'string' && item.uploader.trim()
          ? item.uploader.trim()
          : typeof item.channel === 'string' && item.channel.trim()
            ? item.channel.trim()
            : null,
      durationSec: typeof item.duration === 'number' && Number.isFinite(item.duration) ? Math.round(item.duration) : null,
      webpageUrl,
      platform: resolvedPlatform,
      formats,
    });
  }

  return {
    success: true,
    task_id: taskId,
    source_url: sourceUrl,
    platform,
    count: videos.length,
    videos,
  };
}

export function mapUpstreamError(
  status: number,
  body: Record<string, unknown> | null
): ExtractionErrorInfo {
  const errObj =
    body && typeof body.error === 'object' && body.error !== null
      ? (body.error as Record<string, unknown>)
      : body;
  const codeNum = typeof errObj?.code === 'number' ? errObj.code : status;
  const rawMsg = typeof errObj?.message === 'string' ? errObj.message : '';
  const retry = Boolean(errObj?.retry);

  if (codeNum === 429 || status === 429) {
    return {
      code: 'RATE_LIMITED',
      upstreamCode: 429,
      message: 'Server is busy right now.',
      suggestion: 'Wait a few seconds and try again.',
      retryable: true,
      httpStatus: 429,
    };
  }

  if (codeNum === 9005 || /unsupported url/i.test(rawMsg)) {
    return {
      code: 'UNSUPPORTED_URL',
      upstreamCode: 9005,
      message: 'This link is not supported.',
      suggestion: 'Try a public Instagram, Facebook, X, TikTok, Vimeo, Dailymotion, or direct MP4 link.',
      retryable: false,
      httpStatus: 400,
    };
  }

  if (codeNum === 2007 || /login required|private|sign in/i.test(rawMsg)) {
    return {
      code: 'LOGIN_REQUIRED',
      upstreamCode: 2007,
      message: 'This video is private or needs login.',
      suggestion: 'Only public videos work. We never ask for your account password.',
      retryable: false,
      httpStatus: 403,
    };
  }

  if (codeNum === 404 || /not found|unavailable|removed|deleted/i.test(rawMsg)) {
    return {
      code: 'MEDIA_NOT_FOUND',
      upstreamCode: codeNum,
      message: 'Video not found or removed.',
      suggestion: 'Open the link in your browser to make sure it is still public.',
      retryable: false,
      httpStatus: 404,
    };
  }

  return {
    code: 'UPSTREAM_ERROR',
    upstreamCode: codeNum,
    message: rawMsg || 'Could not load formats for this link.',
    suggestion: retry
      ? 'This looks temporary — try again shortly.'
      : 'Check that the link is public and try again.',
    retryable: retry || status >= 500,
    httpStatus: status >= 400 && status < 600 ? 502 : 500,
  };
}

async function tryDirectMediaProbe(
  sourceUrl: string,
  platform: SupportedPlatform
): Promise<ExtractionSuccessPayload | null> {
  let pathname = '';
  try {
    pathname = new URL(sourceUrl).pathname.toLowerCase();
  } catch {
    return null;
  }
  const extMatch = pathname.match(/\.(mp4|webm|mov|m4v|mp3|m4a|aac|wav|ogg|flac)$/i);
  if (!extMatch) return null;

  try {
    const safeUrl = await assertPublicResolvableUrl(sourceUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const headRes = await fetch(safeUrl.toString(), {
      method: 'HEAD',
      redirect: 'manual',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    if (!headRes.ok) return null;
    const ct = (headRes.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('video/') && !ct.startsWith('audio/') && !ct.includes('octet-stream')) {
      return null;
    }

    const ext = extMatch[1].toLowerCase();
    const isAudio = ct.startsWith('audio/') || ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'flac'].includes(ext);
    const contentLength = Number(headRes.headers.get('content-length') || '0');
    const rawName = decodeURIComponent(pathBasename(safeUrl.pathname).replace(/\.[a-z0-9]+$/i, '')) || 'Direct Media';
    const title = rawName.replace(/[_-]+/g, ' ').trim();
    const taskId = `direct-${crypto.randomBytes(6).toString('hex')}`;
    const downloadToken = registerDownloadToken({
      url: safeUrl.toString(),
      filename: title,
      ext,
      sourceUrl,
      platform,
      httpHeaders: {},
    });

    const format: ParsedFormat = {
      id: 'direct-0',
      url: safeUrl.toString(),
      downloadUrl: `/api/dl/${downloadToken}`,
      downloadToken,
      ext,
      label: isAudio ? `${ext.toUpperCase()} Audio` : `Original · ${ext.toUpperCase()}`,
      quality: isAudio ? `${ext.toUpperCase()} Audio` : 'Original File',
      resolution: null,
      height: null,
      width: null,
      fps: null,
      tbrKbps: null,
      filesizeBytes: contentLength > 0 ? contentLength : null,
      codec: isAudio ? ext.toUpperCase() : null,
      isVertical: false,
      protocol: safeUrl.protocol.replace(':', ''),
      isHls: false,
      hasVideo: !isAudio,
      hasAudio: true,
      kind: isAudio ? 'audio' : 'muxed',
      formatId: 'direct',
      rawFormat: ct || ext,
    };

    const payload: ExtractionSuccessPayload = {
      success: true,
      task_id: taskId,
      source_url: sourceUrl,
      platform,
      count: 1,
      videos: [
        {
          id: taskId,
          title,
          url: safeUrl.toString(),
          ext,
          format: format.label,
          formatId: 'direct',
          thumbnail: null,
          description: null,
          uploader: safeUrl.hostname.replace(/^www\./, ''),
          durationSec: null,
          webpageUrl: sourceUrl,
          platform,
          formats: [format],
        },
      ],
    };

    resultCache.set(sourceUrl, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    return payload;
  } catch {
    return null;
  }
}

function pathBasename(p: string): string {
  const parts = p.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

export async function createExtractionTask(rawUrl: string): Promise<{
  cached?: ExtractionSuccessPayload;
  taskId?: string;
  state?: 'pending' | 'active';
  platform: SupportedPlatform;
  sourceUrl: string;
  error?: ExtractionErrorInfo;
}> {
  let decoded = rawUrl;
  try {
    decoded = decodeURIComponent(rawUrl);
  } catch {
    decoded = rawUrl;
  }
  const parsedUrl = parseSafeHttpUrl(decoded);
  const sourceUrl = parsedUrl.toString();

  // Fast reject unsupported YouTube URLs for AdSense compliance & reliability.
  if (isYouTubeHost(sourceUrl)) {
    return {
      platform: 'other',
      sourceUrl,
      error: {
        code: 'UNSUPPORTED_PLATFORM',
        message: 'YouTube links are not supported.',
        suggestion: 'Paste a public Instagram, Facebook, X, TikTok, Vimeo, Dailymotion, or direct MP4 link.',
        retryable: false,
        httpStatus: 400,
      },
    };
  }

  const platform = detectPlatform(sourceUrl);

  const cachedEntry = resultCache.get(sourceUrl);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    return {
      cached: { ...cachedEntry.payload, cached: true },
      platform,
      sourceUrl,
    };
  }

  const direct = await tryDirectMediaProbe(sourceUrl, platform);
  if (direct) {
    return { cached: direct, platform, sourceUrl };
  }

  let lastStatus = 502;
  let lastBody: Record<string, unknown> | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const response = await fetch(`${UPSTREAM_BASE}/tasks`, {
        method: 'POST',
        headers: UPSTREAM_HEADERS,
        body: JSON.stringify({ type: 'info', url: sourceUrl }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      const text = await response.text();
      let data: Record<string, unknown> | null = null;
      try {
        data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
      } catch {
        data = null;
      }

      if (response.ok && typeof data?.id === 'string' && data.id) {
        const taskId = sanitizeTaskId(data.id);
        taskMetaMap.set(taskId, { sourceUrl, platform, createdAt: Date.now() });
        const rawState = data.state === 'active' ? 'active' : 'pending';
        return { taskId, state: rawState, platform, sourceUrl };
      }

      lastStatus = response.status;
      lastBody = data;

      if (response.status === 429 && attempt === 0) {
        await sleep(900);
        continue;
      }
      break;
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 0) {
        await sleep(450);
        continue;
      }
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'The video service took too long to respond.'
          : 'Unable to reach the video service right now.';
      return {
        platform,
        sourceUrl,
        error: {
          code: 'NETWORK_ERROR',
          message,
          suggestion: 'Please check your link and try again.',
          retryable: true,
          httpStatus: 504,
        },
      };
    }
  }

  return {
    platform,
    sourceUrl,
    error: mapUpstreamError(lastStatus, lastBody),
  };
}

export async function pollExtractionTask(rawTaskId: string): Promise<TaskStatusPayload> {
  const taskId = sanitizeTaskId(rawTaskId);
  const meta = taskMetaMap.get(taskId);
  const platform: SupportedPlatform = meta?.platform ?? 'other';
  const sourceUrl = meta?.sourceUrl ?? '';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);

  let response: Response;
  let data: Record<string, unknown> | null = null;
  try {
    response = await fetch(`${UPSTREAM_BASE}/tasks/${encodeURIComponent(taskId)}`, {
      method: 'GET',
      headers: UPSTREAM_HEADERS,
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const text = await response.text();
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      data = null;
    }
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      taskId,
      state: 'failed',
      platform,
      sourceUrl,
      error: {
        code: 'POLL_NETWORK_ERROR',
        message: isTimeout ? 'Timed out checking video status.' : 'Connection lost while checking status.',
        suggestion: 'Please try again.',
        retryable: true,
        httpStatus: 504,
      },
    };
  }

  if (!response.ok) {
    return {
      taskId,
      state: 'failed',
      platform,
      sourceUrl,
      error: mapUpstreamError(response.status, data),
    };
  }

  const state = typeof data?.state === 'string' ? data.state : 'pending';

  if (state === 'completed' && data) {
    const parsed = parseUpstreamTaskResult(data, taskId, sourceUrl, platform);
    if (parsed.count === 0) {
      return {
        taskId,
        state: 'failed',
        platform,
        sourceUrl,
        error: {
          code: 'NO_FORMATS_FOUND',
          message: 'No downloadable video or audio streams found.',
          suggestion: 'Confirm the link is a public video post and not a live stream.',
          retryable: false,
          httpStatus: 404,
        },
      };
    }
    if (sourceUrl) {
      resultCache.set(sourceUrl, { expiresAt: Date.now() + CACHE_TTL_MS, payload: parsed });
    }
    return { taskId, state: 'completed', platform, sourceUrl, result: parsed };
  }

  if (state === 'failed' || state === 'error' || state === 'cancelled') {
    return {
      taskId,
      state: 'failed',
      platform,
      sourceUrl,
      error: mapUpstreamError(502, data),
    };
  }

  return {
    taskId,
    state: state === 'active' ? 'active' : 'pending',
    platform,
    sourceUrl,
  };
}

export async function extractVideoSync(
  rawUrl: string,
  options: { timeoutMs?: number; intervalMs?: number } = {}
): Promise<
  | { ok: true; data: ExtractionSuccessPayload }
  | { ok: false; error: ExtractionErrorInfo; platform: SupportedPlatform; sourceUrl: string }
> {
  const timeoutMs = options.timeoutMs ?? 45_000;
  const intervalMs = options.intervalMs ?? 650;

  const start = await createExtractionTask(rawUrl);
  if (start.cached) return { ok: true, data: start.cached };
  if (start.error || !start.taskId) {
    return {
      ok: false,
      platform: start.platform,
      sourceUrl: start.sourceUrl,
      error: start.error ?? {
        code: 'CREATE_TASK_FAILED',
        message: 'Could not start extraction.',
        suggestion: 'Please try again.',
        retryable: true,
        httpStatus: 502,
      },
    };
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(intervalMs);
    const status = await pollExtractionTask(start.taskId);
    if (status.state === 'completed' && status.result) {
      return { ok: true, data: status.result };
    }
    if (status.state === 'failed') {
      return {
        ok: false,
        platform: status.platform,
        sourceUrl: start.sourceUrl,
        error: status.error ?? {
          code: 'EXTRACTION_FAILED',
          message: 'Video extraction failed.',
          suggestion: 'Confirm the link is public and try again.',
          retryable: false,
          httpStatus: 502,
        },
      };
    }
  }

  return {
    ok: false,
    platform: start.platform,
    sourceUrl: start.sourceUrl,
    error: {
      code: 'TIMEOUT',
      message: 'Request timed out.',
      suggestion: 'The video service is busy. Please try again.',
      retryable: true,
      httpStatus: 504,
    },
  };
}
