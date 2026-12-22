import { emptyFilter, isFiltering, type FilterState } from '../core/filter';
import { initialSections } from '../assign/sections';
import type { DetailRow, SectionId, SectionState } from '../assign/types';
import type { Model, ProfileType, Raw } from '../core/types';
import type { BaselineTemplate } from '../collect/baselines';
import type { BaselineItem } from '../core/baseline';
import type { Theme } from './theme';
import type { PlatformId } from '../core/platform';

export type Phase = 'config' | 'noDevice' | 'signIn' | 'loading' | 'ready' | 'notSupported' | 'error' | 'defenderWaiting' | 'notInIntune';
/** Where a device was opened: the Intune admin center, a Defender device page or an Entra device page. */
export type DeviceSource = 'intune' | 'defender' | 'entra';
export type Tab = 'settings' | 'assignments' | 'issues';

export interface ViewState {
  phase: Phase;
  message: string;
  progress: string;
  model: Model | null;
  tab: Tab;
  filter: FilterState;
  expanded: Set<string>;
  /** Categories the user closed while a filter is active; a filter opens every branch otherwise. */
  collapsed: Set<string>;
  /** A different device opened in the admin center; loaded only when the user asks. */
  pendingDevice: string | null;
  /** Where the pending device was opened. */
  pendingSource: DeviceSource;
  /** The pending device's platform: 'checking' while it is read, 'other' for an OS the panel does not support, 'unknown' when it could not be read. */
  pendingPlatform: PlatformId | 'other' | 'checking' | 'unknown';
  /** The orange area was clicked while the shown device was still loading: it pins and compares once that is done. */
  compareQueued: boolean;
  /** The shown device's Defender machine id, when a Defender page gave it (pairs in storage.session). */
  defenderMachineId: string | null;
  /** Assignments tab search and errors chip; "Show not reported" is shared with the settings tab. */
  profileFilter: { query: string; errors: boolean };
  loadedAt: string | null;
  /** Load state of each assignment section; Configuration and Updates come from the model. */
  sections: Record<SectionId, SectionState>;
  /** Optional sections turned off in the options: never loaded, listed or counted. */
  off: SectionId[];
  openSections: Set<SectionId>;
  /** Sections asked for with their button while the device still loads (panel/queue.ts). */
  queued: Set<SectionId>;
  /** Detail read when an item opens, by <section>:<id>; a string is the error. */
  more: Map<string, DetailRow[] | string>;
  theme: Theme;
  /** The Export menu: open survives a redraw; the two choices start off and stay while the panel is open. */
  exportMenu: ExportMenu;
  /** A short message that stays until the next export or load. */
  notice: string;
  template: TemplateState;
  /** The pinned reference device, or null. */
  reference: ReferenceState | null;
  /** What "Compare with" shows: 'template' (a template or None) or 'reference' (the pinned device). */
  compareWith: 'template' | 'reference';
}
/** The pinned reference device: kept in memory until it is unpinned or the panel closes, never stored. */
export interface ReferenceState {
  deviceId: string;
  model: Model;
  /** Its own sections; lazy ones are loaded for it when they are opened on the open device. */
  sections: Record<SectionId, SectionState>;
  /** What its later sections are read from (assign/context.ts, contextFromRaw). */
  raw: Raw;
  loadedAt: string | null;
  /** Reloading it; its message when that failed. */
  loading: boolean;
  message: string;
}
/** "Compare with template": starts with None each time the panel opens, nothing of it is stored. */
export interface TemplateState {
  /** null until the list is read. */
  list: BaselineTemplate[] | null;
  picked: string | null;
  /** The settings of the picked template; null until they are read. */
  items: BaselineItem[] | null;
  /** What could not be read. */
  message: string;
}
export interface ExportMenu {
  open: boolean;
  /** "Only what the filters show": limits every export to the panel's current view. */
  filtered: boolean;
  /** "Only the template comparison": leaves out everything the picked template does not have. Without a loaded template it does nothing. */
  onlyTemplate: boolean;
  /** "Load ... first": opens the sections that are not loaded yet before exporting. */
  loadFirst: boolean;
  /** An export waits for that; its entries are disabled. */
  waiting: boolean;
}

export const initialState = (): ViewState => ({
  phase: 'noDevice', message: '', progress: '', model: null, tab: 'settings', filter: emptyFilter(), expanded: new Set(), collapsed: new Set(), pendingDevice: null, pendingSource: 'intune', pendingPlatform: 'unknown', compareQueued: false, defenderMachineId: null, profileFilter: { query: '', errors: false }, loadedAt: null, theme: 'auto',
  sections: initialSections(), off: [], openSections: new Set<SectionId>(['configuration']), queued: new Set(), more: new Map(),
  exportMenu: { open: false, filtered: false, onlyTemplate: false, loadFirst: false, waiting: false }, notice: '',
  template: { list: null, picked: null, items: null, message: '' },
  reference: null, compareWith: 'template',
});

const isCategory = (id: string) => id.startsWith('cat:');

/**
 * Decides what a device id from the active tab means. The panel loads the first device by itself;
 * after that it keeps what it shows and only offers another device, so browsing a policy or
 * report page in the admin center never clears it.
 */
