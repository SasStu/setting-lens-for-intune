import type { Assignment, FilterResult, ResolutionResult, Scope, ViaEntry } from './types';

const ALL_DEVICES = '#microsoft.graph.allDevicesAssignmentTarget';
const ALL_USERS = '#microsoft.graph.allLicensedUsersAssignmentTarget';
const EXCLUSION = '#microsoft.graph.exclusionGroupAssignmentTarget';

export function resolveAssignment(
  assignments: Assignment[],
  deviceGroupIds: Set<string>,
  userGroupIds: Set<string>,
  hasUser: boolean,
  filterResults: Map<string, FilterResult> = new Map(),
): ResolutionResult {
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

  if (includes.length === 0) return { state: 'NotTargeted', reason: 'No assignment targets this device or its user.', via: [] };

  const excludedKinds = new Set(excludes.map((e) => e.kind));
  const remaining = includes.filter((i) => !excludedKinds.has(i.kind));
  if (remaining.length === 0) return { state: 'Excluded', reason: `Excluded through group ${excludes[0].groupId}.`, via: excludes };

  const definite: ViaEntry[] = [];
  const unknown: ViaEntry[] = [];
  for (const i of remaining) {
    if (!i.filterId || !i.filterType || i.filterType === 'none') { definite.push(i); continue; }
    const result = filterResults.get(i.filterId) ?? 'unknown';
    i.filterResult = result;
    if (result === 'unknown') { unknown.push(i); continue; }
    if ((i.filterType === 'include' && result === 'match') || (i.filterType === 'exclude' && result === 'notMatch')) definite.push(i);
  }
  const kept = [...definite, ...unknown];
  if (kept.length === 0) return { state: 'FilteredOut', reason: 'Every matching assignment is removed by its assignment filter.', via: remaining };
  if (excludes.length > 0) return { state: 'Uncertain', reason: 'Mixes user and device groups in include and exclude. Intune does not evaluate this combination.', via: kept };
  if (definite.length === 0) return { state: 'Uncertain', reason: 'The assignment filter result is unknown.', via: kept };
  return { state: 'Applies', reason: 'Assigned.', via: definite };
}
