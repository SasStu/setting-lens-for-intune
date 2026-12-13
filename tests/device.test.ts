import { describe, expect, it } from 'vitest';
import { compareSetting } from '../src/core/device';
import type { Setting, Source } from '../src/core/types';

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
