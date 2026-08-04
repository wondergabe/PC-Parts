import localFont from "next/font/local";

/**
 * The three faces from PRD §15.2, self-hosted.
 *
 * They live in `apps/web` rather than `packages/ui` because `next/font/local`
 * is a framework API and `packages/ui` must never import `next/*` — its guard
 * asserts as much. The UI package sees only the CSS variables declared below.
 *
 * Self-hosting is not a preference. PRD §16.4 forbids `unsafe-inline` and
 * third-party sources in the CSP, so a Google Fonts CDN link is not available
 * to us; these are the latin subsets, downloaded once and committed.
 *
 * Latin only. The other 27 subsets Google publishes — cyrillic, greek,
 * vietnamese and the rest — are not shipped, because v1 is English and
 * PRD §16.5 wants i18n *possible*, not paid for now. Adding a locale means
 * adding its subset here.
 */

export const displayFont = localFont({
  src: [{ path: "./fonts/archivo-latin-var.woff2", weight: "400 700", style: "normal" }],
  variable: "--font-display",
  display: "swap",
});

export const bodyFont = localFont({
  src: [{ path: "./fonts/ibm-plex-sans-latin-var.woff2", weight: "400 600", style: "normal" }],
  variable: "--font-body",
  display: "swap",
});

/**
 * Every number in the product renders in this face with tabular figures, so
 * millimetres and watts align in a column. PRD §15.1 calls that the single
 * choice that does most for the instrument feel; it is also functional.
 */
export const monoFont = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-mono",
  display: "swap",
});
