import { describe, expect, it } from 'vitest';
import { findPrivateTraces, isPublic } from '../scripts/public-guard.mjs';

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
