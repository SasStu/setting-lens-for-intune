import { APP_PROTECTION_ROOT, APPS_SCOPE } from '../core/constants';
import { propertySettingRows } from '../core/generic';
import type { PlatformId } from '../core/platform';
import type { Assignment, Setting } from '../core/types';
import { complianceState } from './compliance';
import { byName, listed, makeItem, message, resolveFor, type AssignContext, note } from './context';
import { appConfigStatuses, appRegistrations, mamBody, mamPolicies, MDM_APP_CONFIGS } from './endpoints';
import { itemSettings } from './settings';
import type { SectionSource } from './sections';
import type { AssignmentItem, ItemState } from './types';

interface Policy { '@odata.type'?: string; id: string; displayName: string; lastModifiedDateTime?: string; assignments?: Assignment[] }
interface Registration { azureADDeviceId?: string; deviceName?: string; appIdentifier?: { bundleId?: string; packageId?: string; windowsAppId?: string }; appliedPolicies?: { id: string }[] }
interface ConfigStatus { id?: string; status?: string; lastReportedDateTime?: string }

/** The collections are typed, so their entries need not carry @odata.type; the link needs it. */
const MAM: Record<PlatformId, { collection: string; typeLabel: string; odataType: string }[]> = {
  ios: [{ collection: 'iosManagedAppProtections', typeLabel: 'App protection', odataType: '#microsoft.graph.iosManagedAppProtection' }, { collection: 'targetedManagedAppConfigurations', typeLabel: 'App configuration (managed apps)', odataType: '#microsoft.graph.targetedManagedAppConfiguration' }],
  android: [{ collection: 'androidManagedAppProtections', typeLabel: 'App protection', odataType: '#microsoft.graph.androidManagedAppProtection' }, { collection: 'targetedManagedAppConfigurations', typeLabel: 'App configuration (managed apps)', odataType: '#microsoft.graph.targetedManagedAppConfiguration' }],
  windows: [{ collection: 'windowsManagedAppProtections', typeLabel: 'App protection', odataType: '#microsoft.graph.windowsManagedAppProtection' }],
  macos: [], linux: [],
};
const MDM_CONFIG_TYPE: Partial<Record<PlatformId, RegExp>> = { ios: /^#microsoft\.graph\.ios/i, android: /^#microsoft\.graph\.android/i };
/** The policy's properties for the Settings tab; the targeted apps and deployment counts are not settings. */
async function policyRows(ctx: AssignContext, collection: string, p: Policy, incomplete: string[]) {
  try {
    const body = await ctx.cache.versioned(`mam:${p.id}`, p.lastModifiedDateTime, () => ctx.graph.get<Record<string, unknown>>(mamBody(collection, p.id)));
    const { apps: _a, deploymentSummary: _d, deployedAppCount: _c, ...props } = body;
    return propertySettingRows(props, `mam:${p.id}`, [APP_PROTECTION_ROOT, p.displayName]);
  } catch (e) {
    note(incomplete, `Settings of ${p.displayName} could not be read`, e);
    return [];
  }
}

const appName = (r: Registration) => r.appIdentifier?.bundleId ?? r.appIdentifier?.packageId ?? r.appIdentifier?.windowsAppId ?? 'app';

export const appProtectionSource: SectionSource = {
  id: 'appProtection', title: 'App protection', scopes: [APPS_SCOPE], platforms: ['windows', 'ios', 'android'],
  async load(ctx, progress) {
    const incomplete: string[] = [];
    const items: AssignmentItem[] = [];
    const mdmType = MDM_CONFIG_TYPE[ctx.platform.id];
    if (mdmType) {
      progress('Reading app configuration for managed devices');
      const configs = (await ctx.graph.getAll<Policy>(MDM_APP_CONFIGS)
        .catch((e) => { note(incomplete, `App configuration policies could not be read`, e); return [] as Policy[]; }))
        .filter((c) => mdmType.test(c['@odata.type'] ?? ''));
      for (const c of configs) {
        const r = await resolveFor(ctx, c.assignments ?? [], c.id, incomplete);
        if (r.resolution === 'NotTargeted') continue;
        const statuses = await ctx.graph.getAll<ConfigStatus>(appConfigStatuses(c.id))
          .catch((e) => { note(incomplete, `Status of ${c.displayName} could not be read`, e); return [] as ConfigStatus[]; });
        // The row id is <accountId>_<configId>_<managedDeviceId>; device names repeat (checked).
        const st = statuses.find((s) => s.id?.toLowerCase().endsWith(`_${ctx.deviceId.toLowerCase()}`));
        items.push(makeItem('appProtection', { id: c.id, name: c.displayName, typeLabel: 'App configuration (managed devices)' }, r, st ? complianceState(st.status) : null,
          { lastReported: st?.lastReportedDateTime ?? null, lastModified: c.lastModifiedDateTime }));
      }
    }
    if (!ctx.user) return { items: items.sort(byName), incomplete, note: 'No primary user. App protection and app configuration for managed apps are assigned to users.' };
    progress('Reading app protection policies');
    const settings: Setting[] = [];
    const regs = (await ctx.graph.getAll<Registration>(appRegistrations(ctx.user.id))
      .catch((e) => { note(incomplete, `App registrations could not be read`, e); return [] as Registration[]; }))
      .filter((r) => !!ctx.device.azureADDeviceId && r.azureADDeviceId?.toLowerCase() === ctx.device.azureADDeviceId.toLowerCase());
    for (const kind of MAM[ctx.platform.id]) {
      const policies = await ctx.graph.getAll<Policy>(mamPolicies(kind.collection))
        .catch((e) => { note(incomplete, `${kind.typeLabel} policies could not be read`, e); return [] as Policy[]; });
      for (const p of policies) {
        const r = await resolveFor(ctx, p.assignments ?? [], p.id, incomplete);
        const applied = regs.filter((x) => x.appliedPolicies?.some((a) => a.id.toLowerCase() === p.id.toLowerCase()));
        if (!listed(r, applied.length > 0)) continue;
        // "Not applied on this device" counts as reported: the panel knows the user's registrations.
        const state: ItemState = applied.length > 0 ? { label: `Applied in ${applied.length} app${applied.length > 1 ? 's' : ''}`, tone: 'ok' } : { label: 'Not applied on this device', tone: 'na' };
        // Applied in an app on this device: the policy's settings apply there; Intune keeps no per-setting state.
        settings.push(...itemSettings(await policyRows(ctx, kind.collection, p, incomplete), { id: p.id, name: p.displayName, resolution: r.resolution, via: r.via }, 'AppProtection',
          () => ({ status: applied.length > 0 ? 'Succeeded' : 'NotApplicable', errorCode: null, fromProfile: true })));
        items.push(makeItem('appProtection', { id: p.id, name: p.displayName, typeLabel: kind.typeLabel }, r, state,
          { detail: applied.map((x) => ({ name: 'App', value: appName(x) })), lastModified: p.lastModifiedDateTime, odataType: p['@odata.type'] ?? kind.odataType }));
      }
    }
    return { items: items.sort(byName), incomplete, settings };
  },
};
