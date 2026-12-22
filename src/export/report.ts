import { filterItems, hasError, type ItemFilter } from '../assign/filter';
import { SOURCES } from '../assign/registry';
import { shownSections } from '../assign/choice';
import { sectionSettings, sectionTitle } from '../assign/sections';
import { isUpdateProfile } from '../assign/updates';
import type { AssignmentItem, DetailRow, SectionPhase, Tone } from '../assign/types';
import { toCsv } from '../core/csv';
import { DIFFERENCES, emptyFilter, filterProfiles, filterSettings, profileCount, profileUnreported, unreported, withUnreportedConflicts, type FilterState } from '../core/filter';
import { platformById } from '../core/platform';
import { worstStatus } from '../core/status';
import { buildTree, totalCounts, type TreeCategory, type TreeSetting } from '../core/tree';
import type { BaselineCounts, Comparison } from '../core/baseline';
import type { DeviceComparison } from '../core/device';
import type { BaselineLabel, DeviceCounts, DeviceLabel, Profile, Setting, Status } from '../core/types';
import type { ItemMatch } from '../assign/compare';
import { activeFilter, comparison, pickedTemplate, templateName } from '../panel/template';
import { deviceComparison, otherUser, sectionComparison } from '../panel/reference';
import { BASELINE_CHIP, BASELINE_LABEL, DEVICE_CHIP, type DeviceChip, DEVICE_LABEL, deviceMatchText, itemMatchText, matchText, referenceName, ruleText, formatErrorCode, issueLists, RESOLUTION_LABEL, statusLabel, TYPE_LABEL } from '../panel/labels';
import type { ViewState } from '../panel/state';

/** 'all': everything loaded, whatever the panel filters. 'filtered': only what the panel shows. */
export type ExportScope = 'all' | 'filtered';
/** What the HTML report's chips test on a row (wire.ts). 'unreported': no profile reports it; 'notReported': its status. */
export type RowFlag = 'conflict' | 'multiple' | 'error' | 'notReported' | 'notApplicable' | 'unreported'
  /** Of a picked template: how the setting compares, and 'templateRow' for one no profile sets. */
  | Exclude<BaselineLabel, 'same'> | 'templateRow'
  /** Of the reference device: how the setting or entry compares, and 'referenceRow' for one only the reference has. */
  | 'deviceDifferent' | 'onlyA' | 'onlyB' | 'notCompared' | 'referenceRow' | 'deviceDifference' | 'deviceDifferentStatus';
