// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ICONS, icon, type IconName } from '../src/panel/icons';

describe('icon', () => {
  it('builds every icon as a hidden svg made of shapes only', () => {
    for (const name of Object.keys(ICONS) as IconName[]) {
      const svg = icon(name);
      expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('focusable')).toBe('false');
      expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
      expect(svg.children.length).toBeGreaterThan(0);
      for (const c of svg.children) expect(['path', 'circle', 'rect']).toContain(c.tagName.toLowerCase());
      expect(svg.textContent).toBe('');
    }
  });
  it('takes a size', () => {
    expect(icon('check', 12).getAttribute('width')).toBe('12');
    expect(icon('check').getAttribute('height')).toBe('16');
  });
  it('never parses markup', () => {
    expect(readFileSync('src/panel/icons.ts', 'utf8')).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|DOMParser/);
  });
});
