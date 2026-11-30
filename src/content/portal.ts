import type { Mode } from '../panel/theme';

/**
 * The admin center marks its mode on <body> as fxs-mode-dark or fxs-mode-light; the color themes (Azure, Blue, Light,
 * Dark, as fxs-theme-*) sit on top of it (portal check 2026-11-26). Any other page, such as sign-in, gives null.
 */
export function portalMode(body: Element): Mode | null {
  if (body.classList.contains('fxs-mode-dark')) return 'dark';
  if (body.classList.contains('fxs-mode-light')) return 'light';
  return null;
}

/** Calls onMode with the current mode and again each time it changes. Returns a function that stops watching. */
export function watchPortalMode(body: Element, onMode: (m: Mode) => void): () => void {
  let last: Mode | null = null;
  const check = () => {
    const m = portalMode(body);
    if (m && m !== last) { last = m; onMode(m); }
  };
  const observer = new MutationObserver(check);
  observer.observe(body, { attributes: true, attributeFilter: ['class'] });
  check();
  return () => observer.disconnect();
}