/** The flag a device label sets, and the chip that shows it in the HTML report ('same' has none). */
/** The flag each device chip of the HTML report asks of a row. */
export const DEVICE_FLAG: Record<Exclude<DeviceChip, 'all'>, RowFlag> = { differences: 'deviceDifference', different: 'deviceDifferent', differentStatus: 'deviceDifferentStatus', onlyA: 'onlyA', onlyB: 'onlyB', notCompared: 'notCompared' };
/** How a setting compares with the picked template, in the panel's words. */
export interface ReportMatch {
  key: BaselineLabel | DeviceLabel; label: string; recommended: string; text: string; /** Number and level, for an audit template. */ rule?: string;
  /** A device comparison: `recommended` is then the reference device's value. */
  device?: true;
}
export interface ReportSource { profile: string; type: string; value: string; status: string; via: string[]; /** Its own label, when several profiles set the setting. */ match?: string }
export interface ReportSetting {
  key: string; name: string; scope: string; value: string; outcome: string; status: string; sources: ReportSource[];
  flags: RowFlag[];
  /** The texts the panel's search looks in besides the value: the setting's own name, its profiles and their values. */
  search: string[];
  /** Scope 'all', a conflict between unreported profiles: how the setting reads while that conflict does not count. */
  own: { value: string; outcome: string; match?: ReportMatch } | null;
  match?: ReportMatch;
}
export interface ReportGroup { category: string; settings: ReportSetting[] }
export interface ReportDetail { name: string; value: string; state: string; tone: Tone | null; errorCode: string | null }
export interface ReportItem {
  key: string; name: string; type: string; intent: string; resolution: string; state: string; tone: Tone;
  errorCode: string | null; reason: string; via: string[]; filterWarning?: string; detail: ReportDetail[]; flags: RowFlag[];
  /** While the reference device is compared: its label and, for Different and Not compared, why. */
  device?: { label: string; text: string };
  /** Only the reference device has it; listed like the panel does, after this device's. */
  fromReference?: true;
}
export type PartStatus = 'loaded' | 'notLoaded' | 'loading' | 'needsPermission' | 'error';
export interface ReportPart { title: string; status: PartStatus; message: string; note: string; items: ReportItem[]; incomplete: string[] }
/** `unreportedConflict`: listed only while a conflict between unreported profiles counts (scope 'all'). */
export interface ReportIssue { name: string; detail: string; key: string; flags: RowFlag[]; unreportedConflict?: true }
export interface ReportIssues { title: string; entries: ReportIssue[] }
export interface Report {
  title: string;
  device: { name: string; os: string; user: string; lastSync: string | null; serial: string };
  loadedAt: string | null;
  exportedAt: string;
  /** `own`: the number while conflicts between unreported profiles do not count (scope 'all', when it differs). */
  counters: { label: string; n: number; own?: number }[];
  /** The panel's filters; empty for scope 'all'. */
  filters: string[];
  settings: ReportGroup[];
  sections: ReportPart[];
  issues: ReportIssues[];
  incomplete: string[];
  /** Titles of the sections turned off in the options, so a report without them does not read as a device without them. */
  turnedOff: string[];
  /** The picked template; null when none is. `own`: the counts while conflicts between unreported profiles do not count. */
  template: { name: string; counts: BaselineCounts; own: BaselineCounts | null } | null;
  /** The pinned reference device, only while the open device is compared with it. */
  reference?: { name: string; loadedAt: string | null; user: string; otherUser: boolean; counts: DeviceCounts };
  /** Only the template comparison: no counters, assignments or issues. */
  comparison?: true;
}

const STATUS_TONE = (s: Status): Tone => (s === 'Error' ? 'err' : s === 'Succeeded' ? 'ok' : s === 'NotReported' || s === 'NotApplicable' ? 'na' : 'warn');
const PHASE: Record<SectionPhase, PartStatus> = { idle: 'notLoaded', loading: 'loading', ready: 'loaded', needsPermission: 'needsPermission', error: 'error' };

const flagList = (flags: Record<RowFlag, boolean>) => (Object.keys(flags) as RowFlag[]).filter((f) => flags[f]);
/** The value an audit template recommends is part of the title of its recommendation, and titles stay out of exports. */
function reportMatch(s: Setting | undefined): { match?: ReportMatch } {
  if (s && !s.baseline && s.device) {
    const d = s.device;
    return { match: { key: d.label, label: DEVICE_LABEL[d.label], recommended: d.reference?.value ?? '', text: deviceMatchText(d), device: true } };
  }
  if (!s?.baseline) return {};
  const b = s.baseline.rules ? { ...s.baseline, recommended: '' } : s.baseline;
  return { match: { key: b.label, label: BASELINE_LABEL[b.label], recommended: b.label === 'same' ? '' : b.recommended, text: matchText(b), ...(b.rules ? { rule: ruleText(b.rules) } : {}) } };
}
/** A recommendation that names no single setting has only its title for a name; an export gives its number. */
const exportName = (s: Setting): Setting => (s.templateRow && !s.definitionId && s.baseline?.rules
  ? { ...s, displayName: `Recommendation ${s.baseline.rules.map((r) => r.id).join(', ')}` } : s);
