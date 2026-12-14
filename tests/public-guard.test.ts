import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { findPdfTraces, findPrivateTraces, isPublic } from '../scripts/public-guard.mjs';

describe('isPublic', () => {
  it('leaves out the private plans and spikes and keeps everything else', () => {
    expect(['docs/plans/a.md', 'spikes/auth/panel.js'].map(isPublic)).toEqual([false, false]);
    expect(['src/sw.ts', 'docs/graph-notes.md', 'docs/privacy.md', 'README.md', 'config/manifest-key.txt'].map(isPublic)).toEqual([true, true, true, true, true]);
  });
});

describe('findPrivateTraces', () => {
  const f = (path: string, text: string) => ({ path, text });
  it('flags references to the private notes and the lab tenant, with file and line', () => {
    expect(findPrivateTraces([
      f('src/a.ts', 'ok\n// checked in the spike'),
      f('README.md', 'see docs/plans/x.md'),
      f('src/b.ts', 'none exist in the lab tenant'),
      f('src/c.ts', 'RSOPTEST profile'),
      f('src/d.ts', 'the second tenant has it'),
    ], [])).toEqual([
      'private trace in src/a.ts:2 (spike)',
      'private trace in README.md:1 (docs/plans)',
      'private trace in src/b.ts:1 (lab tenant)',
      'private trace in src/c.ts:1 (RSOPTEST)',
      'private trace in src/d.ts:1 (second tenant)',
    ]);
  });
  it('allows only synthetic mail and tenant domains', () => {
    expect(findPrivateTraces([f('t.ts', 'adele@contoso.test megan@fabrikam.test contoso.onmicrosoft.com')], [])).toEqual([]);
    expect(findPrivateTraces([f('t.ts', 'someone@example.org'), f('u.ts', 'acme.onmicrosoft.com')], []))
      .toEqual(['private trace in t.ts:1 (mail address)', 'private trace in u.ts:1 (tenant domain)']);
  });
  it('flags the dev tenant values without naming them', () => {
    expect(findPrivateTraces([f('x.ts', "const id = 'abc-secret-123';")], ['abc-secret-123'])).toEqual(['private trace in x.ts:1 (value from config/local.json)']);
  });
  it('does not flag the word lab on its own (synthetic Wi-Fi names)', () => {
    expect(findPrivateTraces([f('x.ts', "SSID 'CONTOSO-LAB', profile 'Lab Wi-Fi'")], [])).toEqual([]);
  });
});

