// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { portalMode, watchPortalMode } from '../src/content/portal';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('portalMode', () => {
  it('reads the admin center mode from the body classes', () => {
    const body = document.createElement('body');
    body.className = 'fxs-theme-dark fxs-mode-dark ext-mode-dark fxs-mode-standardcontrast';
    expect(portalMode(body)).toBe('dark');
    body.className = 'fxs-theme-azure fxs-mode-light';
    expect(portalMode(body)).toBe('light');
    body.className = 'cb';
    expect(portalMode(body)).toBeNull();
  });
});

describe('watchPortalMode', () => {
  it('reports the first mode and each later change once', async () => {
    const body = document.createElement('body');
    body.className = 'fxs-mode-light';
    const seen: string[] = [];
    const stop = watchPortalMode(body, (m) => seen.push(m));
    expect(seen).toEqual(['light']);
    body.className = 'fxs-mode-dark fxs-theme-dark';
    await flush();
    body.className = 'fxs-mode-dark fxs-theme-dark busy';
    await flush();
    body.className = 'cb';
    await flush();
    body.className = 'fxs-mode-light';
    await flush();
    expect(seen).toEqual(['light', 'dark', 'light']);
    stop();
    body.className = 'fxs-mode-dark';
    await flush();
    expect(seen).toEqual(['light', 'dark', 'light']);
  });
});