const settingFlags = (s: Setting) => flagList({
  conflict: s.outcome === 'Conflict', multiple: profileCount(s) >= 2, error: s.reported === 'Error',
  notReported: s.reported === 'NotReported', notApplicable: s.reported === 'NotApplicable', unreported: unreported(s),
  different: s.baseline?.label === 'different', notSet: s.baseline?.label === 'notSet', manual: s.baseline?.label === 'manual', templateRow: s.templateRow === true,
  ...deviceFlags(s.device?.label, s.referenceRow === true),
});
/** An assignment is never a conflict or set by several profiles, so those two chips hide it. */
const itemFlags = (error: boolean, state: string, reported: boolean, device?: ItemMatch) => flagList({
  conflict: false, multiple: false, error, notReported: state === statusLabel('NotReported'), notApplicable: state === statusLabel('NotApplicable'), unreported: !reported,
  different: false, notSet: false, manual: false, templateRow: false,
  ...deviceFlags(device?.label, false),
});
/** Appended after the other flags, so a report without a reference device keeps its flags as they were. */
function deviceFlags(label: DeviceLabel | undefined, referenceRow: boolean): Record<'deviceDifferent' | 'onlyA' | 'onlyB' | 'notCompared' | 'referenceRow' | 'deviceDifference' | 'deviceDifferentStatus', boolean> {
  // deviceDifference: any of the labels the All differences chip shows.
  return { deviceDifferent: label === 'different', onlyA: label === 'onlyA', onlyB: label === 'onlyB', notCompared: label === 'notCompared', referenceRow, deviceDifference: label !== undefined && DIFFERENCES.includes(label), deviceDifferentStatus: label === 'differentStatus' };
}
const deviceItem = (m: ItemMatch | undefined, fromReference: boolean) =>
  ({ ...(m ? { device: { label: DEVICE_LABEL[m.label], text: itemMatchText(m) } } : {}), ...(fromReference ? { fromReference: true as const } : {}) });

/**
 * Settings in tree order: each category with its own settings; nested settings follow their parent as "Parent > Child".
 * `all`: where to look up the parents of a setting whose parent is not in the tree, to name them in its path.
 */
function groups(roots: TreeCategory[], own: Map<string, Setting>, all: Setting[] = []): ReportGroup[] {
  const byKey = new Map(all.map((s) => [s.key, s]));
  const parents = (s: Setting): string => {
    const p = s.parentKey ? byKey.get(s.parentKey) : undefined;
    return p ? [parents(p), p.displayName].filter(Boolean).join(' > ') : '';
  };
  const out: ReportGroup[] = [];
  const row = (s: Setting, path: string): ReportSetting => ({
    key: s.key, name: path, scope: s.scope, value: s.effectiveValue, outcome: s.templateRow ? '' : s.outcome, status: s.templateRow ? '' : statusLabel(s.reported),
    sources: s.sources.map((x, i) => ({ profile: x.profileName, type: TYPE_LABEL[x.profileType] ?? x.profileType, value: x.displayValue, status: statusLabel(x.reportedSummary), via: x.via,
      ...(s.sources.length > 1 && s.baseline?.sources[i] ? { match: BASELINE_LABEL[s.baseline.sources[i]!] } : {}) })),
    flags: settingFlags(s), search: [s.displayName, ...s.sources.flatMap((x) => [x.profileName, x.displayValue])],
    own: own.has(s.key) ? { value: own.get(s.key)!.effectiveValue, outcome: own.get(s.key)!.outcome, ...reportMatch(own.get(s.key)) } : null,
    ...reportMatch(s),
  });
  const flat = (n: TreeSetting, prefix: string): ReportSetting[] => {
    // A setting listed in a second place shows once, at its own place.
    if (n.alias) return [];
    const path = prefix ? `${prefix} > ${n.setting.displayName}` : n.setting.displayName;
    return [row(n.setting, path), ...n.children.flatMap((c) => flat(c, path))];
  };
  const walk = (c: TreeCategory, path: string[]) => {
    const here = [...path, c.name];
    const settings = c.children.filter((x): x is TreeSetting => x.kind === 'setting').flatMap((x) => flat(x, parents(x.setting)));
    if (settings.length > 0) out.push({ category: here.join(' > '), settings });
    for (const sub of c.children) if (sub.kind === 'category') walk(sub, here);
  };
  roots.forEach((r) => walk(r, []));
  return out;
}

