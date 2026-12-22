import { combinedNote } from '../core/aggregate';
import { ASSIGNMENT_ROOTS, TEMPLATE_ROOTS, ZERO_GUID } from '../core/constants';
import { DIFFERENCES, emptyFilter, filterProfiles, filterSettings, isFiltering, noDeviceReport, profileCount, profileUnreported, unreported, withUnreportedConflicts, type FilterState } from '../core/filter';
import { worstStatus } from '../core/status';
import { buildTree, totalCounts, type Counts, type TreeCategory, type TreeNode, type TreeSetting } from '../core/tree';
import type { Comparison } from '../core/baseline';
import type { BaselineLabel, Model, Profile, ProfileType, Setting, Source, Status, StatusFrom } from '../core/types';
import { icon, type IconName } from './icons';
import { platformById, type PlatformId } from '../core/platform';
import { filterItems, type ItemFilter } from '../assign/filter';
import { SOURCES } from '../assign/registry';
import { shownSections } from '../assign/choice';
import { sectionSettings, sectionTitle, type SectionInfo } from '../assign/sections';
import type { AssignmentItem, ItemState, SectionId, SectionPhase, Tone } from '../assign/types';
import { isUpdateProfile } from '../assign/updates';
import { itemUrl, profileUrl } from './links';
import { missingSections } from '../export/run';
import type { Actions, ExportKind, Tab, ViewState } from './state';
import { THEME_LABEL } from './theme';
import { activeFilter, comparison, hasTemplates, pickedTemplate, settingsTree, templateName, templateReady } from './template';
import { isQueued } from './queue';
import { canPin, comparingReference, deviceComparison, otherUser, pendingFits, referenceChoice, sectionComparison } from './reference';
import { comparisonFilter, entryShown, filterIssues, hiddenLine, profileShown, type ComparisonFilter } from './compared';
import type { DeviceComparison } from '../core/device';
import type { DeviceChip } from './labels';
import type { EntryComparison, ItemMatch } from '../assign/compare';
import { referenceName, BASELINE_CHIP, BASELINE_LABEL, type BaselineChip, CHIP_LABEL, type ChipKey, COMPARE_NOTE, countsLine, DEVICE_CHIP, DEVICE_LABEL, DEVICE_NOTE, OTHER_USER_NOTE, deviceCountsLine, deviceMatchText, itemMatchText, matchText, formatErrorCode, issueLists, RESOLUTION_LABEL, statusLabel, TYPE_LABEL, when } from './labels';

export { statusLabel, formatErrorCode } from './labels';

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;

export function h(tag: string, attrs: Attrs = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const FROM_TEXT: Record<StatusFrom, string> = {
  parent: 'Intune reports no status for this setting; shown is the status of its parent setting.',
  profile: 'Intune reports no per-setting status for this profile; shown is the status of the whole profile.',
};
const STATUS_ICON: Record<string, IconName> = {
  Succeeded: 'check', Error: 'dismiss', Conflict: 'dismiss', NotApplicable: 'minus', NotReported: 'dashed', Loading: 'refresh', Unavailable: 'question', Unknown: 'question',
};
/** A status taken from the parent setting or the whole profile keeps its colour, gets a dashed outline and says where it comes from. */
const badge = (s: Status, from?: StatusFrom) => {
  const key = s.startsWith('Unknown(') ? 'Unknown' : s;
  return h('span', { class: `st st-${key}${from ? ' inherited' : ''}`, title: from ? FROM_TEXT[from] : undefined },
    STATUS_ICON[key] ? icon(STATUS_ICON[key], 12) : null, statusLabel(s), from ? h('span', { class: 'from' }, from) : null);
};
/** Windows shows its version only, as before; other platforms name themselves first ("iOS/iPadOS 18.1"). */
const osLine = (m: Model) => (m.platform && m.platform !== 'windows' ? `${platformById(m.platform).label} ${m.device.osVersion}`.trim() : m.device.osVersion);
/** Auto keeps the half-filled circle (follows the admin center or the browser); Dark and Light get a moon and a sun so the active choice is visible. */
const THEME_ICON: Record<ViewState['theme'], IconName> = { auto: 'theme', dark: 'moon', light: 'sun' };
const TAB_LABEL: Record<Tab, string> = { settings: 'Settings', assignments: 'Assignments', issues: 'Issues' };
const domId = (prefix: string, id: string) => `${prefix}-${encodeURIComponent(id)}`;
export function render(root: HTMLElement, state: ViewState, a: Actions): void {
  const active = document.activeElement as HTMLInputElement | null;
  const focusId = active && root.contains(active) ? active.id : '';
  const selection = active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd ?? active.selectionStart] : null;
  root.replaceChildren(...view(state, a));
  if (focusId) {
    const el = document.getElementById(focusId) as HTMLInputElement | null;
    el?.focus();
    if (el && selection && typeof el.setSelectionRange === 'function') el.setSelectionRange(selection[0], selection[1]);
  }
}

const searchBox = (input: HTMLElement) => h('div', { class: 'search' }, icon('search'), input);

function message(title: string, text: string, iconName: IconName, action?: HTMLElement, extra?: HTMLElement): HTMLElement {
  return h('section', { class: 'message', role: 'status' },
    h('div', { class: 'message-icon', 'aria-hidden': 'true' }, icon(iconName, 20)), h('h2', {}, title), h('p', {}, text), extra ?? null, action ?? null);
}
const primary = (label: string, onclick: () => void) => h('button', { class: 'primary', onclick }, label);

/**
 * Refresh, Theme and Options. The device header shows all three; message screens show them in a bar of their own,
 * with Refresh only where there is a device to reload. The theme button names its choice in visible text, because the
 * Auto icon alone was not recognized.
 */
function tools(state: ViewState, a: Actions, withRefresh: boolean): HTMLElement[] {
  const themeLabel = THEME_LABEL[state.theme];
  return [
    withRefresh ? h('button', { id: 'refresh', class: 'ib', 'aria-label': 'Refresh', title: 'Refresh', onclick: () => a.refresh() }, icon('refresh')) : null,
    h('button', { id: 'theme', class: 'ib ib-text', 'aria-label': `Theme: ${themeLabel}`, title: `Theme: ${themeLabel}. Click to switch (Auto, Dark, Light); Auto follows the Intune admin center, or the browser until an admin center page has been open.`, onclick: () => a.cycleTheme() },
      icon(THEME_ICON[state.theme]), h('span', { class: 'ib-label' }, themeLabel)),
    h('button', { id: 'options', class: 'ib', 'aria-label': 'Options', title: 'Options', onclick: () => a.openOptions() }, icon('options')),
  ].filter((b): b is HTMLElement => b !== null);
}

const DEVICE_PHASES: ViewState['phase'][] = ['signIn', 'notSupported', 'error'];

