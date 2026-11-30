import { describe, expect, it } from 'vitest';
import { enrollmentSource, findDepProfile } from '../../src/assign/enrollment';
import type { GraphLike } from '../../src/collect/collect';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

const load = async (platform: 'windows' | 'ios' = 'windows', deny?: RegExp) => {
  const { graph, calls } = fixtureGraph({ deny });
  return { data: await enrollmentSource.load(fixtureContext(graph, platform), () => {}), calls };
};

describe('enrollment', () => {
  it('marks the winning restriction by priority and what overrules the others', async () => {
    const { data } = await load();
    const rows = data.items.map((i) => [i.name, i.typeLabel, i.state.label, i.state.tone]);
    expect(rows).toContainEqual(['Contoso Windows corporate only', 'Device platform restriction', 'Applies (priority 1)', 'ok']);
    expect(rows).toContainEqual(['All users and all devices', 'Device platform restriction', 'Overruled by Contoso Windows corporate only', 'na']);
    expect(rows).toContainEqual(['All users and all devices', 'Device limit restriction', 'Applies (default)', 'ok']);
    expect(rows).toContainEqual(['Contoso ESP', 'Enrollment status page', 'Applies (priority 1)', 'ok']);
    expect(rows.some(([n]) => n === 'Contoso iOS restriction' || n === 'Windows restore')).toBe(false);
  });
  it('lists the winner first within a type', async () => {
    const { data } = await load();
    expect(data.items.filter((i) => i.typeLabel === 'Device platform restriction').map((i) => i.id)).toEqual(['er-strict', 'er-default']);
  });
  it('shows the Autopilot profile of the device with the status of its record', async () => {
    const { data, calls } = await load();
    expect(data.items.find((i) => i.typeLabel === 'Autopilot profile')).toMatchObject({ name: 'Contoso Autopilot profile', state: { label: 'Assigned', tone: 'ok' } });
    expect(calls.filter((c) => c.includes('windowsAutopilotDeviceIdentities')).every((c) => !c.includes('$select'))).toBe(true);
  });
  it('shows the Apple automated enrollment profile by serial number', async () => {
    const { data } = await load('ios');
    expect(data.items.find((i) => i.typeLabel === 'Automated device enrollment')).toMatchObject({ name: 'Contoso ADE profile' });
  });
  it('says the winner is the current one, not necessarily the one at enrollment', async () => {
    const { data } = await load();
    expect(data.note).toBe('Intune applies enrollment assignments when a device enrolls. Shown is what wins now.');
  });
  it('keeps the restrictions when the Autopilot lookup fails', async () => {
    const { data } = await load('windows', /windowsAutopilotDeviceIdentities/);
    expect(data.items.some((i) => i.typeLabel === 'Autopilot profile')).toBe(false);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.incomplete).toEqual([expect.stringContaining('Autopilot')]);
  });
});

describe('Apple enrollment types', () => {
  it('shows the user-initiated enrollment profile that wins by priority, the default otherwise', async () => {
    const { data } = await load('ios');
    const rows = data.items.filter((i) => i.typeLabel === 'Apple enrollment type').map((i) => [i.name, i.state.label]);
    expect(rows).toEqual([
      ['Contoso account driven enrollment', 'Applies (priority 1)'],
      ['Contoso default enrollment', 'Overruled by Contoso account driven enrollment'],
    ]);
    expect(data.items.find((i) => i.name === 'Contoso account driven enrollment')?.detail).toEqual([{ name: 'Enrollment type', value: 'Account driven user enrollment' }]);
  });
  it('leaves out profiles of another platform and shows none on Windows', async () => {
    expect((await load('ios')).data.items.some((i) => i.name === 'Contoso macOS enrollment')).toBe(false);
    expect((await load('windows')).data.items.some((i) => i.typeLabel === 'Apple enrollment type')).toBe(false);
  });
});

