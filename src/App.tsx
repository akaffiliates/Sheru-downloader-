import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  ChevronDown,
  ClipboardPaste,
  Link2,
  Loader2,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { AdSlot } from './components/AdSlot';
import { BrandMark } from './components/BrandMark';
import { HistorySection } from './components/HistorySection';
import { LegalPage, type LegalPageKey } from './components/LegalPage';
import { PlatformLogo, SUPPORTED_PLATFORMS_LIST } from './components/PlatformIcons';
import { ErrorResultView, ResultView } from './components/ResultView';
import { SheruSearching } from './components/SheruSearching';
import { SITE_CONFIG } from './config/site';
import {
  type ExtractionErrorInfo,
  type ExtractionSuccessPayload,
  type HistoryItem,
  type SupportedPlatform,
  PLATFORM_NAMES,
  detectClientPlatform,
  isYouTubeClientUrl,
} from './types';

type TaskPhase = 'idle' | 'creating' | 'pending' | 'active' | 'completed' | 'failed';

const HISTORY_STORAGE_KEY = 'sheru-downloader-history-v2';
const THEME_STORAGE_KEY = 'sheru-theme';
const MAX_HISTORY_ITEMS = 20;

const LEGAL_HASH_KEYS: LegalPageKey[] = ['privacy', 'terms', 'about', 'dmca', 'contact'];

function readHashPage(): LegalPageKey | null {
  if (typeof window === 'undefined') return null;
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return LEGAL_HASH_KEYS.includes(h as LegalPageKey) ? (h as LegalPageKey) : null;
}

const FAQ_ITEMS: Array<{ q: string; a: string }> = [
  {
    q: 'Is Sheru Downloader free and do I need to log in?',
    a: 'Yes, it is free to use without any account, signup, or social media password. Paste a public video link, pick a quality, and save directly to your phone or computer.',
  },
  {
    q: 'Which websites work with Sheru Downloader?',
    a: 'Public links from Instagram (Reels and posts), Facebook (Watch and public videos), X, TikTok, Vimeo, Dailymotion, and direct .mp4 or .mp3 URLs are supported. Private or login-only videos cannot be accessed.',
  },
  {
    q: 'What is the difference between With audio and Video only?',
    a: 'Rows labeled With audio contain both picture and sound in a single MP4 file ready to play anywhere. Video only rows carry a silent high-resolution track, while the Audio section gives you standalone audio tracks.',
  },
  {
    q: 'Why does a button sometimes say Play & Save?',
    a: 'Some video servers block automated proxy downloads based on region or IP. When that happens, Play & Save opens the real video file directly so you can use your browser menu to save it instead of hitting an error page.',
  },
  {
    q: 'Where is my recent history stored?',
    a: 'History stays strictly inside your own browser using localStorage. We do not sync it to a server, and tapping Clear deletes it right away.',
  },
];

function loadInitialHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as HistoryItem[])
          .filter((item) => item && !isYouTubeClientUrl(item.sourceUrl || ''))
          .slice(0, MAX_HISTORY_ITEMS)
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return document.documentElement.classList.contains('dark');
  });

  const [legalPage, setLegalPage] = useState<LegalPageKey | null>(readHashPage);
  const [urlInput, setUrlInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [phase, setPhase] = useState<TaskPhase>('idle');
  const [result, setResult] = useState<ExtractionSuccessPayload | null>(null);
  const [errorInfo, setErrorInfo] = useState<ExtractionErrorInfo | null>(null);
  const [errorPlatform, setErrorPlatform] = useState<SupportedPlatform>('other');
  const [history, setHistory] = useState<HistoryItem[]>(loadInitialHistory);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef(0);

  const detectedPlatform = useMemo(() => detectClientPlatform(urlInput), [urlInput]);
  const isBusy = phase === 'creating' || phase === 'pending' || phase === 'active';

  useEffect(() => {
    const onHashChange = () => setLegalPage(readHashPage());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
      const meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', isDark ? '#0C1017' : '#F6F7F9');
    } catch {
      // Ignore storage errors.
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage errors.
    }
  }, [history]);

  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  const openLegalPage = useCallback((page: LegalPageKey) => {
    setLegalPage(page);
    window.history.pushState(null, '', `#${page}`);
  }, []);

  const closeLegalPage = useCallback(() => {
    setLegalPage(null);
    if (window.location.hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const pushHistory = useCallback((item: Omit<HistoryItem, 'id' | 'savedAt'>) => {
    setHistory((prev) => {
      const deduped = prev.filter((existing) => existing.sourceUrl !== item.sourceUrl);
      const next: HistoryItem = {
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        savedAt: Date.now(),
      };
      return [next, ...deduped].slice(0, MAX_HISTORY_ITEMS);
    });
  }, []);

  const cancelActiveTask = useCallback(() => {
    activeRunIdRef.current += 1;
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    setPhase('idle');
  }, []);

  const resetAll = useCallback(() => {
    cancelActiveTask();
    setResult(null);
    setErrorInfo(null);
    setInputError(null);
    inputRef.current?.focus();
  }, [cancelActiveTask]);

  const startExtraction = useCallback(
    async (rawTargetUrl: string) => {
      const trimmed = rawTargetUrl.trim();
      setInputError(null);

      if (!trimmed) {
        setInputError('Paste a video link first.');
        inputRef.current?.focus();
        return;
      }

      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      try {
        const parsed = new URL(normalized);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Invalid protocol');
        }
      } catch {
        setInputError('Enter a valid URL starting with https://');
        inputRef.current?.focus();
        return;
      }

      if (isYouTubeClientUrl(normalized)) {
        setInputError('YouTube is not supported here. Try Instagram, Facebook, X, TikTok, or Vimeo.');
        inputRef.current?.focus();
        return;
      }

      setUrlInput(normalized);
      pollAbortRef.current?.abort();
      const ctrl = new AbortController();
      pollAbortRef.current = ctrl;
      const runId = ++activeRunIdRef.current;

      setResult(null);
      setErrorInfo(null);
      setPhase('creating');

      try {
        const createRes = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalized }),
          signal: ctrl.signal,
        });

        const createData = await createRes.json();
        if (runId !== activeRunIdRef.current) return;

        if (createData.state === 'completed' && createData.result) {
          const payload = createData.result as ExtractionSuccessPayload;
          setResult(payload);
          setPhase('completed');
          const first = payload.videos[0];
          if (first) {
            pushHistory({
              sourceUrl: normalized,
              title: first.title,
              platform: first.platform,
              thumbnail: first.thumbnail,
              formatCount: first.formats.length,
            });
          }
          return;
        }

        if (!createRes.ok || !createData.taskId) {
          const err: ExtractionErrorInfo = createData.error ?? {
            code: 'CREATE_FAILED',
            message: 'Could not check this link.',
            suggestion: 'Make sure it points to a public video and try again.',
            retryable: true,
          };
          setErrorPlatform((createData.platform as SupportedPlatform) ?? detectClientPlatform(normalized));
          setErrorInfo(err);
          setPhase('failed');
          return;
        }

        const taskId = String(createData.taskId);
        const taskPlatform = (createData.platform as SupportedPlatform) ?? detectClientPlatform(normalized);
        setPhase(createData.state === 'active' ? 'active' : 'pending');

        const deadline = Date.now() + 60_000;
        let attempts = 0;

        while (Date.now() < deadline && runId === activeRunIdRef.current) {
          const delayMs =
            attempts === 0 ? 350 : attempts === 1 ? 500 : attempts === 2 ? 650 : attempts < 6 ? 850 : 1100;
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, delayMs);
            ctrl.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true }
            );
          });

          if (ctrl.signal.aborted || runId !== activeRunIdRef.current) return;
          attempts += 1;

          const pollRes = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
            method: 'GET',
            signal: ctrl.signal,
          });
          const pollData = await pollRes.json();
          if (runId !== activeRunIdRef.current) return;

          if (pollData.state === 'completed' && pollData.result) {
            const payload = pollData.result as ExtractionSuccessPayload;
            setResult(payload);
            setPhase('completed');
            const first = payload.videos[0];
            if (first) {
              pushHistory({
                sourceUrl: normalized,
                title: first.title,
                platform: first.platform,
                thumbnail: first.thumbnail,
                formatCount: first.formats.length,
              });
            }
            return;
          }

          if (pollData.state === 'failed' || !pollRes.ok) {
            const err: ExtractionErrorInfo = pollData.error ?? {
              code: 'EXTRACTION_FAILED',
              message: 'No formats found for this link.',
              suggestion: 'Confirm the video is public and try again.',
              retryable: false,
            };
            setErrorPlatform((pollData.platform as SupportedPlatform) ?? taskPlatform);
            setErrorInfo(err);
            setPhase('failed');
            return;
          }

          setPhase(pollData.state === 'active' ? 'active' : 'pending');
        }

        if (runId === activeRunIdRef.current) {
          setErrorPlatform(taskPlatform);
          setErrorInfo({
            code: 'TIMEOUT',
            message: 'Request timed out.',
            suggestion: 'The video server is busy right now — try again in a few seconds.',
            retryable: true,
          });
          setPhase('failed');
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (runId !== activeRunIdRef.current) return;
        setErrorPlatform(detectClientPlatform(normalized));
        setErrorInfo({
          code: 'CLIENT_NETWORK_ERROR',
          message: 'Could not reach the server.',
          suggestion: 'Check your connection and try again.',
          retryable: true,
        });
        setPhase('failed');
      }
    },
    [pushHistory]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void startExtraction(urlInput);
  };

  const handlePaste = async () => {
    setInputError(null);
    try {
      if (!navigator.clipboard?.readText) throw new Error('unavailable');
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) {
        setInputError('Clipboard is empty. Copy a video link first.');
        inputRef.current?.focus();
        return;
      }
      setUrlInput(clipText);
      if (isYouTubeClientUrl(clipText)) {
        setInputError('YouTube is not supported here. Try Instagram, Facebook, X, TikTok, or Vimeo.');
      }
      inputRef.current?.focus();
    } catch {
      setInputError('Tap the box and paste your link.');
      inputRef.current?.focus();
    }
  };

  const handleRefetch = (url: string) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void startExtraction(url);
  };

  // Full-screen dedicated legal & info pages (AdSense compliance!)
  if (legalPage) {
    return (
      <MotionConfig reducedMotion="user">
        <LegalPage
          page={legalPage}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
          onNavigate={openLegalPage}
          onBack={closeLegalPage}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-[100dvh] flex flex-col">
        {/* Clean compact top bar */}
        <header className="sticky top-0 z-40 h-14 backdrop-blur-md bg-[var(--bg)]/88 border-b border-[var(--border)]">
          <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            <a
              href="#top"
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] rounded-lg"
            >
              <BrandMark className="w-7 h-7 shrink-0" />
              <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0">
                {SITE_CONFIG.siteName}
              </span>
            </a>

            <nav className="hidden sm:flex items-center gap-5 text-sm text-[var(--text-secondary)]">
              <a href="#guide" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                Guide
              </a>
              <a href="#faq" className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap">
                FAQ
              </a>
              <button
                type="button"
                onClick={() => openLegalPage('about')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                About
              </button>
            </nav>

            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {isDark ? <Sun className="w-4 h-4" strokeWidth={1.75} /> : <Moon className="w-4 h-4" strokeWidth={1.75} />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main id="top" className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-14 sm:pt-12 space-y-8">
          {/* Concise leading-edge hero */}
          <section className="space-y-2 scroll-mt-20">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Save public videos in MP4 &amp; audio
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Paste a link below to choose video quality or audio. Free, fast, no login.
            </p>
          </section>

          {/* Primary URL Input Dock + Platform Logos */}
          <section className="space-y-4">
            <form
              onSubmit={handleSubmit}
              className="dock-surface rounded-2xl p-2 transition-shadow duration-150"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-0 px-2.5">
                  <Link2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} />
                  <input
                    ref={inputRef}
                    type="url"
                    inputMode="url"
                    enterKeyHint="go"
                    autoComplete="off"
                    spellCheck={false}
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (inputError) setInputError(null);
                    }}
                    placeholder="https://www.instagram.com/reel/..."
                    className="w-full min-h-[44px] bg-transparent text-sm sm:text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none min-w-0"
                    aria-label="Video link"
                  />
                  {urlInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setInputError(null);
                        inputRef.current?.focus();
                      }}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition-colors shrink-0"
                      aria-label="Clear link"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handlePaste()}
                    className="min-h-[44px] px-3.5 rounded-xl btn-secondary text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                  >
                    <ClipboardPaste className="w-4 h-4" strokeWidth={1.75} />
                    <span>Paste</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="min-h-[44px] px-5 rounded-xl btn-brand text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 flex-1 sm:flex-initial disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                        <span>Checking</span>
                      </>
                    ) : (
                      <span>Get Video</span>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Inline error hint */}
            {inputError && (
              <p className="text-xs font-medium text-[var(--danger)] px-1" role="alert">
                {inputError}
              </p>
            )}

            {/* Supported Platform Logos (flat, scannable, highlights matching pasted link) */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-1" aria-label="Supported sites">
              {SUPPORTED_PLATFORMS_LIST.map((item) => {
                const isMatched =
                  urlInput.trim().length > 0 &&
                  !isYouTubeClientUrl(urlInput) &&
                  detectedPlatform === item.id;
                return (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      isMatched
                        ? 'text-[var(--text-primary)] opacity-100'
                        : 'text-[var(--text-muted)] opacity-85'
                    }`}
                  >
                    <PlatformLogo platform={item.id} className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                );
              })}
            </div>
          </section>

          {/* Dynamic result area */}
          <AnimatePresence mode="wait">
            {isBusy && (
              <SheruSearching
                key="sheru-searching"
                phase={phase as 'creating' | 'pending' | 'active'}
                onCancel={cancelActiveTask}
              />
            )}

            {!isBusy && phase === 'completed' && result && (
              <ResultView
                key={`result-${result.task_id}`}
                videos={result.videos}
                cached={result.cached}
                onReset={resetAll}
              />
            )}

            {!isBusy && phase === 'failed' && errorInfo && (
              <ErrorResultView
                key="error-view"
                error={errorInfo}
                platform={errorPlatform}
                onRetry={() => void startExtraction(urlInput)}
                onReset={resetAll}
              />
            )}
          </AnimatePresence>

          {/* AdSense slot (hidden automatically until real IDs are added in src/config/site.ts) */}
          <AdSlot slotId={SITE_CONFIG.adSlots.belowInput} />

          {/* Local History (only renders when user has saved items) */}
          <HistorySection
            items={history}
            onRefetch={handleRefetch}
            onRemove={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
          />

          {/* Useful editorial guide content for users & AdSense quality review */}
          <section id="guide" className="scroll-mt-20 pt-8 border-t border-[var(--border)] space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                How to save a video
              </h2>
              <p className="text-sm text-[var(--text-secondary)] max-w-[64ch]">
                Works directly in your mobile or desktop browser without installing extra apps.
              </p>
            </div>

            <ol className="space-y-4 text-sm text-[var(--text-secondary)] max-w-[64ch]">
              <li className="space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">1. Copy a public share link</p>
                <p className="leading-relaxed">
                  Open a public post on Instagram, Facebook, X, TikTok, Vimeo, or Dailymotion, tap Share, and copy the link.
                </p>
              </li>
              <li className="space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">2. Paste and tap Get Video</p>
                <p className="leading-relaxed">
                  Sheru Downloader sorts duplicate streams automatically and splits the results into clear Video and Audio sections.
                </p>
              </li>
              <li className="space-y-0.5">
                <p className="font-semibold text-[var(--text-primary)]">3. Choose your quality and save</p>
                <p className="leading-relaxed">
                  Pick a row marked With audio for a ready-to-play MP4 file, or scroll to Audio to keep only the sound track. On Android and iPhone, saved files appear in your Downloads folder.
                </p>
              </li>
            </ol>

            <div className="pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div className="space-y-1">
                <h3 className="font-semibold text-[var(--text-primary)]">Best format for phones</h3>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  MP4 with H.264 video and AAC audio plays smoothly in WhatsApp, Gallery, and every mobile media player without conversion.
                </p>
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold text-[var(--text-primary)]">Respect content creators</h3>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Only save videos you own or have permission to keep offline. Private accounts and login-only posts are never accessed.
                </p>
              </div>
            </div>
          </section>

          <AdSlot slotId={SITE_CONFIG.adSlots.midGuide} />

          {/* Clean flat FAQ section */}
          <section id="faq" className="scroll-mt-20 pt-8 border-t border-[var(--border)] space-y-3">
            <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              FAQ
            </h2>
            <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full min-h-[52px] py-3.5 flex items-center justify-between gap-4 text-left hover:text-[var(--brand)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]"
                    >
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-[var(--brand)]' : ''
                        }`}
                        strokeWidth={1.75}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden"
                        >
                          <p className="pb-4 text-sm text-[var(--text-secondary)] leading-relaxed max-w-[65ch]">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </section>

          <AdSlot slotId={SITE_CONFIG.adSlots.aboveFooter} />
        </main>

        {/* AdSense-compliant footer linking to full-screen pages */}
        <footer className="border-t border-[var(--border)] mt-auto">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
            <p>© {new Date().getFullYear()} {SITE_CONFIG.siteName}</p>
            <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button
                type="button"
                onClick={() => openLegalPage('about')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => openLegalPage('privacy')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalPage('terms')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => openLegalPage('dmca')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                DMCA
              </button>
              <button
                type="button"
                onClick={() => openLegalPage('contact')}
                className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                Contact
              </button>
            </nav>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
