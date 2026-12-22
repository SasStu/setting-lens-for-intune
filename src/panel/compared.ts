// The comparison chips in Assignments and Issues. Settings filters with activeFilter (template.ts); these rules apply the
// same chosen chip (filter.baseline or filter.device, shared by every tab) to profiles, entries and issues.
import type { ItemMatch } from '../assign/compare';
import type { AssignmentItem, SectionId } from '../assign/types';
import type { BaselineLabel, DeviceLabel, Profile, Setting } from '../core/types';
import type { IssueLists } from './labels';
import { deviceLabels } from '../core/filter';
import type { ViewState } from './state';
import { activeFilter } from './template';

/** The comparison chip in effect; null while nothing is compared or All is chosen. */
export type ComparisonFilter = { kind: 'template'; label: BaselineLabel } | { kind: 'device'; labels: DeviceLabel[] } | null;

export function comparisonFilter(state: ViewState): ComparisonFilter {
  const f = activeFilter(state);
  const labels = deviceLabels(f.device);
  if (labels) return { kind: 'device', labels };
  if (f.baseline !== 'all' && f.baseline !== 'any') return { kind: 'template', label: f.baseline };
  return null;
}

/**
 * A profile counts for a template label when its own source of a setting has that label (BaselineMatch.sources, one per
 * source at the same index). A null source does not count for the shown value and matches no chip. Not set settings
 * have no source, so they belong to no profile.
 */
export const profileHasLabel = (p: Profile, labelled: Setting[], label: BaselineLabel): boolean =>
  labelled.some((s) => s.sources.some((x, i) => x.profileId === p.id && s.baseline?.sources[i] === label));

/** A profile: by its own label against the reference device, or by the template labels of its own sources. */
export function profileShown(f: ComparisonFilter, p: Profile, labelled: Setting[], match: ItemMatch | undefined): boolean {
  if (!f) return true;
  return f.kind === 'device' ? match !== undefined && f.labels.includes(match.label) : profileHasLabel(p, labelled, f.label);
}

/** An app, script or other entry: by its own label against the reference device; a template has none, so none shows. */
export const entryShown = (f: ComparisonFilter, match: ItemMatch | undefined): boolean =>
  !f || (f.kind === 'device' && match !== undefined && f.labels.includes(match.label));

/** A setting by its own label of the filter's kind; `s` is the setting as the comparison labelled it. */
export const settingShown = (f: ComparisonFilter, s: Setting | undefined): boolean =>
  !f || (f.kind === 'device' ? s?.device !== undefined && f.labels.includes(s.device.label) : s?.baseline?.label === f.label);

export interface IssueLabels {
  /** The open device's settings as the comparison labelled them. */
  labelled: Setting[];
  profileMatch(p: Profile): ItemMatch | undefined;
  itemMatch(section: SectionId, item: AssignmentItem): ItemMatch | undefined;
}

/** The issue lists the comparison filter lets through, and how many entries it hides. */
export function filterIssues(lists: IssueLists, f: ComparisonFilter, by: IssueLabels): { lists: IssueLists; hidden: number } {
  if (!f) return { lists, hidden: 0 };
  const byKey = new Map(by.labelled.map((s) => [s.key, s]));
  const setting = (s: Setting) => settingShown(f, byKey.get(s.key));
  const profile = (p: Profile) => profileShown(f, p, by.labelled, by.profileMatch(p));
  const out: IssueLists = {
    conflicts: lists.conflicts.filter(setting),
    errors: lists.errors.filter(setting),
    notReported: lists.notReported.filter(setting),
    gaps: lists.gaps.filter(profile),
    unmatched: lists.unmatched.filter(({ p }) => profile(p)),
    itemErrors: lists.itemErrors.filter(({ section, item }) => entryShown(f, by.itemMatch(section, item))),
    profileFilterWarnings: lists.profileFilterWarnings.filter(profile),
    filterWarnings: lists.filterWarnings.filter(({ section, item }) => entryShown(f, by.itemMatch(section, item))),
    notLoaded: lists.notLoaded,
  };
  const size = (l: IssueLists) => l.conflicts.length + l.errors.length + l.notReported.length + l.gaps.length + l.unmatched.length + l.itemErrors.length + l.filterWarnings.length + l.profileFilterWarnings.length;
  return { lists: out, hidden: size(lists) - size(out) };
}

export const hiddenLine = (n: number): string | null => (n === 0 ? null : `${n} ${n === 1 ? 'issue' : 'issues'} hidden by the comparison filter`);
