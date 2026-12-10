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

describe('website favicon', () => {
  it('has an .ico that holds the 16, 32 and 48 px extension icons', () => {
    const ico = readFileSync('docs/favicon.ico');
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 3]); // reserved, type icon, count
    [16, 32, 48].forEach((size, i) => {
      const entry = 6 + i * 16;
      expect([ico.readUInt8(entry), ico.readUInt8(entry + 1)]).toEqual([size, size]);
      const start = ico.readUInt32LE(entry + 12);
      const image = ico.subarray(start, start + ico.readUInt32LE(entry + 8));
      expect(image.equals(readFileSync(`assets/icons/icon-${size}.png`))).toBe(true);
    });
  });

  it('has an .svg that is the small extension icon', () => {
    const text = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    expect(text('docs/favicon.svg')).toBe(text('assets/icons/icon-small.svg'));
  });

  it('is linked from every website page', () => {
    const head = readFileSync('docs/_includes/head-custom.html', 'utf8');
    expect(head).toContain(`<link rel="icon" href="{{ '/favicon.ico' | relative_url }}" sizes="16x16 32x32 48x48">`);
    expect(head).toContain(`<link rel="icon" href="{{ '/favicon.svg' | relative_url }}" type="image/svg+xml">`);
  });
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
