import { useId } from "react";

// A squircle: one continuous curve with no corner joins, so the tile reads as poured rather than cut.
const SQUIRCLE = "M16 0C28.6 0 32 3.4 32 16S28.6 32 16 32 0 28.6 0 16 3.4 0 16 0Z";

/// LogoMark draws the DockDue mark: a loading-bay arch with the payment, a drop, waiting at its threshold.
/// The tile is glass in the Aurora light: blue warming to violet, a pink bloom in the lower corner, a sheen
/// from the top left and a thin lit rim. It is decorative; the link or text beside it carries the name.
/// If you change it, update app/icon.svg too.
export function LogoMark({ size = 28 }: { size?: number }) {
  // Each instance needs its own gradient ids, because the header and footer both render the mark.
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={`${id}base`} x1="3" y1="1" x2="29" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2f5fd0" />
          <stop offset="0.55" stopColor="#625fff" />
          <stop offset="1" stopColor="#c46ef0" />
        </linearGradient>
        <radialGradient id={`${id}bloom`} cx="27" cy="29" r="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ff7dda" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ff7dda" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}sheen`} cx="10" cy="5" r="16" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={SQUIRCLE} fill={`url(#${id}base)`} />
      <path d={SQUIRCLE} fill={`url(#${id}bloom)`} />
      <path d={SQUIRCLE} fill={`url(#${id}sheen)`} />
      <path d="M16 1.2C27.6 1.2 30.8 4.4 30.8 16" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M9.5 25V14.5a6.5 6.5 0 0 1 13 0V25" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M16 15.8s3.6 4.1 3.6 6.3a3.6 3.6 0 0 1-7.2 0c0-2.2 3.6-6.3 3.6-6.3Z" fill="#fff" />
    </svg>
  );
}
