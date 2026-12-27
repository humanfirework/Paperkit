// src/shell/BrandMark.tsx
// Nexus monogram: four rounded tiles (left-top accented) suggesting a
// launcher grid. Deliberately geometric — no film clapper, no gradients.

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export default function BrandMark({ size = 18, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden
      className={className}
      style={{ color: 'var(--color-text)' }}
    >
      <rect
        x="0"
        y="0"
        width="7.5"
        height="7.5"
        rx="2.25"
        fill="var(--color-accent)"
      />
      <rect
        x="10.5"
        y="0"
        width="7.5"
        height="7.5"
        rx="2.25"
        fill="currentColor"
        opacity="0.32"
      />
      <rect
        x="0"
        y="10.5"
        width="7.5"
        height="7.5"
        rx="2.25"
        fill="currentColor"
        opacity="0.32"
      />
      <rect
        x="10.5"
        y="10.5"
        width="7.5"
        height="7.5"
        rx="2.25"
        fill="currentColor"
        opacity="0.12"
      />
    </svg>
  );
}
