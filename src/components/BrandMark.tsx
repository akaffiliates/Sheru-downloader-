export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="var(--brand)" />
      <path
        d="M12.5 10.5L23.5 17C24.2 17.4 24.2 18.6 23.5 19L12.5 25.5C11.8 25.9 11 25.4 11 24.6V11.4C11 10.6 11.8 10.1 12.5 10.5Z"
        fill="white"
      />
      <path
        d="M21 20.5L26 25.5M26 25.5V21.7M26 25.5H22.2"
        stroke="#FBBF24"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
