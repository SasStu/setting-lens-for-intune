import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { DEVICE_CHIP, DEVICE_LABEL, deviceCountsLine, deviceMatchText, issueLists, itemMatchText } from '../src/panel/labels';
import { initialState } from '../src/panel/state';

describe('issueLists with turned-off sections', () => {
  it('does not name a turned-off section as not loaded', async () => {
    const m = await buildModel(await fixtureRaw());
    const on = issueLists(m, { ...initialState(), model: m });
    const off = issueLists(m, { ...initialState(), model: m, off: ['apps'] });
    expect(on.notLoaded.map((s) => s.id)).toContain('apps');
    expect(off.notLoaded.map((s) => s.id)).not.toContain('apps');
    expect(off.notLoaded.map((s) => s.id)).toContain('scripts');
  });
});

describe('device labels', () => {
  it('names the labels and counts them', () => {
    expect(DEVICE_LABEL).toEqual({ same: 'Same', different: 'Different', differentStatus: 'Different status', onlyA: 'Only on reference', onlyB: 'Only on this device', notCompared: 'Not compared' });
    expect(deviceCountsLine({ same: 1402, different: 9, differentStatus: 40, onlyA: 12, onlyB: 3, notCompared: 0 })).toBe('Same 1402, Different 9, Different status 40, Only on reference 12, Only on this device 3, Not compared 0.');
  });
  it('says what differs and what the reference has', () => {
    expect(deviceMatchText({ label: 'different', why: ['value', 'status'], reference: { value: 'On', status: 'Succeeded', profiles: ['Contoso Baseline'], via: ['Contoso Devices'] } }))
      .toBe('Different value and status. Reference: On, Succeeded, from Contoso Baseline via Contoso Devices');
    expect(deviceMatchText({ label: 'differentStatus', why: ['status'], reference: { value: 'On', status: 'Succeeded', profiles: ['Contoso Baseline'], via: [] } }))
      .toBe('Different status. Reference: On, Succeeded, from Contoso Baseline');
    expect(itemMatchText({ label: 'differentStatus', why: ['state'], reference: { state: 'Installed', resolution: 'Applies', via: [] } })).toBe('Different state. Reference: Installed, Applies');
    expect(deviceMatchText({ label: 'same', why: [], otherProfile: true, reference: { value: 'On', status: 'Succeeded', profiles: ['Contoso Pilot'], via: [] } }))
      .toBe('Same, set by another profile (Contoso Pilot)');
    expect(deviceMatchText({ label: 'notCompared', why: ['Incomplete on this device: not loaded yet'], reference: null })).toBe('Not compared: Incomplete on this device: not loaded yet');
  });
});

describe('itemMatchText', () => {
  it('says what differs and what the reference has, for profiles and entries', () => {
    expect(itemMatchText({ label: 'different', why: ['state', 'resolution'], reference: { state: 'Required, Installed', resolution: 'FilteredOut', via: ['Contoso Devices'] } }))
      .toBe('Different state and targeting. Reference: Required, Installed, Filtered out, via Contoso Devices');
    expect(itemMatchText({ label: 'notCompared', why: ['Incomplete on the reference device: not loaded yet'], reference: null })).toBe('Not compared: Incomplete on the reference device: not loaded yet');
    expect(itemMatchText({ label: 'same', why: [], reference: null })).toBe('Same');
  });
});
