// @vitest-environment jsdom
// Antivirus exclusions of several policies: Intune merges them into one list.
import { describe, expect, it } from 'vitest';
import { compareSetting } from '../src/core/device';
import { withUnreportedConflicts } from '../src/core/filter';
import { buildModel } from '../src/core/model';
import type { CatalogPolicy, Setting } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { set } from './device-setting';

const T = '#microsoft.graph.deviceManagementConfiguration';
const ANTIVIRUS = 'endpointSecurityAntivirus';
const policy = (id: string, name: 'ExcludedPaths' | 'ExcludedExtensions' | 'ExcludedProcesses' | 'Other', values: string[], family = ANTIVIRUS): CatalogPolicy => {
  const def = `device_vendor_msft_policy_config_defender_${name.toLowerCase()}`;
  return {
    id, name: `Contoso ${id}`, platforms: 'windows10', technologies: 'mdm,microsoftSense', templateReference: { templateId: 't', templateFamily: family },
    lastModifiedDateTime: '2026-12-01T00:00:00Z', assignments: [{ target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget' } }],
    settings: [{
      settingInstance: { '@odata.type': `${T}SimpleSettingCollectionInstance`, settingDefinitionId: def, simpleSettingCollectionValue: values.map((value) => ({ value })) },
      settingDefinitions: [{ id: def, displayName: name, baseUri: './Device/Vendor/MSFT/Policy', offsetUri: `/Config/Defender/${name}` }],
    }],
  } as never;
};
const KEY = (name: string) => `./Device/Vendor/MSFT/Policy/Config/Defender/${name}`;
/** status: Intune's result for the setting itself, per policy id (2 succeeded, 6 conflict). */
async function model(policies: CatalogPolicy[], status: Record<string, number> = {}): Promise<Setting[]> {
  const raw = await fixtureRaw();
  raw.catalogPolicies.push(...policies);
  const base = raw.policyReport[0];
  for (const p of policies) raw.policyReport.push({ ...base, PolicyId: p.id, PolicyName: p.name });
  const probe = await buildModel(raw);
  const { settingIdHash } = await import('../src/core/hash');
  for (const p of policies) if (status[p.id] !== undefined) {
    raw.settingReports[p.id] = [{ SettingId: await settingIdHash(p.settings![0].settingInstance.settingDefinitionId), SettingName: 'x', SettingStatus: status[p.id], ErrorCode: 0, UserId: null }] as never;
  }
  return Object.keys(status).length ? (await buildModel(raw)).settings : probe.settings;
}
const find = (s: Setting[], name: string) => s.find((x) => x.key === KEY(name))!;

describe('antivirus exclusions from several policies', () => {
  it.each(['ExcludedPaths', 'ExcludedExtensions', 'ExcludedProcesses'] as const)('%s of an Antivirus and an Antivirus exclusions policy are one list', async (name) => {
    const s = find(await model([policy('av', name, ['one', 'two']), policy('ex', name, ['TWO', 'three'])]), name);
    expect(s).toMatchObject({ outcome: 'Merged', effectiveValue: 'one; two; three' });
    expect(s.unreportedConflict).toBeUndefined();
    expect(s.sources.map((x) => x.displayValue)).toEqual(['one; two', 'TWO; three']);
  });
  it('are no conflict while not reported settings are shown either', async () => {
    const all = withUnreportedConflicts(await model([policy('av', 'ExcludedPaths', ['one']), policy('ex', 'ExcludedPaths', ['two'])]), { showNotReported: true } as never);
    expect(find(all, 'ExcludedPaths').outcome).toBe('Merged');
  });
  it('the same list twice stays a duplicate, in any order', async () => {
    expect(find(await model([policy('av', 'ExcludedPaths', ['one']), policy('ex', 'ExcludedPaths', ['one'])]), 'ExcludedPaths').outcome).toBe('Duplicate');
    expect(find(await model([policy('av', 'ExcludedPaths', ['one', 'two']), policy('ex', 'ExcludedPaths', ['two', 'one'])]), 'ExcludedPaths').outcome).toBe('Duplicate');
  });
  it('other Defender lists still conflict', async () => {
    expect(find(await model([policy('av', 'Other', ['one']), policy('ex', 'Other', ['two'])]), 'Other').outcome).toBe('Conflict');
  });
});

describe('exclusions of a profile type Microsoft does not name', () => {
  const both = [policy('av', 'ExcludedPaths', ['one']), policy('sc', 'ExcludedPaths', ['two'], 'none')];
  it('merge when Intune reports the setting as succeeded in every policy', async () => {
    expect(find(await model(both, { av: 2, sc: 2 }), 'ExcludedPaths')).toMatchObject({ outcome: 'Merged', effectiveValue: 'one; two' });
  });
  it('stay a conflict when Intune reports one, or nothing for the setting itself', async () => {
    expect(find(await model(both, { av: 6, sc: 6 }), 'ExcludedPaths').outcome).toBe('Conflict');
    expect(find(await model(both), 'ExcludedPaths').outcome).toBe('Conflict');
  });
});

describe('comparing merged exclusions between devices', () => {
  const s = (value: string) => set(KEY('ExcludedPaths'), value);
  it('ignores the order and the case', () => expect(compareSetting(s('C:\\One; C:\\Two'), s('c:\\two; c:\\one')).label).toBe('same'));
  it('tells a missing entry', () => expect(compareSetting(s('C:\\One; C:\\Two'), s('C:\\One')).label).toBe('different'));
});
