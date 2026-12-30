import type { SupportedPlatform } from '../types';

export function PlatformLogo({ platform, className = 'w-4 h-4' }: { platform: SupportedPlatform; className?: string }) {
  switch (platform) {
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="ig-g" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="45%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#8134AF" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="5.5" stroke="url(#ig-g)" strokeWidth="2.1" />
          <circle cx="12" cy="12" r="4.2" stroke="url(#ig-g)" strokeWidth="2.1" />
          <circle cx="17.4" cy="6.6" r="1.3" fill="#DD2A7B" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#1877F2" />
          <path
            d="M15.4 12.8L15.9 9.7H13.1V7.7C13.1 6.9 13.5 6.1 14.9 6.1H16.1V3.5C16.1 3.5 14.9 3.3 13.8 3.3C11.4 3.3 9.9 4.7 9.9 7.3V9.7H7.3V12.8H9.9V21.8C10.6 21.9 11.3 22 12 22C12.4 22 12.7 22 13.1 21.9V12.8H15.4Z"
            fill="white"
          />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M17.5 3H20.6L13.8 10.7L21.8 21H15.6L10.7 14.7L5.1 21H2L9.2 12.8L1.6 3H8L12.4 8.8L17.5 3ZM16.4 19.2H18.1L7.1 4.7H5.3L16.4 19.2Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M16.5 3H13.7V15.2C13.7 16.9 12.4 18.2 10.7 18.2C9.1 18.2 7.8 16.9 7.8 15.2C7.8 13.6 9.1 12.3 10.7 12.3C11 12.3 11.3 12.3 11.6 12.4V9.5C11.3 9.5 11 9.4 10.7 9.4C7.5 9.4 4.9 12 4.9 15.2C4.9 18.4 7.5 21 10.7 21C13.9 21 16.5 18.4 16.5 15.2V8.9C17.6 9.7 19 10.2 20.5 10.2V7.4C18.3 7.3 16.6 5.5 16.5 3Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'vimeo':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#1AB7EA" />
          <path
            d="M17.4 9.5C17.3 11.1 16.2 13.3 14.1 16C12 18.8 10.2 20.2 8.7 20.2C7.8 20.2 7 19.3 6.4 17.6C6 16.2 5.6 14.8 5.2 13.4C4.8 11.7 4.3 10.8 3.7 10.8C3.6 10.8 3.2 11 2.5 11.5L1.8 10.6C2.6 9.9 3.4 9.2 4.2 8.5C5.2 7.6 6 7.1 6.6 7.1C7.9 7 8.6 7.9 8.9 9.7C9.2 11.7 9.4 12.9 9.5 13.4C9.9 15 10.3 15.8 10.8 15.8C11.2 15.8 11.8 15.2 12.5 13.9C13.3 12.7 13.7 11.7 13.8 11C13.9 9.9 13.4 9.3 12.5 9.3C12 9.3 11.6 9.4 11.1 9.6C12 6.8 13.6 5.5 16 5.6C17.8 5.7 18.6 7 18.4 9.5H17.4Z"
            fill="white"
            transform="scale(0.84) translate(2.3, 2)"
          />
        </svg>
      );
    case 'dailymotion':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0066DC" />
          <path
            d="M14.2 6.5V10.1C13.6 9.5 12.8 9.2 11.8 9.2C9.5 9.2 7.8 11 7.8 13.4C7.8 15.8 9.5 17.5 11.7 17.5C12.8 17.5 13.6 17.1 14.3 16.4V17.3H16.8V6.5H14.2ZM12.3 15.3C11.2 15.3 10.4 14.5 10.4 13.4C10.4 12.2 11.2 11.4 12.3 11.4C13.4 11.4 14.2 12.2 14.2 13.4C14.2 14.5 13.4 15.3 12.3 15.3Z"
            fill="white"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect x="2.5" y="4" width="19" height="16" rx="4" stroke="currentColor" strokeWidth="1.9" />
          <path d="M10 9L15.2 12L10 15V9Z" fill="currentColor" />
        </svg>
      );
  }
}

export const SUPPORTED_PLATFORMS_LIST: Array<{ id: SupportedPlatform; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'twitter', label: 'X' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'vimeo', label: 'Vimeo' },
  { id: 'dailymotion', label: 'Dailymotion' },
  { id: 'other', label: 'MP4' },
];