function view(state: ViewState, a: Actions): Node[] {
  const screen = phaseView(state, a);
  const body = state.phase === 'ready' && state.model ? screen
    : [h('div', { class: 'screen-tools' }, ...tools(state, a, DEVICE_PHASES.includes(state.phase))), ...screen];
  if (!state.pendingDevice || state.phase === 'noDevice' || state.phase === 'config') return body;
  const banner = h('div', { class: 'pending', role: 'status' },
    h('span', {}, `Another device is open in ${({ intune: 'Intune', defender: 'Defender', entra: 'Entra' })[state.pendingSource]}.`),
    h('button', { id: 'load-device', class: 'primary', onclick: () => a.loadPending() }, 'Load this device'));
  const offer = compareOffer(state, a);
  // On the device view the banner joins the fixed header, so it stays in view while the content scrolls.
  const top = body.find((n): n is HTMLElement => n instanceof HTMLElement && n.classList.contains('top'));
  if (top) { top.prepend(banner, ...(offer ? [offer] : [])); return body; }
  return [banner, ...(offer ? [offer] : []), ...body];
}

/**
 * Under the blue bar: one click pins the loaded device (in place of the old reference) and compares the waiting device
 * with it. Not there when the loaded device already is the reference: "Load this device" compares then.
 */
function compareOffer(state: ViewState, a: Actions): HTMLElement | null {
  const m = state.model;
  if (!m || referenceChoice(state) === 'isReference' || !pendingFits(state)) return null;
  const ready = canPin(state);
  const r = state.reference;
  const what = loadingParts(state).join('. ');
  // Laid out as the blue bar above: what happens on the left, the button on the right.
  // A device name stays on one line instead of breaking at its hyphen.
  const name = (n: string) => h('span', { class: 'device-name' }, n);
  // Clicked while the shown device still loads: it waits for that, then pins and compares (main.ts), or is cancelled.
  if (state.compareQueued && !ready) {
    return h('div', { id: 'compare-offer', class: 'compare-offer' },
      h('span', {}, 'Waiting for ', name(m.device.name), ` to finish loading, then compares it with the new device${what ? ` (${what})` : ''}.`),
      h('button', { id: 'compare-pending', class: 'warn-button', onclick: () => a.cancelCompare() }, 'Cancel'));
  }
  const loading = ready ? [] : [' once it has finished loading', ...(what ? [` (${what})`] : [])];
  const text = r ? ['Compare the new device with ', name(m.device.name), ...loading, ' instead of the reference ', name(referenceName(state)), '.'] : ['Compare the new device with ', name(m.device.name), ...loading, '.'];
  return h('div', { id: 'compare-offer', class: 'compare-offer' },
    h('span', {}, ...text),
    h('button', { id: 'compare-pending', class: 'warn-button', onclick: () => a.compareWithPending() }, r ? 'Use as new reference and compare' : 'Use as reference and compare'));
}

/** Load apps or scripts from the header: loading, loaded, or for a permission or error, the section in Assignments. */
const LOADS: [SectionId, string][] = [['apps', 'apps'], ['scripts', 'scripts']];
function loadButton(state: ViewState, platform: PlatformId | null, a: Actions, id: SectionId, noun: string): HTMLElement | null {
  const src = SOURCES[id];
  if (!src || state.off.includes(id) || (platform && !src.platforms.includes(platform))) return null;
  const phase = state.sections[id].phase;
  const upper = noun[0].toUpperCase() + noun.slice(1);
  // Asked for while the device still loads. An opened section waits by itself, so there is nothing to take back.
  const queued = isQueued(state, id);
  const text = queued ? `${upper} queued` : phase === 'loading' ? `Loading ${noun}` : phase === 'ready' ? `${upper} loaded` : `Load ${noun}`;
  const onclick = phase === 'idle' ? () => a.loadSection(id) : () => { a.setTab('assignments'); a.openSection(id, 'open'); };
  return h('button', { id: `load-${id}`, class: 'outline', disabled: phase === 'loading' || phase === 'ready' || (queued && state.openSections.has(id)), onclick,
    ...(queued ? { 'aria-pressed': 'true', title: `Loads when the profiles are done.${state.openSections.has(id) ? '' : ' Click to take it out again.'}` } : {}) }, text);
}

function phaseView(state: ViewState, a: Actions): Node[] {
  switch (state.phase) {
    case 'config': return [message('Set up the extension', state.message || 'The extension needs an app registration.', 'options', primary('Open options', () => a.openOptions()))];
    case 'noDevice': return [message('No device open', 'Open a device in the Intune admin center (or in Defender or Entra, if you allowed them in the options) to see its settings.', 'device')];
    case 'signIn': return [message('Sign in', state.message || 'Sign in to read Intune data for this device.', 'person', primary('Sign in', () => a.signIn()))];
    case 'notSupported': return [message('Not supported', state.message, 'warning')];
    case 'error': return [message('Something went wrong', state.message, 'dismiss', primary('Try again', () => a.refresh()))];
    case 'defenderWaiting': return [message('Waiting for Defender', "Open the device's Overview tab in Defender so Setting Lens can read its Entra device ID.", 'device')];
    // message carries the portal: Defender or Entra.
    case 'notInIntune': return [message('Not in Intune', `This device isn't in Intune. ${state.message} knows it, but Intune has no device with this Entra device ID.`, 'device')];
    case 'loading': {
      const el = message('Loading', state.progress || 'Loading', 'refresh', undefined, h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {})));
      el.setAttribute('aria-busy', 'true');
      // The platform is not known yet: a section that has nothing for it is left out when the device is done.
      const load = LOADS.map(([id, noun]) => loadButton(state, null, a, id, noun)).filter((b): b is HTMLElement => b !== null);
      return load.length > 0 ? [el, h('div', { class: 'head-actions queue' }, ...load)] : [el];
    }
    case 'ready': return state.model
      ? ready(state, { ...state.model, settings: [...withUnreportedConflicts(state.model.settings, state.filter), ...sectionSettings(state.sections)] }, a)
      : [message('Loading', state.progress, 'refresh')];
  }
}

