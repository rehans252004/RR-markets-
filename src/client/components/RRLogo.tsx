interface RRLogoMarkProps {
  size?: number;
  className?: string;
}

export function RRLogoMark({ size = 28, className = '' }: RRLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="rrBrandGrad" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="55%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#rrBrandGrad)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="14.25"
        stroke="white"
        strokeOpacity="0.18"
        strokeWidth="1.5"
      />
      {/* Left Precision Monogram R */}
      <path
        d="M15.5 45V21h11c5 0 8.2 2.6 8.2 6.9 0 3.1-1.7 5.4-4.5 6.3L35.5 45h-5.8l-4.5-9.2h-4.4V45h-5.3zm5.3-13.5h5.2c2.2 0 3.5-1.1 3.5-2.9 0-1.8-1.3-2.9-3.5-2.9h-5.2v5.8z"
        fill="#ffffff"
      />
      {/* Right Rising Market Bars + Breakout Trajectory */}
      <rect x="38" y="32" width="4.6" height="13" rx="1.4" fill="#ffffff" fillOpacity="0.88" />
      <rect x="45.2" y="24.5" width="4.6" height="20.5" rx="1.4" fill="#ffffff" />
      <path
        d="M36 27.5L42.2 21.5L45.4 24.4L51 18.5"
        stroke="#ffffff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M46.5 18.2H51.3V23"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
