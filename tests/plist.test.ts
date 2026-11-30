// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { decodePlist, parsePlistXml } from '../src/core/plist';

const b64 = (s: string) => btoa(s);
const chars = (...codes: number[]) => String.fromCharCode(...codes);
const doc = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0">${body}</plist>`;

describe('parsePlistXml', () => {
  it('reads every value type', () => {
    const r = parsePlistXml(doc(`<dict>
      <key>S</key><string>text</string><key>I</key><integer>42</integer><key>R</key><real>1.5</real>
      <key>T</key><true/><key>F</key><false/><key>D</key><date>2026-11-26T08:00:00Z</date>
      <key>B</key><data>AAECAwQ=</data><key>A</key><array><string>x</string><string>y</string></array>
      <key>N</key><dict><key>Inner</key><integer>1</integer></dict></dict>`));
    expect(r.ok).toBe(true);
    if (!r.ok || r.root.kind !== 'dict') throw new Error('no dict');
    expect(r.root.entries.map(([k, v]) => [k, v.kind])).toEqual([
      ['S', 'string'], ['I', 'integer'], ['R', 'real'], ['T', 'bool'], ['F', 'bool'], ['D', 'date'], ['B', 'data'], ['A', 'array'], ['N', 'dict'],
    ]);
    expect(r.root.entries[6][1]).toEqual({ kind: 'data', bytes: 5 });
    expect(r.root.entries[3][1]).toEqual({ kind: 'bool', value: true });
  });
  it('keeps markup in strings as text', () => {
    const r = parsePlistXml(doc('<dict><key>K</key><string>&lt;img src=x onerror=1&gt;</string></dict>'));
    if (!r.ok || r.root.kind !== 'dict') throw new Error('no dict');
    expect(r.root.entries[0][1]).toEqual({ kind: 'string', text: '<img src=x onerror=1>' });
  });
  it('rejects invalid XML and non-plist documents', () => {
    expect(parsePlistXml('<plist><dict><key>x</key>')).toEqual({ ok: false, reason: 'invalid' });
    expect(parsePlistXml('<html><body/></html>')).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('decodePlist', () => {
  it('decodes a base64 XML file', () => {
    expect(decodePlist(b64(doc('<dict><key>K</key><true/></dict>'))).ok).toBe(true);
  });
  it('reads a file with CRLF line ends and a byte order mark', () => {
    const text = chars(0xef, 0xbb, 0xbf) + doc('<dict>\r\n\t<key>K</key>\r\n\t<false/>\r\n</dict>');
    const r = decodePlist(b64(text));
    if (!r.ok || r.root.kind !== 'dict') throw new Error('no dict');
    expect(r.root.entries).toEqual([['K', { kind: 'bool', value: false }]]);
  });
  it('names files it does not read', () => {
    expect(decodePlist(b64('bplist00' + chars(1, 2)))).toEqual({ ok: false, reason: 'binary' });
    expect(decodePlist(b64('0' + chars(0x82, 5, 0) + 'signed'))).toEqual({ ok: false, reason: 'signed' });
    expect(decodePlist('')).toEqual({ ok: false, reason: 'empty' });
    expect(decodePlist(null)).toEqual({ ok: false, reason: 'empty' });
    expect(decodePlist('###')).toEqual({ ok: false, reason: 'invalid' });
  });
});
