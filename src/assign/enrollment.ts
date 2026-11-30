import { mapLimit } from '../collect/limit';
import { ENROLLMENT_ROOT, SERVICE_CONFIG_SCOPE } from '../core/constants';
import { label, propertySettingRows } from '../core/generic';
import type { PlatformId } from '../core/platform';
import type { Assignment, Setting, Status } from '../core/types';
import { makeItem, message, resolveFor, type AssignContext, type Resolved, note } from './context';
import { APPLE_ENROLLMENT_TYPES, appName, autopilotBySerial, autopilotProfile, depDevice, depProfiles, DEP_SETTINGS, ENROLLMENT_CONFIGURATIONS } from './endpoints';
import type { SectionSource } from './sections';
import { itemSettings } from './settings';
import type { AssignmentItem, ItemState } from './types';

interface Config { '@odata.type': string; id: string; displayName: string; priority?: number; platformType?: string; assignments?: Assignment[] }
interface AutopilotRecord { id: string; serialNumber?: string; deploymentProfileAssignmentStatus?: string; deploymentProfile?: ({ id: string; displayName: string } & Record<string, unknown>) | null }

/**
 * Settings of an enrollment profile for the Settings tab: its properties, one branch per profile. They applied when the
 * device enrolled and Intune keeps no per-setting state, so they carry the profile's state (assignment settings design).
 */
function profileSettings(obj: Record<string, unknown>, item: { id: string; name: string; resolution: Resolved['resolution']; via: string[] }, state: ItemState, apps?: { id: string; name: string }[]): Setting[] {
  // Not settings: the list's bookkeeping, and the older copy of the out of box settings (outOfBoxExperienceSetting replaces it).
  const { priority: _p, platformType: _t, platform: _f, deviceEnrollmentConfigurationType: _c, outOfBoxExperienceSettings: _o, ...props } = obj;
  const status: Status = state.tone === 'ok' ? 'Succeeded' : state.tone === 'err' ? 'Error' : state.tone === 'na' ? 'NotApplicable' : `Unknown(${state.label})`;
  return itemSettings(propertySettingRows(props, `enrollment:${item.id}`, [ENROLLMENT_ROOT, item.name]), item, 'Enrollment', () => ({ status, errorCode: null, fromProfile: true }),
    (r) => (apps && r.definitionId === 'selectedMobileAppIds' ? { apps } : {}));
}

/** Known configuration types; a platform restriction is also split by its platformType. Others (Windows restore) are left out. */
const TYPES: Record<string, { label: string; platforms: PlatformId[] | 'all' }> = {
  deviceEnrollmentPlatformRestrictionConfiguration: { label: 'Device platform restriction', platforms: 'all' },
  deviceEnrollmentPlatformRestrictionsConfiguration: { label: 'Device type restriction', platforms: 'all' },
  deviceEnrollmentLimitConfiguration: { label: 'Device limit restriction', platforms: 'all' },
  windows10EnrollmentCompletionPageConfiguration: { label: 'Enrollment status page', platforms: ['windows'] },
  deviceEnrollmentWindowsHelloForBusinessConfiguration: { label: 'Windows Hello for Business', platforms: ['windows'] },
};
const PLATFORM_TYPES: Record<PlatformId, string[]> = {
  windows: ['windows'], ios: ['ios'], macos: ['mac', 'macos'], android: ['android', 'androidforwork', 'androidaosp', 'aosp'], linux: ['linux'],
};
const AUTOPILOT: Record<string, ItemState> = {
  assignedInSync: { label: 'Assigned', tone: 'ok' }, assignedOutOfSync: { label: 'Assigned, out of sync', tone: 'warn' }, assignedUnkownSyncState: { label: 'Assigned', tone: 'ok' },
  pending: { label: 'Pending', tone: 'na' }, failed: { label: 'Failed', tone: 'err' }, notAssigned: { label: 'Not assigned', tone: 'na' },
};

