/**
 * Single configuration file for Google AdSense & site contact info.
 * Update these values directly on GitHub after your AdSense approval.
 */
export const SITE_CONFIG = {
  siteName: 'Sheru Downloader',
  siteTagline: 'Fast public video and audio saver for mobile and desktop.',
  contactEmail: 'support@sherudownloader.example',
  lastUpdated: 'December 2026',

  // Set adsenseEnabled to true and paste your ca-pub ID after AdSense approves your site.
  adsenseEnabled: false,
  adsenseClientId: '', // Example: 'ca-pub-1234567890123456'

  // Optional responsive Display Ad Slot IDs from your AdSense dashboard.
  adSlots: {
    belowInput: '',
    midGuide: '',
    aboveFooter: '',
  },
} as const;

export function isAdSenseConfigured(slotId: string): boolean {
  return (
    SITE_CONFIG.adsenseEnabled &&
    /^ca-pub-\d{10,20}$/.test(SITE_CONFIG.adsenseClientId.trim()) &&
    /^\d{6,20}$/.test(slotId.trim())
  );
}
