// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyTheme, followStoredTheme, nextTheme, parseMode, parseTheme } from '../src/panel/theme';

describe('theme', () => {
  it('cycles auto, dark, light', () => {
    expect(nextTheme('auto')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
    expect(nextTheme('light')).toBe('auto');
  });

  it('reads a stored value and falls back to auto', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme(undefined)).toBe('auto');
    expect(parseTheme('purple')).toBe('auto');
  });

  it('sets data-theme for light and dark and removes it for auto', () => {
    const root = document.documentElement;
    applyTheme(root, 'dark');
    expect(root.dataset.theme).toBe('dark');
    applyTheme(root, 'light');
    expect(root.dataset.theme).toBe('light');
    applyTheme(root, 'auto');
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('follows the theme the panel stores, also when it changes later', async () => {
    const root = document.documentElement;
    const listeners: ((changes: Record<string, { newValue?: unknown }>, area: string) => void)[] = [];
    const storage = {
      local: { get: async () => ({ theme: 'dark' }) },
      onChanged: { addListener: (l: (typeof listeners)[number]) => { listeners.push(l); } },
    };
    await followStoredTheme(root, storage);
    expect(root.dataset.theme).toBe('dark');
    listeners.forEach((l) => l({ theme: { newValue: 'light' } }, 'local'));
    expect(root.dataset.theme).toBe('light');
    listeners.forEach((l) => l({ theme: { newValue: 'dark' } }, 'sync'));
    expect(root.dataset.theme).toBe('light');
    listeners.forEach((l) => l({ theme: {} }, 'local'));
    expect(root.hasAttribute('data-theme')).toBe(false);
  });

  it('reads a stored admin center mode', () => {
    expect(parseMode('dark')).toBe('dark');
    expect(parseMode('light')).toBe('light');
    expect(parseMode('auto')).toBeNull();
    expect(parseMode(undefined)).toBeNull();
  });

  it('lets auto use the admin center mode when one is known', () => {
    const root = document.documentElement;
    applyTheme(root, 'auto', 'dark');
    expect(root.dataset.theme).toBe('dark');
    applyTheme(root, 'auto', 'light');
    expect(root.dataset.theme).toBe('light');
    applyTheme(root, 'auto', null);
    expect(root.hasAttribute('data-theme')).toBe(false);
    applyTheme(root, 'light', 'dark');
    expect(root.dataset.theme).toBe('light');
  });

  it('follows the stored admin center mode while the theme is auto', async () => {
    const root = document.documentElement;
    const listeners: ((changes: Record<string, { newValue?: unknown }>, area: string) => void)[] = [];
    const storage = {
      local: { get: async () => ({ theme: 'auto', portalTheme: 'dark' }) },
      onChanged: { addListener: (l: (typeof listeners)[number]) => { listeners.push(l); } },
    };
    await followStoredTheme(root, storage);
    expect(root.dataset.theme).toBe('dark');
    listeners.forEach((l) => l({ portalTheme: { newValue: 'light' } }, 'local'));
    expect(root.dataset.theme).toBe('light');
    listeners.forEach((l) => l({ theme: { newValue: 'dark' } }, 'local'));
    expect(root.dataset.theme).toBe('dark');
    listeners.forEach((l) => l({ portalTheme: { newValue: 'light' } }, 'local'));
    expect(root.dataset.theme).toBe('dark');
  });
});
