// src/shell/BrandMark.tsx
// Paperkit brand mark: same vector geometry as build/icon.svg — a gradient
// squircle, a geometric white "P", and a cyan play badge hinting at the
// media tools inside.

import { useId } from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export default function BrandMark({ size = 18, className }: BrandMarkProps) {
  const gradientId = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      aria-hidden
      className={className}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
      <rect x="64" y="64" width="896" height="896" rx="224" fill={`url(#${gradientId})`} />
      <path
        d="M380 310 V724"
        stroke="#FFFFFF"
        strokeWidth="120"
        strokeLinecap="round"
      />
      <path
        d="M380 310 H540 A130 130 0 0 1 540 570 H380"
        stroke="#FFFFFF"
        strokeWidth="120"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="700" cy="690" r="110" fill="#22D3EE" />
      <path
        d="M668 650 L742 690 L668 730 Z"
        fill="#1E1B4B"
        stroke="#1E1B4B"
        strokeWidth="24"
        strokeLinejoin="round"
      />
    </svg>
  );
}