/** Keys tie an issue to the row it names; html.ts turns them into links. */
const profileKey = (p: Profile) => `profile:${p.id}`;
const itemKey = (i: AssignmentItem) => `${i.section}:${i.id}`;
const profileItem = (p: Profile, m?: ItemMatch, referenceRow = false): ReportItem => {
  const status = worstStatus(p.reported.map((r) => r.status));
  return {
    key: profileKey(p), name: p.name, type: TYPE_LABEL[p.type] ?? p.type, intent: '', resolution: RESOLUTION_LABEL[p.resolution] ?? p.resolution,
    state: statusLabel(status), tone: STATUS_TONE(status), errorCode: null, reason: p.reason, via: p.via, ...(p.filterWarning && !referenceRow ? { filterWarning: p.filterWarning } : {}), detail: [],
    flags: itemFlags(status === 'Error', statusLabel(status), !profileUnreported(p) || p.filterWarning !== undefined, m), ...deviceItem(m, referenceRow),
  };
};
const detailRow = (d: DetailRow): ReportDetail => ({
  name: d.name, value: d.value, state: d.state?.label ?? '', tone: d.state?.tone ?? null, errorCode: d.errorCode ? formatErrorCode(d.errorCode) : null,
});
const assignmentItem = (i: AssignmentItem, more: DetailRow[], m?: ItemMatch, referenceRow = false): ReportItem => ({
  key: itemKey(i), name: i.name, type: i.typeLabel, intent: i.intent ?? '', resolution: RESOLUTION_LABEL[i.resolution] ?? i.resolution, state: i.state.label, tone: i.state.tone,
  errorCode: i.errorCode === null ? null : formatErrorCode(i.errorCode), reason: i.reason, via: i.via, ...(i.filterWarning && !referenceRow ? { filterWarning: i.filterWarning } : {}),
  detail: [...i.detail, ...more].map(detailRow), flags: itemFlags(hasError(i), i.state.label, i.reported || i.filterWarning !== undefined, m), ...deviceItem(m, referenceRow),
});

/** Everything loaded, so also what no profile reports and, with a template, what no profile sets. */
export const everything = (): FilterState => ({ ...emptyFilter(), showNotReported: true, baseline: 'any', device: 'any' });
/** The settings an export works on and those it shows: the same the panel draws (view.ts, phaseView) with the scope's filter. */
function scopeSettings(state: ViewState, scope: ExportScope, only = false): { f: FilterState; settings: Setting[]; shown: Setting[]; compared: Comparison | null; device: DeviceComparison | null } {
  if (!state.model) throw new Error('No device is loaded.');
  const f = scope === 'all' ? everything() : activeFilter(state);
  const loaded = [...withUnreportedConflicts(state.model.settings, f), ...sectionSettings(state.sections)];
  // The reference device is compared like the panel does (panel/template.ts, settingsTree): then no template is.
  const device = deviceComparison(state, loaded);
  if (device) {
    const listed = [...device.settings, ...device.rows];
    if (!only) return { f, settings: device.settings, shown: filterSettings(listed, f), compared: null, device };
    const narrow: FilterState = { ...f, device: f.device === 'all' ? 'any' : f.device, showNotReported: true };
    return { f, settings: device.settings, shown: filterSettings(listed, narrow), compared: null, device };
  }
  const compared = comparison(state, loaded);
  const settings = compared?.settings ?? loaded;
  // As in the panel, a setting no profile sets is only listed, never counted.
  const listed = [...settings, ...(compared?.rows ?? [])];
  if (!only) return { f, settings, shown: filterSettings(listed, f).map(exportName), compared, device: null };
  if (!compared) throw new Error('The template is not loaded.');
  // "All" is no filter here. What no profile reports stays, with its status: without it the setting would be missing unseen.
  const narrow: FilterState = { ...f, baseline: f.baseline === 'all' ? 'any' : f.baseline, showNotReported: true };
  return { f, settings, shown: filterSettings(listed.filter((s) => s.baseline), narrow).map(exportName), compared, device: null };
}

