import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('extension icons', () => {
  for (const size of [16, 32, 48, 128]) {
    it(`has a ${size} px PNG`, () => {
      const png = readFileSync(`assets/icons/icon-${size}.png`);
      expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(size); // IHDR width
      expect(png.readUInt32BE(20)).toBe(size); // IHDR height
    });
  }
});

describe('page icons', () => {
  // The browser draws the side panel title bar itself; a page icon is the only thing the page can offer it.
  for (const page of ['src/panel/panel.html', 'src/options/options.html', 'src/report/report.html']) {
    it(`${page} links the extension icon as its page icon`, () => {
      const html = readFileSync(page, 'utf8');
      expect(html).toContain('<link rel="icon" type="image/png" sizes="16x16" href="icons/icon-16.png">');
      expect(html).toContain('<link rel="icon" type="image/png" sizes="32x32" href="icons/icon-32.png">');
    });
  }
});