function ready(state: ViewState, m: Model, a: Actions): Node[] {
  const counts = totalCounts(buildTree(m.settings));
  const gaps = m.profiles.filter((p) => p.resolutionGap).length;
  const only = (patch: Partial<FilterState>) => () => { a.setFilter({ ...emptyFilter(), ...patch }); a.setTab('settings'); };
  const issues = issueLists(m, state);
  const toCheck = issues.filterWarnings.length + issues.profileFilterWarnings.length;
  const errorCount = counts.errors + issues.itemErrors.length;
  const counter = (label: string, n: number, aria: string, tone: '' | 'err' | 'warn', onclick: () => void, title?: string) =>
    h('button', { class: `counter${tone && n > 0 ? ` ${tone}` : ''}`, 'aria-label': aria, onclick, ...(title ? { title } : {}) },
      h('span', { class: 'n' }, String(n)), h('span', { class: 'label' }, label));
  const isReference = referenceChoice(state) === 'isReference';
  const header = h('header', { class: 'head' },
    h('div', { class: 'title' },
      h('div', { class: 'device-tile', 'aria-hidden': 'true' }, icon('device', 20)),
      h('div', { class: 'title-text' }, h('h1', {}, m.device.name), h('p', { class: 'os' }, osLine(m), isReference ? h('span', { class: 'tag' }, 'Reference device') : null)),
      ...tools(state, a, true)),
    h('p', { class: 'meta' },
      h('span', { class: 'meta-item' }, icon('person', 14), m.user?.upn ?? 'No primary user'),
      h('span', { class: 'meta-item' }, `Last sync ${when(m.device.lastSync)}`),
      h('button', { id: 'open-device', class: 'link meta-item', onclick: () => a.openDevice(m.device.id) }, 'Open in Intune', icon('external', 12)),
      m.device.entraId ? h('button', { id: 'open-entra', class: 'link meta-item', onclick: () => a.openEntra(m.device.entraId as string) }, 'Open in Entra', icon('external', 12)) : null,
      state.defenderMachineId ? h('button', { id: 'open-defender', class: 'link meta-item', onclick: () => a.openDefender(state.defenderMachineId as string) }, 'Open in Defender', icon('external', 12)) : null),
    h('div', { class: 'head-actions' },
      // Once the device has fully loaded: per-setting status and the sections that load with it.
      isReference ? null : h('button', { id: 'pin', class: 'outline', disabled: !canPin(state), title: 'Compare other devices with this one while the panel is open', onclick: () => a.pinReference() }, 'Use as reference'),
      ...LOADS.map(([id, noun]) => loadButton(state, m.platform ?? 'windows', a, id, noun))),
    h('div', { class: 'counters' },
      counter('Settings', counts.settings, `${counts.settings} settings, show all`, '', only({})),
      counter('Conflicts', counts.conflicts, `${counts.conflicts} conflicts, show only these`, 'err', only({ conflicts: true })),
      // Assignment errors live in Issues; the settings filter would hide them.
      counter('Errors', errorCount, `${errorCount} errors, show only these`, 'err',
        issues.itemErrors.length > 0 ? () => a.setTab('issues') : only({ errors: true }), 'Counts settings and the assignment sections loaded so far.'),
      counter('Not reported', counts.notReported, `${counts.notReported} not reported, show only these`, '', only({ notReported: true })),
      counter('Gaps', gaps, `${gaps} resolution gaps, open Issues`, 'warn', () => a.setTab('issues')),
      // Only when there are some, so it stands out once a section that brings one has loaded.
      toCheck > 0 ? counter('Check filters', toCheck, `${toCheck} filters to check, open Issues`, 'warn', () => {
        a.setTab('issues');
        const group = document.getElementById('filters-to-check');
        if (!group) return;
        // The device header stays in view and would cover the heading.
        group.style.scrollMarginTop = `${document.querySelector<HTMLElement>('.top')?.offsetHeight ?? 0}px`;
        group.scrollIntoView?.({ block: 'start' });
      }, 'Assignments whose filter Intune overrules, in the sections loaded so far.') : null),
    loadingLine(state),
    state.notice ? h('p', { class: 'notice', role: 'status' }, state.notice) : null,
    h('p', { class: 'meta' }, `Loaded ${when(state.loadedAt)}`),
    m.incomplete.length > 0
      ? h('details', { class: 'incomplete' }, h('summary', {}, `Incomplete data (${m.incomplete.length})`), h('ul', {}, ...m.incomplete.map((t) => h('li', {}, t))))
      : null);
  const actionable = issues.conflicts.length + issues.errors.length + issues.gaps.length + issues.itemErrors.length + toCheck;
  // The badge counts what the tab shows: the profiles plus every loaded section, without a search.
  const countFilter: ItemFilter = { query: '', errors: false, showNotReported: state.filter.showNotReported };
  const assignmentCount = filterProfiles(m.profiles, countFilter).length
    + shownSections(state.off).reduce((n, s) => n + (state.sections[s.id].phase === 'ready' ? filterItems(state.sections[s.id].data?.items ?? [], countFilter).length : 0), 0);

  const tabExtra: Record<Tab, HTMLElement | null> = {
    settings: null,
    assignments: h('span', { class: 'bdg na' }, String(assignmentCount)),
    issues: actionable > 0 ? h('span', { class: 'bdg warn', title: 'Conflicts, errors, resolution gaps and filters to check' }, String(actionable)) : null,
  };
  const tabs = h('nav', { class: 'tabs', role: 'tablist' },
    ...(['settings', 'assignments', 'issues'] as Tab[]).map((t) =>
      h('button', { id: `tab-${t}`, role: 'tab', 'aria-selected': String(state.tab === t), onclick: () => a.setTab(t) }, TAB_LABEL[t], tabExtra[t])));
  const body = state.tab === 'settings' ? settingsTab(state, m, a) : state.tab === 'assignments' ? assignmentsTab(state, m, a) : issuesTab(state, m, a);
  // Only the tab content scrolls; the device header and the tabs stay in view.
  return [h('div', { class: 'top' }, referenceBar(state, a), header, tabs), body];
}

/** What is still loading (per-setting status, sections), with a spinner so a partial view is easy to tell apart. */
function loadingParts(state: ViewState): string[] {
  const sections = shownSections(state.off).filter((s) => state.sections[s.id].phase === 'loading').map((s) => s.title);
  return [state.progress, sections.length > 0 ? `Loading ${sections.join(', ')}` : ''].filter((x) => x !== '');
}
function loadingLine(state: ViewState): HTMLElement | null {
  const parts = loadingParts(state);
  if (parts.length === 0) return null;
  return h('p', { class: 'progress', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), parts.join('. '));
}

/** The pinned reference device: a slim bar above the device header, on every tab. */
/** "a Windows", "an iOS/iPadOS": the platform label with its article. */
const aPlatform = (id: PlatformId | undefined) => { const label = platformById(id ?? 'windows').label; return `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`; };
function referenceBar(state: ViewState, a: Actions): HTMLElement | null {
  const r = state.reference;
  if (!r) return null;
  const name = referenceName(state);
  return h('div', { id: 'reference', class: 'reference', role: 'status' },
    h('span', { class: 'reference-name' }, r.loading ? `Reloading the reference device ${name}`
      // Kept for the next device of its platform, but the shown device cannot be compared with it.
      : referenceChoice(state) === 'otherPlatform' && state.model
        ? `Reference: ${name} (${platformById(r.model.platform ?? 'windows').label}), not compared: this is ${aPlatform(state.model.platform)} device`
        : `Reference: ${name}, loaded ${when(r.loadedAt)}`),
    h('button', { id: 'reference-reload', class: 'link', disabled: r.loading, onclick: () => a.reloadReference() }, 'Reload'),
    h('button', { id: 'reference-unpin', class: 'link', onclick: () => a.unpinReference() }, 'Unpin'),
    r.message ? h('p', { class: 'warn' }, r.message) : null);
}

/** The value of the "Compare with" entry for the reference device. */
const REFERENCE_VALUE = 'reference';

/**
 * "Compare with": None, the templates (Windows) and the pinned reference device. Once something is compared, its count
 * line and its filter group. Reads "Compare with template" while nothing is pinned, as before.
 */
