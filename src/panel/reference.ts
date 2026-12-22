import { compareDevices, type DeviceComparison } from '../core/device';
import { withUnreportedConflicts } from '../core/filter';
import type { Profile, Raw, Setting } from '../core/types';
import { compareItems, compareProfiles, sectionSide, type EntryComparison } from '../assign/compare';
import { idleSection, type AssignmentItem, type SectionId } from '../assign/types';
import { isUpdateProfile } from '../assign/updates';
import { sectionSettings } from '../assign/sections';
import type { ViewState } from './state';

export type ReferenceChoice = 'none' | 'isReference' | 'otherPlatform' | 'ready';
/** Whether the open device can be compared with the pinned one. */
export function referenceChoice(state: ViewState): ReferenceChoice {
  const r = state.reference; const m = state.model;
  if (!r || !m) return 'none';
  if (r.model.device.id === m.device.id) return 'isReference';
  if ((r.model.platform ?? 'windows') !== (m.platform ?? 'windows')) return 'otherPlatform';
  return 'ready';
}
/**
 * The waiting device can be compared with the loaded one: same platform, or its platform could not be read (then loading it
 * says so). Not while it is read, so the orange area never shows for a device it cannot compare.
 */
export const pendingFits = (state: ViewState): boolean =>
  state.pendingPlatform === 'unknown' || state.pendingPlatform === (state.model?.platform ?? 'windows');
/** The reference is chosen and the open device can be compared with it: then no template is compared. */
export const comparingReference = (state: ViewState): boolean => state.compareWith === 'reference' && referenceChoice(state) === 'ready';
/** The open device's settings compared with the reference; null unless the reference is chosen and can be compared. */
export function deviceComparison(state: ViewState, settings: Setting[]): DeviceComparison | null {
  const r = state.reference;
  if (!r || !comparingReference(state)) return null;
  return compareDevices(
    { settings: [...withUnreportedConflicts(r.model.settings, state.filter), ...sectionSettings(r.sections)], incomplete: r.model.incomplete[0] ?? null },
    { settings, incomplete: state.model!.incomplete[0] ?? null },
  );
}
/** Whether the two devices have different primary users: user settings can differ for that alone. */
export const otherUser = (state: ViewState): boolean => referenceChoice(state) === 'ready' && (state.reference!.model.user?.id ?? null) !== (state.model!.user?.id ?? null);
/** The open device can be pinned once it has fully loaded: no section loading, no per-setting status pending. */
export const canPin = (state: ViewState): boolean =>
  state.phase === 'ready' && state.model !== null && state.progress === '' && state.queued.size === 0 && !Object.values(state.sections).some((s) => s.phase === 'loading');
/** Pins the open device. Its sections stay shared with the panel while it is open, so sections opened later fill in for it too. */
export function pin(state: ViewState, deviceId: string, raw: Raw | null): boolean {
  if (!canPin(state) || !state.model || !raw) return false;
  state.reference = { deviceId, model: state.model, sections: state.sections, raw, loadedAt: state.loadedAt, loading: false, message: '' };
  return true;
}
/**
 * The orange area: the loaded device becomes the reference (in place of one pinned before) and is compared with the device
 * that loads next. Runs before that device replaces the model; false while the loaded device is still loading.
 */
export function pinAndCompare(state: ViewState, deviceId: string, raw: Raw | null): boolean {
  if (!pin(state, deviceId, raw)) return false;
  state.compareWith = 'reference';
  state.filter = { ...state.filter, baseline: 'all' };
  return true;
}
/** A compare queued from the orange area can run: the shown device has fully loaded and the new one still waits. */
export const queuedCompareDue = (state: ViewState): boolean => state.compareQueued && state.pendingDevice !== null && canPin(state);
export function unpin(state: ViewState): void {
  state.reference = null;
  state.compareWith = 'template';
  state.filter = { ...state.filter, device: 'all' };
}
/**
 * Another device opens: the loads still running for the pinned device stop with its run. A section of the reference that
 * was loading from them goes back to idle, so it loads again for the reference when it is needed.
 */
export function releaseReference(state: ViewState): void {
  const r = state.reference;
  if (!r || r.sections !== state.sections) return;
  for (const id of Object.keys(r.sections) as (keyof typeof r.sections)[]) if (r.sections[id].phase === 'loading') r.sections[id] = idleSection();
}
/** A new device is shown: the reference is chosen by itself when it can be compared. */
export function deviceShown(state: ViewState): void {
  if (referenceChoice(state) === 'ready') state.compareWith = 'reference';
}
/** One Assignments section compared: its profiles (Configuration, Updates, the Linux script profiles under Scripts) and its entries. */
export interface SectionComparison {
  profiles: EntryComparison<Profile> | null;
  items: EntryComparison<AssignmentItem> | null;
  /** The section is still loading, or not loaded yet, for the reference device. */
  referenceLoading: boolean;
}
const sectionProfiles = (id: SectionId, list: Profile[]): Profile[] | null =>
  (id === 'configuration' ? list.filter((p) => !isUpdateProfile(p)) : id === 'updates' ? list.filter(isUpdateProfile) : id === 'scripts' ? list.filter((p) => p.type === 'Script') : null);
/** null unless the reference is chosen and can be compared. */
export function sectionComparison(state: ViewState, id: SectionId): SectionComparison | null {
  const r = state.reference;
  const m = state.model;
  if (!r || !m || !comparingReference(state)) return null;
  const pa = sectionProfiles(id, r.model.profiles);
  const pb = sectionProfiles(id, m.profiles);
  const profiles = pa && pb ? compareProfiles(pa, pb, r.model.incomplete[0] ?? null, m.incomplete[0] ?? null) : null;
  const lists = id !== 'configuration' && id !== 'updates';
  return {
    profiles,
    items: lists ? compareItems(sectionSide(r.sections[id]), sectionSide(state.sections[id])) : null,
    referenceLoading: lists && (r.sections[id].phase === 'idle' || r.sections[id].phase === 'loading'),
  };
}
