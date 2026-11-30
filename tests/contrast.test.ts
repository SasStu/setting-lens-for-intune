import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/panel/panel.css', 'utf8');

/** Custom properties of the first rule whose selector is exactly `selector`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`panel.css has no rule ${selector}`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]));
}
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Text color on background color; transparent badges put the status color straight on bg.
const PAIRS: [string, string][] = [
  ['fg', 'bg'], ['fg', 'bg2'], ['fg2', 'bg'], ['fg3', 'bg'], ['fg3', 'bg2'], ['fg', 'brandbg'],
  ['brand', 'bg'], ['brand', 'brandbg'], ['brandfg', 'brand'],
  ['ok', 'okbg'], ['ok', 'bg'], ['err', 'errbg'], ['err', 'bg'], ['warn', 'warnbg'], ['warn', 'bg'], ['unk', 'unkbg'], ['unk', 'bg'],
];

describe('panel colors', () => {
  const light = block(':root');
  const dark = block(':root[data-theme="dark"]');
  const auto = block(':root:not([data-theme="light"])');

  it('uses the same dark tokens for Auto and Dark', () => expect(auto).toEqual(dark));
  it('defines the same tokens in both themes', () => {
    expect(Object.keys(light).length).toBeGreaterThanOrEqual(19);
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });
  for (const [name, t] of [['light', light], ['dark', dark]] as const) {
    for (const [fg, bg] of PAIRS) {
      it(`${name}: ${fg} on ${bg} reaches 4.5:1`, () => {
        expect(t[fg], fg).toBeDefined();
        expect(t[bg], bg).toBeDefined();
        expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
