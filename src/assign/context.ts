import { NeedsConsent } from '../auth/auth';
import type { TenantCache } from '../collect/cache';
import type { GraphLike } from '../collect/collect';
import { evaluateFilters, filterIds } from '../collect/filters';
import { filterResultMap, filterWarning, formatVia } from '../core/aggregate';
import { resolveAssignment } from '../core/assignment';
import { REPORT_CONCURRENCY } from '../core/constants';
import { platformById, type Platform } from '../core/platform';
import type { Assignment, FilterResult, ManagedDevice, Raw, Resolution, User } from '../core/types';
import { NOT_REPORTED, type AssignmentItem, type ItemState, type SectionId } from './types';

/** What every source needs about the device, taken from the collected Raw so groups are read once. */
export interface AssignContext {
  graph: GraphLike;
  cache: TenantCache;
  deviceId: string;
  device: ManagedDevice;
  platform: Platform;
  user: User | null;
  deviceGroupIds: Set<string>;
  userGroupIds: Set<string>;
  groupNames: Map<string, string>;
  filterNames: Map<string, string>;
  concurrency: number;
}

export function contextFromRaw(raw: Raw, graph: GraphLike, cache: TenantCache, concurrency = REPORT_CONCURRENCY): AssignContext {
  return {
    graph, cache, deviceId: raw.device.id, device: raw.device, platform: platformById(raw.platform), user: raw.user,
    deviceGroupIds: new Set(raw.deviceGroups.map((g) => g.id)), userGroupIds: new Set(raw.userGroups.map((g) => g.id)),
    groupNames: new Map([...raw.deviceGroups, ...raw.userGroups].map((g) => [g.id, g.displayName ?? g.id])),
    filterNames: new Map(raw.assignmentFilters.map((f) => [f.id, f.displayName])),
    concurrency,
  };
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Notes a part of a section that could not be read. Missing consent is not partial: it is rethrown so the whole section
 * asks for its permission (live check: Scripts listed "Consent required" as incomplete data instead).
 */
export function note(incomplete: string[], what: string, e: unknown): void {
  if (e instanceof NeedsConsent) throw e;
  incomplete.push(`${what}: ${message(e)}`);
}

export interface Resolved {
  resolution: Resolution; reason: string; via: string[];
  /** An assignment another one's filter mode overrules, for apps also across Required and Available when Intune merges them: probably not meant. */
  filterWarning?: string;
}

/** The existing resolver, with filter evaluation only where an assignment that reaches the device carries a filter. */
export async function resolveFor(ctx: AssignContext, assignments: Assignment[], payloadId: string, incomplete: string[]): Promise<Resolved> {
  return resolveWith(ctx, assignments, await filtersFor(ctx, assignments, payloadId, incomplete));
}

/** The results of the filters the assignments carry; empty when none of them reaches the device. */
export async function filtersFor(ctx: AssignContext, assignments: Assignment[], payloadId: string, incomplete: string[]): Promise<Map<string, FilterResult>> {
  const hasUser = ctx.user !== null;
  const pre = resolveAssignment(assignments, ctx.deviceGroupIds, ctx.userGroupIds, hasUser);
  let filters = new Map<string, FilterResult>();
  const ids = filterIds(assignments);
  if (pre.state !== 'NotTargeted' && pre.state !== 'Excluded' && ids.length > 0) {
    try {
      filters = filterResultMap(await evaluateFilters(ctx.graph, ctx.deviceId, ctx.user?.id ?? null, payloadId, ids));
    } catch (e) {
      note(incomplete, `Assignment filter evaluation failed for ${payloadId}`, e);
    }
  }
  return filters;
}

export function resolveWith(ctx: AssignContext, assignments: Assignment[], filters: Map<string, FilterResult>): Resolved {
  const r = resolveAssignment(assignments, ctx.deviceGroupIds, ctx.userGroupIds, ctx.user !== null, filters);
  const warning = filterWarning(r, ctx.groupNames, ctx.filterNames);
  return { resolution: r.state, reason: r.reason, via: r.via.map((v) => formatVia(v, ctx.groupNames, ctx.filterNames)), ...(warning ? { filterWarning: warning } : {}) };
}

/** Targeted in any way, or reported: worth listing. */
export const listed = (r: Resolved, reported: boolean) => r.resolution !== 'NotTargeted' || reported;
export const byName = (a: AssignmentItem, b: AssignmentItem) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

export function makeItem(
  section: SectionId, base: { id: string; name: string; typeLabel: string; intent?: string }, r: Resolved, state: ItemState | null, extra: Partial<AssignmentItem> = {},
): AssignmentItem {
  const reported = state !== null;
  const gap = reported && r.resolution === 'NotTargeted';
  return {
    id: base.id, section, name: base.name, typeLabel: base.typeLabel, ...(base.intent ? { intent: base.intent } : {}),
    resolution: r.resolution, reason: gap ? 'Reported by Intune for this device, but not targeted according to its assignments.' : r.reason, via: r.via, ...(r.filterWarning ? { filterWarning: r.filterWarning } : {}),
    state: state ?? NOT_REPORTED, reported, gap, errorCode: null, lastReported: null, detail: [], ...extra,
  };
}
