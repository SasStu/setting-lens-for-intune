// npm run icons -> assets/icons/icon-{16,32,48,128}.png from the two SVG sources.
// Run after changing an SVG; the PNGs are committed, so the normal build does not need this.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icons');
for (const [file, size] of [['icon-large.svg', 128], ['icon-large.svg', 48], ['icon-small.svg', 32], ['icon-small.svg', 16]]) {
  const png = new Resvg(readFileSync(join(dir, file), 'utf8'), { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(join(dir, `icon-${size}.png`), png);
  console.log(`icon-${size}.png from ${file}`);
}