describe('enrollment settings for the Settings tab', () => {
  it('lists the winning enrollment status page and the Autopilot profile, each under its own branch', async () => {
    const { data } = await load();
    const rows = (data.settings ?? []).map((s) => [s.categoryPath.join(' > '), s.displayName, s.effectiveValue, s.reported, s.reportedFrom]);
    expect(rows).toEqual([
      ['Enrollment > Contoso ESP', 'Show installation progress', 'true', 'Succeeded', 'profile'],
      ['Enrollment > Contoso ESP', 'Install progress timeout in minutes', '60', 'Succeeded', 'profile'],
      ['Enrollment > Contoso ESP', 'Selected mobile app ids', 'Company Portal; app-gone', 'Succeeded', 'profile'],
      ['Enrollment > Contoso Autopilot profile', 'Device name template', 'CNT-%SERIAL%', 'Succeeded', 'profile'],
      ['Enrollment > Contoso Autopilot profile', 'Out of box experience setting > User type', 'standard', 'Succeeded', 'profile'],
      ['Enrollment > Contoso Autopilot profile', 'Out of box experience setting > Privacy settings hidden', 'true', 'Succeeded', 'profile'],
    ]);
  });
});

describe('Apple enrollment settings for the Settings tab', () => {
  it('lists the automated device enrollment profile and the winning Apple enrollment type', async () => {
    const { data } = await load('ios');
    const rows = (data.settings ?? []).map((s) => [s.categoryPath.join(' > '), s.displayName, s.effectiveValue]);
    expect(rows).toEqual([
      ['Enrollment > Contoso account driven enrollment', 'Default enrollment type', 'accountDrivenUserEnrollment'],
      ['Enrollment > Contoso ADE profile', 'Supervised mode enabled', 'true'],
      ['Enrollment > Contoso ADE profile', 'Requires user authentication', 'true'],
    ]);
  });
});

describe('automated device enrollment profile', () => {
  const listed = [{ id: 'tok-1_prof-a', displayName: 'A' }, { id: 'PROF-B', displayName: 'B' }];
  it('matches a listed profile by its plain id, without case', () => {
    expect(findDepProfile(listed, 'prof-b')?.displayName).toBe('B');
  });
  it('matches a composite id by its profile part, either way round', () => {
    expect(findDepProfile(listed, 'prof-a')?.displayName).toBe('A');
    expect(findDepProfile([{ id: 'prof-c_tok-1', displayName: 'C' }], 'PROF-C')?.displayName).toBe('C');
  });
  it('finds nothing for an id that is not listed', () => {
    expect(findDepProfile(listed, 'prof')).toBeUndefined();
  });
  it('reads the profile from the token list, never by key', async () => {
    const { data, calls } = await load('ios');
    expect(data.items.find((i) => i.typeLabel === 'Automated device enrollment')).toMatchObject({ id: 'dep-1_ade-1', name: 'Contoso ADE profile' });
    expect(calls).toContain('GETALL /deviceManagement/depOnboardingSettings/dep-1/enrollmentProfiles');
    expect(calls.some((c) => c.startsWith('GET /deviceManagement/depOnboardingSettings/dep-1/enrollmentProfiles/'))).toBe(false);
  });
  it('notes a requested profile that its token does not list', async () => {
    const { graph } = fixtureGraph();
    const other: GraphLike = { ...graph, getAll: async <T>(p: string) => (p.includes('importedAppleDeviceIdentities')
      ? [{ id: 'imp-1', serialNumber: fixtureContext(graph, 'ios').device.serialNumber, requestedEnrollmentProfileId: 'missing-1' }] as T[]
      : graph.getAll<T>(p)) };
    const data = await enrollmentSource.load(fixtureContext(other, 'ios'), () => {});
    expect(data.items.some((i) => i.typeLabel === 'Automated device enrollment')).toBe(false);
    expect(data.incomplete).toContain('The automated device enrollment profile missing-1 is not in the enrollment profiles of its token.');
  });
});
