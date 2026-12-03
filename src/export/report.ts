import { filterItems, type ItemFilter } from '../assign/filter';
import { SOURCES } from '../assign/registry';
import { shownSections } from '../assign/choice';
import { sectionSettings, sectionTitle } from '../assign/sections';
import { isUpdateProfile } from '../assign/updates';
import type { AssignmentItem, DetailRow, SectionPhase, Tone } from '../assign/types';
import { filterProfiles, filterSettings, withUnreportedConflicts } from '../core/filter';
import { platformById } from '../core/platform';
import { worstStatus } from '../core/status';
import { buildTree, totalCounts, type TreeCategory, type TreeSetting } from '../core/tree';
import type { Profile, Setting, Status } from '../core/types';
import { formatErrorCode, issueLists, RESOLUTION_LABEL, statusLabel, TYPE_LABEL } from '../panel/labels';
import type { ViewState } from '../panel/state';

export interface ReportSource { profile: string; type: string; value: string; status: string; via: string[] }
export interface ReportSetting { key: string; name: string; scope: string; value: string; outcome: string; status: string; sources: ReportSource[] }
export interface ReportGroup { category: string; settings: ReportSetting[] }
export interface ReportDetail { name: string; value: string; state: string; tone: Tone | null; errorCode: string | null }
export interface ReportItem {
  key: string; name: string; type: string; intent: string; resolution: string; state: string; tone: Tone;
  errorCode: string | null; reason: string; via: string[]; detail: ReportDetail[];
}
export type PartStatus = 'loaded' | 'notLoaded' | 'loading' | 'needsPermission' | 'error';
export interface ReportPart { title: string; status: PartStatus; message: string; note: string; items: ReportItem[]; incomplete: string[] }
export interface ReportIssues { title: string; entries: { name: string; detail: string; key: string }[] }
export interface Report {
  title: string;
  device: { name: string; os: string; user: string; lastSync: string | null; serial: string };
  loadedAt: string | null;
  exportedAt: string;
  counters: { label: string; n: number }[];
  filters: string[];
  settings: ReportGroup[];
  sections: ReportPart[];
  issues: ReportIssues[];
  incomplete: string[];
  /** Titles of the sections turned off in the options, so a report without them does not read as a device without them. */
  turnedOff: string[];
}

const STATUS_TONE = (s: Status): Tone => (s === 'Error' ? 'err' : s === 'Succeeded' ? 'ok' : s === 'NotReported' || s === 'NotApplicable' ? 'na' : 'warn');
const PHASE: Record<SectionPhase, PartStatus> = { idle: 'notLoaded', loading: 'loading', ready: 'loaded', needsPermission: 'needsPermission', error: 'error' };

/** Settings in tree order: each category with its own settings; nested settings follow their parent as "Parent > Child". */
function groups(roots: TreeCategory[]): ReportGroup[] {
  const out: ReportGroup[] = [];
  const row = (s: Setting, path: string): ReportSetting => ({
    key: s.key, name: path, scope: s.scope, value: s.effectiveValue, outcome: s.outcome, status: statusLabel(s.reported),
    sources: s.sources.map((x) => ({ profile: x.profileName, type: TYPE_LABEL[x.profileType] ?? x.profileType, value: x.displayValue, status: statusLabel(x.reportedSummary), via: x.via })),
  });
  const flat = (n: TreeSetting, prefix: string): ReportSetting[] => {
    // A setting listed in a second place shows once, at its own place.
    if (n.alias) return [];
    const path = prefix ? `${prefix} > ${n.setting.displayName}` : n.setting.displayName;
    return [row(n.setting, path), ...n.children.flatMap((c) => flat(c, path))];
  };
  const walk = (c: TreeCategory, path: string[]) => {
    const here = [...path, c.name];
    const settings = c.children.filter((x): x is TreeSetting => x.kind === 'setting').flatMap((x) => flat(x, ''));
    if (settings.length > 0) out.push({ category: here.join(' > '), settings });
    for (const sub of c.children) if (sub.kind === 'category') walk(sub, here);
  };
  roots.forEach((r) => walk(r, []));
  return out;
}

/** Keys tie an issue to the row it names; html.ts turns them into links. */
const profileKey = (p: Profile) => `profile:${p.id}`;
const itemKey = (i: AssignmentItem) => `${i.section}:${i.id}`;
const profileItem = (p: Profile): ReportItem => {
  const status = worstStatus(p.reported.map((r) => r.status));
  return {
    key: profileKey(p), name: p.name, type: TYPE_LABEL[p.type] ?? p.type, intent: '', resolution: RESOLUTION_LABEL[p.resolution] ?? p.resolution,
    state: statusLabel(status), tone: STATUS_TONE(status), errorCode: null, reason: p.reason, via: p.via, detail: [],
  };
};
const detailRow = (d: DetailRow): ReportDetail => ({
  name: d.name, value: d.value, state: d.state?.label ?? '', tone: d.state?.tone ?? null, errorCode: d.errorCode ? formatErrorCode(d.errorCode) : null,
});
const assignmentItem = (i: AssignmentItem, more: DetailRow[]): ReportItem => ({
  key: itemKey(i), name: i.name, type: i.typeLabel, intent: i.intent ?? '', resolution: RESOLUTION_LABEL[i.resolution] ?? i.resolution, state: i.state.label, tone: i.state.tone,
  errorCode: i.errorCode === null ? null : formatErrorCode(i.errorCode), reason: i.reason, via: i.via,
  detail: [...i.detail, ...more].map(detailRow),
});