// PDFs are read as PDFs: the text outside the streams (metadata and plain objects) and every stream, inflated where it is
// FlateDecode. The test PDFs are built here, so no binary fixture is tracked.
type Part = { info: string } | { flate: Buffer | string } | { deflated: Buffer } | { plain: string } | { filter: string; data: Buffer };
function pdf(...parts: Part[]): Buffer {
  const out: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  parts.forEach((p, i) => {
    const head = (dict: string) => Buffer.from(`${i + 1} 0 obj\n<<${dict}>>\n`, 'latin1');
    if ('info' in p) { out.push(head(`/Producer (Contoso) /Author (${p.info})`), Buffer.from('endobj\n', 'latin1')); return; }
    const [dict, data] = 'flate' in p ? ['/Filter /FlateDecode', deflateSync(p.flate)] : 'deflated' in p ? ['/Filter /FlateDecode', p.deflated] : 'plain' in p ? ['', Buffer.from(p.plain, 'latin1')] : [`/Filter /${p.filter}`, p.data];
    out.push(head(`${dict} /Length ${data.length}`), Buffer.from('stream\n', 'latin1'), data, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  out.push(Buffer.from('trailer\n<</Root 1 0 R>>\n%%EOF\n', 'latin1'));
  return Buffer.concat(out);
}
/**
 * A zlib stream with one fixed-Huffman block, written bit by bit (RFC 1951): literals 0 to 143 have 8-bit codes from 0x30,
 * 144 to 255 9-bit codes from 0x190, and 256 ends the block. Independent of how zlib itself would compress.
 */
function fixedDeflate(literals: number[]): Buffer {
  const bits = [1, 1, 0];
  const put = (code: number, n: number) => { for (let k = n - 1; k >= 0; k--) bits.push((code >> k) & 1); };
  for (const l of literals) if (l < 144) put(0x30 + l, 8); else put(0x190 + l - 144, 9);
  put(0, 7);
  const out = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((b, i) => { out[i >> 3] |= b << (i & 7); });
  let a = 1;
  let b = 0;
  for (const x of literals) { a = (a + x) % 65521; b = (b + a) % 65521; }
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(((b << 16) | a) >>> 0);
  return Buffer.concat([Buffer.from([0x78, 0x01]), out, sum]);
}
/**
 * Seven bytes without an @ whose compressed form reads "p@0.pb", as Chrome's PDF once held such a run by chance. Found by a
 * search over the literals, byte by byte; the test checks both sides.
 */
const FAKE = [144, 192, 17, 94, 81, 145, 80];

describe('findPdfTraces', () => {
  it('passes bytes that only look like an address inside compressed data', () => {
    const deflated = fixedDeflate(FAKE);
    expect([[...inflateSync(deflated)], deflated.toString('latin1').includes('p@0.pb'), FAKE.includes(0x40)]).toEqual([FAKE, true, false]);
    const file = pdf({ info: 'Setting Lens for Intune' }, { deflated });
    // Read as text, the raw file has the address-like run: the old check flagged it.
    expect(findPrivateTraces([{ path: 'x.pdf', text: file.toString('latin1') }], []).some((p) => p.endsWith('(mail address)'))).toBe(true);
    expect(findPdfTraces('docs/x.pdf', file, [])).toEqual([]);
  });
  it('flags a real address in a compressed text stream, by stream number', () => {
    expect(findPdfTraces('docs/x.pdf', pdf({ info: 'Contoso' }, { flate: 'BT (Contoso) Tj ET' }, { flate: 'BT\n(Mail someone@realtenant.com) Tj\nET' }), []))
      .toEqual(['private trace in docs/x.pdf stream 2:2 (mail address)']);
  });
  it('flags a real address in the metadata, with its line in the file', () => {
    const file = pdf({ flate: 'BT (Contoso) Tj ET' }, { info: 'someone@realtenant.com' });
    const line = file.toString('latin1').split('\n').findIndex((l) => l.includes('/Author')) + 1;
    expect(findPdfTraces('docs/x.pdf', file, [])).toEqual([`private trace in docs/x.pdf:${line} (mail address)`]);
  });
  it('passes the synthetic Contoso addresses in a stream', () => {
    expect(findPdfTraces('docs/x.pdf', pdf({ flate: 'BT (adele@contoso.test) Tj ET' }, { info: 'megan@fabrikam.test' }), [])).toEqual([]);
  });
  it('reads a stream without a filter as it is, and finds the tenant rules and local.json values there too', () => {
    expect(findPdfTraces('docs/x.pdf', pdf({ plain: '0 0 m acme.onmicrosoft.com' }, { flate: 'abc-secret-123' }), ['abc-secret-123']))
      .toEqual(['private trace in docs/x.pdf stream 1:1 (tenant domain)', 'private trace in docs/x.pdf stream 2:1 (value from config/local.json)']);
  });
  it('reports a stream it cannot read instead of scanning its bytes', () => {
    const broken = Buffer.from('not deflate data, someone@realtenant.com', 'latin1');
    expect(findPdfTraces('docs/x.pdf', pdf({ filter: 'FlateDecode', data: broken }, { filter: 'LZWDecode', data: Buffer.from('abc', 'latin1') }), []))
      .toEqual(['docs/x.pdf: stream 1 could not be read', 'docs/x.pdf: stream 2 could not be read']);
  });
});
