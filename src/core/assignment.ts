import type { Assignment, FilterResult, ResolutionResult, Scope, ViaEntry } from './types';

const ALL_DEVICES = '#microsoft.graph.allDevicesAssignmentTarget';
const ALL_USERS = '#microsoft.graph.allLicensedUsersAssignmentTarget';
const EXCLUSION = '#microsoft.graph.exclusionGroupAssignmentTarget';

/** The include and exclude entries that reach the device or its user, one per kind (device or user). */
function targets(assignments: Assignment[], deviceGroupIds: Set<string>, userGroupIds: Set<string>, hasUser: boolean): { includes: ViaEntry[]; excludes: ViaEntry[] } {
  const includes: ViaEntry[] = [];
  const excludes: ViaEntry[] = [];
  for (const a of assignments) {
    const t = a?.target;
    if (!t) continue;
    const type = t['@odata.type'];
    const kinds: Scope[] = [];
    if (type === ALL_DEVICES) kinds.push('device');
    else if (type === ALL_USERS) { if (hasUser) kinds.push('user'); }
    else {
      if (t.groupId && deviceGroupIds.has(t.groupId)) kinds.push('device');
      if (t.groupId && hasUser && userGroupIds.has(t.groupId)) kinds.push('user');
    }
    for (const kind of kinds) {
      const entry: ViaEntry = {
        kind,
        type,
        groupId: t.groupId ?? null,
        filterId: t.deviceAndAppManagementAssignmentFilterId ?? null,
        filterType: t.deviceAndAppManagementAssignmentFilterType ?? null,
        filterResult: null,
      };
      (type === EXCLUSION ? excludes : includes).push(entry);
    }
  }
  return { includes, excludes };
}

/** The kinds (device, user) through which the assignments reach the device, after exclusion groups and before filters. */
export function reachingKinds(assignments: Assignment[], deviceGroupIds: Set<string>, userGroupIds: Set<string>, hasUser: boolean): Set<Scope> {
  const { includes, excludes } = targets(assignments, deviceGroupIds, userGroupIds, hasUser);
  const excluded = new Set(excludes.map((e) => e.kind));
  return new Set(includes.map((i) => i.kind).filter((k) => !excluded.has(k)));
}

export function resolveAssignment(
  assignments: Assignment[],
  deviceGroupIds: Set<string>,
  userGroupIds: Set<string>,
  hasUser: boolean,
  filterResults: Map<string, FilterResult> = new Map(),
): ResolutionResult {
  const { includes, excludes } = targets(assignments, deviceGroupIds, userGroupIds, hasUser);

  if (includes.length === 0) return { state: 'NotTargeted', reason: 'No assignment targets this device or its user.', via: [] };

  const excludedKinds = new Set(excludes.map((e) => e.kind));
  const remaining = includes.filter((i) => !excludedKinds.has(i.kind));
  if (remaining.length === 0) return { state: 'Excluded', reason: `Excluded through group ${excludes[0].groupId}.`, via: excludes };

  // Filter modes across the assignments that reach the device, as Intune applies them: Exclude wins over no filter, and no
  // filter wins over Include; filters of one mode combine with OR. An exclude filter decides on its own, the other
  // assignments are then not evaluated. (learn.microsoft.com/intune/fundamentals/filters/troubleshoot, "Filter mode")
  const mode = (i: ViaEntry) => (!i.filterId || !i.filterType || i.filterType === 'none' ? 'none' : i.filterType);
  for (const i of remaining) if (mode(i) !== 'none') i.filterResult = filterResults.get(i.filterId!) ?? 'unknown';
  const mixed: ResolutionResult = { state: 'Uncertain', reason: 'Mixes user and device groups in include and exclude. Intune does not evaluate this combination.', via: [] };

  // Several include filters add up, so one that does not match is overruled only by another mode. Intune often does not
  // evaluate an overruled filter ("Not evaluated"), so a missing result counts too: the filter has no effect either way.
  const ignored = (by: 'noFilter' | 'exclude'): Pick<ResolutionResult, 'overruled'> => {
    const via = remaining.filter((i) => mode(i) === 'include' && i.filterResult !== 'match');
    return via.length > 0 ? { overruled: { by, via } } : {};
  };

  const byExclude = remaining.filter((i) => mode(i) === 'exclude');
  if (byExclude.length > 0) {
    const hit = byExclude.filter((i) => i.filterResult === 'match');
    if (hit.length > 0) {
      const blocked = remaining.filter((i) => mode(i) === 'none' || (mode(i) === 'include' && i.filterResult !== 'notMatch'));
      return { state: 'FilteredOut', reason: 'An exclude filter matches the device, and Intune lets it win over the other assignments.', via: hit, ...(blocked.length > 0 ? { overruled: { by: 'blocked', via: blocked } } : {}) };
    }
    const open = byExclude.filter((i) => i.filterResult === 'unknown');
    if (open.length > 0) return { state: 'Uncertain', reason: 'The exclude filter result is unknown, and Intune lets an exclude filter decide over the other assignments.', via: open };
    if (excludes.length > 0) return { ...mixed, via: byExclude };
    return { state: 'Applies', reason: 'Assigned. No exclude filter matches the device.', via: byExclude, ...ignored('exclude') };
  }

  const plain = remaining.filter((i) => mode(i) === 'none');
  const byInclude = remaining.filter((i) => mode(i) === 'include');
  const definite = plain.length > 0 ? plain : byInclude.filter((i) => i.filterResult === 'match');
  const unknown = plain.length > 0 ? [] : byInclude.filter((i) => i.filterResult === 'unknown');
  const kept = [...definite, ...unknown];
  if (kept.length === 0) return { state: 'FilteredOut', reason: 'Every matching assignment is removed by its assignment filter.', via: remaining };
  if (excludes.length > 0) return { ...mixed, via: kept };
  if (definite.length === 0) return { state: 'Uncertain', reason: 'The assignment filter result is unknown.', via: kept };
  return { state: 'Applies', reason: 'Assigned.', via: definite, ...(plain.length > 0 ? ignored('noFilter') : {}) };
}