/**
 * The search and chips the HTML report opens with. The full report takes over the panel's, so it opens on what the user
 * was looking at; a print, the filtered report and the template comparison show all they hold (a filtered one names its
 * filters in the header).
 */
export const openingFilter = (state: ViewState, scope: ExportScope, kind: 'html' | 'pdf', only = false): FilterState =>
  (scope === 'all' && kind === 'html' && !only ? { ...activeFilter(state) } : everything());

/** `only`: only the settings of the picked template, see buildReport. */
export function exportCsv(state: ViewState, scope: ExportScope, only = false): string {
  const { settings, shown, compared, device } = scopeSettings(state, scope, only);
  if (device) {
    const name = referenceName(state);
    return toCsv(shown, [...settings, ...device.rows], {
      head: ['Comparison', 'Value on reference', 'Status on reference', 'Profiles on reference', 'Reference device'],
      cells: ({ device: d }) => (d ? [DEVICE_LABEL[d.label], d.reference?.value ?? '', d.reference ? statusLabel(d.reference.status) : '', d.reference?.profiles.join('; ') ?? '', name] : ['', '', '', '', '']),
    });
  }
  if (!compared) return toCsv(shown, settings);
  const { audit, ...template } = pickedTemplate(state)!;
  const name = templateName(template);
  return toCsv(shown, [...settings, ...compared.rows], {
    head: ['Comparison', 'Recommended', ...(audit ? ['Recommendation'] : []), 'Template'],
    cells: (s) => { const { match } = reportMatch(s); return [match?.label ?? '', match?.recommended ?? '', ...(audit ? [match?.rule ?? ''] : []), match ? name : '']; },
  });
}

/** The panel's filters on settings, as a report names them. */
const settingFilters = (f: FilterState): string[] => [
  f.query.trim() ? `Search settings: "${f.query.trim()}"` : '',
  f.conflicts ? 'Only conflicts' : '', f.multipleProfiles ? 'Only settings set by multiple profiles' : '', f.errors ? 'Only errors' : '', f.notReported ? 'Only not reported' : '',
  f.baseline !== 'all' && f.baseline !== 'any' ? `Template: ${BASELINE_CHIP[f.baseline]}` : '',
  f.device !== 'all' && f.device !== 'any' ? `Reference device: ${DEVICE_CHIP[f.device]}` : '',
  f.hideNotApplicable ? 'Hide not applicable' : '', f.showNotReported ? 'Show not reported' : '',
].filter((x) => x !== '');

const reportHead = (state: ViewState, now: Date) => {
  const m = state.model!;
  return {
    device: {
      name: m.device.name, os: m.platform && m.platform !== 'windows' ? `${platformById(m.platform).label} ${m.device.osVersion}`.trim() : m.device.osVersion,
      user: m.user?.upn ?? 'No primary user', lastSync: m.device.lastSync, serial: m.device.serialNumber,
    },
    loadedAt: state.loadedAt,
    exportedAt: now.toISOString(),
  };
};

/** The reference device as a report names it. */
const referenceHead = (state: ViewState, device: DeviceComparison): NonNullable<Report['reference']> => {
  const r = state.reference!;
  return { name: referenceName(state), loadedAt: r.loadedAt, user: r.model.user?.upn ?? 'No primary user', otherUser: otherUser(state), counts: device.counts };
};

const countLabels = (settings: (Setting | undefined)[]): BaselineCounts => {
  const counts: BaselineCounts = { same: 0, different: 0, notSet: 0, manual: 0 };
  for (const s of settings) if (s?.baseline) counts[s.baseline.label]++;
  return counts;
};