function templatePicker(state: ViewState, compared: Comparison | null, device: DeviceComparison | null, a: Actions): (HTMLElement | null)[] {
  const choice = referenceChoice(state);
  const r = state.reference;
  const platformNote = r && choice === 'otherPlatform'
    ? h('p', { id: 'reference-platform', class: 'note' }, `The reference device is ${aPlatform(r.model.platform)} device; only devices of the same platform can be compared.`)
    : null;
  const templates = hasTemplates(state.model);
  const offer = choice === 'ready';
  if (!templates && !offer) return [platformNote];
  const { list, picked, items, message } = state.template;
  const value = comparingReference(state) ? REFERENCE_VALUE : picked ?? '';
  const option = (v: string, label: string) => h('option', { value: v, selected: v === value }, label);
  const templateOptions = templates ? (list ?? []).map((t) => option(t.id, templateName(t))) : [];
  const onTemplate = templates && !comparingReference(state);
  const loading = !onTemplate || message ? '' : !list ? 'Loading the templates' : picked && !items ? 'Loading the template' : '';
  const pick = (v: string) => (v === REFERENCE_VALUE ? a.pickReference() : a.pickTemplate(v || null));
  return [
    h('div', { class: 'template' },
      h('label', { for: 'template' }, r ? 'Compare with' : 'Compare with template'),
      h('select', { id: 'template', disabled: !list && !offer, onchange: (e: Event) => pick((e.target as HTMLSelectElement).value) },
        option('', 'None'),
        ...(r && templateOptions.length > 0 ? [h('optgroup', { label: 'Templates' }, ...templateOptions)] : templateOptions),
        offer && r ? option(REFERENCE_VALUE, `Reference device: ${referenceName(state)}`) : null)),
    platformNote,
    onTemplate && (message || loading) ? h('p', { id: 'template-state', class: message ? 'warn' : 'note', role: 'status' }, message || loading) : null,
    device ? h('p', { class: 'note compared' }, `${deviceCountsLine(device.counts)} ${DEVICE_NOTE}${otherUser(state) ? ` ${OTHER_USER_NOTE}` : ''}`) : null,
    deviceChips(state, device, a, true),
    compared ? h('p', { class: 'note compared' }, `${countsLine(compared.counts)} ${COMPARE_NOTE}`) : null,
    templateChips(state, compared, a, true),
  ];
}

/**
 * The filter group of a comparison. One selection (filter.baseline, filter.device) for every tab; the counts count
 * settings, so only the Settings tab shows them.
 */
function templateChips(state: ViewState, compared: Comparison | null, a: Actions, counts: boolean): HTMLElement | null {
  if (!compared) return null;
  const chip = (key: BaselineChip) => h('button', {
    id: `baseline-${key}`, class: 'chip', 'data-baseline': key, 'aria-pressed': String(state.filter.baseline === key), onclick: () => a.setFilter({ baseline: key }),
  }, key === 'all' || !counts ? BASELINE_CHIP[key] : `${BASELINE_CHIP[key]} · ${compared.counts[key]}`);
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Template comparison' }, ...(Object.keys(BASELINE_CHIP) as BaselineChip[]).map(chip));
}
function deviceChips(state: ViewState, device: DeviceComparison | null, a: Actions, counts: boolean): HTMLElement | null {
  if (!device) return null;
  const chip = (key: DeviceChip) => h('button', {
    id: `device-${key}`, class: 'chip', 'data-device': key, 'aria-pressed': String(state.filter.device === key), onclick: () => a.setFilter({ device: key }),
  }, key === 'all' || !counts ? DEVICE_CHIP[key] : `${DEVICE_CHIP[key]} · ${key === 'differences' ? DIFFERENCES.reduce((n, l) => n + device.counts[l], 0) : device.counts[key]}`);
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Device comparison' }, ...(Object.keys(DEVICE_CHIP) as DeviceChip[]).map(chip));
}

/** What Assignments and Issues need of the comparison chosen in Settings. */
interface Compared { compared: Comparison | null; device: DeviceComparison | null; filter: ComparisonFilter; labelled: Setting[] }
function comparedOf(state: ViewState, m: Model): Compared {
  const device = deviceComparison(state, m.settings);
  const compared = comparison(state, m.settings);
  return { compared, device, filter: comparisonFilter(state), labelled: device?.settings ?? compared?.settings ?? m.settings };
}

/** Assignments and Issues: the chips of the comparison chosen in Settings, which is the only place to change it. */
function comparedWith(state: ViewState, c: Compared, a: Actions): (HTMLElement | null)[] {
  const name = c.device ? `the reference device ${referenceName(state)}` : c.compared ? templateName(pickedTemplate(state)!) : null;
  if (!name) return [];
  return [h('p', { id: 'compared-with', class: 'note' }, `Compared with ${name}. Change this in Settings.`), deviceChips(state, c.device, a, false), templateChips(state, c.compared, a, false)];
}

function settingsTab(state: ViewState, m: Model, a: Actions): HTMLElement {
  const { roots, compared, device } = settingsTree(state, m.settings);
  const firstTemplate = roots.find((r) => TEMPLATE_ROOTS.includes(r.name) && !ASSIGNMENT_ROOTS.includes(r.name));
  const firstAssignment = roots.find((r) => ASSIGNMENT_ROOTS.includes(r.name));
  const open = isFiltering(activeFilter(state));
  const counted: Partial<Record<ChipKey, number>> = {
    multipleProfiles: m.settings.filter((s) => profileCount(s) >= 2).length,
    hideNotApplicable: m.settings.filter((s) => s.reported === 'NotApplicable').length,
    showNotReported: m.settings.filter(unreported).length,
  };
  const chip = (key: ChipKey) =>
    h('button', { class: 'chip', 'data-chip': key, 'aria-pressed': String(state.filter[key]), onclick: () => a.setFilter({ [key]: !state.filter[key] } as Partial<FilterState>) }, counted[key] === undefined ? CHIP_LABEL[key] : `${CHIP_LABEL[key]} · ${counted[key]}`);
  const items = roots.flatMap((r) => [
    r === firstTemplate ? h('li', { class: 'divider', 'aria-hidden': 'true' }, 'Template profiles') : null,
    r === firstAssignment ? h('li', { class: 'divider', 'aria-hidden': 'true' }, 'Assignment settings') : null,
    categoryNode(r, state, a, open),
  ]).filter((x): x is HTMLElement => x !== null);
  return h('section', { class: 'tab-settings' },
    searchBox(h('input', {
      id: 'search', type: 'search', placeholder: 'Search settings, values, profiles', 'aria-label': 'Search settings, values, profiles',
      value: state.filter.query, oninput: (e: Event) => a.setFilter({ query: (e.target as HTMLInputElement).value }),
    })),
    ...templatePicker(state, compared, device, a),
    referenceChoice(state) === 'isReference' ? h('p', { id: 'is-reference', class: 'note' }, 'This is the reference device.') : null,
    h('div', { class: 'chips' }, ...(Object.keys(CHIP_LABEL) as ChipKey[]).map(chip)),
    h('div', { class: 'toolbar' },
      h('button', { id: 'expand-all', class: 'tool', onclick: () => a.expandAll() }, 'Expand all'),
      h('button', { id: 'collapse-all', class: 'tool', onclick: () => a.collapseAll() }, 'Collapse all'),
      h('span', { class: 'spacer' }),
      exportMenu(state, a)),
    items.length > 0
      ? h('ul', { class: 'tree', role: 'tree', 'aria-label': 'Settings' }, ...items)
      : h('p', { class: 'empty' }, 'No settings match.'));
}

