import { describe, expect, it } from 'vitest';
import { compareDevices, compareSetting } from '../src/core/device';
import { buildModel } from '../src/core/model';
import type { Setting, Source } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';

export const src = (profileId: string, value: string, over: Partial<Source> = {}): Source => ({
  profileId, profileName: `Contoso ${profileId}`, profileType: 'SettingsCatalog', resolution: 'Applies', resolutionGap: false,
  via: ['Contoso Devices'], displayValue: value, rawValue: value, reported: [], reportedSummary: 'Succeeded', ...over,
});
export const set = (key: string, value: string, over: Partial<Setting> = {}, sources: Source[] = [src('p1', value)]): Setting => ({
  key, parentKey: null, scope: 'device', displayName: key, categoryPath: ['Contoso'], outcome: 'Single', reported: 'Succeeded',
  effectiveValue: value, sources, ...over,
});

describe('compareSetting', () => {
  it('same value and status: Same, with the reference side', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On'))).toEqual({
      label: 'same', why: [], reference: { value: 'On', status: 'Succeeded', profiles: ['Contoso p1'], via: ['Contoso Devices'] },
    });
  });
  it('a different value: Different because of the value', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'Off'))).toMatchObject({ label: 'different', why: ['value'] });
  });
  it('a different final status: Different because of the status', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On', { reported: 'Error' }))).toMatchObject({ label: 'different', why: ['status'] });
  });
  it('a status still open on one side: only the value counts, and it says so', () => {
    for (const reported of ['NotReported', 'Loading'] as const) {
      expect(compareSetting(set('k', 'On'), set('k', 'On', { reported }))).toMatchObject({ label: 'same', statusOpen: true });
    }
  });
  it('a conflict on one side only: Different', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On', { outcome: 'Conflict' }))).toMatchObject({ label: 'different', why: ['conflict'] });
  });
  it('the same value from another profile: Same, set by another profile', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On', {}, [src('p2', 'On')]))).toMatchObject({ label: 'same', otherProfile: true });
  });
});

describe('compareDevices', () => {
  const a = [set('same', 'On'), set('diff', 'On'), set('onlyA', 'On')];
  const b = [set('same', 'On'), set('diff', 'Off'), set('onlyB', 'On')];

  it('labels every setting of the open device and lists what only the reference has as rows', () => {
    const c = compareDevices({ settings: a, incomplete: null }, { settings: b, incomplete: null });
    expect(c.settings.map((s) => [s.key, s.device?.label])).toEqual([['same', 'same'], ['diff', 'different'], ['onlyB', 'onlyB']]);
    expect(c.rows.map((s) => [s.key, s.device?.label, s.referenceRow])).toEqual([['onlyA', 'onlyA', true]]);
    expect(c.counts).toEqual({ same: 1, different: 1, onlyA: 1, onlyB: 1, notCompared: 0 });
  });
  it('never says Only on when the other side is incomplete', () => {
    const c = compareDevices({ settings: a, incomplete: 'Contoso p9 could not be read' }, { settings: b, incomplete: 'Contoso p8 could not be read' });
    expect(c.settings.find((s) => s.key === 'onlyB')?.device).toMatchObject({ label: 'notCompared', why: ['Incomplete on the reference device: Contoso p9 could not be read'] });
    expect(c.rows[0].device).toMatchObject({ label: 'notCompared', why: ['Incomplete on this device: Contoso p8 could not be read'] });
    expect(c.settings.find((s) => s.key === 'diff')?.device?.label).toBe('different');
  });
  it('Linux scripts match through the profile id in their key', () => {
    const c = compareDevices({ settings: [set('script@p1', 'x')], incomplete: null }, { settings: [set('script@p2', 'x')], incomplete: null });
    expect([c.settings[0].device?.label, c.rows[0].device?.label]).toEqual(['onlyB', 'onlyA']);
  });
  it('a row keeps its parent when the open device has the parent', () => {
    const child = set('child', '1', { parentKey: 'same' });
    const c = compareDevices({ settings: [...a, child], incomplete: null }, { settings: b, incomplete: null });
    expect(c.rows.find((s) => s.key === 'child')?.parentKey).toBe('same');
  });
});

it('a device compared with itself is Same everywhere', async () => {
  const m = await buildModel(await fixtureRaw());
  const c = compareDevices({ settings: m.settings, incomplete: null }, { settings: m.settings, incomplete: null });
  expect(c.counts).toEqual({ same: m.settings.length, different: 0, onlyA: 0, onlyB: 0, notCompared: 0 });
  expect(c.rows).toEqual([]);
});
