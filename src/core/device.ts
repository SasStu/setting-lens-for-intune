import type { DeviceCounts, DeviceMatch, ReferenceSide, Setting, Status } from './types';

export const emptyDeviceCounts = (): DeviceCounts => ({ same: 0, different: 0, onlyA: 0, onlyB: 0, notCompared: 0 });

/** Statuses a device has settled on. Not reported, Loading and the rest leave the status open. */
const FINAL: ReadonlySet<Status> = new Set<Status>(['Succeeded', 'Error', 'NotApplicable']);
const unique = (list: string[]) => [...new Set(list)];
const profileIds = (s: Setting) => unique(s.sources.map((x) => x.profileId)).sort().join('|');

export const referenceSide = (s: Setting): ReferenceSide => ({
  value: s.effectiveValue, status: s.reported, profiles: unique(s.sources.map((x) => x.profileName)), via: unique(s.sources.flatMap((x) => x.via)),
});

/** `a`: the setting on the reference device, `b`: on the open device. */
export function compareSetting(a: Setting, b: Setting): DeviceMatch {
  const why: string[] = [];
  if (a.effectiveValue !== b.effectiveValue) why.push('value');
  if ((a.outcome === 'Conflict') !== (b.outcome === 'Conflict')) why.push('conflict');
  const settled = FINAL.has(a.reported) && FINAL.has(b.reported);
  if (settled && a.reported !== b.reported) why.push('status');
  const reference = referenceSide(a);
  const open = !settled && a.reported !== b.reported ? { statusOpen: true as const } : {};
  if (why.length > 0) return { label: 'different', why, reference, ...open };
  return { label: 'same', why: [], reference, ...open, ...(profileIds(a) !== profileIds(b) ? { otherProfile: true as const } : {}) };
}
