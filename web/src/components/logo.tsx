import { copy } from "@/copy";

/// LogoMark draws the DockDue mark, the dial D: a D whose bowl is a half dial, with one needle pivoting on
/// the bowl's centre. The D is the name; the needle is the meter that runs while a truck waits at the dock.
///
/// Construction, on a 48-unit grid: the stem at x 12 from y 9 to 39, the bowl a semicircle of radius 15
/// centred on (22, 24), a 5-unit stroke with round joins (about the stem weight of Figtree 600 beside it),
/// and a 4-unit needle from the centre towards one o'clock. The needle is the only colour; the D takes the
/// text colour, so the mark works in one colour wherever the needle cannot be lilac. See docs/brand.md, and
/// update app/icon.svg if the geometry changes.
export function LogoMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <path d="M12 9V39H22A15 15 0 0 0 22 9Z" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" />
      <path d="M22 24 26.5 16.2" stroke="var(--color-lilac)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="22" cy="24" r="3.2" fill="var(--color-lilac)" />
    </svg>
  );
}

/// Logo is the lockup: the mark beside the wordmark, "DockDue" in Figtree 600 tracked to -0.03em. The mark is
/// sized so the D matches the wordmark's cap height (Figtree's caps are 0.7em; the D is 30 of 48 units),
/// which makes the mark 1.12 times the font size.
export function Logo({ fontSize }: { fontSize: number }) {
  return (
    <span className="flex items-center gap-[0.34em] font-display font-semibold leading-none tracking-[-0.03em]" style={{ fontSize }}>
      <LogoMark size={Math.round(fontSize * 1.12)} />
      {copy.brand.name}
    </span>
  );
}
