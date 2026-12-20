// ICT দাগানো বই — 520 pages served as static files under /book/.
// Pages load on demand (lazy <img>), are runtime-cached cache-first by
// the service worker, and are NOT precached, so the initial install
// stays light; "Download for Offline" warms the cache with all pages.
export const BOOK_PAGES: string[] = Array.from(
  { length: 520 },
  (_, i) => `/book/p${String(i + 1).padStart(3, "0")}.webp`,
);

/* Pages stored landscape (1159x820) after rotating a sideways scan
   upright; all other pages are portrait 820x1159 (page 2 is 580x820,
   same portrait aspect). */
export const BOOK_LANDSCAPE_PAGES: ReadonlySet<number> = new Set([154]);