export function buildReport(state: ViewState, now: Date): Report {
  const m = state.model;
  if (!m) throw new Error('No device is loaded.');
  // The same settings the panel draws (view.ts, phaseView).
  const settings = [...withUnreportedConflicts(m.settings, state.filter), ...sectionSettings(state.sections)];
  const shown = filterSettings(settings, state.filter);
  const counts = totalCounts(buildTree(settings));
  const issues = issueLists({ ...m, settings }, state);
  const itemFilter: ItemFilter = { ...state.profileFilter, showNotReported: state.filter.showNotReported };
  const platform = m.platform ?? 'windows';

  const f = state.filter;
  const filters = [
    f.query.trim() ? `Search settings: "${f.query.trim()}"` : '',
    f.conflicts ? 'Only conflicts' : '', f.multipleProfiles ? 'Only settings set by multiple profiles' : '', f.errors ? 'Only errors' : '', f.notReported ? 'Only not reported' : '',
    f.hideNotApplicable ? 'Hide not applicable' : '', f.showNotReported ? 'Show not reported' : '',
    state.profileFilter.query.trim() ? `Search assignments: "${state.profileFilter.query.trim()}"` : '',
    state.profileFilter.errors ? 'Assignments with errors only' : '',
  ].filter((x) => x !== '');

  // The same parts the Assignments tab draws (view.ts, sectionBlock).
  const sections = shownSections(state.off).map((s): ReportPart => {
    if (s.id === 'configuration' || s.id === 'updates') {
      const profiles = filterProfiles(m.profiles.filter((p) => (s.id === 'updates') === isUpdateProfile(p)), itemFilter);
      return { title: s.title, status: 'loaded', message: '', note: '', items: profiles.map(profileItem), incomplete: [] };
    }
    // Settings Catalog script profiles (Linux) also show under Scripts; they come with the device.
    const scriptProfiles = s.id === 'scripts' ? filterProfiles(m.profiles.filter((p) => p.type === 'Script'), itemFilter).map(profileItem) : [];
    const src = SOURCES[s.id];
    if (src !== undefined && !src.platforms.includes(platform)) {
      const note = scriptProfiles.length > 0 ? '' : `No ${s.title.toLowerCase()} for ${platformById(platform).label} devices.`;
      return { title: s.title, status: 'loaded', message: '', note, items: scriptProfiles, incomplete: [] };
    }
    const st = state.sections[s.id];
    const more = (i: AssignmentItem) => {
      const rows = state.more.get(`${i.section}:${i.id}`);
      return Array.isArray(rows) ? rows : [];
    };
    return {
      title: s.title, status: PHASE[st.phase], message: st.message, note: st.data?.note ?? '',
      items: [...scriptProfiles, ...filterItems(st.data?.items ?? [], itemFilter).map((i) => assignmentItem(i, more(i)))], incomplete: st.data?.incomplete ?? [],
    };
  });

  const path = (x: Setting) => ({ name: x.displayName, detail: x.categoryPath.join(' > '), key: x.key });
  const issueGroups: ReportIssues[] = [
    { title: 'Conflicts', entries: issues.conflicts.map(path) },
    { title: 'Errors', entries: issues.errors.map(path) },
    {
      title: 'Assignment errors',
      entries: issues.itemErrors.map(({ section, item }) => ({
        name: item.name, key: itemKey(item), detail: `${sectionTitle(section)} > ${item.state.label}${item.errorCode !== null ? `, error code ${formatErrorCode(item.errorCode)}` : ''}`,
      })),
    },
    { title: 'Not reported', entries: issues.notReported.map(path) },
    { title: 'Resolution gaps', entries: issues.gaps.map((p) => ({ name: p.name, detail: p.reason, key: profileKey(p) })) },
    { title: 'Unmatched results', entries: issues.unmatched.map(({ p, r }) => ({ name: p.name, detail: `${r.name}, ${statusLabel(r.status)}`, key: profileKey(p) })) },
  ].filter((g) => g.entries.length > 0);

  return {
    title: `Setting Lens: ${m.device.name}`,
    device: {
      name: m.device.name, os: m.platform && m.platform !== 'windows' ? `${platformById(m.platform).label} ${m.device.osVersion}`.trim() : m.device.osVersion,
      user: m.user?.upn ?? 'No primary user', lastSync: m.device.lastSync, serial: m.device.serialNumber,
    },
    loadedAt: state.loadedAt,
    exportedAt: now.toISOString(),
    counters: [
      { label: 'Settings', n: counts.settings }, { label: 'Conflicts', n: counts.conflicts }, { label: 'Errors', n: counts.errors + issues.itemErrors.length },
      { label: 'Not reported', n: counts.notReported }, { label: 'Gaps', n: issues.gaps.length },
    ],
    filters,
    settings: groups(buildTree(shown)),
    sections,
    issues: issueGroups,
    // As in the panel header; each section part carries its own.
    incomplete: m.incomplete,
    turnedOff: state.off.map(sectionTitle),
  };
}
