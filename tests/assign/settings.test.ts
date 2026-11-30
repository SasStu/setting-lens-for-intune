import { describe, expect, it } from 'vitest';
import { itemSettings } from '../../src/assign/settings';
import { initialSections, sectionSettings } from '../../src/assign/sections';
import { COMPLIANCE_ROOT } from '../../src/core/constants';
import { propertySettingRows } from '../../src/core/generic';

const rows = propertySettingRows({ osMinimumVersion: '10.0.26100', bitLockerEnabled: true }, 'compliance:cp-win', [COMPLIANCE_ROOT, 'Contoso Windows compliance']);
const item = { id: 'cp-win', name: 'Contoso Windows compliance', resolution: 'Applies' as const, via: ["Group 'Contoso devices' (device)"] };

describe('itemSettings', () => {
  it('makes one single-source setting per row with its own status', () => {
    const s = itemSettings(rows, item, 'Compliance', (r) => (r.definitionId === 'bitLockerEnabled' ? { status: 'Error', errorCode: 0 } : { status: 'Succeeded', errorCode: null }));
    expect(s.map((x) => [x.displayName, x.effectiveValue, x.reported, x.outcome, x.categoryPath.join(' > ')])).toEqual([
      ['Os minimum version', '10.0.26100', 'Succeeded', 'Single', `${COMPLIANCE_ROOT} > Contoso Windows compliance`],
      ['Bit locker enabled', 'true', 'Error', 'Single', `${COMPLIANCE_ROOT} > Contoso Windows compliance`],
    ]);
    expect(s[0].sources[0]).toMatchObject({ profileId: 'cp-win', profileName: 'Contoso Windows compliance', profileType: 'Compliance', resolution: 'Applies', via: item.via });
  });
  it('marks a status taken from the policy with the profile badge', () => {
    const s = itemSettings(rows, item, 'Compliance', () => ({ status: 'Succeeded', errorCode: null, fromProfile: true }));
    expect([s[0].reportedFrom, s[0].sources[0].statusFrom]).toEqual(['profile', 'profile']);
  });
});

describe('sectionSettings', () => {
  it('collects the settings of ready sections only', () => {
    const states = initialSections();
    const settings = itemSettings(rows, item, 'Compliance', () => ({ status: 'Succeeded', errorCode: null }));
    states.compliance = { phase: 'ready', data: { items: [], incomplete: [], settings }, message: '', progress: '' };
    states.apps = { phase: 'loading', data: { items: [], incomplete: [], settings }, message: '', progress: '' };
    expect(sectionSettings(states)).toHaveLength(2);
  });
});
