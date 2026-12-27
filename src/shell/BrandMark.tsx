// src/shell/BrandMark.tsx
// Paperkit brand mark: vector version of the four-tile (四宫格) icon — same
// geometry as build/icon.svg. Four rounded tiles on a dark rounded square,
// top-left tile carrying the blue→purple identity gradient.

import { useId } from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export default function BrandMark({ size = 18, className }: BrandMarkProps) {
  const raw = useId().replace(/:/g, '');
  const g1 = `${raw}-t1`;
  const g2 = `${raw}-t2`;
  const g3 = `${raw}-t3`;
  const g4 = `${raw}-t4`;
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
        <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4E86FF" />
          <stop offset="0.55" stopColor="#5A5CF8" />
          <stop offset="1" stopColor="#8B3DF5" />
        </linearGradient>
        <linearGradient id={g2} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D0D5DF" />
          <stop offset="1" stopColor="#8A919D" />
        </linearGradient>
        <linearGradient id={g3} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5B616C" />
          <stop offset="1" stopColor="#3C414A" />
        </linearGradient>
        <linearGradient id={g4} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#424750" />
          <stop offset="1" stopColor="#2A2D34" />
        </linearGradient>
      </defs>
      <rect x="40" y="40" width="944" height="944" rx="250" fill="#24272E" stroke="#444854" strokeWidth="8" />
      <rect x="238" y="238" width="250" height="250" rx="62" fill={`url(#${g1})`} />
      <rect x="536" y="238" width="250" height="250" rx="62" fill={`url(#${g2})`} />
      <rect x="238" y="536" width="250" height="250" rx="62" fill={`url(#${g3})`} />
      <rect x="536" y="536" width="250" height="250" rx="62" fill={`url(#${g4})`} />
    </svg>
  );
}