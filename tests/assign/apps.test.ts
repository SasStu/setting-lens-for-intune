import { describe, expect, it } from 'vitest';
import { appsSource, installState } from '../../src/assign/apps';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

const load = async (opts: { deny?: RegExp; user?: boolean } = {}) => {
  const { graph, calls } = fixtureGraph(opts);
  const ctx = fixtureContext(graph, 'windows', { user: opts.user });
  return { data: await appsSource.load(ctx, () => {}), calls, ctx };
};

describe('apps', () => {
  it('lists the Windows apps with intent, resolution and install state', async () => {
    const { data } = await load();
    expect(data.items.map((i) => [i.name, i.intent, i.resolution, i.state.label, i.state.tone])).toEqual([
      ['7-Zip', 'Required', 'Applies', 'Failed', 'err'],
      ['Company Portal', 'Required', 'Applies', 'Installed', 'ok'],
      ['Contoso CAD', 'Required', 'FilteredOut', 'Not reported', 'na'],
      ['Notepad++', 'Available', 'Applies', 'Available', 'na'],
      ['Old VPN client', 'Uninstall', 'Applies', 'Not installed', 'ok'],
    ]);
    expect(data.incomplete).toEqual([]);
  });
  it('keeps the type label and the version, and reads more when opened', async () => {
    const { data } = await load();
    const zip = data.items.find((i) => i.id === 'app-7z');
    expect([zip?.typeLabel, zip?.more, zip?.detail]).toEqual(['Win32 app', 'appRelationships', [{ name: 'Version', value: '24.08' }]]);
  });
  it('reads dependencies and supersedence when an app is opened, cached by its last change', async () => {
    const { data, ctx, calls } = await load();
    const zip = data.items.find((i) => i.id === 'app-7z')!;
    const rows = await appsSource.more!(ctx, zip);
    expect(rows.map((r) => `${r.name}: ${r.value}`)).toEqual(['Depends on: Contoso runtime (installs automatically)', 'Supersedes: 7-Zip 22 (update)']);
    await appsSource.more!(ctx, zip);
    expect(calls.filter((c) => c.includes('/relationships'))).toHaveLength(1);
  });
  it('reads the state of the user on this device', async () => {
    const { calls } = await load();
    expect(calls).toContain('GET /users/33333333-3333-4333-8333-333333333333/mobileAppIntentAndStates/11111111-1111-4111-8111-111111111111');
  });
  it('without a primary user lists the apps as not reported and says why', async () => {
    const { data, calls } = await load({ user: false });
    expect(data.items.find((i) => i.id === 'app-cp')?.state.label).toBe('Not reported');
    expect(calls.some((c) => c.includes('mobileAppIntentAndStates'))).toBe(false);
    expect(data.incomplete).toEqual([expect.stringContaining('needs a primary user')]);
  });
  it('keeps the apps when the install state fails, and says so', async () => {
    const { data } = await load({ deny: /mobileAppIntentAndStates/ });
    expect(data.items.find((i) => i.id === 'app-cp')?.state.label).toBe('Not reported');
    expect(data.incomplete).toEqual([expect.stringContaining('App install state could not be read')]);
  });
  it('maps install states by intent', () => {
    expect(installState(undefined, 'Available')).toEqual({ label: 'Available', tone: 'na' });
    expect(installState('unknown', 'Available')).toEqual({ label: 'Available', tone: 'na' });
    expect(installState('unknown', 'Required')).toBeNull();
    expect(installState('installed', 'Uninstall')).toEqual({ label: 'Installed', tone: 'warn' });
    expect(installState('pendingInstall', 'Required')).toEqual({ label: 'Pending install', tone: 'na' });
    expect(installState('uninstallFailed', 'Uninstall')).toEqual({ label: 'Uninstall failed', tone: 'err' });
  });
});
