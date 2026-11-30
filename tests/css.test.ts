import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/panel/panel.css', 'utf8');

describe('panel.css', () => {
  // Chromium adds `body { font-family: system-ui, sans-serif; font-size: 75% }` to every extension page.
  // Without an override, text that inherits the root font renders at 9.75px instead of 13px.
  it('makes body inherit the root font with a selector that beats the injected body rule', () => {
    expect(css).toMatch(/(^|\n)html > body \{[^}]*\bfont: inherit;/);
  });
});
