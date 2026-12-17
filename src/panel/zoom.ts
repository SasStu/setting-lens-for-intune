/**
 * Panel zoom. Browsers do not zoom an extension side panel reliably, so the panel zooms itself:
 * Ctrl (Cmd on a Mac) with plus, minus or 0, or with the mouse wheel, in the browser's own steps from 80% to 150%.
 * It is a per-browser display choice like the theme, so it lives in storage.local.
 */
export const ZOOM_STEPS: readonly number[] = [0.8, 0.9, 1, 1.1, 1.25, 1.5];

/** A touchpad pinch sends many Ctrl+wheel events at once; wheel steps closer together than this count as one. */
const WHEEL_GAP_MS = 150;

export const parseZoom = (v: unknown): number => (typeof v === 'number' && ZOOM_STEPS.includes(v) ? v : 1);

/** One step in or out, held at 80% and 150%; 0 resets to 100%. */
export function stepZoom(z: number, dir: -1 | 0 | 1): number {
  if (dir === 0) return 1;
  const i = ZOOM_STEPS.indexOf(parseZoom(z)) + dir;
  return ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i))];
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/** The zoom direction of a key press: Ctrl or Cmd with plus (or =), minus or 0; null for any other key. */
export function zoomKey(e: KeyLike): -1 | 0 | 1 | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.key === '+' || e.key === '=') return 1;
  if (e.key === '-') return -1;
  if (e.key === '0') return 0;
  return null;
}

/** CSS zoom scales the whole panel; --zoom lets panel.css keep viewport-sized boxes inside the viewport. */
export function applyZoom(root: HTMLElement, z: number): void {
  if (z === 1) {
    root.style.removeProperty('zoom');
    root.style.removeProperty('--zoom');
  } else {
    root.style.setProperty('zoom', String(z));
    root.style.setProperty('--zoom', String(z));
  }
}

type ZoomStorage = {
  local: { get(keys: string[]): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };
  onChanged: { addListener(l: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void };
};

/** Shows the stored zoom, follows changes to it and handles the zoom keys and Ctrl+wheel on `win`. */
export async function followStoredZoom(root: HTMLElement, win: EventTarget, storage: ZoomStorage, now: () => number = Date.now): Promise<void> {
  let zoom = 1;
  const show = (z: number) => { zoom = z; applyZoom(root, z); };
  const change = (dir: -1 | 0 | 1) => {
    const next = stepZoom(zoom, dir);
    if (next === zoom) return;
    show(next);
    void storage.local.set({ zoom: next });
  };
  storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'zoom' in changes) show(parseZoom(changes.zoom.newValue));
  });
  win.addEventListener('keydown', (ev) => {
    const dir = zoomKey(ev as KeyboardEvent);
    if (dir === null) return;
    ev.preventDefault();
    change(dir);
  });
  let lastWheel = -Infinity;
  win.addEventListener('wheel', (ev) => {
    const e = ev as WheelEvent;
    if (!(e.ctrlKey || e.metaKey) || e.deltaY === 0) return;
    e.preventDefault();
    const t = now();
    if (t - lastWheel < WHEEL_GAP_MS) return;
    lastWheel = t;
    change(e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  show(parseZoom((await storage.local.get(['zoom'])).zoom));
}