/**
 * "Only the template comparison": every setting of the picked template with its label, set by a profile or not. The counts
 * are those of the settings listed, so a search in a filtered one counts what it found.
 */
function buildComparison(state: ViewState, now: Date, scope: ExportScope): Report {
  const { f, settings, shown, compared, device } = scopeSettings(state, scope, true);
  const m = state.model!;
  if (device) {
    return {
      title: `Setting Lens device comparison: ${m.device.name}`, ...reportHead(state, now), comparison: true,
      counters: [], filters: scope === 'all' ? [] : settingFilters(f), settings: groups(buildTree(shown), new Map(), [...settings, ...device.rows]), sections: [], issues: [],
      incomplete: m.incomplete, turnedOff: [], template: null, reference: referenceHead(state, device),
    };
  }
  // As in the full report: both readings of a conflict between unreported profiles.
  const panels = scope === 'all' ? comparison(state, m.settings)!.settings : [];
  const own = new Map(panels.filter((s) => s.unreportedConflict && s.baseline).map((s) => [s.key, s]));
  return {
    title: `Setting Lens template comparison: ${m.device.name}`, ...reportHead(state, now), comparison: true,
    counters: [], filters: scope === 'all' ? [] : settingFilters(f), settings: groups(buildTree(shown), own, [...settings, ...compared!.rows]), sections: [], issues: [],
    // A profile that could not be read can be why a setting looks as if no profile sets it.
    incomplete: m.incomplete, turnedOff: [],
    template: { name: templateName(pickedTemplate(state)!), counts: countLabels(shown), own: own.size > 0 ? countLabels(shown.map((s) => own.get(s.key) ?? s)) : null },
  };
}

