import { describe, expect, it } from 'vitest';
import { isUpdateProfile } from '../../src/assign/updates';
import { buildModel } from '../../src/core/model';
import { fixtureRaw } from '../../src/dev/fixture';
import type { Profile } from '../../src/core/types';

const p = (type: Profile['type'], odataType?: string): Profile =>
  ({ id: 'x', name: 'x', type, resolution: 'Applies', reason: '', via: [], reported: [], resolutionGap: false, settingCount: 0, unmatchedResults: [], ...(odataType ? { link: { odataType } } : {}) });

describe('updates section', () => {
  it('takes Windows update policies, update rings and Apple software update', () => {
    expect(isUpdateProfile(p('WindowsUpdate'))).toBe(true);
    expect(isUpdateProfile(p('LegacyTemplate', '#microsoft.graph.windowsUpdateForBusinessConfiguration'))).toBe(true);
    expect(isUpdateProfile(p('LegacyTemplate', '#microsoft.graph.iosUpdateConfiguration'))).toBe(true);
    expect(isUpdateProfile(p('LegacyTemplate', '#microsoft.graph.macOSSoftwareUpdateConfiguration'))).toBe(true);
    expect(isUpdateProfile(p('LegacyTemplate', '#microsoft.graph.windows10GeneralConfiguration'))).toBe(false);
    expect(isUpdateProfile(p('SettingsCatalog'))).toBe(false);
  });
  it('finds the update policies of the legacy fixture', async () => {
    const m = await buildModel(await fixtureRaw({ legacy: true }));
    expect(m.profiles.filter(isUpdateProfile).length).toBeGreaterThan(0);
  });
});