export function deviceSeen(s: ViewState, id: string | null, shownId: string | null, source: DeviceSource = 'intune'): 'load' | 'offer' | 'none' {
  if (!id) return 'none';
  if (id === shownId) { s.pendingDevice = null; return 'none'; }
  if (!shownId) { s.pendingDevice = null; return 'load'; }
  if (s.pendingDevice !== id) { s.pendingPlatform = 'checking'; s.compareQueued = false; }
  s.pendingDevice = id;
  s.pendingSource = source;
  return 'offer';
}

export function applyFilter(s: ViewState, patch: Partial<FilterState>): void {
  s.filter = { ...s.filter, ...patch };
  s.collapsed.clear();
}

/** Opens or closes a node. Opening also opens `chain`, the nodes below it that have no siblings (singleChildChain). */
export function toggleNode(s: ViewState, id: string, chain: string[] = []): void {
  const filtering = isFiltering(s.filter);
  const isOpen = (x: string) => (isCategory(x) && filtering ? !s.collapsed.has(x) : s.expanded.has(x));
  const setOpen = (x: string, open: boolean) => {
    const set = isCategory(x) && filtering ? s.collapsed : s.expanded;
    if (open === (set === s.expanded)) set.add(x);
    else set.delete(x);
  };
  const opening = !isOpen(id);
  setOpen(id, opening);
  if (opening) for (const x of chain) setOpen(x, true);
}

/** Shows a profile or an item in the Assignments tab: opens its section and itself, and clears the search and the Errors chip, which could hide it. */
export function revealEntry(s: ViewState, section: SectionId, node: string): void {
  s.tab = 'assignments';
  s.openSections.add(section);
  s.expanded.add(node);
  s.profileFilter = { query: '', errors: false };
}

export function expandAll(s: ViewState, categoryIds: string[]): void {
  for (const id of categoryIds) s.expanded.add(id);
  s.collapsed.clear();
}

export function collapseAll(s: ViewState, categoryIds: string[]): void {
  for (const id of [...s.expanded]) if (isCategory(id)) s.expanded.delete(id);
  s.collapsed = isFiltering(s.filter) ? new Set(categoryIds) : new Set();
}

export type ExportKind = 'html' | 'markdown' | 'pdf' | 'copyMarkdown' | 'copyCsv';
export interface Actions {
  signIn(): void;
  refresh(): void;
  openOptions(): void;
  setTab(tab: Tab): void;
  setFilter(patch: Partial<FilterState>): void;
  toggle(id: string): void;
  expandAll(): void;
  collapseAll(): void;
  loadPending(): void;
  setProfileFilter(patch: Partial<ViewState['profileFilter']>): void;
  /** The Export menu: everything loaded, or the filtered view when that is ticked, as a file, a print dialog or the clipboard. */
  exportAs(kind: ExportKind): void;
  setExport(patch: Partial<ExportMenu>): void;
  /** null: None. Also leaves the reference device comparison. */
  pickTemplate(id: string | null): void;
  /** "Compare with": the pinned reference device. */
  pickReference(): void;
  /** Pins the open device as the reference device, once it has fully loaded. */
  pinReference(): void;
  /** The orange area: pins the loaded device, loads the waiting one and compares them. */
  compareWithPending(): void;
  cancelCompare(): void;
  /** Starts loading a lazy Assignments section (header buttons) without changing the tab. */
  loadSection(id: SectionId): void;
  unpinReference(): void;
  /** Reads the reference device again. */
  reloadReference(): void;
  openProfile(id: string, type: ProfileType, name: string): void;
  openDevice(id: string): void;
  openDefender(machineId: string): void;
  /** Looks up the Entra object id first, so the link opens on a click. */
  openEntra(entraId: string): void;
  reveal(key: string): void;
  cycleTheme(): void;
  /** Opens or closes a section and loads a lazy one the first time; with 'open' it only opens. */
  openSection(id: SectionId, only?: 'open'): void;
  retrySection(id: SectionId): void;
  /** The consent window must come from a click. */
  grantSection(id: SectionId): void;
  openItem(section: SectionId, id: string): void;
  /** Shows an item in the Assignments tab: opens its section and the item, and scrolls to it. */
  revealItem(section: SectionId, id: string): void;
  /** The same for a profile. */
  revealProfile(section: SectionId, id: string): void;
}

export const noActions = (): Actions => ({
  signIn() {}, refresh() {}, openOptions() {}, setTab() {}, setFilter() {}, toggle() {}, expandAll() {}, collapseAll() {}, loadPending() {}, cancelCompare() {}, setProfileFilter() {}, exportAs() {}, setExport() {}, pickTemplate() {}, pickReference() {}, pinReference() {}, compareWithPending() {}, loadSection() {}, unpinReference() {}, reloadReference() {}, openProfile() {}, openDevice() {}, openDefender() {}, openEntra() {}, reveal() {}, cycleTheme() {},
  openSection() {}, retrySection() {}, grantSection() {}, openItem() {}, revealItem() {}, revealProfile() {},
});
