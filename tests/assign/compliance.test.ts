import { describe, expect, it } from 'vitest';
import { complianceSource, settingState } from '../../src/assign/compliance';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

const load = async (deny?: RegExp, platform: 'windows' | 'ios' = 'windows') => {
  const { graph, calls } = fixtureGraph({ deny });
  return { data: await complianceSource.load(fixtureContext(graph, platform), () => {}), calls };
};

describe('compliance', () => {
  it('lists the platform policies by name with their state, the built-in default policy last', async () => {
    const { data } = await load();
    expect(data.items.map((i) => [i.id, i.resolution, i.state.label, i.state.tone])).toEqual([
      ['cp-ex', 'Excluded', 'Not reported', 'na'],
      ['cp-win', 'Applies', 'Not compliant', 'err'],
      ['default-1', 'Applies', 'Compliant', 'ok'],
    ]);
  });
  it('lists the settings of a policy with their state, from the settings report', async () => {
    const { data, calls } = await load();
    expect(data.items.find((i) => i.id === 'cp-win')?.detail).toEqual([
      { name: 'Minimum OS version', value: '10.0.26100', state: { label: 'Compliant', tone: 'ok' }, errorCode: 0 },
      { name: 'Require BitLocker', value: 'Off', state: { label: 'Not compliant', tone: 'err' }, errorCode: 0 },
    ]);
    // Only policies with a state on the device: not the excluded one.
    expect(calls.filter((c) => c.startsWith('REPORT '))).toHaveLength(2);
  });
  it('names the default policy as built in', async () => {
    const { data } = await load();
    expect([data.items[2].typeLabel, data.items[2].reason, data.items[2].detail.map((d) => d.name)]).toEqual(['Built-in', 'Built-in policy: Intune evaluates it for every enrolled device.', ['Is active']]);
  });
  it('leaves out states of policies for another platform', async () => {
    const { data } = await load();
    expect(data.items.some((i) => i.id === 'cp-mac')).toBe(false);
  });
  it('keeps the policies when the device states fail, and says so', async () => {
    const { data } = await load(/deviceCompliancePolicyStates/);
    expect(data.items.map((i) => i.id)).toEqual(['cp-ex', 'cp-win']);
    expect(data.incomplete).toEqual([expect.stringContaining('Compliance state could not be read')]);
  });
  it('keeps the policy state when its settings report fails, and says so', async () => {
    const { data } = await load(/^REPORT /);
    expect(data.items.find((i) => i.id === 'cp-win')?.state.label).toBe('Not compliant');
    expect(data.incomplete).toEqual([expect.stringContaining('Settings of Contoso Windows compliance could not be read'), expect.stringContaining('Settings of Default Device Compliance Policy')]);
  });
  it('reads only the platform of the device', async () => {
    const { data } = await load(undefined, 'ios');
    expect(data.items.map((i) => i.id)).toEqual(['cp-ios', 'default-1']);
  });
  it('maps the report status numbers', () => {
    expect(settingState(4, 'Not compliant')).toEqual({ label: 'Not compliant', tone: 'err' });
    expect(settingState(1, '')).toEqual({ label: 'Not applicable', tone: 'na' });
    expect(settingState(9, 'Something new')).toEqual({ label: 'Something new', tone: 'warn' });
  });
});

describe('compliance settings for the Settings tab', () => {
  const settingsOf = async (platform: 'windows' | 'linux' = 'windows', deny?: RegExp) => {
    const { graph, calls } = fixtureGraph({ deny });
    return { data: await complianceSource.load(fixtureContext(graph, platform), () => {}), calls };
  };
  it('lists each policy property under its own branch with the per-setting state of the report', async () => {
    const { data } = await settingsOf();
    const win = (data.settings ?? []).filter((s) => s.categoryPath[1] === 'Contoso Windows compliance');
    expect(win.map((s) => [s.displayName, s.effectiveValue, s.reported, s.reportedFrom ?? ''])).toEqual([
      ['Os minimum version', '10.0.26100', 'Succeeded', ''],
      ['Bit locker enabled', 'true', 'Error', ''],
    ]);
    expect(win[0].categoryPath[0]).toBe('Compliance policies');
  });
  it('takes the policy state for a setting without a report row, and nothing for a policy without a state', async () => {
    const { data } = await settingsOf();
    expect((data.settings ?? []).find((s) => s.categoryPath[1] === 'Contoso kiosk compliance')).toMatchObject({ reported: 'NotReported', reportedFrom: 'profile' });
  });
  it('lists the default policy settings from its report rows', async () => {
    const { data } = await settingsOf();
    expect((data.settings ?? []).filter((s) => s.categoryPath[1] === 'Default Device Compliance Policy').map((s) => [s.displayName, s.reported])).toEqual([['Is active', 'Succeeded']]);
  });
  it('reads Settings Catalog compliance settings on Linux', async () => {
    const { data } = await settingsOf('linux');
    expect((data.settings ?? []).filter((s) => s.categoryPath[1] === 'Contoso Linux compliance').map((s) => [s.displayName, s.effectiveValue, s.reported, s.reportedFrom])).toEqual([
      ['Minimum password length', '12', 'Succeeded', 'profile'],
    ]);
  });
  it('marks a Settings Catalog policy with the platform of the device, for its admin center link', async () => {
    const { data } = await settingsOf('linux');
    expect(data.items.find((i) => i.id === 'ccp-lin')?.platform).toBe('linux');
  });
  it('caches the policy by its last change', async () => {
    const { graph, calls } = fixtureGraph();
    const ctx = fixtureContext(graph);
    await complianceSource.load(ctx, () => {});
    await complianceSource.load(ctx, () => {});
    expect(calls.filter((c) => c === 'GET /deviceManagement/deviceCompliancePolicies/cp-win')).toHaveLength(1);
  });
  it('keeps the policy when its settings cannot be read, and says so', async () => {
    const { data } = await settingsOf('windows', /^GET \/deviceManagement\/deviceCompliancePolicies\/cp-win$/);
    expect(data.items.some((i) => i.id === 'cp-win')).toBe(true);
    expect(data.incomplete).toEqual([expect.stringContaining('Settings of Contoso Windows compliance could not be read')]);
  });
});
