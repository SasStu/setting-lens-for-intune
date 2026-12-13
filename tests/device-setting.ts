// Made-up settings for the device comparison tests.
import type { Setting, Source } from '../src/core/types';

export const src = (profileId: string, value: string, over: Partial<Source> = {}): Source => ({
  profileId, profileName: `Contoso ${profileId}`, profileType: 'SettingsCatalog', resolution: 'Applies', resolutionGap: false,
  via: ['Contoso Devices'], displayValue: value, rawValue: value, reported: [], reportedSummary: 'Succeeded', ...over,
});
export const set = (key: string, value: string, over: Partial<Setting> = {}, sources: Source[] = [src('p1', value)]): Setting => ({
  key, parentKey: null, scope: 'device', displayName: key, categoryPath: ['Contoso'], outcome: 'Single', reported: 'Succeeded',
  effectiveValue: value, sources, ...over,
});
