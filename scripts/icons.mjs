// npm run icons -> assets/icons/icon-{16,32,48,128}.png from the two SVG sources, and the website's
// docs/favicon.ico (the 16, 32 and 48 px PNGs) and docs/favicon.svg (a copy of icon-small.svg).
// Run after changing an SVG; the results are committed, so the normal build does not need this.
import { Resvg } from '@resvg/resvg-js';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'assets', 'icons');
for (const [file, size] of [['icon-large.svg', 128], ['icon-large.svg', 48], ['icon-small.svg', 32], ['icon-small.svg', 16]]) {
  const png = new Resvg(readFileSync(join(dir, file), 'utf8'), { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(join(dir, `icon-${size}.png`), png);
  console.log(`icon-${size}.png from ${file}`);
}

// An .ico is a 6 byte header, one 16 byte entry per image, then the images; PNGs go in as they are.
const images = [16, 32, 48].map((size) => ({ size, png: readFileSync(join(dir, `icon-${size}.png`)) }));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, png }, i) => {
  const entry = 6 + 16 * i;
  header.writeUInt8(size, entry); // width
  header.writeUInt8(size, entry + 1); // height
  header.writeUInt16LE(1, entry + 4); // color planes
  header.writeUInt16LE(32, entry + 6); // bits per pixel
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
});
writeFileSync(join(root, 'docs', 'favicon.ico'), Buffer.concat([header, ...images.map((i) => i.png)]));
copyFileSync(join(dir, 'icon-small.svg'), join(root, 'docs', 'favicon.svg'));
console.log('docs/favicon.ico and docs/favicon.svg');
