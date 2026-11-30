import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/core/csv';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';

describe('toCsv', () => {
  it('writes a header and one line per setting', async () => {
    const m = await buildModel(await fixtureRaw());
    const lines = toCsv(m.settings).split('\r\n');
    expect(lines[0]).toBe('Scope,Category,Setting,Value,Outcome,Status,Profiles');
    expect(lines).toHaveLength(8);
    expect(lines).toContain('device,Defender,Allow Archive Scanning,Conflict,Conflict,Error,Contoso Defender baseline; Contoso Defender strict');
  });
  it('names the parent settings of a nested setting, also when the parent is filtered out', async () => {
    const m = await buildModel(await fixtureRaw());
    const child = m.settings.find((s) => s.displayName === 'Recovery Key')!;
    expect(toCsv(m.settings)).toContain(',Require Device Encryption > Recovery Key,');
    expect(toCsv([child], m.settings).split('\r\n')[1]).toContain(',Require Device Encryption > Recovery Key,');
  });
  it('quotes and neutralizes formulas', () => {
    const s = {
      key: 'k', parentKey: null, scope: 'device' as const, displayName: 'Name, with "quotes"', categoryPath: ['A', 'B'],
      outcome: 'Single' as const, reported: 'Succeeded' as const, effectiveValue: '=1+1', sources: [],
    };
    expect(toCsv([s]).split('\r\n')[1]).toBe(`device,A > B,"Name, with ""quotes""",'=1+1,Single,Succeeded,`);
  });
});
