# Logo

The DockDue mark is the dial D: a D whose bowl is a half dial, with one needle pivoting on its centre. The D
is the name; the needle is the meter that runs while a truck waits at the dock. The source is
`web/src/components/logo.tsx`; the favicon is `web/src/app/icon.svg`.

## Construction

On a 48-unit grid: the stem at x 12 from y 9 to 39, the bowl a semicircle of radius 15 centred on (22, 24),
a 5-unit stroke with round joins, and a 4-unit needle from the centre to (26.5, 16.2), about one o'clock,
with a pivot of radius 3.2. The angle is fixed; the needle never animates into a speedometer.

## Colour

| Use | D | Needle |
| --- | --- | --- |
| On the midnight canvas (the site) | white `#ffffff` | lilac `#85a6e9` |
| On light grounds | ink `#0e111b` | ink `#0e111b` |
| One colour, anywhere | the ground's text colour | the same colour |

The needle is the only colour in the mark. No gradients, glows or glass on the mark itself.

## Lockup

The mark sits left of "DockDue" in Figtree 600 tracked to -0.03em. The D matches the wordmark's cap height,
so the mark is 1.12 times the font size, with a gap of 0.34em. Use the `Logo` component rather than
rebuilding it.

## Size and space

- Smallest mark: 16px. Below that, use the favicon tile.
- Clear space on every side: a quarter of the mark's size (12 of 48 units).
- The favicon is the mark on a `#0e111b` tile with 11-unit corners, so it reads in light and dark tabs.

## Never

Redraw, outline, rotate or stretch the mark; change the needle's angle; put it inside a gradient tile; set
the wordmark in another typeface.
