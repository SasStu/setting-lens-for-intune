import { worstStatus } from './status';
import type { DeviceLabel, Profile, ProfileType, Setting } from './types';

/**
 * Which settings of the picked template to show, one at a time. 'all' is the usual list, without the settings no profile sets;
 * 'any' adds those (full exports).
 */
export type BaselineFilter = 'all' | 'different' | 'notSet' | 'manual' | 'any';
/**
 * Like BaselineFilter, for the reference device. 'differences' shows Different, Different status, Only on reference and Only on this device
 * together (Not compared is missing data, not a difference). 'any' adds the reference rows (full exports).
 */
export type DeviceFilter = 'all' | 'differences' | 'different' | 'differentStatus' | 'onlyA' | 'onlyB' | 'notCompared' | 'any';
export const DIFFERENCES: DeviceLabel[] = ['different', 'differentStatus', 'onlyA', 'onlyB'];
/** The labels a device filter shows; null for All and any, which show every label. */
export const deviceLabels = (d: DeviceFilter): DeviceLabel[] | null => (d === 'all' || d === 'any' ? null : d === 'differences' ? DIFFERENCES : [d]);
export interface FilterState {
  query: string;
  conflicts: boolean;
  errors: boolean;
  notReported: boolean;
  hideNotApplicable: boolean;
  /** Show only settings that two or more profiles set (same value or not). */
  multipleProfiles: boolean;
  /** Off by default: settings that no profile reports for the device are hidden. */
  showNotReported: boolean;
  baseline: BaselineFilter;
  device: DeviceFilter;
}
/** True for a filter that shows one label only. */
const byLabel = (b: BaselineFilter) => b !== 'all' && b !== 'any';
const byDevice = (d: DeviceFilter) => d !== 'all' && d !== 'any';

export const emptyFilter = (): FilterState => ({ query: '', conflicts: false, errors: false, notReported: false, hideNotApplicable: false, multipleProfiles: false, showNotReported: false, baseline: 'all', device: 'all' });

/**
 * True when the user looks for something (search or a "show only" chip); the tree then opens every branch.
 * Chips that only hide or show rows (Hide not applicable, Show not reported) leave the tree as it is.
 */
export function isFiltering(f: FilterState): boolean {
  return f.query.trim() !== '' || f.conflicts || f.errors || f.notReported || f.multipleProfiles || byLabel(f.baseline) || byDevice(f.device);
}

/**
 * Feature, quality and driver update profiles: Intune's device report never has a row for them, so "not reported" is all
 * they can be. They show without "Show not reported", or a device would never show them.
 */
export const noDeviceReport = (type: ProfileType): boolean => type === 'WindowsUpdate';

/** No profile reports this setting for the device (Intune shows nothing for it), and one of them could. */
export function unreported(s: Setting): boolean {
  return s.sources.length > 0 && s.sources.every((x) => x.reportedSummary === 'NotReported') && s.sources.some((x) => !noDeviceReport(x.profileType));
}

/** Intune does not report this profile for the device, though it could (hidden unless "Show not reported"). */
export const profileUnreported = (p: Profile): boolean => p.reported.length === 0 && !noDeviceReport(p.type);

/**
 * While not reported settings are shown ("Show not reported" or "Only not reported"), a conflict between profiles Intune
 * does not report counts like any other: in the counters, the Conflicts chip, the Issues tab and the tree.
 */
export function withUnreportedConflicts(settings: Setting[], f: FilterState): Setting[] {
  if (!f.showNotReported && !f.notReported) return settings;
  return settings.map((s) => (s.unreportedConflict ? { ...s, outcome: 'Conflict', effectiveValue: 'Conflict' } : s));
}

/** How many distinct profiles set this setting; several sources of one profile count once. */
export function profileCount(s: Setting): number {
  return new Set(s.sources.map((x) => x.profileId)).size;
}

export function settingMatches(s: Setting, f: FilterState): boolean {
  if (s.templateRow && f.baseline === 'all') return false;
  if (s.referenceRow && f.device === 'all') return false;
  const labels = deviceLabels(f.device);
  if (labels && !(s.device && labels.includes(s.device.label))) return false;
  if (byLabel(f.baseline) && s.baseline?.label !== f.baseline) return false;
  if (!f.showNotReported && !f.notReported && !f.conflicts && !byLabel(f.baseline) && !byDevice(f.device) && unreported(s)) return false;
  if (f.conflicts && s.outcome !== 'Conflict') return false;
  if (f.errors && s.reported !== 'Error') return false;
  if (f.multipleProfiles && profileCount(s) < 2) return false;
  if (f.notReported && s.reported !== 'NotReported') return false;
  if (f.hideNotApplicable && s.reported === 'NotApplicable') return false;
  const q = f.query.trim().toLowerCase();
  if (!q) return true;
  const texts = [s.displayName, s.effectiveValue, ...s.sources.flatMap((x) => [x.profileName, x.displayValue])];
  return texts.some((t) => t.toLowerCase().includes(q));
}

export function filterSettings(settings: Setting[], f: FilterState): Setting[] {
  return settings.filter((s) => settingMatches(s, f));
}

export interface ProfileFilter { query: string; errors: boolean; showNotReported: boolean }

/** Assignments tab (profiles): search over name, type, assignment and reason; optional errors only; unreported profiles hidden unless asked. */
export function filterProfiles(profiles: Profile[], f: ProfileFilter): Profile[] {
  const q = f.query.trim().toLowerCase();
  return profiles.filter((p) => {
    // A profile with a filter to check shows even when Intune reports nothing for it.
    if (!f.showNotReported && profileUnreported(p) && !p.filterWarning) return false;
    if (f.errors && worstStatus(p.reported.map((r) => r.status)) !== 'Error') return false;
    if (!q) return true;
    return [p.name, p.type, p.resolution, p.reason, ...p.via].some((t) => t.toLowerCase().includes(q));
  });
}
