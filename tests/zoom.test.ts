// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyZoom, followStoredZoom, parseZoom, stepZoom, zoomKey } from '../src/panel/zoom';

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;

/** storage.local with onChanged, like chrome.storage: set() notifies the listeners. */
function fakeStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const listeners: Listener[] = [];
  return {
    data,
    listeners,
    local: {
      get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])),
      set: async (items: Record<string, unknown>) => {
        Object.assign(data, items);
        const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }]));
        listeners.forEach((l) => l(changes, 'local'));
      },
    },
    onChanged: { addListener: (l: Listener) => { listeners.push(l); } },
  };
}

const key = (k: string, init: KeyboardEventInit = { ctrlKey: true }) => new KeyboardEvent('keydown', { key: k, cancelable: true, ...init });
const wheel = (deltaY: number, ctrlKey = true) => new WheelEvent('wheel', { deltaY, ctrlKey, cancelable: true });

describe('zoom', () => {
  it('reads a stored step and falls back to 100%', () => {
    expect(parseZoom(1.25)).toBe(1.25);
    expect(parseZoom(0.8)).toBe(0.8);
    expect(parseZoom(undefined)).toBe(1);
    expect(parseZoom(1.3)).toBe(1);
    expect(parseZoom('1.5')).toBe(1);
  });

  it('steps between 80% and 150% and resets to 100%', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1.1, 1)).toBe(1.25);
    expect(stepZoom(1.5, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(0.8, -1)).toBe(0.8);
    expect(stepZoom(1.25, 0)).toBe(1);
  });

  it('knows the zoom keys with Ctrl or Cmd, and nothing else', () => {
    expect(zoomKey(key('+'))).toBe(1);
    expect(zoomKey(key('='))).toBe(1);
    expect(zoomKey(key('-'))).toBe(-1);
    expect(zoomKey(key('0'))).toBe(0);
    expect(zoomKey(key('+', { metaKey: true }))).toBe(1);
    expect(zoomKey(key('+', {}))).toBeNull();
    expect(zoomKey(key('-', { ctrlKey: true, altKey: true }))).toBeNull();
    expect(zoomKey(key('f'))).toBeNull();
  });

  it('scales the page and clears the style at 100%', () => {
    const root = document.createElement('html');
    applyZoom(root, 1.25);
    expect(root.style.getPropertyValue('zoom')).toBe('1.25');
    expect(root.style.getPropertyValue('--zoom')).toBe('1.25');
    applyZoom(root, 1);
    expect(root.style.getPropertyValue('zoom')).toBe('');
    expect(root.style.getPropertyValue('--zoom')).toBe('');
  });

  it('shows the stored zoom and follows later changes from storage.local only', async () => {
    const root = document.createElement('html');
    const storage = fakeStorage({ zoom: 1.1 });
    await followStoredZoom(root, new EventTarget(), storage);
    expect(root.style.getPropertyValue('zoom')).toBe('1.1');
    storage.listeners.forEach((l) => l({ zoom: { newValue: 1.5 } }, 'sync'));
    expect(root.style.getPropertyValue('zoom')).toBe('1.1');
    storage.listeners.forEach((l) => l({ zoom: { newValue: 1.5 } }, 'local'));
    expect(root.style.getPropertyValue('zoom')).toBe('1.5');
  });

  it('zooms with Ctrl and the keys, stores the step and keeps the browser from zooming too', async () => {
    const root = document.createElement('html');
    const win = new EventTarget();
    const storage = fakeStorage();
    await followStoredZoom(root, win, storage);
    const plus = key('+');
    win.dispatchEvent(plus);
    expect(plus.defaultPrevented).toBe(true);
    expect(storage.data.zoom).toBe(1.1);
    expect(root.style.getPropertyValue('zoom')).toBe('1.1');
    win.dispatchEvent(key('-'));
    win.dispatchEvent(key('-'));
    expect(storage.data.zoom).toBe(0.9);
    win.dispatchEvent(key('0'));
    expect(storage.data.zoom).toBe(1);
    const typed = key('+', {});
    win.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);
    expect(storage.data.zoom).toBe(1);
  });

  it('zooms with Ctrl and the wheel, one step per notch, and leaves plain scrolling alone', async () => {
    const root = document.createElement('html');
    const win = new EventTarget();
    const storage = fakeStorage();
    let now = 1000;
    await followStoredZoom(root, win, storage, () => now);
    const up = wheel(-100);
    win.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
    expect(storage.data.zoom).toBe(1.1);
    // A touchpad pinch sends many small wheel events at once: they count as one step.
    now += 20;
    const burst = wheel(-4);
    win.dispatchEvent(burst);
    expect(burst.defaultPrevented).toBe(true);
    expect(storage.data.zoom).toBe(1.1);
    now += 200;
    win.dispatchEvent(wheel(100));
    expect(storage.data.zoom).toBe(1);
    const scroll = wheel(100, false);
    win.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
    expect(storage.data.zoom).toBe(1);
  });
});
