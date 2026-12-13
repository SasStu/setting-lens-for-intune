// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { initialSections } from '../src/assign/sections';
import { initialState, type ViewState } from '../src/panel/state';
import { canPin, deviceComparison, deviceShown, pin, referenceChoice, releaseReference, unpin } from '../src/panel/reference';
import { comparison } from '../src/panel/template';
import { withUnreportedConflicts } from '../src/core/filter';
import type { Setting } from '../src/core/types';

async function states(platformB: 'windows' | 'macos' = 'windows') {
  const rawA = await fixtureRaw();
  const a = await buildModel(rawA);
  const b = await buildModel(await fixtureRaw({ platform: platformB }));
  const state: ViewState = { ...initialState(), phase: 'ready', model: { ...b, device: { ...b.device, id: 'device-b' } } };
  state.reference = { deviceId: a.device.id, model: a, sections: initialSections(), raw: rawA, loadedAt: null, loading: false, message: '' };
  return state;
}

describe('referenceChoice', () => {
  it('offers the reference for another device of the same platform', async () => {
    expect(referenceChoice(await states())).toBe('ready');
  });
  it('the reference device itself, another platform, nothing pinned', async () => {
    const same = await states();
    same.model = same.reference!.model;
    expect(referenceChoice(same)).toBe('isReference');
    expect(referenceChoice(await states('macos'))).toBe('otherPlatform');
    expect(referenceChoice({ ...(await states()), reference: null })).toBe('none');
  });
});

describe('deviceComparison', () => {
  it('compares only while the reference is chosen, and then no template is compared', async () => {
    const state = await states();
    expect(deviceComparison(state, state.model!.settings)).toBeNull();
    state.compareWith = 'reference';
    expect(deviceComparison(state, state.model!.settings)?.counts.notCompared).toBe(0);
    state.template = { ...state.template, picked: 'x', items: [] };
    expect(comparison(state, state.model!.settings)).toBeNull();
  });
});

describe('pin, unpin, deviceShown', () => {
  it('pins only a device that has fully loaded', async () => {
    const state = await states();
    const raw = state.reference!.raw;
    state.reference = null;
    expect(pin({ ...state, progress: 'Loading per-setting status, 1 profile left' }, 'device-b', raw)).toBe(false);
    expect(pin({ ...state, phase: 'loading' }, 'device-b', raw)).toBe(false);
    expect(pin(state, 'device-b', null)).toBe(false);
    expect(pin(state, 'device-b', raw)).toBe(true);
    expect(state.reference).toMatchObject({ deviceId: 'device-b', model: state.model, loading: false, message: '' });
  });
  it('unpin goes back to the template choice and drops the device filter', async () => {
    const state = await states();
    state.compareWith = 'reference';
    state.filter = { ...state.filter, device: 'different' };
    unpin(state);
    expect([state.reference, state.compareWith, state.filter.device]).toEqual([null, 'template', 'all']);
  });
  it('a new device picks the reference only when it can be compared', async () => {
    const ready = await states();
    deviceShown(ready);
    expect(ready.compareWith).toBe('reference');
    const self = await states();
    self.model = self.reference!.model;
    deviceShown(self);
    expect(self.compareWith).toBe('template');
    const other = await states('macos');
    deviceShown(other);
    expect(other.compareWith).toBe('template');
  });
});

describe('sections of the pinned device', () => {
  it('pins only while no section is loading', async () => {
    const state = await states();
    const raw = state.reference!.raw;
    state.reference = null;
    state.sections = { ...state.sections, apps: { phase: 'loading', data: null, message: '', progress: 'Loading' } };
    expect([canPin(state), pin(state, 'device-b', raw)]).toEqual([false, false]);
  });
  it('a load that stops because another device opens leaves the section idle for the reference', async () => {
    const state = await states();
    state.reference = { ...state.reference!, sections: state.sections };
    state.sections.apps = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    state.sections.scripts = { phase: 'ready', data: { items: [], incomplete: [] }, message: '', progress: '' };
    releaseReference(state);
    expect([state.reference.sections.apps.phase, state.reference.sections.scripts.phase]).toEqual(['idle', 'ready']);
  });
  it('leaves the reference alone when it has its own sections', async () => {
    const state = await states();
    state.sections.apps = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    releaseReference(state);
    expect(state.sections.apps.phase).toBe('loading');
  });
});

describe('deviceComparison with not reported settings shown', () => {
  it('treats a conflict between unreported profiles the same way on both devices', async () => {
    const state = await states();
    const mark = (s: Setting): Setting => ({ ...s, outcome: 'Duplicate', effectiveValue: '90', unreportedConflict: true });
    const key = state.model!.settings[0].key;
    const marked = (list: Setting[]) => list.map((s) => (s.key === key ? mark(s) : s));
    state.reference = { ...state.reference!, model: { ...state.reference!.model, settings: marked(state.reference!.model.settings) } };
    state.compareWith = 'reference';
    state.filter = { ...state.filter, showNotReported: true };
    const shown = withUnreportedConflicts(marked(state.model!.settings), state.filter);
    expect(deviceComparison(state, shown)?.settings.find((s) => s.key === key)?.device?.label).toBe('same');
  });
});
