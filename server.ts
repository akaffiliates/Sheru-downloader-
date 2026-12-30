import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';
import {
  createExtractionTask,
  extractVideoSync,
  getDownloadToken,
  inferPlatformReferer,
  pollExtractionTask,
  type SupportedPlatform,
} from './server/extractor.ts';
import {
  assertPublicResolvableUrl,
  createSimpleRateLimiter,
  sanitizeFilename,
  sanitizeTaskId,
} from './server/security.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const extractRateLimit = createSimpleRateLimiter({ windowMs: 60_000, max: 30 });
const downloadRateLimit = createSimpleRateLimiter({ windowMs: 60_000, max: 30 });

const MAX_DOWNLOAD_BYTES = 250 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const DEFAULT_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  method: 'GET' | 'HEAD',
  connectTimeoutMs: number
): Promise<{ response: globalThis.Response; finalUrl: URL }> {
  let currentUrl = await assertPublicResolvableUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), connectTimeoutMs);
    let response: globalThis.Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method,
        headers,
        redirect: 'manual',
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Upstream returned a redirect without a destination.');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertPublicResolvableUrl(nextUrl);
      continue;
    }

    return { response, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects while fetching media.');
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function buildMediaHeaders(
  req: Request,
  targetUrl: string,
  savedHeaders: Record<string, string>,
  platform: SupportedPlatform
): Record<string, string> {
  const headers: Record<string, string> = {
    'user-agent': savedHeaders['user-agent'] || DEFAULT_UA,
    accept: savedHeaders.accept || '*/*',
    'accept-encoding': 'identity',
  };
  const referer = savedHeaders.referer || inferPlatformReferer(targetUrl, platform);
  if (referer) headers.referer = referer;
  if (savedHeaders.origin) headers.origin = savedHeaders.origin;
  if (typeof req.headers.range === 'string') {
    headers.range = req.headers.range;
  }
  return headers;
}

async function streamMediaResponse(
  req: Request,
  res: Response,
  params: {
    url: string;
    filename: string;
    ext: string;
    savedHeaders?: Record<string, string>;
    platform?: SupportedPlatform;
  }
) {
  const limit = downloadRateLimit(getClientIp(req));
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({ success: false, error: 'Too many downloads. Please wait a moment.' });
    return;
  }

  const upstreamHeaders = buildMediaHeaders(
    req,
    params.url,
    params.savedHeaders ?? {},
    params.platform ?? 'other'
  );

  // Attempt with saved/inferred headers; if blocked with 403/401, retry once cleanly without referer.
  let response: globalThis.Response;
  try {
    ({ response } = await fetchWithSafeRedirects(params.url, upstreamHeaders, 'GET', 25_000));
    if ((response.status === 403 || response.status === 401) && upstreamHeaders.referer) {
      const bareHeaders: Record<string, string> = {
        'user-agent': DEFAULT_UA,
        accept: '*/*',
        'accept-encoding': 'identity',
      };
      if (upstreamHeaders.range) bareHeaders.range = upstreamHeaders.range;
      ({ response } = await fetchWithSafeRedirects(params.url, bareHeaders, 'GET', 25_000));
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'Unable to reach media host.',
      });
    }
    return;
  }

  if (!response.ok && response.status !== 206) {
    res.status(response.status === 404 ? 404 : 502).json({
      success: false,
      upstreamStatus: response.status,
      error: `Media host returned HTTP ${response.status}. Use Open Direct Link instead.`,
    });
    return;
  }

  const contentType = response.headers.get('content-type') || 'application/octet-stream';
  const loweredType = contentType.toLowerCase();
  if (loweredType.includes('text/html') || loweredType.includes('application/xhtml')) {
    res.status(415).json({
      success: false,
      error: 'The source link returned a web page instead of a media file.',
    });
    return;
  }

  const contentLengthHeader = response.headers.get('content-length');
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : null;
  if (contentLength && contentLength > MAX_DOWNLOAD_BYTES) {
    res.status(413).json({
      success: false,
      error: 'File exceeds the 250 MB proxy limit. Use Open Direct Link.',
    });
    return;
  }

  const safeName = sanitizeFilename(params.filename, params.ext);
  const resolvedContentType =
    loweredType && loweredType !== 'application/octet-stream'
      ? contentType
      : ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'flac'].includes(params.ext.toLowerCase())
        ? `audio/${params.ext.toLowerCase() === 'm4a' ? 'mp4' : params.ext.toLowerCase()}`
        : 'video/mp4';

  res.status(response.status === 206 ? 206 : 200);
  res.setHeader('Content-Type', resolvedContentType);
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Disposition, Content-Type');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (contentLength && Number.isFinite(contentLength)) {
    res.setHeader('Content-Length', String(contentLength));
  }
  const acceptRanges = response.headers.get('accept-ranges');
  if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
  const contentRange = response.headers.get('content-range');
  if (contentRange) res.setHeader('Content-Range', contentRange);

  if (!response.body) {
    res.status(502).json({ success: false, error: 'Empty media stream received.' });
    return;
  }

  let transferred = 0;
  const nodeStream = Readable.fromWeb(
    response.body as import('node:stream/web').ReadableStream<Uint8Array>
  );

  nodeStream.on('data', (chunk: Buffer) => {
    transferred += chunk.length;
    if (transferred > MAX_DOWNLOAD_BYTES) {
      nodeStream.destroy(new Error('Stream exceeded size limit.'));
    }
  });

  nodeStream.on('error', () => {
    if (!res.headersSent) {
      res.status(502).json({ success: false, error: 'Stream interrupted.' });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  // Use res.on('close') so GET downloads are never aborted right after request completes.
  res.on('close', () => {
    if (!res.writableEnded) {
      nodeStream.destroy();
    }
  });

  nodeStream.pipe(res);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'Sheru Downloader API' });
});