/** `only`: "Only the template comparison". Without it this is the device report. */
export function buildReport(state: ViewState, now: Date, scope: ExportScope, only = false): Report {
  if (only) return buildComparison(state, now, scope);
  const { f, settings, shown, compared, device } = scopeSettings(state, scope);
  const m = state.model!;
  // A picked template waits while the reference device is compared: it is not "picked but not loaded" then.
  const template = device ? null : pickedTemplate(state);
  // Only the full report can switch between the two readings; the filtered one holds the panel's.
  const panels = scope === 'all' && !device ? comparison(state, m.settings) : null;
  const own = new Map(scope === 'all' ? (panels?.settings ?? m.settings).filter((s) => s.unreportedConflict).map((s) => [s.key, s]) : []);
  const counts = totalCounts(buildTree(settings));
  const issues = issueLists({ ...m, settings }, state);
  const itemFilter: ItemFilter = scope === 'all' ? { query: '', errors: false, showNotReported: true } : { ...state.profileFilter, showNotReported: f.showNotReported };
  const platform = m.platform ?? 'windows';

  const filters = scope === 'all' ? [] : [
    ...settingFilters(f),
    state.profileFilter.query.trim() ? `Search assignments: "${state.profileFilter.query.trim()}"` : '',
    state.profileFilter.errors ? 'Assignments with errors only' : '',
  ].filter((x) => x !== '');

  // The same parts the Assignments tab draws (view.ts, sectionBlock).
  const sections = shownSections(state.off).map((s): ReportPart => {
    // While the reference device is compared, each profile and entry carries its label; what only the reference has follows.
    const cmp = sectionComparison(state, s.id);
    const profileMatch = (p: Profile) => profileItem(p, cmp?.profiles?.matches.get(p.id));
    const refProfiles = cmp?.profiles ? filterProfiles(cmp.profiles.onlyA, itemFilter).map((p) => profileItem(p, cmp.profiles?.matches.get(`ref:${p.id}`), true)) : [];
    if (s.id === 'configuration' || s.id === 'updates') {
      const profiles = filterProfiles(m.profiles.filter((p) => (s.id === 'updates') === isUpdateProfile(p)), itemFilter);
      return { title: s.title, status: 'loaded', message: '', note: '', items: [...profiles.map(profileMatch), ...refProfiles], incomplete: [] };
    }
    // Settings Catalog script profiles (Linux) also show under Scripts; they come with the device.
    const scriptProfiles = s.id === 'scripts' ? [...filterProfiles(m.profiles.filter((p) => p.type === 'Script'), itemFilter).map(profileMatch), ...refProfiles] : [];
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
      items: [
        ...scriptProfiles, ...filterItems(st.data?.items ?? [], itemFilter).map((i) => assignmentItem(i, more(i), cmp?.items?.matches.get(i.id))),
        ...(cmp?.items && st.phase === 'ready' ? filterItems(cmp.items.onlyA, itemFilter).map((i) => assignmentItem(i, [], cmp.items?.matches.get(`ref:${i.id}`), true)) : []),
      ],
      incomplete: st.data?.incomplete ?? [],
    };
  });

  const path = (x: Setting): ReportIssue => ({ name: x.displayName, detail: x.categoryPath.join(' > '), key: x.key, flags: settingFlags(x) });
  const toCheck = issues.filterWarnings.length + issues.profileFilterWarnings.length;
  const issueGroups: ReportIssues[] = [
    { title: 'Conflicts', entries: issues.conflicts.map((x) => ({ ...path(x), ...(own.has(x.key) ? { unreportedConflict: true as const } : {}) })) },
    { title: 'Errors', entries: issues.errors.map(path) },
    {
      title: 'Assignment errors',
      entries: issues.itemErrors.map(({ section, item }) => ({
        name: item.name, key: itemKey(item), flags: itemFlags(true, item.state.label, item.reported), detail: `${sectionTitle(section)} > ${item.state.label}${item.errorCode !== null ? `, error code ${formatErrorCode(item.errorCode)}` : ''}`,
      })),
    },
    {
      title: 'Filters to check',
      entries: [...issues.profileFilterWarnings.map((p) => ({ name: p.name, detail: p.filterWarning ?? '', key: profileKey(p), flags: [] as RowFlag[] })), ...issues.filterWarnings.map(({ item }) => ({ name: item.name, key: itemKey(item), flags: itemFlags(hasError(item), item.state.label, true), detail: item.filterWarning ?? '' }))],
    },
    { title: 'Not reported', entries: issues.notReported.map(path) },
    { title: 'Resolution gaps', entries: issues.gaps.map((p) => ({ name: p.name, detail: p.reason, key: profileKey(p), flags: [] })) },
    { title: 'Unmatched results', entries: issues.unmatched.map(({ p, r }) => ({ name: p.name, detail: `${r.name}, ${statusLabel(r.status)}`, key: profileKey(p), flags: [] })) },
  ].filter((g) => g.entries.length > 0);

  return {
    title: `Setting Lens: ${m.device.name}`,
    ...reportHead(state, now),
    counters: [
      { label: 'Settings', n: counts.settings }, { label: 'Conflicts', n: counts.conflicts, ...(own.size > 0 ? { own: counts.conflicts - own.size } : {}) }, { label: 'Errors', n: counts.errors + issues.itemErrors.length },
      { label: 'Not reported', n: counts.notReported }, { label: 'Gaps', n: issues.gaps.length },
      ...(toCheck > 0 ? [{ label: 'Check filters', n: toCheck }] : []),
    ],
    filters,
    settings: groups(buildTree(shown), own),
    sections,
    issues: issueGroups,
    // As in the panel header; each section part carries its own.
    incomplete: template && !compared ? [...m.incomplete, `${templateName(template)} was picked but not loaded, so nothing is compared with it.`] : m.incomplete,
    turnedOff: state.off.map(sectionTitle),
    template: template && compared ? { name: templateName(template), counts: compared.counts, own: own.size > 0 ? panels!.counts : null } : null,
    ...(device ? { reference: referenceHead(state, device) } : {}),
  };
}
