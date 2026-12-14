import { describe, expect, it } from 'vitest';
import { compareDevices, compareSetting } from '../src/core/device';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { set, src } from './device-setting';

describe('compareSetting', () => {
  it('same value and status: Same, with the reference side', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On'))).toEqual({
      label: 'same', why: [], reference: { value: 'On', status: 'Succeeded', profiles: ['Contoso p1'], via: ['Contoso Devices'] },
    });
  });
  it('a different value: Different because of the value', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'Off'))).toMatchObject({ label: 'different', why: ['value'] });
  });
  it('only a different final status: Different status', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'On', { reported: 'Error' }))).toMatchObject({ label: 'differentStatus', why: ['status'] });
  });
  it('a different value and status: Different, not Different status', () => {
    expect(compareSetting(set('k', 'On'), set('k', 'Off', { reported: 'Error' }))).toMatchObject({ label: 'different', why: ['value', 'status'] });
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

describe('secret values', () => {
  it('never compares a secret: the masked value says nothing about the secret behind it', () => {
    const masked = compareSetting(set('k', '***'), set('k', '***'));
    expect(masked).toMatchObject({ label: 'notCompared', why: ['The value is secret, so it is not compared.'] });
    expect(masked.reference?.value).toBe('***');
    expect(compareSetting(set('k', 'Contoso', {}, [src('p1', '***', { values: ['***'] })]), set('k', 'Contoso')).label).toBe('notCompared');
  });
});

describe('compareDevices', () => {
  const a = [set('same', 'On'), set('diff', 'On'), set('onlyA', 'On')];
  const b = [set('same', 'On'), set('diff', 'Off'), set('onlyB', 'On')];

  it('labels every setting of the open device and lists what only the reference has as rows', () => {
    const c = compareDevices({ settings: a, incomplete: null }, { settings: b, incomplete: null });
    expect(c.settings.map((s) => [s.key, s.device?.label])).toEqual([['same', 'same'], ['diff', 'different'], ['onlyB', 'onlyB']]);
    expect(c.rows.map((s) => [s.key, s.device?.label, s.referenceRow])).toEqual([['onlyA', 'onlyA', true]]);
    expect(c.counts).toEqual({ same: 1, different: 1, differentStatus: 0, onlyA: 1, onlyB: 1, notCompared: 0 });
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

it('a device compared with itself is Same everywhere, but for its secrets', async () => {
  const m = await buildModel(await fixtureRaw());
  const c = compareDevices({ settings: m.settings, incomplete: null }, { settings: m.settings, incomplete: null });
  const secrets = m.settings.filter((s) => s.effectiveValue === '***').length;
  expect(secrets).toBeGreaterThan(0);
  expect(c.counts).toEqual({ same: m.settings.length - secrets, different: 0, differentStatus: 0, onlyA: 0, onlyB: 0, notCompared: secrets });
  expect(c.rows).toEqual([]);
});