app.post('/api/tasks', async (req: Request, res: Response) => {
  const limit = extractRateLimit(getClientIp(req));
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      success: false,
      error: {
        code: 'LOCAL_RATE_LIMITED',
        message: 'Too many requests. Give Sheru Bhai a quick breather.',
        suggestion: `Wait ${limit.retryAfterSec} seconds and try again.`,
        retryable: true,
        httpStatus: 429,
      },
    });
    return;
  }

  const targetUrl = typeof req.body?.url === 'string' ? req.body.url : '';
  if (!targetUrl.trim()) {
    res.status(400).json({
      success: false,
      error: {
        code: 'MISSING_URL',
        message: 'Paste a video link first.',
        suggestion: 'Supports public Instagram, Facebook, X, TikTok, Vimeo, and direct MP4 links.',
        retryable: false,
        httpStatus: 400,
      },
    });
    return;
  }

  try {
    const start = await createExtractionTask(targetUrl);
    if (start.cached) {
      res.status(200).json({
        success: true,
        state: 'completed',
        platform: start.platform,
        sourceUrl: start.sourceUrl,
        result: start.cached,
      });
      return;
    }

    if (start.error || !start.taskId) {
      res.status(start.error?.httpStatus ?? 502).json({
        success: false,
        state: 'failed',
        platform: start.platform,
        sourceUrl: start.sourceUrl,
        error: start.error,
      });
      return;
    }

    res.status(202).json({
      success: true,
      taskId: start.taskId,
      state: start.state ?? 'pending',
      platform: start.platform,
      sourceUrl: start.sourceUrl,
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_URL',
        message: err instanceof Error ? err.message : 'Invalid URL provided.',
        suggestion: 'Enter a valid public https:// video URL.',
        retryable: false,
        httpStatus: 400,
      },
    });
  }
});

app.get('/api/tasks/:id', async (req: Request, res: Response) => {
  try {
    const taskId = sanitizeTaskId(String(req.params.id ?? ''));
    const status = await pollExtractionTask(taskId);
    res.status(status.state === 'failed' ? status.error?.httpStatus ?? 502 : 200).json({
      success: status.state !== 'failed',
      ...status,
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_TASK_ID',
        message: err instanceof Error ? err.message : 'Invalid task identifier.',
        suggestion: 'Start a new search.',
        retryable: false,
        httpStatus: 400,
      },
    });
  }
});

