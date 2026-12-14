// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { initialSections } from '../src/assign/sections';
import { initialState, type ViewState } from '../src/panel/state';
import { canPin, comparingReference, deviceComparison, deviceShown, pin, pinAndCompare, queuedCompareDue, referenceChoice, releaseReference, sectionComparison, unpin } from '../src/panel/reference';
import { comparison } from '../src/panel/template';
import { compared } from './reference-case';
import { isUpdateProfile } from '../src/assign/updates';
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
    expect(deviceComparison(state, state.model!.settings)?.counts).toMatchObject({ different: 0, onlyA: 0, onlyB: 0 });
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

describe('pinAndCompare (the orange area)', () => {
  it('pins the loaded device in place of the old reference and chooses the reference', async () => {
    const { state } = await compared();
    state.compareWith = 'template';
    state.filter.baseline = 'different';
    const loaded = state.model!;
    const raw = await fixtureRaw();
    expect(pinAndCompare(state, 'device-b', raw)).toBe(true);
    expect([state.reference?.deviceId, state.reference?.model, state.reference?.raw, state.compareWith, state.filter.baseline]).toEqual(['device-b', loaded, raw, 'reference', 'all']);
  });
  it('changes nothing while the loaded device is still loading', async () => {
    const { state } = await compared();
    const before = state.reference;
    state.progress = 'Loading per-setting status, 1 profile left';
    state.compareWith = 'template';
    expect(pinAndCompare(state, 'device-b', await fixtureRaw())).toBe(false);
    expect([state.reference, state.compareWith]).toEqual([before, 'template']);
  });
});

describe('queuedCompareDue (the orange area clicked while loading)', () => {
  it('is due once the loaded device has fully loaded, with the new device still waiting', async () => {
    const s = await states();
    s.pendingDevice = 'device-c';
    expect(queuedCompareDue(s)).toBe(false);
    s.compareQueued = true;
    s.progress = 'Loading per-setting status, 1 profile left';
    expect(queuedCompareDue(s)).toBe(false);
    s.progress = '';
    expect(queuedCompareDue(s)).toBe(true);
    s.pendingDevice = null;
    expect(queuedCompareDue(s)).toBe(false);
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
    const key = state.model!.settings.find((s) => s.effectiveValue !== '***')!.key;
    const marked = (list: Setting[]) => list.map((s) => (s.key === key ? mark(s) : s));
    state.reference = { ...state.reference!, model: { ...state.reference!.model, settings: marked(state.reference!.model.settings) } };
    state.compareWith = 'reference';
    state.filter = { ...state.filter, showNotReported: true };
    const shown = withUnreportedConflicts(marked(state.model!.settings), state.filter);
    expect(deviceComparison(state, shown)?.settings.find((s) => s.key === key)?.device?.label).toBe('same');
  });
});

describe('sectionComparison', () => {
  it('compares profiles for Configuration and the entries of a loaded section, only while the reference is chosen', async () => {
    const { state } = await compared({}, true);
    const conf = sectionComparison(state, 'configuration')!;
    expect([conf.items, conf.profiles!.counts.same]).toEqual([null, state.model!.profiles.filter((p) => !isUpdateProfile(p)).length]);
    const apps = sectionComparison(state, 'apps')!;
    expect(apps.profiles).toBeNull();
    expect([apps.items!.counts.differentStatus, apps.items!.onlyA.length, apps.referenceLoading]).toEqual([1, 1, false]);
    state.reference!.sections.apps = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    expect(sectionComparison(state, 'apps')!.referenceLoading).toBe(true);
    state.compareWith = 'template';
    expect(sectionComparison(state, 'apps')).toBeNull();
  });
});

describe('comparingReference', () => {
  it('a picked template still compares on the reference device itself and on another platform', async () => {
    const state = await states();
    state.compareWith = 'reference';
    state.template = { ...state.template, picked: 'x', items: [] };
    expect([comparingReference(state), comparison(state, state.model!.settings)]).toEqual([true, null]);
    state.model = state.reference!.model;
    expect(comparingReference(state)).toBe(false);
    expect(comparison(state, state.model.settings)).not.toBeNull();
  });
});
