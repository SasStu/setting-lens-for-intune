import { describe, expect, it } from 'vitest';
import { appProtectionSource } from '../../src/assign/appProtection';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

const load = async (platform: 'ios' | 'android' = 'ios', user = true) => {
  const { graph } = fixtureGraph();
  return appProtectionSource.load(fixtureContext(graph, platform, { user }), () => {});
};

describe('app protection', () => {
  it('lists the platform policies for the primary user with the apps on this device that applied them', async () => {
    const data = await load();
    expect(data.items.map((i) => [i.name, i.typeLabel, i.state.label, i.state.tone])).toEqual([
      ['Contoso iOS app config', 'App configuration (managed devices)', 'Compliant', 'ok'],
      ['Contoso iOS app protection', 'App protection', 'Applied in 1 app', 'ok'],
      ['Contoso Outlook settings', 'App configuration (managed apps)', 'Applied in 1 app', 'ok'],
    ]);
    expect(data.items[1].detail).toEqual([{ name: 'App', value: 'com.microsoft.office.outlook' }]);
  });
  it('matches the managed device status by the device id in the row id', async () => {
    const data = await load();
    expect(data.items[0].lastReported).toBe('2026-11-24T05:00:00Z');
  });
  it('keeps device-targeted app configuration and says so when there is no primary user', async () => {
    const data = await load('ios', false);
    expect([data.items.map((i) => i.name), data.note]).toEqual([['Contoso iOS app config'], 'No primary user. App protection and app configuration for managed apps are assigned to users.']);
  });
  it('shows no registration on the device as not applied', async () => {
    const data = await load('android');
    expect(data.items.find((i) => i.name === 'Contoso Android app protection')?.state).toEqual({ label: 'Not applied on this device', tone: 'na' });
  });
});

describe('app protection settings for the Settings tab', () => {
  it('lists each policy property under its own branch with the policy state on the device', async () => {
    const data = await load();
    const ios = (data.settings ?? []).filter((s) => s.categoryPath.join(' > ') === 'App protection > Contoso iOS app protection');
    expect(ios.map((s) => [s.displayName, s.effectiveValue, s.reported, s.reportedFrom])).toEqual([
      ['Pin required', 'true', 'Succeeded', 'profile'],
      ['Minimum pin length', '6', 'Succeeded', 'profile'],
    ]);
    expect((data.settings ?? []).some((s) => s.categoryPath[1] === 'Contoso Outlook settings' && s.effectiveValue === 'com.microsoft.outlook.Mail.FocusedInbox')).toBe(true);
  });
  it('shows a policy not applied on this device as not applicable', async () => {
    const data = await load('android');
    expect((data.settings ?? []).find((s) => s.categoryPath[1] === 'Contoso Android app protection')).toMatchObject({ reported: 'NotApplicable' });
  });
  it('has no settings without a primary user', async () => {
    expect((await load('ios', false)).settings ?? []).toEqual([]);
  });
});