// Direct synchronous compatibility route matching main_4addca67.py
async function handleSyncApi(req: Request, res: Response) {
  const limit = extractRateLimit(getClientIp(req));
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      success: false,
      error: `Too many requests. Please retry in ${limit.retryAfterSec}s.`,
    });
    return;
  }

  const target =
    req.method === 'POST'
      ? (typeof req.body?.url === 'string' ? req.body.url : '')
      : (typeof req.query.url === 'string' ? req.query.url : '');

  if (!target.trim()) {
    res.status(400).json({ success: false, error: "Missing 'url' parameter" });
    return;
  }

  try {
    const outcome = await extractVideoSync(target);
    if (outcome.ok) {
      res.status(200).json(outcome.data);
      return;
    }
    res.status(outcome.error.httpStatus).json({
      success: false,
      platform: outcome.platform,
      source_url: outcome.sourceUrl,
      error: outcome.error.message,
      error_code: outcome.error.code,
      suggestion: outcome.error.suggestion,
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: err instanceof Error ? err.message : 'Invalid URL',
    });
  }
}

app.get('/api', handleSyncApi);
app.post('/api', handleSyncApi);

// Short token-based download route (avoids URI-too-long 404/414 and preserves CDN headers)
app.get('/api/dl/:token', async (req: Request, res: Response) => {
  const record = getDownloadToken(String(req.params.token ?? ''));
  if (!record) {
    res.status(410).json({
      success: false,
      code: 'LINK_EXPIRED',
      error: 'Download link expired. Fetch the video again to refresh formats.',
    });
    return;
  }

  await streamMediaResponse(req, res, {
    url: record.url,
    filename: record.filename,
    ext: record.ext,
    savedHeaders: record.httpHeaders,
    platform: record.platform,
  });
});

// Pre-check endpoint so the UI verifies reachability before triggering browser save
app.get('/api/dl/:token/check', async (req: Request, res: Response) => {
  const record = getDownloadToken(String(req.params.token ?? ''));
  if (!record) {
    res.status(410).json({ ok: false, reason: 'expired' });
    return;
  }

  const upstreamHeaders = buildMediaHeaders(req, record.url, record.httpHeaders, record.platform);
  try {
    let { response } = await fetchWithSafeRedirects(record.url, upstreamHeaders, 'HEAD', 8_000);
    // Some CDNs reject HEAD with 403/405 — try GET with Range 0-0 safely.
    if (response.status === 405 || response.status === 403 || response.status === 400) {
      const rangeHeaders = { ...upstreamHeaders, range: 'bytes=0-0' };
      ({ response } = await fetchWithSafeRedirects(record.url, rangeHeaders, 'GET', 8_000));
    }
    if ((response.status === 403 || response.status === 401) && upstreamHeaders.referer) {
      ({ response } = await fetchWithSafeRedirects(
        record.url,
        { 'user-agent': DEFAULT_UA, accept: '*/*', range: 'bytes=0-0' },
        'GET',
        8_000
      ));
    }

    const ct = (response.headers.get('content-type') || '').toLowerCase();
    const isHtml = ct.includes('text/html') || ct.includes('application/xhtml');
    if ((response.ok || response.status === 206) && !isHtml) {
      res.json({ ok: true, contentType: ct });
      return;
    }

    res.status(502).json({ ok: false, status: response.status, reason: 'upstream_blocked' });
  } catch {
    res.status(502).json({ ok: false, reason: 'unreachable' });
  }
});

// Backward-compatible direct download proxy
app.get('/api/download', async (req: Request, res: Response) => {
  const mediaUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const requestedName = typeof req.query.filename === 'string' ? req.query.filename : 'sheru-video';
  const requestedExt = typeof req.query.ext === 'string' ? req.query.ext : 'mp4';

  if (!mediaUrl.trim()) {
    res.status(400).json({ success: false, error: 'Missing media url parameter.' });
    return;
  }

  await streamMediaResponse(req, res, {
    url: mediaUrl,
    filename: requestedName,
    ext: requestedExt,
  });
});

app.get('/api/thumbnail', async (req: Request, res: Response) => {
  const thumbUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!thumbUrl.trim()) {
    res.status(400).end();
    return;
  }

  try {
    const { response } = await fetchWithSafeRedirects(
      thumbUrl,
      {
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'user-agent': DEFAULT_UA,
      },
      'GET',
      10_000
    );

    if (!response.ok) {
      res.status(404).end();
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) {
      res.status(415).end();
      return;
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_THUMBNAIL_BYTES) {
      res.status(413).end();
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(arrayBuffer));
  } catch {
    res.status(404).end();
  }
});

app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'API route not found.' });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sheru Downloader server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
