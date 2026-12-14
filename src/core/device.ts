import type { DeviceCounts, DeviceMatch, ReferenceSide, Setting, Status } from './types';

export const emptyDeviceCounts = (): DeviceCounts => ({ same: 0, different: 0, differentStatus: 0, onlyA: 0, onlyB: 0, notCompared: 0 });

/** Statuses a device has settled on. Not reported, Loading and the rest leave the status open. */
const FINAL: ReadonlySet<Status> = new Set<Status>(['Succeeded', 'Error', 'NotApplicable']);
const unique = (list: string[]) => [...new Set(list)];
const profileIds = (s: Setting) => unique(s.sources.map((x) => x.profileId)).sort().join('|');

export const referenceSide = (s: Setting): ReferenceSide => ({
  value: s.effectiveValue, status: s.reported, profiles: unique(s.sources.map((x) => x.profileName)), via: unique(s.sources.flatMap((x) => x.via)),
});

/** `a`: the setting on the reference device, `b`: on the open device. */
/** A masked secret, as the template comparison tells it (core/baseline.ts): its value is never compared. */
const secret = (s: Setting) => s.effectiveValue === '***' || s.sources.some((x) => x.rawValue === '***' || x.values?.includes('***'));
export const SECRET_REASON = 'The value is secret, so it is not compared.';

export function compareSetting(a: Setting, b: Setting): DeviceMatch {
  if (secret(a) || secret(b)) return { label: 'notCompared', why: [SECRET_REASON], reference: referenceSide(a) };
  const why: string[] = [];
  if (a.effectiveValue !== b.effectiveValue) why.push('value');
  if ((a.outcome === 'Conflict') !== (b.outcome === 'Conflict')) why.push('conflict');
  const settled = FINAL.has(a.reported) && FINAL.has(b.reported);
  if (settled && a.reported !== b.reported) why.push('status');
  const reference = referenceSide(a);
  const open = !settled && a.reported !== b.reported ? { statusOpen: true as const } : {};
  if (why.length > 0) return { label: why.every((w) => w === 'status') ? 'differentStatus' : 'different', why, reference, ...open };
  return { label: 'same', why: [], reference, ...open, ...(profileIds(a) !== profileIds(b) ? { otherProfile: true as const } : {}) };
}
/** What one device's data can tell: `incomplete` is null when nothing is missing, else the first reason. */
export interface DeviceSide { settings: Setting[]; incomplete: string | null }
export interface DeviceComparison {
  /** The open device's settings, each with its `device` match. */
  settings: Setting[];
  /** Settings only the reference device has, as rows of their own (`referenceRow`). */
  rows: Setting[];
  counts: DeviceCounts;
}

/** `a`: the reference device, `b`: the open device. Matching is by `Setting.key`. */
export function compareDevices(a: DeviceSide, b: DeviceSide): DeviceComparison {
  const counts = emptyDeviceCounts();
  const inA = new Map(a.settings.map((s) => [s.key, s]));
  const inB = new Set(b.settings.map((s) => s.key));
  const settings = b.settings.map((s): Setting => {
    const ref = inA.get(s.key);
    const device: DeviceMatch = ref ? compareSetting(ref, s)
      : a.incomplete ? { label: 'notCompared', why: [`Incomplete on the reference device: ${a.incomplete}`], reference: null }
      : { label: 'onlyB', why: [], reference: null };
    counts[device.label]++;
    return { ...s, device };
  });
  const rows = a.settings.filter((s) => !inB.has(s.key)).map((s): Setting => {
    const device: DeviceMatch = b.incomplete
      ? { label: 'notCompared', why: [`Incomplete on this device: ${b.incomplete}`], reference: referenceSide(s) }
      : { label: 'onlyA', why: [], reference: referenceSide(s) };
    counts[device.label]++;
    return { ...s, referenceRow: true, device };
  });
  return { settings, rows, counts };
}
