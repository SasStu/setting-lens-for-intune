import { comparable, isMergedList, sameEntries, valueText } from './aggregate';
import type { DeviceCounts, DeviceMatch, ReferenceSide, Setting, Status } from './types';

export const emptyDeviceCounts = (): DeviceCounts => ({ same: 0, different: 0, differentStatus: 0, onlyA: 0, onlyB: 0, notCompared: 0 });

/** Statuses a device has settled on. Not reported, Loading and the rest leave the status open. */
const FINAL: ReadonlySet<Status> = new Set<Status>(['Succeeded', 'Error', 'NotApplicable']);
const unique = (list: string[]) => [...new Set(list)];
const profileIds = (s: Setting) => unique(s.sources.map((x) => x.profileId)).sort().join('|');

export const referenceSide = (s: Setting): ReferenceSide => ({
  value: valueText(s), status: s.reported, profiles: unique(s.sources.map((x) => x.profileName)), via: unique(s.sources.flatMap((x) => x.via)),
});

/** `a`: the setting on the reference device, `b`: on the open device. */
/** A masked secret, as the template comparison tells it (core/baseline.ts): its value is never compared. */
const secret = (s: Setting) => s.effectiveValue === '***' || s.sources.some((x) => x.rawValue === '***' || x.secretId !== undefined || x.values?.includes('***'));
export const SECRET_REASON = 'The value is secret, so it is not compared.';

/** A custom Apple profile may write a switch as true or as 1; antivirus exclusions are a list whose order means nothing. */
const sameValue = (a: Setting, b: Setting) =>
  a.effectiveValue === b.effectiveValue || (b.key.startsWith('mc:') && comparable(a.effectiveValue) === comparable(b.effectiveValue))
  || (isMergedList(b.key) && a.effectiveValue !== 'Conflict' && b.effectiveValue !== 'Conflict' && sameEntries(a.effectiveValue.split('; '), b.effectiveValue.split('; ')));

export function compareSetting(a: Setting, b: Setting): DeviceMatch {
  if (secret(a) || secret(b)) return { label: 'notCompared', why: [SECRET_REASON], reference: referenceSide(a) };
  const why: string[] = [];
  if (!sameValue(a, b)) why.push('value');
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

/**
 * Pairs what no key pairs: entries each device gets from another profile, by their match key (core/match.ts). When several fit, the
 * two profiles with the most in common go first, so an entry is not mixed from several profiles. A row without a value (a
 * branch) is paired only when something its profiles set is the same. Gives the reference setting by the key of the open device's.
 */
function pairAcrossProfiles(a: Setting[], b: Setting[]): Map<string, Setting> {
  const byMatch = new Map<string, Setting[]>();
  for (const s of a) if (s.matchKey) { const list = byMatch.get(s.matchKey); if (list) list.push(s); else byMatch.set(s.matchKey, [s]); }
  const common = new Map<string, number>();
  const candidates: { a: Setting; b: Setting; profiles: string; same: boolean }[] = [];
  for (const y of b) for (const x of (y.matchKey && byMatch.get(y.matchKey)) || []) {
    const profiles = `${profileIds(x)} ${profileIds(y)}`;
    const same = sameValue(x, y) || x.effectiveValue.trim() === y.effectiveValue.trim();
    if (same && y.effectiveValue !== '' && !secret(x) && !secret(y)) common.set(profiles, (common.get(profiles) ?? 0) + 1);
    candidates.push({ a: x, b: y, profiles, same });
  }
  const score = (c: { profiles: string }) => common.get(c.profiles) ?? 0;
  const pairs = new Map<string, Setting>();
  const used = new Set<string>();
  for (const c of candidates.sort((x, y) => score(y) - score(x) || Number(y.same) - Number(x.same))) {
    if (pairs.has(c.b.key) || used.has(c.a.key) || (c.b.effectiveValue === '' && score(c) === 0)) continue;
    pairs.set(c.b.key, c.a);
    used.add(c.a.key);
  }
  return pairs;
}

/** `a`: the reference device, `b`: the open device. Matching is by `Setting.key`, then by `Setting.matchKey`. */
export function compareDevices(a: DeviceSide, b: DeviceSide): DeviceComparison {
  const counts = emptyDeviceCounts();
  const inA = new Map(a.settings.map((s) => [s.key, s]));
  const inB = new Set(b.settings.map((s) => s.key));
  const across = pairAcrossProfiles(a.settings.filter((s) => !inB.has(s.key)), b.settings.filter((s) => !inA.has(s.key)));
  /** Reference keys that have a row of the open device, with the key of that row. */
  const paired = new Map([...across].map(([key, ref]) => [ref.key, key]));
  const settings = b.settings.map((s): Setting => {
    const ref = inA.get(s.key) ?? across.get(s.key);
    const device: DeviceMatch = ref ? compareSetting(ref, s)
      : a.incomplete ? { label: 'notCompared', why: [`Incomplete on the reference device: ${a.incomplete}`], reference: null }
      : { label: 'onlyB', why: [], reference: null };
    counts[device.label]++;
    return { ...s, device };
  });
  const rows = a.settings.filter((s) => !inB.has(s.key) && !paired.has(s.key)).map((s): Setting => {
    const device: DeviceMatch = b.incomplete
      ? { label: 'notCompared', why: [`Incomplete on this device: ${b.incomplete}`], reference: referenceSide(s) }
      : { label: 'onlyA', why: [], reference: referenceSide(s) };
    counts[device.label]++;
    const parentKey = s.parentKey === null ? null : paired.get(s.parentKey) ?? s.parentKey;
    return { ...s, parentKey, referenceRow: true, device };
  });
  return { settings, rows, counts };
}
