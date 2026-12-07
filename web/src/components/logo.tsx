import { useId } from "react";

/// LogoMark draws the DockDue mark: a loading-bay doorway with the payment waiting at its threshold, on the
/// Aurora accent gradient. It is decorative; the link or text beside it carries the name.
export function LogoMark({ size = 28 }: { size?: number }) {
  // Each instance needs its own gradient id, because the header and footer both render the mark.
  const gradient = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#305fbd" />
          <stop offset="1" stopColor="#625fff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${gradient})`} />
      <path d="M9 25V11a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v14" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="20.5" r="3.2" fill="#fff" />
    </svg>
  );
}
