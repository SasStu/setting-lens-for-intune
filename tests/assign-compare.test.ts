import { describe, expect, it } from 'vitest';
import { compareItems, compareProfiles, sectionSide } from '../src/assign/compare';
import type { AssignmentItem, SectionState } from '../src/assign/types';
import type { Profile } from '../src/core/types';

const item = (id: string, over: Partial<AssignmentItem> = {}): AssignmentItem => ({
  id, section: 'apps', typeLabel: 'Win32', name: `Contoso ${id}`, resolution: 'Applies', reason: '', via: ['Contoso Devices'],
  state: { label: 'Installed', tone: 'ok' }, reported: true, gap: false, errorCode: null, lastReported: null, detail: [], ...over,
});
const profile = (id: string, over: Partial<Profile> = {}): Profile => ({
  id, name: `Contoso ${id}`, type: 'SettingsCatalog', resolution: 'Applies', reason: '', via: ['Contoso Devices'],
  reported: [{ context: 'System', userId: null, status: 'Succeeded', lastReported: null }], resolutionGap: false, settingCount: 1, unmatchedResults: [], ...over,
});

describe('compareItems', () => {
  it('Same, Different state, Different resolution, Only on either side', () => {
    const a = [item('same'), item('state'), item('res'), item('onlyA')];
    const b = [item('same'), item('state', { state: { label: 'Failed', tone: 'err' } }), item('res', { resolution: 'FilteredOut' }), item('onlyB')];
    const c = compareItems({ items: a, incomplete: null }, { items: b, incomplete: null });
    expect(['same', 'state', 'res', 'onlyB'].map((id) => c.matches.get(id)?.label)).toEqual(['same', 'differentStatus', 'different', 'onlyB']);
    expect(c.matches.get('state')?.why).toEqual(['state']);
    expect(c.matches.get('res')?.why).toEqual(['resolution']);
    expect(c.onlyA.map((x) => x.id)).toEqual(['onlyA']);
    expect(c.counts).toEqual({ same: 1, different: 1, differentStatus: 1, onlyA: 1, onlyB: 1, notCompared: 0 });
  });
  it('the state counts only when both report one', () => {
    const c = compareItems({ items: [item('x')] , incomplete: null }, { items: [item('x', { reported: false, state: { label: 'Not reported', tone: 'na' } })], incomplete: null });
    expect(c.matches.get('x')?.label).toBe('same');
  });
  it('Not compared when the other side is incomplete', () => {
    const c = compareItems({ items: [item('onlyA')], incomplete: 'Needs permission' }, { items: [item('onlyB')], incomplete: null });
    expect(c.matches.get('onlyB')).toMatchObject({ label: 'notCompared', why: ['Incomplete on the reference device: Needs permission'] });
  });
});

describe('compareProfiles', () => {
  it('compares resolution and reported status by profile id', () => {
    const c = compareProfiles([profile('p1'), profile('p2')], [profile('p1', { resolution: 'FilteredOut' }), profile('p3')], null, null);
    expect([c.matches.get('p1')?.label, c.matches.get('p3')?.label, c.onlyA.map((p) => p.id)]).toEqual(['different', 'onlyB', ['p2']]);
  });
});

describe('sectionSide', () => {
  it('a section that is not ready, or ready with gaps, is incomplete', () => {
    const st = (phase: SectionState['phase'], incomplete: string[] = []): SectionState => ({ phase, data: phase === 'ready' ? { items: [], incomplete } : null, message: 'Needs the delegated permission X.', progress: '' });
    expect(sectionSide(st('ready')).incomplete).toBeNull();
    expect(sectionSide(st('ready', ['Contoso app could not be read'])).incomplete).toBe('Contoso app could not be read');
    expect(sectionSide(st('needsPermission')).incomplete).toBe('Needs the delegated permission X.');
    expect(sectionSide(st('idle')).incomplete).toBe('not loaded yet');
  });
});