const EXPORTS: [ExportKind, string, string][] = [
  ['html', 'export-html', 'Download HTML'], ['markdown', 'export-markdown', 'Download Markdown'], ['pdf', 'export-pdf', 'Save as PDF'],
  ['copyMarkdown', 'export-copy-markdown', 'Copy as Markdown'], ['copyCsv', 'export-copy-csv', 'Copy settings as CSV'],
];
/**
 * A details element, so it reads as one to keyboard and screen reader. Its open state is kept in the view state: the panel
 * is drawn again when a box is ticked and while data loads in the background. The same menu on both tabs.
 */
function exportMenu(state: ViewState, a: Actions): HTMLElement {
  // The button keeps the focus, which the entry loses when the menu closes.
  const close = () => { document.getElementById('export-menu')?.focus(); a.setExport({ open: false }); };
  const missing = missingSections(state).map((s) => s.title);
  const box = (id: string, key: 'filtered' | 'onlyTemplate' | 'loadFirst', label: string, usable = true) => h('label', {}, h('input', {
    id, type: 'checkbox', checked: usable && state.exportMenu[key], disabled: !usable, onchange: (e: Event) => a.setExport({ [key]: (e.target as HTMLInputElement).checked }),
  }), label);
  return h('details', { class: 'export', open: state.exportMenu.open, onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === 'Escape' && state.exportMenu.open) close(); } },
    h('summary', { id: 'export-menu', class: 'tool', title: 'Export the device report', onclick: (e: Event) => { e.preventDefault(); a.setExport({ open: !state.exportMenu.open }); } },
      icon('copy', 14), 'Export'),
    h('div', { class: 'export-menu' },
      h('div', { class: 'export-options', role: 'group', 'aria-label': 'Export options' },
        box('export-filtered', 'filtered', 'Only what the filters show'),
        // Reads as off while the template is not there: the export is the device report then.
        comparingReference(state) ? box('export-only-template', 'onlyTemplate', 'Only the device comparison')
          : pickedTemplate(state) ? box('export-only-template', 'onlyTemplate', 'Only the template comparison', templateReady(state)) : null,
        missing.length > 0 ? box('export-load-first', 'loadFirst', `Load ${missing.join(', ')} first`) : null),
      h('div', { class: 'export-list', role: 'menu' }, ...EXPORTS.map(([kind, id, label]) => h('button', {
        id, class: 'tool', role: 'menuitem', disabled: state.exportMenu.waiting, onclick: () => { close(); a.exportAs(kind); },
      }, label)))));
}

/** A click outside the open Export menu closes it. It does not draw the panel: that would replace what is being clicked. */
export function closeExportMenu(root: HTMLElement, state: ViewState, target: EventTarget | null): void {
  if (!state.exportMenu.open || (target instanceof Element && target.closest('details.export'))) return;
  state.exportMenu = { ...state.exportMenu, open: false };
  root.querySelector('details.export')?.removeAttribute('open');
}

function countBadges(c: Counts): HTMLElement {
  return h('span', { class: 'counts' },
    c.conflicts ? h('span', { class: 'bdg err' }, `${c.conflicts} conflict${c.conflicts > 1 ? 's' : ''}`) : null,
    c.errors ? h('span', { class: 'bdg err' }, `${c.errors} error${c.errors > 1 ? 's' : ''}`) : null,
    h('span', { class: 'n' }, String(c.settings)));
}

function categoryNode(c: TreeCategory, state: ViewState, a: Actions, forceOpen: boolean): HTMLElement {
  // A filter opens every branch; the user can still close one.
  const isOpen = forceOpen ? !state.collapsed.has(c.id) : state.expanded.has(c.id);
  return h('li', { role: 'treeitem', 'aria-expanded': String(isOpen) },
    h('button', { id: domId('b', c.id), class: 'row cat', onclick: () => a.toggle(c.id) },
      h('span', { class: 'twisty', 'aria-hidden': 'true' }, icon(isOpen ? 'chevronDown' : 'chevronRight')),
      h('span', { class: 'name' }, c.name),
      countBadges(c.counts)),
    isOpen ? h('ul', { role: 'group' }, ...c.children.map((n) => (n.kind === 'category' ? categoryNode(n, state, a, forceOpen) : settingNode(n, state, a, opensAny(c.children))))) : null);
}

/** Whether any setting in a list opens to children; its leaf rows then get an empty twisty so the names line up. */
const opensAny = (nodes: TreeNode[]) => nodes.some((x) => x.kind === 'setting' && x.children.length > 0);

function settingNode(n: TreeSetting, state: ViewState, a: Actions, pad = false): HTMLElement {
  const s = n.setting;
  // The second place gets its own id so both rows open and close independently.
  const id = `${n.alias ? 'alias' : 'set'}:${s.key}`;
  const elsewhere = n.alias ? s.categoryPath : s.alsoUnder;
  const isOpen = state.expanded.has(id);
  return h('li', { role: 'treeitem', 'aria-expanded': String(isOpen), 'data-key': s.key, class: s.referenceRow ? 'reference-row' : undefined },
    h('button', { id: domId('b', id), class: `row set${s.outcome === 'Conflict' ? ' conflict' : ''}`, 'aria-describedby': s.baseline || s.device ? domId('m', id) : undefined, onclick: () => a.toggle(id) },
      // A setting with children (a nested dictionary, the items of an array) shows that it opens, like a category.
      n.children.length > 0 ? h('span', { class: 'twisty', 'aria-hidden': 'true' }, icon(isOpen ? 'chevronDown' : 'chevronRight'))
        : pad ? h('span', { class: 'twisty', 'aria-hidden': 'true' }) : null,
      h('span', { class: 'name' }, s.displayName),
      h('span', { class: 'value', title: s.effectiveValue }, s.effectiveValue),
      s.scope === 'user' ? h('span', { class: 'scope' }, 'User') : null,
      s.templateRow ? null : s.referenceRow ? h('span', { class: 'tag' }, 'From the reference device') : badge(s.reported, s.reportedFrom)),
    // Below the row, so a long recommended value has the full width.
    s.baseline ? h('p', { id: domId('m', id), class: `match ${s.baseline.label}` }, matchText(s.baseline))
      : s.device ? h('p', { id: domId('m', id), class: `match device-${s.device.label}` }, deviceMatchText(s.device)) : null,
    isOpen && elsewhere ? h('p', { class: 'note' }, `Also listed under ${elsewhere.join(' > ')}.`) : null,
    isOpen && s.outcome === 'Merged' ? h('p', { class: 'note' }, combinedNote(s.key)) : null,
    isOpen && s.sources.length > 0 ? h('div', { class: 'sources' }, ...s.sources.map((src, i) => sourceBlock(src, state.model?.profiles.find((p) => p.id === src.profileId), state, a, s.sources.length > 1 ? s.baseline?.sources[i] : null))) : null,
    isOpen && n.children.length > 0 ? h('ul', { role: 'group' }, ...n.children.map((c) => settingNode(c, state, a, opensAny(n.children)))) : null);
}

/** Assignment settings link through their item in the Assignments tab (its admin center form). */
const ITEM_SECTION: Partial<Record<ProfileType, SectionId>> = { Compliance: 'compliance', AppProtection: 'appProtection', Enrollment: 'enrollment' };

