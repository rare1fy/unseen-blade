// Which start screen a page load opens with (title.ts, the canonical 雪夜·破庙 start screen with frameless menu).
// The old rainy-night opening (opening.ts) stays behind ?opening for legacy debug inspection.

export const TITLE_COUNT = 1;
export const DEFAULT_TITLE = 1;

/** 1 = show the Snow-Night Burning Temple start screen; 0 = skip straight to hideout/run/opening. */
export function wantTitle(
  href = typeof location !== 'undefined' ? location.href : '',
  ua = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  webdriver = typeof navigator !== 'undefined' && !!navigator.webdriver,
) {
  if (/[?&#](skip|run)\b/.test(href)) return 0;
  if (/[?&#]title(?:=(\d+))?(?![\w-])/.test(href)) return DEFAULT_TITLE;
  if (/[?&#]opening\b/.test(href)) return 0;
  return webdriver || /HeadlessChrome/.test(ua) ? 0 : DEFAULT_TITLE;
}

export function savedTitle() {
  return DEFAULT_TITLE;
}
