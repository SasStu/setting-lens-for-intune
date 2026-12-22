import { offSections } from '../assign/choice';
import { SOURCES } from '../assign/registry';
import { loadSection, permissionText, SECTIONS } from '../assign/sections';
import { parseSections } from '../settings/settings';
import type { SectionId } from '../assign/types';
import { emptyFilter } from '../core/filter';
import { fixtureContext, fixtureGraph } from '../dev/assignments';
import { buildModel } from '../core/model';
import { buildTree, type TreeCategory, type TreeNode } from '../core/tree';
import type { PlatformId } from '../core/platform';
import { fixtureRaw } from '../dev/fixture';
import { applyFilter, collapseAll, expandAll, initialState, toggleNode, type Actions } from '../panel/state';
import { categoryIds, singleChildChain } from '../core/tree';
import { settingsTree } from '../panel/template';
import { pin, unpin } from '../panel/reference';
import { referencePair } from '../dev/reference';
import { DEVICE_CHIP, type DeviceChip } from '../panel/labels';
import { auditTemplate, auditTemplateItems, fixtureTemplate, fixtureTemplateItems } from '../dev/template';
import { BASELINE_CHIP, type BaselineChip, CHIP_LABEL, type ChipKey } from '../panel/labels';
import { render } from '../panel/view';
import { toHtml } from '../export/html';
import { buildReport, openingFilter } from '../export/report';
import { showReport } from '../report/show';
import { applyTheme, nextTheme, parseTheme } from '../panel/theme';

