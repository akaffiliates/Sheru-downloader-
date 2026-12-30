import dns from 'node:dns/promises';
import net from 'node:net';

const PRIVATE_IPV4_RANGES: Array<[number, number]> = [
  [ipToInt('0.0.0.0'), ipToInt('0.255.255.255')],
  [ipToInt('10.0.0.0'), ipToInt('10.255.255.255')],
  [ipToInt('100.64.0.0'), ipToInt('100.127.255.255')],
  [ipToInt('127.0.0.0'), ipToInt('127.255.255.255')],
  [ipToInt('169.254.0.0'), ipToInt('169.254.255.255')],
  [ipToInt('172.16.0.0'), ipToInt('172.31.255.255')],
  [ipToInt('192.0.0.0'), ipToInt('192.0.0.255')],
  [ipToInt('192.0.2.0'), ipToInt('192.0.2.255')],
  [ipToInt('192.168.0.0'), ipToInt('192.168.255.255')],
  [ipToInt('198.18.0.0'), ipToInt('198.19.255.255')],
  [ipToInt('198.51.100.0'), ipToInt('198.51.100.255')],
  [ipToInt('203.0.113.0'), ipToInt('203.0.113.255')],
  [ipToInt('224.0.0.0'), ipToInt('255.255.255.255')],
];

function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

export function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const val = ipToInt(ip);
    return PRIVATE_IPV4_RANGES.some(([start, end]) => val >= start && val <= end);
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIP(mapped) === 4) {
        return isPrivateIp(mapped);
      }
    }
    return false;
  }
  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'kubernetes.default.svc',
]);

export function parseSafeHttpUrl(raw: string): URL {
  if (typeof raw !== 'string') {
    throw new Error('URL must be a text string.');
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error('Please enter a valid video URL (max 2,048 characters).');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('That does not look like a valid link. Please include https://');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// links are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded login credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('This hostname is not permitted.');
  }

  if (net.isIP(host) !== 0 && isPrivateIp(host)) {
    throw new Error('Private or local network addresses are not permitted.');
  }

  return parsed;
}

export async function assertPublicResolvableUrl(raw: string): Promise<URL> {
  const parsed = parseSafeHttpUrl(raw);
  const host = parsed.hostname;

  if (net.isIP(host) !== 0) {
    if (isPrivateIp(host)) {
      throw new Error('Destination IP is not allowed.');
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve host for this media link.');
  }

  if (!records.length) {
    throw new Error('Host did not resolve to any address.');
  }

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Destination resolved to a restricted network address.');
    }
  }

  return parsed;
}

export function sanitizeTaskId(id: string): string {
  const cleaned = String(id ?? '').trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(cleaned)) {
    throw new Error('Invalid task identifier.');
  }
  return cleaned;
}

export function sanitizeFilename(name: string, ext = 'mp4'): string {
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'mp4';
  const cleaned = (name || 'sheru-video')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    // Drop hashtags and leading view/reaction counters common in FB/IG titles
    .replace(/#\S+/g, ' ')
    .replace(/^\s*[\d.,]+[KMB]?\s+views\s*[|·•-]\s*/i, '')
    .replace(/^\s*[\d.,]+[KMB]?\s+reactions\s*[|·•-]\s*/i, '')
    .replace(/[^A-Za-z0-9 _.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');

  let base = cleaned || 'sheru-video';
  if (base.length > 56) {
    const sliced = base.slice(0, 56);
    const lastSpace = sliced.lastIndexOf(' ');
    base = (lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced).trim();
  }
  base = base.replace(/[.\s_-]+$/, '') || 'sheru-video';

  if (base.toLowerCase().endsWith(`.${safeExt}`)) {
    return base;
  }
  return `${base}.${safeExt}`;
}

export function createSimpleRateLimiter(options: { windowMs: number; max: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  // Periodic cleanup so memory stays bounded.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, options.windowMs);
  if (typeof timer.unref === 'function') timer.unref();

  return function check(ip: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const key = ip || 'unknown';
    const current = hits.get(key);

    if (!current || current.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (current.count >= options.max) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      };
    }

    current.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };
}