function sourceBlock(src: Source, profile: Profile | undefined, state: ViewState, a: Actions, label?: BaselineLabel | null): HTMLElement {
  const section = ITEM_SECTION[src.profileType];
  const item = section ? state.sections[section].data?.items.find((i) => i.id === src.profileId) : undefined;
  // Same rule as the profile list in the Assignments tab: a profile kind without a verified link form shows its name as text.
  const linked = section ? item !== undefined && itemUrl(item) !== null : profileUrl(src.profileType, src.profileId, src.profileName, false, profile?.link) !== null;
  const open = () => (section ? a.openItem(section, src.profileId) : a.openProfile(src.profileId, src.profileType, src.profileName));
  // Apps the value names link to their page; the rest of the value stays text.
  const value: (Node | string | null)[] = src.apps && src.apps.length > 0
    ? src.displayValue.split('; ').flatMap((part, i) => {
      const app = src.apps?.find((x) => x.name === part);
      return [i > 0 ? '; ' : null, app ? h('button', { class: 'link', onclick: () => a.openItem('apps', app.id) }, part) : part];
    })
    : [src.displayValue];
  return h('div', { class: 'source' },
    h('div', { class: 'source-head' },
      icon('layers', 14),
      linked
        ? h('button', { class: 'link', onclick: open }, src.profileName)
        : h('span', { class: 'name' }, src.profileName),
      h('span', { class: 'type bdg na' }, TYPE_LABEL[src.profileType]),
      badge(src.reportedSummary, src.statusFrom)),
    h('dl', { class: 'fields' },
      h('dt', {}, 'Value'), h('dd', { class: 'v' }, ...value),
      // With several profiles each one says how it compares; one that does not count for the shown value says nothing.
      label ? h('dt', {}, 'Template') : null,
      label ? h('dd', {}, BASELINE_LABEL[label]) : null,
      src.via.length > 0 ? h('dt', {}, 'Assigned') : null,
      src.via.length > 0 ? h('dd', {}, ...src.via.map((v) => h('div', { class: 'via' }, v))) : null),
    src.statusFrom ? h('p', { class: 'note' }, FROM_TEXT[src.statusFrom]) : null,
    src.resolution !== 'Applies' ? h('p', { class: 'warn' }, `Resolution: ${RESOLUTION_LABEL[src.resolution] ?? src.resolution}`) : null,
    src.resolutionGap ? h('p', { class: 'warn' }, 'Resolution gap: Intune reports this profile for the device, but its assignments do not target it.') : null,
    ...src.reported.filter((r) => r.status === 'Error')
      .map((r) => h('p', { class: 'err' }, `Error code ${formatErrorCode(r.errorCode)}${r.userId && r.userId !== ZERO_GUID ? ` (user context ${r.userId})` : ''}`)));
}

const TONE_CLASS: Record<Tone, string> = { ok: 'st-Succeeded', err: 'st-Error', warn: 'st-Unknown', na: 'st-NotApplicable' };
const pill = (s: ItemState) => h('span', { class: `st ${TONE_CLASS[s.tone]}` }, s.label);
const PHASE_HINT: Record<SectionPhase, string> = { idle: 'Open to load', loading: 'Loading', ready: '', needsPermission: 'Needs permission', error: 'Error' };

function assignmentsTab(state: ViewState, m: Model, a: Actions): HTMLElement {
  const show = state.filter.showNotReported;
  const pf = state.profileFilter;
  const hidden = m.profiles.filter((p) => profileUnreported(p) && !p.filterWarning).length;
  const c = comparedOf(state, m);
  return h('section', { class: 'tab-assignments' },
    searchBox(h('input', {
      id: 'profile-search', type: 'search', placeholder: 'Search assignments', 'aria-label': 'Search assignments',
      value: pf.query, oninput: (e: Event) => a.setProfileFilter({ query: (e.target as HTMLInputElement).value }),
    })),
    ...comparedWith(state, c, a),
    c.filter?.kind === 'template' && c.filter.label === 'notSet'
      ? h('p', { id: 'not-set-note', class: 'note' }, 'Settings the template has but no profile sets belong to no profile; see Settings.') : null,
    h('div', { class: 'chips' },
      h('button', { class: 'chip', 'data-chip': 'profileErrors', 'aria-pressed': String(pf.errors), onclick: () => a.setProfileFilter({ errors: !pf.errors }) }, 'Errors'),
      h('button', { class: 'chip', 'data-chip': 'showNotReported', 'aria-pressed': String(show), onclick: () => a.setFilter({ showNotReported: !show }) }, 'Show not reported'),
      hidden > 0 && !show ? h('span', { class: 'meta' }, `${hidden} profiles not reported by Intune for this device`) : null),
    h('div', { class: 'toolbar' }, h('span', { class: 'spacer' }), exportMenu(state, a)),
    ...shownSections(state.off).map((s) => sectionBlock(s, state, m, a, { ...pf, showNotReported: show }, c)));
}

/** The label of a profile or entry compared with the reference device, and for Different and Not compared the reason. */
const deviceBadge = (match: ItemMatch | undefined) => (match ? h('span', { class: `bdg device-${match.label}` }, DEVICE_LABEL[match.label]) : null);
const deviceLine = (match: ItemMatch | undefined) =>
  (match && (match.label === 'different' || match.label === 'differentStatus' || match.label === 'notCompared') ? h('p', { class: `match device-${match.label}` }, itemMatchText(match)) : null);
/** A profile or entry only the reference device has: listed after this device's, not clickable. */
const referenceItem = (name: string, type: string, match: ItemMatch | undefined) => h('li', { class: 'reference-row' },
  h('div', { class: 'row prof' }, h('span', { class: 'name' }, name), h('span', { class: 'type bdg na' }, type), h('span', { class: 'tag' }, 'From the reference device'), deviceBadge(match)),
  deviceLine(match));

