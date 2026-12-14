import { emptyDeviceCounts } from '../core/device';
import type { DeviceCounts, DeviceLabel, Profile, Resolution } from '../core/types';
import type { AssignmentItem, SectionState } from './types';

/** The reference device's side of a profile or entry. */
export interface ItemReference { state: string; resolution: Resolution; via: string[] }
export interface ItemMatch { label: DeviceLabel; why: string[]; reference: ItemReference | null }
export interface EntryComparison<T> { matches: Map<string, ItemMatch>; onlyA: T[]; counts: DeviceCounts }
export interface ItemSide { items: AssignmentItem[]; incomplete: string | null }

/** What is compared of an entry. `state` is null while the device reports none. */
interface Facts { resolution: Resolution; state: string | null; via: string[] }

function compareEntries<T extends { id: string }>(a: T[], b: T[], facts: (x: T) => Facts, incompleteA: string | null, incompleteB: string | null): EntryComparison<T> {
  const counts = emptyDeviceCounts();
  const matches = new Map<string, ItemMatch>();
  const inA = new Map(a.map((x) => [x.id, x]));
  const inB = new Set(b.map((x) => x.id));
  const side = (x: T): ItemReference => { const f = facts(x); return { state: f.state ?? 'Not reported', resolution: f.resolution, via: f.via }; };
  for (const x of b) {
    const ref = inA.get(x.id);
    let m: ItemMatch;
    if (!ref) m = incompleteA ? { label: 'notCompared', why: [`Incomplete on the reference device: ${incompleteA}`], reference: null } : { label: 'onlyB', why: [], reference: null };
    else {
      const fa = facts(ref); const fb = facts(x); const why: string[] = [];
      if (fa.resolution !== fb.resolution) why.push('resolution');
      if (fa.state !== null && fb.state !== null && fa.state !== fb.state) why.push('state');
      m = { label: why.length === 0 ? 'same' : why.every((w) => w === 'state') ? 'differentStatus' : 'different', why, reference: side(ref) };
    }
    counts[m.label]++;
    matches.set(x.id, m);
  }
  const onlyA = a.filter((x) => !inB.has(x.id));
  for (const x of onlyA) {
    const m: ItemMatch = incompleteB ? { label: 'notCompared', why: [`Incomplete on this device: ${incompleteB}`], reference: side(x) } : { label: 'onlyA', why: [], reference: side(x) };
    counts[m.label]++;
    matches.set(`ref:${x.id}`, m);
  }
  return { matches, onlyA, counts };
}

/** Assignments entries of one section. An app's intent is part of its state ("Required", "Available"). */
export const compareItems = (a: ItemSide, b: ItemSide): EntryComparison<AssignmentItem> =>
  compareEntries(a.items, b.items, (x) => ({ resolution: x.resolution, state: x.reported ? [x.intent, x.state.label].filter(Boolean).join(', ') : null, via: x.via }), a.incomplete, b.incomplete);

/** Profiles: their resolution and the statuses Intune reports for them. */
export const compareProfiles = (a: Profile[], b: Profile[], incompleteA: string | null, incompleteB: string | null): EntryComparison<Profile> =>
  compareEntries(a, b, (p) => ({ resolution: p.resolution === 'NotResolved' ? 'Uncertain' : p.resolution, state: p.reported.length > 0 ? [...new Set(p.reported.map((r) => r.status))].sort().join(', ') : null, via: p.via }), incompleteA, incompleteB);

/** What a section can tell for the comparison. */
export function sectionSide(st: SectionState): ItemSide {
  if (st.phase === 'ready') return { items: st.data?.items ?? [], incomplete: st.data?.incomplete[0] ?? null };
  return { items: [], incomplete: st.phase === 'idle' || st.phase === 'loading' ? 'not loaded yet' : st.message || st.phase };
}
