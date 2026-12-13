// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { initialSections } from '../src/assign/sections';
import { initialState, type ViewState } from '../src/panel/state';
import { deviceComparison, referenceChoice } from '../src/panel/reference';
import { comparison } from '../src/panel/template';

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