function sectionBlock(s: SectionInfo, state: ViewState, m: Model, a: Actions, f: ItemFilter, c: Compared): HTMLElement {
  const open = state.openSections.has(s.id);
  const st = state.sections[s.id];
  const cmp = sectionComparison(state, s.id);
  // The comparison chip on top of the search and the other chips: profiles and entries by their own label.
  const refMatch = (list: EntryComparison<{ id: string }> | null | undefined, id: string) => list?.matches.get(`ref:${id}`);
  const refProfiles = cmp?.profiles ? filterProfiles(cmp.profiles.onlyA, f).filter((p) => entryShown(c.filter, refMatch(cmp.profiles, p.id)))
    .map((p) => referenceItem(p.name, TYPE_LABEL[p.type], refMatch(cmp.profiles, p.id))) : [];
  const refItems = cmp?.items && st.phase === 'ready' ? filterItems(cmp.items.onlyA, f).filter((it) => entryShown(c.filter, refMatch(cmp.items, it.id)))
    .map((it) => referenceItem(it.name, it.typeLabel, refMatch(cmp.items, it.id))) : [];
  const profileMatch = (p: Profile) => cmp?.profiles?.matches.get(p.id);
  const compares = (p: Profile) => profileShown(c.filter, p, c.labelled, profileMatch(p));
  const profiles = s.id === 'configuration' ? m.profiles.filter((p) => !isUpdateProfile(p)) : s.id === 'updates' ? m.profiles.filter(isUpdateProfile) : null;
  const shown = profiles ? filterProfiles(profiles, f).filter(compares) : [];
  const items = profiles ? [] : filterItems(st.data?.items ?? [], f).filter((it) => entryShown(c.filter, cmp?.items?.matches.get(it.id)));
  // Settings Catalog script profiles (Linux) also show under Scripts and remediations; they come with the device, not with the section.
  const scriptProfiles = s.id === 'scripts' ? filterProfiles(m.profiles.filter((p) => p.type === 'Script'), f).filter(compares) : [];
  // A section with nothing for the platform needs no loading: it says so right away.
  const platform = m.platform ?? 'windows';
  const src = SOURCES[s.id];
  const uncovered = !profiles && src !== undefined && !src.platforms.includes(platform);
  const count = profiles ? String(shown.length) : uncovered ? String(scriptProfiles.length)
    : st.phase === 'ready' ? String(items.length + scriptProfiles.length) : null;
  const head = h('button', { id: `sec-${s.id}`, class: 'row sec', 'aria-expanded': String(open), onclick: () => a.openSection(s.id) },
    h('span', { class: 'name' }, s.title),
    cmp?.referenceLoading && st.phase === 'ready' ? h('span', { class: 'meta' }, 'Loading for the reference device') : null,
    count !== null ? h('span', { class: 'bdg na' }, count) : h('span', { class: 'meta' }, st.phase === 'loading' ? st.progress || 'Loading' : isQueued(state, s.id) ? 'Queued' : PHASE_HINT[st.phase]));
  let body: Node | null = null;
  const scriptList = scriptProfiles.length + refProfiles.length > 0 && s.id === 'scripts'
    ? h('ul', { class: 'list' }, ...scriptProfiles.map((p) => profileItem(p, state, m, a, profileMatch(p))), ...refProfiles) : null;
  if (open && profiles) {
    body = h('div', { class: 'sec-body' }, shown.length + refProfiles.length > 0 ? h('ul', { class: 'list' }, ...shown.map((p) => profileItem(p, state, m, a, profileMatch(p))), ...refProfiles) : h('p', { class: 'empty' }, 'No profiles match.'));
  } else if (open && uncovered) {
    body = h('div', { class: 'sec-body' }, scriptList ?? h('p', { class: 'note' }, `No ${s.title.toLowerCase()} for ${platformById(platform).label} devices.`));
  } else if (open) {
    if (st.phase === 'idle' || st.phase === 'loading') {
      body = h('div', { class: 'sec-body', role: 'status', 'aria-busy': 'true' }, h('p', { class: 'meta' }, st.phase === 'idle' && s.lazy ? 'Loads when the profiles are done' : st.progress || 'Loading'), h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', {})));
    } else if (st.phase === 'needsPermission') {
      body = h('div', { class: 'sec-body' }, h('p', {}, st.message), h('button', { id: `grant-${s.id}`, class: 'primary', onclick: () => a.grantSection(s.id) }, 'Grant access'));
    } else if (st.phase === 'error') {
      body = h('div', { class: 'sec-body' }, h('p', { class: 'err' }, st.message), h('button', { id: `retry-${s.id}`, class: 'primary', onclick: () => a.retrySection(s.id) }, 'Retry'));
    } else {
      const data = st.data ?? { items: [], incomplete: [] };
      body = h('div', { class: 'sec-body' },
        data.note ? h('p', { class: 'note' }, data.note) : null,
        data.incomplete.length > 0 ? h('details', { class: 'incomplete' }, h('summary', {}, `Incomplete data (${data.incomplete.length})`), h('ul', {}, ...data.incomplete.map((t) => h('li', {}, t)))) : null,
        scriptList,
        items.length + refItems.length > 0 ? h('ul', { class: 'list' }, ...items.map((it) => itemRow(it, state, a, cmp?.items?.matches.get(it.id))), ...refItems)
          : scriptList ? null : h('p', { class: 'empty' }, 'Nothing assigned matches.'));
    }
  }
  return h('section', { class: 'asec', 'data-section': s.id }, head, body);
}

function itemRow(it: AssignmentItem, state: ViewState, a: Actions, match?: ItemMatch): HTMLElement {
  const id = `item:${it.section}:${it.id}`;
  const isOpen = state.expanded.has(id);
  return h('li', { 'aria-expanded': String(isOpen) },
    h('button', { id: domId('b', id), class: 'row prof', onclick: () => a.toggle(id) },
      h('span', { class: 'name' }, it.name),
      h('span', { class: 'type bdg na' }, it.typeLabel),
      it.intent ? h('span', { class: 'bdg na' }, it.intent) : null,
      it.filterWarning ? h('span', { class: 'bdg warn', title: it.filterWarning }, 'Check filters') : null,
      h('span', { class: it.gap ? 'warn' : 'res' }, RESOLUTION_LABEL[it.resolution] ?? it.resolution),
      pill(it.state),
      deviceBadge(match)),
    deviceLine(match),
    isOpen
      ? h('div', { class: 'detail' },
        h('p', {}, it.reason),
        ...it.via.map((v) => h('div', { class: 'via' }, v)),
        it.filterWarning ? h('p', { class: 'warn' }, it.filterWarning) : null,
        it.lastReported ? h('div', {}, `Last reported ${when(it.lastReported)}`) : null,
        it.errorCode !== null ? h('p', { class: 'err' }, `Error code ${formatErrorCode(it.errorCode)}`) : null,
        it.detail.length > 0 ? h('ul', { class: 'mini' }, ...it.detail.map((d) => h('li', {}, `${d.name}${d.value ? `: ${d.value}` : ''} `, d.state ? pill(d.state) : null,
          d.errorCode ? h('span', { class: 'err' }, ` Error code ${formatErrorCode(d.errorCode)}`) : null))) : null,
        moreRows(it, state),
        itemUrl(it) !== null
          ? h('button', { class: 'link', onclick: () => a.openItem(it.section, it.id) }, 'Open in Intune')
          : h('p', { class: 'meta' }, 'No Intune link for this type yet.'))
      : null);
}

/** Detail read when the item is opened (app dependencies and supersedence); main.ts loads it into state.more. */
function moreRows(it: AssignmentItem, state: ViewState): HTMLElement | null {
  if (!it.more) return null;
  const rows = state.more.get(`${it.section}:${it.id}`);
  if (rows === undefined) return h('p', { class: 'meta' }, 'Loading dependencies and supersedence');
  if (typeof rows === 'string') return h('p', { class: 'err' }, rows);
  if (rows.length === 0) return h('p', { class: 'meta' }, 'No dependencies or supersedence.');
  return h('ul', { class: 'mini' }, ...rows.map((d) => h('li', {}, `${d.name}: ${d.value}`)));
}

function profileItem(p: Profile, state: ViewState, m: Model, a: Actions, match?: ItemMatch): HTMLElement {
  const id = `prof:${p.id}`;
  const isOpen = state.expanded.has(id);
  const worst = worstStatus(p.reported.map((r) => r.status));
  const settings = m.settings.filter((s) => s.sources.some((x) => x.profileId === p.id));
  return h('li', { 'aria-expanded': String(isOpen) },
    h('button', { id: domId('b', id), class: 'row prof', onclick: () => a.toggle(id) },
      h('span', { class: 'name' }, p.name),
      h('span', { class: 'type bdg na' }, TYPE_LABEL[p.type]),
      p.filterWarning ? h('span', { class: 'bdg warn', title: p.filterWarning }, 'Check filters') : null,
      h('span', { class: p.resolutionGap ? 'warn' : 'res' }, RESOLUTION_LABEL[p.resolution] ?? p.resolution),
      badge(worst),
      deviceBadge(match)),
    deviceLine(match),
    isOpen
      ? h('div', { class: 'detail' },
        h('p', {}, p.reason),
        ...p.via.map((v) => h('div', { class: 'via' }, v)),
        p.filterWarning ? h('p', { class: 'warn' }, p.filterWarning) : null,
        ...p.reported.map((r) => h('div', {}, `${r.context}: ${statusLabel(r.status)}${r.lastReported ? `, ${when(r.lastReported)}` : ''}`)),
        p.resolutionGap ? h('div', { class: 'warn' }, 'Resolution gap: reported by Intune, but not targeted according to its assignments.') : null,
        p.reported.length === 0 && noDeviceReport(p.type) ? h('p', { class: 'meta' }, 'Intune reports no status for this profile type in the device report.') : null,
        // Imported ADMX links resolve in main.ts; for this check the built-in form is enough to know a link exists.
        // Without this note the header's device button, labelled the same, reads as the profile's link (live check 7).
        profileUrl(p.type, p.id, p.name, false, p.link) !== null
          ? h('button', { class: 'link', onclick: () => a.openProfile(p.id, p.type, p.name) }, 'Open in Intune')
          : h('p', { class: 'meta' }, 'No Intune link for this profile type yet.'),
        p.unmatchedResults.length > 0 ? unmatchedList(p) : null,
        settings.length > 0 ? h('ul', { class: 'mini' }, ...settings.map((s) => h('li', {}, h('button', { class: 'link', onclick: () => a.reveal(s.key) }, s.displayName), `: ${s.sources.find((x) => x.profileId === p.id)?.displayValue ?? ''}`))) : null)
      : null);
}

/** Results Intune reports for a profile that match none of its settings, shown as Intune names them. */
function unmatchedList(p: Profile): HTMLElement {
  return h('div', { class: 'unmatched' },
    h('div', { class: 'note' }, `Reported by Intune but not matched to a setting (${p.unmatchedResults.length})`),
    h('ul', { class: 'mini' }, ...p.unmatchedResults.map((r) => h('li', {}, `${r.name} `, badge(r.status),
      r.status === 'Error' ? h('span', { class: 'err' }, ` Error code ${formatErrorCode(r.errorCode)}`) : null))));
}

function issuesTab(state: ViewState, m: Model, a: Actions): HTMLElement {
  const c = comparedOf(state, m);
  // The comparison chip hides issues here only: the tab badge and the header counters count them all.
  const sectionMatch = (id: SectionId) => sectionComparison(state, id);
  const filtered = filterIssues(issueLists(m, state), c.filter, {
    labelled: c.labelled,
    profileMatch: (p) => sectionMatch(isUpdateProfile(p) ? 'updates' : 'configuration')?.profiles?.matches.get(p.id),
    itemMatch: (section, item) => sectionMatch(section)?.items?.matches.get(item.id),
  });
  const { conflicts, errors, notReported, gaps, unmatched, itemErrors, filterWarnings, profileFilterWarnings, notLoaded } = filtered.lists;
  const hiddenText = hiddenLine(filtered.hidden);
  const heading = (title: string, n: number, tone: 'err' | 'warn' | 'na') => h('h2', {}, title, h('span', { class: `bdg ${tone}` }, String(n)));
  const openProfile = (p: Profile) => () => a.revealProfile(isUpdateProfile(p) ? 'updates' : 'configuration', p.id);
  const group = (title: string, settings: Setting[], tone: 'err' | 'warn' | 'na') => settings.length === 0 ? null : h('section', { class: 'issue-group' },
    heading(title, settings.length, tone),
    h('ul', {}, ...settings.map((s) => h('li', {},
      h('button', { class: 'link', onclick: () => a.reveal(s.key) }, s.displayName), h('span', { class: 'path' }, s.categoryPath.join(' > '))))));
  const sections = [
    group('Conflicts', conflicts, 'err'),
    group('Errors', errors, 'err'),
    itemErrors.length === 0 ? null : h('section', { class: 'issue-group' }, heading('Assignment errors', itemErrors.length, 'err'),
      h('ul', {}, ...itemErrors.map(({ section, item }) => h('li', {},
        h('button', { class: 'link', onclick: () => a.revealItem(section, item.id) }, item.name),
        h('span', { class: 'path' }, `${sectionTitle(section)} > ${item.state.label}`),
        item.errorCode !== null ? h('span', { class: 'err' }, ` Error code ${formatErrorCode(item.errorCode)}`) : null)))),
    filterWarnings.length + profileFilterWarnings.length === 0 ? null : h('section', { id: 'filters-to-check', class: 'issue-group' }, heading('Filters to check', filterWarnings.length + profileFilterWarnings.length, 'warn'),
      h('ul', {}, ...profileFilterWarnings.map((p) => h('li', {}, h('button', { class: 'link', onclick: openProfile(p) }, p.name), h('span', { class: 'path' }, p.filterWarning))), ...filterWarnings.map(({ section, item }) => h('li', {},
        h('button', { class: 'link', onclick: () => a.revealItem(section, item.id) }, item.name), h('span', { class: 'path' }, item.filterWarning))))),
    group('Not reported', notReported, 'na'),
    gaps.length === 0 ? null : h('section', { class: 'issue-group' }, heading('Resolution gaps', gaps.length, 'warn'),
      h('ul', {}, ...gaps.map((p) => h('li', {}, h('button', { class: 'link', onclick: openProfile(p) }, p.name), h('span', { class: 'path' }, p.reason))))),
    unmatched.length === 0 ? null : h('section', { class: 'issue-group' }, heading('Unmatched results', unmatched.length, 'na'),
      h('p', { class: 'note' }, 'Intune reports these results for a profile, but they match none of its settings.'),
      h('ul', {}, ...unmatched.map(({ p, r }) => h('li', {},
        h('button', { class: 'link', onclick: openProfile(p) }, p.name), h('span', { class: 'path' }, r.name), badge(r.status))))),
  ].filter((x): x is HTMLElement => x !== null);
  // An empty list must not read as "no issues anywhere" while sections are still unloaded.
  const note = notLoaded.length > 0
    ? h('p', { class: 'note' }, `Not loaded yet: ${notLoaded.map((s) => s.title).join(', ')}. Open them in the Assignments tab to include them.`)
    : null;
  const empty = h('p', { class: 'empty' }, hiddenText ? 'No issues match.' : notLoaded.length > 0 ? 'No issues found in what is loaded.' : 'No issues found.');
  return h('section', { class: 'tab-issues' }, ...comparedWith(state, c, a), hiddenText ? h('p', { id: 'issues-hidden', class: 'note', role: 'status' }, hiddenText) : null,
    note, ...(sections.length > 0 ? sections : [empty]));
}
