import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/core/csv';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import type { Status } from '../src/core/types';
import { set, src } from './device-setting';

describe('toCsv', () => {
  it('writes a header and one line per setting', async () => {
    const m = await buildModel(await fixtureRaw());
    const lines = toCsv(m.settings).split('\r\n');
    expect(lines[0]).toBe('Scope,Category,Setting,Value,Outcome,Status,Profiles');
    expect(lines).toHaveLength(8);
    expect(lines).toContain('device,Defender,Allow Archive Scanning,Conflict: Allowed | Not allowed,Conflict,Error,Contoso Defender baseline; Contoso Defender strict');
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
  it('writes the status in the words the panel uses', () => {
    const status = (reported: Status) => toCsv([set('k', 'On', { reported })]).split('\r\n')[1].split(',')[5];
    expect([status('NotReported'), status('NotApplicable'), status('Unknown(8)')]).toEqual(['Not reported', 'Not applicable', 'No status in Intune (8)']);
  });
  it('names the values of a conflict, in the order of the profiles', () => {
    const s = set('k', 'Conflict', { outcome: 'Conflict' }, [src('p1', '0'), src('p2', '10')]);
    expect(toCsv([s]).split('\r\n')[1]).toBe('device,Contoso,k,Conflict: 0 | 10,Conflict,Succeeded,Contoso p1; Contoso p2');
  });
});
