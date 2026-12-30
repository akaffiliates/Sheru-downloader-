import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, Mail, Moon, Sun } from 'lucide-react';
import { SITE_CONFIG } from '../config/site';
import { BrandMark } from './BrandMark';

export type LegalPageKey = 'privacy' | 'terms' | 'about' | 'dmca' | 'contact';

interface LegalPageProps {
  page: LegalPageKey;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate: (page: LegalPageKey) => void;
  onBack: () => void;
}

const PAGES: Record<
  Exclude<LegalPageKey, 'contact'>,
  { title: string; subtitle: string; sections: Array<{ heading: string; paragraphs: string[] }> }
> = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: `Last updated: ${SITE_CONFIG.lastUpdated}`,
    sections: [
      {
        heading: '1. Overview',
        paragraphs: [
          `${SITE_CONFIG.siteName} is built as a privacy-first web utility. You do not need to create an account, enter your name, or share any social media login credentials to inspect or save public video links.`,
        ],
      },
      {
        heading: '2. Information We Process',
        paragraphs: [
          'When you submit a public URL, our server forwards that link to our extraction service strictly to return available video and audio streams. Completed lookups are cached temporarily in short-lived memory (up to 10 minutes) to speed up repeat requests and reduce upstream load. We do not keep permanent download logs tied to any user identity.',
          'Your browser stores two local preferences only on your device using localStorage: your dark/light theme choice and your recent lookup list. Clearing your browser data or tapping Clear in the Recent section deletes them immediately.',
        ],
      },
      {
        heading: '3. Cookies & Google AdSense',
        paragraphs: [
          'To keep this website free to operate, we may display ads served by Google AdSense and its partners. Third-party vendors, including Google, use cookies to serve ads based on a visitor’s prior visits to this website or other websites.',
          'Google’s use of advertising cookies enables it and its partners to serve ads to users based on their visit to this site and/or other sites on the Internet. Users may opt out of personalized advertising by visiting Google Ads Settings (https://adssettings.google.com) or by visiting www.aboutads.info/choices.',
        ],
      },
      {
        heading: '4. Third-Party Links & External Media',
        paragraphs: [
          'Video and audio files referenced by this tool are hosted on their original third-party platforms (such as Instagram, Facebook, X, TikTok, Vimeo, or Dailymotion). Once you open a source page or external link, that website’s own privacy policy applies.',
        ],
      },
      {
        heading: '5. Security & Children’s Privacy',
        paragraphs: [
          'All URLs submitted to our backend are checked for valid web protocols, and private or internal network addresses are blocked. This service is not directed at children under 13, and we do not knowingly collect personal information from children.',
        ],
      },
      {
        heading: '6. Changes & Contact',
        paragraphs: [
          `We may update this Privacy Policy as features or advertising settings change. For privacy questions, email us at ${SITE_CONFIG.contactEmail}.`,
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: `Last updated: ${SITE_CONFIG.lastUpdated}`,
    sections: [
      {
        heading: '1. Using Sheru Downloader',
        paragraphs: [
          `By using ${SITE_CONFIG.siteName}, you agree to follow these terms and all laws that apply to online content in your country.`,
        ],
      },
      {
        heading: '2. Personal Use & Permissions',
        paragraphs: [
          'This tool is meant for saving publicly accessible media that you created, own, or have permission from the copyright holder to download for personal offline viewing.',
        ],
      },
      {
        heading: '3. Prohibited Use',
        paragraphs: [
          'You may not use this site to infringe copyright, bypass login walls or paywalls, access private user accounts, scrape content at abusive scale, or redistribute media without authorization.',
        ],
      },
      {
        heading: '4. Availability & Accuracy',
        paragraphs: [
          'Video formats, resolution options, and availability depend on third-party platforms and upstream APIs that can change without notice. We do not guarantee uninterrupted access or compatibility with every link.',
        ],
      },
      {
        heading: '5. Limitation of Liability',
        paragraphs: [
          `${SITE_CONFIG.siteName} is provided "as is" without warranties of any kind. You are solely responsible for how you store, share, or use any downloaded files.`,
        ],
      },
    ],
  },
  about: {
    title: 'About Sheru Downloader',
    subtitle: 'Simple, fast, and built for mobile',
    sections: [
      {
        heading: 'What We Built',
        paragraphs: [
          `${SITE_CONFIG.siteName} is a lightweight web tool that separates public video and audio streams so you can pick the exact quality you want without pop-ups, account walls, or browser extensions.`,
        ],
      },
      {
        heading: 'Supported Sources',
        paragraphs: [
          'Our tool supports public links from Instagram, Facebook, X, TikTok, Vimeo, Dailymotion, and direct MP4 or audio URLs. For policy and reliability reasons, YouTube URLs are not supported.',
        ],
      },
      {
        heading: 'How We Keep It Fast & Private',
        paragraphs: [
          'No login is required, history stays strictly inside your own browser, and format lists are deduplicated cleanly so every video row is readable on narrow mobile screens.',
        ],
      },
    ],
  },
  dmca: {
    title: 'DMCA & Disclaimer',
    subtitle: `Last updated: ${SITE_CONFIG.lastUpdated}`,
    sections: [
      {
        heading: 'No Media Hosting',
        paragraphs: [
          `${SITE_CONFIG.siteName} does not host, upload, archive, or store any copyrighted video or audio files on its servers. Every downloadable stream comes directly from its original hosting platform.`,
        ],
      },
      {
        heading: 'Trademark Notice',
        paragraphs: [
          'Instagram, Facebook, Meta, X, TikTok, Vimeo, and Dailymotion are trademarks of their respective owners. This site is an independent utility and is not affiliated with or endorsed by those platforms.',
        ],
      },
      {
        heading: 'Copyright & Takedown Requests',
        paragraphs: [
          `Because we do not host content, removing a video from its original platform immediately prevents it from appearing here. If you have a specific legal notice or concern regarding our site, contact ${SITE_CONFIG.contactEmail} with the relevant details.`,
        ],
      },
    ],
  },
};

const NAV_TABS: Array<{ key: LegalPageKey; label: string }> = [
  { key: 'about', label: 'About' },
  { key: 'privacy', label: 'Privacy' },
  { key: 'terms', label: 'Terms' },
  { key: 'dmca', label: 'DMCA' },
  { key: 'contact', label: 'Contact' },
];

export function LegalPage({ page, isDark, onToggleTheme, onNavigate, onBack }: LegalPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setSent(false);
    setFormError(null);
  }, [page]);

  const handleContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim() || !email.includes('@')) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (message.trim().length < 8) {
      setFormError('Write a short message (at least 8 characters).');
      return;
    }
    const subject = encodeURIComponent(`[${SITE_CONFIG.siteName}] Message from ${name.trim() || email.trim()}`);
    const body = encodeURIComponent(`${message.trim()}\n\nReply to: ${email.trim()}`);
    const mailto = `mailto:${SITE_CONFIG.contactEmail}?subject=${subject}&body=${body}`;
    window.location.href = mailto;
    setSent(true);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="min-h-[100dvh] flex flex-col bg-[var(--bg)]"
    >
      {/* Full-screen dedicated header */}
      <header className="sticky top-0 z-40 h-14 backdrop-blur-md bg-[var(--bg)]/90 border-b border-[var(--border)]">
        <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] -ml-2 px-2.5 rounded-lg inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={2} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-6 h-6 shrink-0" />
            <span className="font-display text-sm font-bold text-[var(--text-primary)] hidden sm:inline">
              {SITE_CONFIG.siteName}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[38px] min-w-[38px] rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] transition-colors shrink-0"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {isDark ? <Sun className="w-4 h-4" strokeWidth={1.75} /> : <Moon className="w-4 h-4" strokeWidth={1.75} />}
          </button>
        </div>
      </header>

      {/* Switch between legal/info pages cleanly */}
      <div className="border-b border-[var(--border)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 flex items-center gap-5 overflow-x-auto">
          {NAV_TABS.map((tab) => {
            const active = tab.key === page;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onNavigate(tab.key)}
                className={`py-3 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-[var(--brand)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main full-screen reading layout */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {page === 'contact' ? (
          <div className="space-y-8">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Contact
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-[60ch]">
                Questions, broken-link reports, or advertising inquiries can be sent directly to our support inbox.
              </p>
            </div>

            <div className="flex items-center gap-3 py-4 border-t border-b border-[var(--border)] text-sm">
              <Mail className="w-4 h-4 text-[var(--brand)] shrink-0" strokeWidth={1.75} />
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}`}
                className="font-medium text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors break-all"
              >
                {SITE_CONFIG.contactEmail}
              </a>
            </div>

            <form onSubmit={handleContactSubmit} className="space-y-4 max-w-lg">
              <div className="space-y-1.5">
                <label htmlFor="contact-name" className="block text-sm font-medium text-[var(--text-primary)]">
                  Name (optional)
                </label>
                <input
                  id="contact-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-email" className="block text-sm font-medium text-[var(--text-primary)]">
                  Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-message" className="block text-sm font-medium text-[var(--text-primary)]">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe the issue or platform link (do not share passwords)."
                  className="w-full px-3.5 py-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--brand)] resize-y"
                />
              </div>

              {formError && <p className="text-xs font-medium text-[var(--danger)]">{formError}</p>}

              {sent ? (
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--success)]">
                  <Check className="w-4 h-4" strokeWidth={2} />
                  <span>Opening your email app with your message.</span>
                </div>
              ) : (
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl btn-brand text-sm font-semibold"
                >
                  Send message
                </button>
              )}
            </form>
          </div>
        ) : (
          <article className="space-y-8">
            <header className="space-y-2 pb-6 border-b border-[var(--border)]">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                {PAGES[page].title}
              </h1>
              <p className="text-sm text-[var(--text-muted)]">{PAGES[page].subtitle}</p>
            </header>

            <div className="space-y-7 max-w-[68ch]">
              {PAGES[page].sections.map((section) => (
                <section key={section.heading} className="space-y-2">
                  <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((p, idx) => (
                    <p
                      key={idx}
                      className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed"
                    >
                      {p}
                    </p>
                  ))}
                </section>
              ))}
            </div>
          </article>
        )}
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 flex items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <span>© {new Date().getFullYear()} {SITE_CONFIG.siteName}</span>
          <button
            type="button"
            onClick={onBack}
            className="hover:text-[var(--text-primary)] transition-colors"
          >
            Return to tool
          </button>
        </div>
      </footer>
    </motion.div>
  );
}