// Query parameters: w=<width px>, theme=light|dark, open=all, tab=settings|assignments|issues (profiles means assignments), notreported=1,
// phase=config|noDevice|signIn|notSupported|error|loading|defenderWaiting|notInIntune (a message screen instead of the fixture device;
// portal=entra names Entra in notInIntune), defender=1 (the device header with "Open in Defender"), pending=1&source=defender|entra,
// busy=1 (the device still loading its per-setting status: Use as reference and the orange area wait),
// platform=ios|macos|android|linux (that platform's fixture device instead of the Windows one),
// open=all also loads and opens every assignment section; open=<ids> (for example open=apps,scripts) loads and opens those,
// state=needsPermission&section=<id> shows that section asking for its permission,
// export=html shows the HTML export report of that state (after the sections from open= load) instead of the panel;
// export=pdf the report as Save as PDF opens it; scope=filtered limits both to the filtered view,
// only=template shows just the template comparison (with template=1 or template=audit) and ticks it in the Export menu,
// only=device the same for the device comparison (with reference=1),
// menu=1 opens the Export menu of the panel (menu=waiting while an export waits for sections),
// template=1 picks the invented template, template=audit the invented audit template, template=list only lists it, template=loading and template=error show those states;
// baseline=different|notSet|manual presses that filter,
// chips=<keys> (for example chips=conflicts,hideNotApplicable) presses those filter chips, in the panel and the report,
// reference=1 pins a made-up CONTOSO-PC-001 and opens CONTOSO-PC-002 compared with it (reference=self opens the reference itself,
// reference=other pins a macOS device, reference=reloading and reference=error show those states), device=<chip> presses that chip
const PLATFORMS: readonly PlatformId[] = ['ios', 'macos', 'android', 'linux'];
async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const root = document.getElementById('app') as HTMLElement;
  if (params.get('w')) root.style.width = `${Number(params.get('w'))}px`;
  const state = initialState();
  state.theme = parseTheme(params.get('theme'));
  applyTheme(document.documentElement, state.theme);
  state.phase = 'ready';
  const phase = params.get('phase');
  if (phase === 'config' || phase === 'noDevice' || phase === 'signIn' || phase === 'notSupported' || phase === 'error' || phase === 'loading' || phase === 'defenderWaiting' || phase === 'notInIntune') {
    state.phase = phase;
    state.message = phase === 'notInIntune' ? (params.get('portal') === 'entra' ? 'Entra' : 'Defender')
      : 'CONTOSO-CHROMEBOOK runs ChromeOS. The panel supports Windows, iOS/iPadOS, macOS, Android and Linux devices.';
    state.progress = 'Reading profiles';
  }
  const platform = PLATFORMS.find((p) => p === params.get('platform'));
  state.model = await buildModel(await fixtureRaw(platform ? { platform } : { legacy: true }));
  state.loadedAt = state.model.collectedAt;
  // sections=apps,scripts: only those optional sections are included, as if the options turned the others off.
  const sectionsParam = params.get('sections');
  if (sectionsParam !== null) state.off = offSections(parseSections(sectionsParam.split(',').map((x) => x.trim())) ?? []);
  if (params.get('pending')) state.pendingDevice = 'preview-pending-device';
  if (params.get('busy')) state.progress = 'Loading per-setting status, 1 profile left';
  const source = params.get('source');
  if (source === 'defender' || source === 'entra') state.pendingSource = source;
  if (params.get('defender')) state.defenderMachineId = '0123456789abcdef0123456789abcdef01234567';
  if (params.get('unmatched')) state.model.profiles[0].unmatchedResults = [{ name: 'Tamper Protection Blob', status: 'Succeeded', errorCode: 0 }];
  const tab = params.get('tab');
  if (tab === 'settings' || tab === 'assignments' || tab === 'issues') state.tab = tab;
  if (tab === 'profiles') state.tab = 'assignments';
  // Assignment sections from the synthetic fixtures: Compliance always, plus the ones named in open.
  const open = params.get('open') ?? '';
  const ids = new Set<SectionId>(['compliance', ...(open === 'all' ? SECTIONS.map((x) => x.id) : open.split(',').map((x) => x.trim()) as SectionId[])]);
  const ctx = fixtureContext(fixtureGraph().graph, platform ?? 'windows');
  for (const id of ids) {
    const src = SOURCES[id];
    if (!src || state.off.includes(id)) continue;
    await loadSection(state.sections, src, ctx, () => {}, () => true);
    if (id !== 'compliance' || open) state.openSections.add(id);
  }
  if (open === 'all') {
    state.openSections = new Set(SECTIONS.map((x) => x.id));
    for (const x of SECTIONS) {
      for (const it of state.sections[x.id].data?.items ?? []) {
        state.expanded.add(`item:${x.id}:${it.id}`);
        const more = SOURCES[x.id]?.more;
        if (it.more && more) state.more.set(`${x.id}:${it.id}`, await more(ctx, it));
      }
    }
  }
  const asked = params.get('section') as SectionId | null;
  if (params.get('state') === 'needsPermission' && asked && SOURCES[asked]) {
    state.sections[asked] = { phase: 'needsPermission', data: null, message: permissionText(SOURCES[asked].scopes), progress: '' };
    state.openSections.add(asked);
  }
  if (params.get('open') === 'all') {
    const walk = (n: TreeNode) => {
      if (n.kind === 'category') { state.expanded.add(n.id); n.children.forEach(walk); }
      else { state.expanded.add(`${n.alias ? 'alias' : 'set'}:${n.setting.key}`); n.children.forEach(walk); }
    };
    buildTree(state.model.settings).forEach((r: TreeCategory) => walk(r));
    state.model.profiles.forEach((p) => state.expanded.add(`prof:${p.id}`));
  }
  const actions: Actions = {
    signIn() {}, refresh() {}, openOptions() {}, loadPending() {}, exportAs() {}, openProfile() {}, openDevice() {}, openDefender() {}, openEntra() {}, reveal() {},
    reloadReference() {},
    pinReference: () => { void fixtureRaw().then((raw) => { if (state.model && pin(state, state.model.device.id, raw)) draw(); }); },
    unpinReference: () => { unpin(state); draw(); },
    compareWithPending() {}, cancelCompare() {}, loadSection() {},
    pickReference: () => { state.compareWith = 'reference'; state.filter.baseline = 'all'; draw(); },
    retrySection() {}, grantSection() {}, openItem() {}, revealItem() {}, revealProfile() {},
    openSection: (id, only) => {
      if (only === 'open') state.openSections.add(id);
      else if (!state.openSections.delete(id)) state.openSections.add(id);
      draw();
    },
    pickTemplate: (id) => { state.compareWith = 'template'; state.filter.device = 'all'; state.template = { ...state.template, picked: id, items: id === auditTemplate.id ? auditTemplateItems(categories) : id ? fixtureTemplateItems(categories) : null }; state.filter.baseline = 'all'; draw(); },
    setExport: (p) => { state.exportMenu = { ...state.exportMenu, ...p }; draw(); },
    setTab: (t) => { state.tab = t; draw(); },
    setFilter: (p) => { applyFilter(state, p); draw(); },
    setProfileFilter: (p) => { state.profileFilter = { ...state.profileFilter, ...p }; draw(); },
    toggle: (id) => { toggleNode(state, id, singleChildChain(settingsTree(state, state.model?.settings ?? []).roots, id)); draw(); },
    expandAll: () => { expandAll(state, categoryIds(buildTree(state.model?.settings ?? []))); draw(); },
    collapseAll: () => { collapseAll(state, categoryIds(buildTree(state.model?.settings ?? []))); draw(); },
    cycleTheme: () => { state.theme = nextTheme(state.theme); applyTheme(document.documentElement, state.theme); draw(); },
  };
  const { categories } = await fixtureRaw();
  const draw = () => {
    render(root, state, actions);
    // Read by the visual check: OVERFLOW means something is wider than the panel.
    document.title = root.scrollWidth > root.clientWidth + 1 ? 'OVERFLOW' : 'OK';
  };
  state.filter = { ...emptyFilter(), query: params.get('q') ?? '', showNotReported: params.get('notreported') === '1' };
  const template = params.get('template');
  if (template !== 'none') state.template.list = [fixtureTemplate, auditTemplate];
  if (template && template !== 'list' && template !== 'none') state.template.picked = template === 'audit' ? auditTemplate.id : fixtureTemplate.id;
  if (template === '1') state.template.items = fixtureTemplateItems(categories);
  if (template === 'audit') state.template.items = auditTemplateItems(categories);
  if (template === 'error') state.template.message = 'The template could not be read: Graph returned 500.';
  const baseline = params.get('baseline');
  if (baseline && baseline in BASELINE_CHIP) state.filter.baseline = baseline as BaselineChip;
  for (const key of (params.get('chips') ?? '').split(',')) if (key in CHIP_LABEL) state.filter[key as ChipKey] = true;
  state.exportMenu.open = params.has('menu');
  const only = params.get('only') === 'template' || params.get('only') === 'device';
  state.exportMenu.onlyTemplate = only;
  state.exportMenu.waiting = params.get('menu') === 'waiting';
  if (params.get('notice')) state.notice = 'Loaded, copy again';
  const reference = params.get('reference');
  if (reference && state.model) {
    const pair = referencePair(state.model);
    // The reference's sections: the same entries, with the first one missing on the open device and the second in another state.
    const sections = structuredClone(state.sections);
    for (const st of Object.values(state.sections)) {
      if (st.data && st.data.items.length > 1) st.data.items = st.data.items.slice(1).map((x, i) => (i === 0 ? { ...x, state: { label: 'Pending', tone: 'warn' as const } } : x));
    }
    const model = reference === 'other' ? { ...pair.reference, platform: 'macos' as const } : pair.reference;
    if (reference !== 'self') state.model = pair.open;
    else state.model = model;
    state.reference = {
      deviceId: model.device.id, model, sections: reference === 'self' ? state.sections : sections, raw: await fixtureRaw(), loadedAt: '2026-11-28T08:30:00Z',
      loading: reference === 'reloading', message: reference === 'error' ? 'The reference device could not be reloaded: Graph returned 500.' : '',
    };
    state.compareWith = 'reference';
    const device = params.get('device');
    if (device && device in DEVICE_CHIP) state.filter.device = device as DeviceChip;
  }
  const kind = params.get('export');
  if (kind === 'html' || kind === 'pdf') {
    const scope = params.get('scope') === 'filtered' ? 'filtered' : 'all';
    showReport(document, toHtml(buildReport(state, new Date(), scope, only), openingFilter(state, scope, kind, only)), () => {});
    if (params.get('theme')) document.documentElement.setAttribute('data-theme', state.theme);
    return;
  }
  draw();
}

void main();