const assigned: Resolved = { resolution: 'Applies', reason: "Assigned to this device's record.", via: [] };
const sameSerial = (a: string | undefined, b: string | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

async function autopilot(ctx: AssignContext, incomplete: string[], settings: Setting[]): Promise<AssignmentItem[]> {
  if (!ctx.device.serialNumber) { incomplete.push('The device has no serial number. The Autopilot profile is not shown.'); return []; }
  try {
    const ids = await ctx.graph.getAll<AutopilotRecord>(autopilotBySerial(ctx.device.serialNumber));
    const rec = ids.find((x) => sameSerial(x.serialNumber, ctx.device.serialNumber));
    if (!rec) return [];
    // The list's status can lag ("assignedUnkownSyncState"); the record read by id has the current one (graph notes).
    const full = await ctx.graph.get<AutopilotRecord>(autopilotProfile(rec.id));
    const prof = full.deploymentProfile;
    if (!prof) return [];
    const status = full.deploymentProfileAssignmentStatus ?? rec.deploymentProfileAssignmentStatus ?? '';
    const state = AUTOPILOT[status] ?? { label: status || 'Unknown', tone: 'warn' as const };
    settings.push(...profileSettings(prof, { id: prof.id, name: prof.displayName, resolution: assigned.resolution, via: [] }, state));
    return [makeItem('enrollment', { id: prof.id, name: prof.displayName, typeLabel: 'Autopilot profile' }, assigned, state)];
  } catch (e) {
    note(incomplete, `The Autopilot profile could not be read`, e);
    return [];
  }
}

/**
 * The listed enrollment profile a device's requestedEnrollmentProfileId names: the same id, or a composite id
 * (`<token>_<profile>` or `<profile>_<token>`) that holds it as one part. Ids compare without case.
 */
export function findDepProfile<T extends { id: string }>(profiles: T[], pid: string): T | undefined {
  const want = pid.toLowerCase();
  return profiles.find((p) => {
    const id = p.id.toLowerCase();
    return id === want || id.endsWith(`_${want}`) || id.startsWith(`${want}_`);
  });
}

async function appleEnrollment(ctx: AssignContext, incomplete: string[], settings: Setting[]): Promise<AssignmentItem[]> {
  if (!ctx.device.serialNumber) return [];
  try {
    for (const dep of await ctx.graph.getAll<{ id: string }>(DEP_SETTINGS)) {
      const found = await ctx.graph.getAll<{ serialNumber?: string; requestedEnrollmentProfileId?: string }>(depDevice(dep.id, ctx.device.serialNumber));
      const pid = found.find((x) => sameSerial(x.serialNumber, ctx.device.serialNumber))?.requestedEnrollmentProfileId;
      if (!pid) continue;
      const prof = findDepProfile(await ctx.graph.getAll<{ id: string; displayName: string } & Record<string, unknown>>(depProfiles(dep.id)), pid);
      if (!prof) {
        incomplete.push(`The automated device enrollment profile ${pid} is not in the enrollment profiles of its token.`);
        return [];
      }
      const state: ItemState = { label: 'Assigned', tone: 'ok' };
      settings.push(...profileSettings(prof, { id: prof.id, name: prof.displayName, resolution: assigned.resolution, via: [] }, state));
      return [makeItem('enrollment', { id: prof.id, name: prof.displayName, typeLabel: 'Automated device enrollment' }, assigned, state)];
    }
    return [];
  } catch (e) {
    note(incomplete, `The automated device enrollment profile could not be read`, e);
    return [];
  }
}

/**
 * The enrollment status page names the apps it waits for by id; the panel shows their names where it may read apps
 * (live check), and the id where it may not or the app is gone.
 */
async function withAppNames(ctx: AssignContext, obj: Record<string, unknown>): Promise<{ obj: Record<string, unknown>; apps?: { id: string; name: string }[] }> {
  const ids = Array.isArray(obj.selectedMobileAppIds) ? (obj.selectedMobileAppIds as string[]) : [];
  if (ids.length === 0) return { obj };
  const names = await mapLimit(ids, ctx.concurrency, async (id) => {
    try {
      return (await ctx.graph.get<{ displayName?: string }>(appName(id))).displayName ?? null;
    } catch {
      return null;
    }
  });
  // Only apps that could be read get a link; the others show their id as text.
  const apps = ids.flatMap((id, i) => (names[i] ? [{ id, name: names[i] as string }] : []));
  return { obj: { ...obj, selectedMobileAppIds: ids.map((id, i) => names[i] ?? id) }, apps };
}

/** The lowest positive priority wins; the default (priority 0) only when no other reaches the device. */
const rank = (p = 0) => (p === 0 ? Number.MAX_SAFE_INTEGER : p);

interface AppleEnrollmentType { id: string; displayName: string; priority?: number; platform?: string; defaultEnrollmentType?: string; assignments?: Assignment[] }
const ENROLLMENT_TYPE: Record<string, string> = {
  accountDrivenUserEnrollment: 'Account driven user enrollment', webDeviceEnrollment: 'Web based device enrollment',
  device: 'Device enrollment', user: 'User enrollment with Company Portal',
};

/** Apple enrollment types (user-initiated enrollment) by priority; the default (priority 0, no assignments) covers every user. */
async function appleEnrollmentTypes(ctx: AssignContext, incomplete: string[], settings: Setting[]): Promise<AssignmentItem[]> {
  let list: AppleEnrollmentType[];
  try {
    list = await ctx.graph.getAll<AppleEnrollmentType>(APPLE_ENROLLMENT_TYPES);
  } catch (e) {
    note(incomplete, `Apple enrollment types could not be read`, e);
    return [];
  }
  const mine = list.filter((p) => (p.platform ?? '').toLowerCase() === (ctx.platform.id === 'ios' ? 'ios' : 'macos'));
  const resolved = await Promise.all(mine.map(async (p) => ({
    p, r: !p.priority ? { resolution: 'Applies' as const, reason: 'Default profile: applies to every user that no other profile targets.', via: [] } : await resolveFor(ctx, p.assignments ?? [], p.id, incomplete),
  })));
  resolved.sort((a, b) => rank(a.p.priority) - rank(b.p.priority));
  const reaching = resolved.filter((x) => x.r.resolution === 'Applies' || x.r.resolution === 'Uncertain');
  const winner = reaching[0];
  return resolved.filter((x) => x.r.resolution !== 'NotTargeted').map((x) => {
    const state: ItemState | null = x === winner ? { label: x.p.priority ? `Applies (priority ${x.p.priority})` : 'Applies (default)', tone: 'ok' }
      : reaching.includes(x) ? { label: `Overruled by ${winner.p.displayName}`, tone: 'na' } : null;
    const type = x.p.defaultEnrollmentType;
    if (x === winner && state) settings.push(...profileSettings(x.p as unknown as Record<string, unknown>, { id: x.p.id, name: x.p.displayName, resolution: x.r.resolution, via: x.r.via }, state));
    return makeItem('enrollment', { id: x.p.id, name: x.p.displayName, typeLabel: 'Apple enrollment type' }, x.r, state,
      { detail: type ? [{ name: 'Enrollment type', value: ENROLLMENT_TYPE[type] ?? label(type) }] : [] });
  });
}

export const enrollmentSource: SectionSource = {
  id: 'enrollment', title: 'Enrollment', scopes: [SERVICE_CONFIG_SCOPE], platforms: ['windows', 'ios', 'macos', 'android', 'linux'],
  async load(ctx, progress) {
    const incomplete: string[] = [];
    progress('Reading enrollment configurations');
    const configs = (await ctx.graph.getAll<Config>(ENROLLMENT_CONFIGURATIONS)).filter((c) => {
      const t = TYPES[c['@odata.type'].replace('#microsoft.graph.', '')];
      if (!t || (t.platforms !== 'all' && !t.platforms.includes(ctx.platform.id))) return false;
      return !c.platformType || PLATFORM_TYPES[ctx.platform.id].includes(c.platformType.toLowerCase());
    });
    const resolved = await Promise.all(configs.map(async (c) => ({ c, r: await resolveFor(ctx, c.assignments ?? [], c.id, incomplete) })));
    const slots = new Map<string, typeof resolved>();
    for (const x of resolved) {
      const key = x.c['@odata.type'];
      slots.set(key, [...(slots.get(key) ?? []), x]);
    }
    const items: AssignmentItem[] = [];
    const settings: Setting[] = [];
    for (const [type, list] of slots) {
      const label = TYPES[type.replace('#microsoft.graph.', '')].label;
      list.sort((a, b) => rank(a.c.priority) - rank(b.c.priority));
      const reaching = list.filter((x) => x.r.resolution === 'Applies' || x.r.resolution === 'Uncertain');
      const winner = reaching[0];
      for (const x of list) {
        if (x.r.resolution === 'NotTargeted') continue;
        const state: ItemState | null = x === winner ? { label: x.c.priority ? `Applies (priority ${x.c.priority})` : 'Applies (default)', tone: 'ok' }
          : reaching.includes(x) ? { label: `Overruled by ${winner.c.displayName}`, tone: 'na' } : null;
        // The winning enrollment status page shows its settings; the overruled ones do not apply.
        if (x === winner && state && type.endsWith('windows10EnrollmentCompletionPageConfiguration')) {
          const named = await withAppNames(ctx, x.c as unknown as Record<string, unknown>);
          settings.push(...profileSettings(named.obj, { id: x.c.id, name: x.c.displayName, resolution: x.r.resolution, via: x.r.via }, state, named.apps));
        }
        items.push(makeItem('enrollment', { id: x.c.id, name: x.c.displayName, typeLabel: label }, x.r, state, { odataType: type }));
      }
    }
    if (ctx.platform.id === 'windows') items.push(...await autopilot(ctx, incomplete, settings));
    if (ctx.platform.id === 'ios' || ctx.platform.id === 'macos') items.push(...await appleEnrollmentTypes(ctx, incomplete, settings), ...await appleEnrollment(ctx, incomplete, settings));
    return { items, incomplete, settings, note: 'Intune applies enrollment assignments when a device enrolls. Shown is what wins now.' };
  },
};
