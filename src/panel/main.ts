import { contextFromRaw, type AssignContext } from '../assign/context';
import { SOURCES } from '../assign/registry';
import { offSections, shownSections } from '../assign/choice';
import { initialSections, loadSection, sectionSettings } from '../assign/sections';
import type { SectionId } from '../assign/types';
import { watchAccount } from '../auth/account';
import { NeedsSignIn } from '../auth/auth';
import { createBrowserAuth } from '../auth/browser';
import { openIdbStore, TenantCache } from '../collect/cache';
import { collect, UnsupportedOsError } from '../collect/collect';
import { graphScope } from '../core/constants';
import { downloadText, exportFileName } from '../export/files';
import { toHtml } from '../export/html';
import { toMarkdown } from '../export/markdown';
import { buildReport, exportCsv, openingFilter } from '../export/report';
import { createExporter } from '../export/run';
import { emptyFilter, filterSettings, unreported } from '../core/filter';
import { buildModel } from '../core/model';
import { buildTree, categoryId, categoryIds, singleChildChain } from '../core/tree';
import type { Raw, Setting } from '../core/types';
import { createTargetWatcher, type Target } from '../core/url';
import { entraDeviceId, entraObjectId, findManagedDevice, managedDevicePlatform } from '../devicepages/lookup';
import { machineIdFor, PAIRS_KEY, type Pairs } from '../devicepages/pairs';
import { createLimiter, GraphClient, guard } from '../graph/client';
import { loadSettings, validateSettings } from '../settings/settings';
import { defenderUrl, deviceUrl, entraUrl, itemUrl, newTab, profileUrl } from './links';
import { loadTemplateItems, loadTemplates } from '../collect/baselines';
import { createTemplatePicker, settingsTree } from './template';
import { takeQueued, toggleQueued } from './queue';
import { canPin, deviceShown, pin, pinAndCompare, queuedCompareDue, releaseReference, unpin } from './reference';
import { applyFilter, collapseAll, deviceSeen, expandAll, initialState, noActions, revealEntry, toggleNode, type Actions, type DeviceSource } from './state';
import { followStoredTheme, nextTheme } from './theme';
import { followStoredZoom } from './zoom';
import { closeExportMenu, render } from './view';
import { REPORT_KEY } from '../report/show';

declare const DEV_DEFAULTS: Record<string, unknown>;

async function main(): Promise<void> {
  const root = document.getElementById('app') as HTMLElement;
  const state = initialState();
  // The theme is a per-browser display choice, so it lives in storage.local (changes to sync reload the panel).
  // Auto follows the admin center's mode, which the content script stores; followStoredTheme applies both.
  let drawn = false;
  await followStoredTheme(document.documentElement, chrome.storage, (t) => { state.theme = t; if (drawn) draw(); });
  // Zoom: Ctrl with plus, minus or 0, or Ctrl+wheel; also per browser, in storage.local (see zoom.ts).
  await followStoredZoom(document.documentElement, window, chrome.storage);
  const cycleTheme = () => { void chrome.storage.local.set({ theme: nextTheme(state.theme) }); };
  let actions: Actions = { ...noActions(), openOptions: () => void chrome.runtime.openOptionsPage(), cycleTheme };
  const draw = () => {
    drawn = true;
    render(root, state, actions);
    // A compare queued from the orange area runs once the shown device has fully loaded.
    if (queuedCompareDue(state)) queueMicrotask(() => { if (queuedCompareDue(state)) actions.compareWithPending(); });
  };

  chrome.storage.onChanged.addListener((_changes, area) => { if (area === 'sync' || area === 'managed') location.reload(); });
  const settings = await loadSettings(chrome.storage.sync, chrome.storage.managed, DEV_DEFAULTS);
  const problems = validateSettings(settings);
  // Sections turned off in the options are never loaded or shown; a change there reloads the panel (see above).
  state.off = offSections(settings.sections);
  if (problems.length > 0) {
    state.phase = 'config';
    state.message = problems.join(' ');
    draw();
    return;
  }

  const auth = await createBrowserAuth(settings.clientId, settings.tenantId);
  // Signed out or switched account on the options page: drop this panel's tokens and start over.
  watchAccount(chrome.storage.onChanged, () => auth.username(), () => { void auth.clearCache().finally(() => location.reload()); });
  // One limit for every client: the device load and opened sections together never exceed it (live check: 429s).
  const limiter = createLimiter(6);
  const graph = new GraphClient({ getToken: (force) => auth.getToken(force), limiter });
  const cache = new TenantCache(openIdbStore(), settings.tenantId.toLowerCase());
  let deviceId: string | null = null;
  /** The device page in the active tab, and the Defender pairs the service worker keeps (design "Finding the Intune device"). */
  let lastTarget: Target | null = null;
  let pairs: Pairs = ((await chrome.storage.session.get(PAIRS_KEY))[PAIRS_KEY] as Pairs | undefined) ?? {};
  /** Entra device id -> Intune managed device id (null: not in Intune), for this panel's life. */
  const managed = new Map<string, string | null>();
  let seenRun = 0;
  const showDefenderLink = () => {
    const entra = state.model?.device.entraId;
    state.defenderMachineId = entra ? machineIdFor(pairs, entra) : null;
  };
  let run = 0;
  let lastRaw: Raw | null = null;
  /** The device's groups and filters for the assignment sections, from the last collect. */
  let ctx: AssignContext | null = null;
  // A section with added scopes reads through its own client, so its token carries those scopes.
  const graphs = new Map<string, GraphClient>();
  const graphFor = (scopes: string[]) => {
    if (scopes.length === 0) return graph;
    const key = scopes.join(' ');
    if (!graphs.has(key)) graphs.set(key, new GraphClient({ getToken: (force) => auth.getToken(force, scopes.map(graphScope)), limiter }));
    return graphs.get(key) as GraphClient;
  };
  /** The last load of each section and the device load that is running: an export can wait for them. */
  const sectionLoads = new Map<SectionId, Promise<void>>();
  let deviceLoad: Promise<void> | null = null;
  const startSection = (id: SectionId) => {
    const src = SOURCES[id];
    if (!src || !ctx || state.off.includes(id)) return;
    const mine = run;
    // A superseded run stops calling Graph instead of finishing in the background.
    sectionLoads.set(id, loadSection(state.sections, src, { ...ctx, graph: guard(graphFor(src.scopes), () => mine === run) }, draw, () => mine === run));
    if (state.compareWith === 'reference') startReferenceSection(id);
  };
  /** Counts the reference device's loads: unpinning or reloading it stops those still running. */
  let refRun = 0;
  const refLoads = new Map<SectionId, Promise<void>>();
  /** A section opened on the open device is loaded for the reference too, from the reference's own data. */
  const startReferenceSection = (id: SectionId) => {
    const r = state.reference;
    const src = SOURCES[id];
    if (!r || !src || state.off.includes(id) || r.sections[id].phase !== 'idle') return;
    const mine = refRun;
    const ok = () => mine === refRun && state.reference === r;
    refLoads.set(id, loadSection(r.sections, src, { ...contextFromRaw(r.raw, graph, cache), graph: guard(graphFor(src.scopes), ok) }, draw, ok));
  };
  /** The reference was chosen: the sections open or loaded on the open device load for it too. */
  const startReferenceSections = () => {
    if (state.compareWith !== 'reference') return;
    for (const s of shownSections(state.off)) if (state.openSections.has(s.id) || state.sections[s.id].phase !== 'idle') startReferenceSection(s.id);
  };
  const findItem = (section: SectionId, id: string) => state.sections[section].data?.items.find((x) => x.id === id);
  /** Reads an opened item's `more` detail once (app dependencies and supersedence). */
  const loadMore = (section: SectionId, id: string) => {
    const it = findItem(section, id);
    const src = SOURCES[section];
    const key = `${section}:${id}`;
    if (!it?.more || !src?.more || !ctx || state.more.has(key)) return;
    const mine = run;
    src.more({ ...ctx, graph: guard(graphFor(src.scopes), () => mine === run) }, it)
      .then((rows) => { if (mine === run) state.more.set(key, rows); })
      .catch(() => { if (mine === run) state.more.set(key, 'Dependencies and supersedence could not be read.'); })
      .finally(() => { if (mine === run) draw(); });
  };

  function load(): Promise<void> {
    exporter.cancel();
    const mine = loadDevice().finally(() => { if (deviceLoad === mine) deviceLoad = null; });
    deviceLoad = mine;
    return mine;
  }
  async function loadDevice(): Promise<void> {
    const mine = ++run;
    const current = () => mine === run;
    state.model = null;
    state.progress = '';
    releaseReference(state);
    state.sections = initialSections();
    state.queued.clear();
    state.more.clear();
    ctx = null;
    templates.deviceLeaves();
    if (!deviceId) { state.phase = 'noDevice'; draw(); return; }
    state.phase = 'loading';
    state.progress = 'Signing in';
    draw();
    try {
      await auth.getToken(false);
    } catch {
      if (current()) { state.phase = 'signIn'; state.message = 'Sign in to read Intune data for this device.'; draw(); }
      return;
    }
    let chain = Promise.resolve();
    let chosen = false;
    const show = (raw: Raw) => {
      const snapshot = structuredClone(raw);
      lastRaw = snapshot;
      chain = chain.then(async () => {
        if (!current()) return;
        state.model = await buildModel(snapshot);
        showDefenderLink();
        state.phase = 'ready';
        state.loadedAt = new Date().toISOString();
        // The reference is chosen by itself once per device, when it can be compared.
        if (!chosen) { chosen = true; deviceShown(state); startReferenceSections(); }
        draw();
      });
    };
    try {
      const raw = await collect(deviceId, {
        graph: guard(graph, current), cache, cacheHours: settings.cacheHours,
        onProgress: (p) => { if (current() && state.phase === 'loading') { state.progress = p; draw(); } },
        onUpdate: (r) => {
          if (!current()) return;
          const left = r.pendingSettingReports.length;
          state.progress = left > 0 ? `Loading per-setting status, ${left} profile${left > 1 ? 's' : ''} left` : '';
          show(r);
        },
      });
      if (!current()) return;
      state.progress = '';
      show(raw);
      // The sections with settings load with the device, Apps, and Scripts and remediations, when they are asked for (and those already open or queued).
      ctx = contextFromRaw(raw, graph, cache);
      for (const s of shownSections(state.off)) if (!s.lazy) startSection(s.id);
      for (const id of takeQueued(state, ctx.platform.id)) startSection(id);
      await chain;
      if (current()) void templates.deviceReady();
    } catch (e) {
      if (!current()) return;
      state.model = null;
      state.progress = '';
      if (e instanceof UnsupportedOsError) { state.phase = 'notSupported'; state.message = e.message; }
      else if (e instanceof NeedsSignIn) { state.phase = 'signIn'; state.message = 'Sign in to read Intune data for this device.'; }
      else { state.phase = 'error'; state.message = e instanceof Error ? e.message : String(e); }
      draw();
    }
  }

  function expandPath(s: Setting, all: Setting[]): void {
    for (let i = 1; i <= s.categoryPath.length; i++) state.expanded.add(categoryId(s.categoryPath.slice(0, i)));
    let parent = s.parentKey;
    while (parent) {
      state.expanded.add(`set:${parent}`);
      parent = all.find((x) => x.key === parent)?.parentKey ?? null;
    }
    state.expanded.add(`set:${s.key}`);
  }

  /** The Settings tab shows the model's settings plus those of the loaded assignment sections. */
  const allSettings = () => [...(state.model?.settings ?? []), ...sectionSettings(state.sections)];
  const visibleCategories = () => categoryIds(settingsTree(state, allSettings()).roots);

  const notify = (text: string) => {
    state.progress = text;
    draw();
    setTimeout(() => { if (state.progress === text) { state.progress = ''; draw(); } }, 2500);
  };
  /** "Compare with template": read-only, with the same client and cache as the device load. */
  const templates = createTemplatePicker({
    state, draw,
    list: () => loadTemplates(graph, cache, settings.cacheHours),
    items: (t) => loadTemplateItems(graph, cache, settings.cacheHours, t, lastRaw?.categories ?? {}),
  });
  const exporter = createExporter({
    state, draw,
    deviceLoad: () => deviceLoad,
    sectionLoad: (id) => sectionLoads.get(id),
    openSection: (id) => { state.openSections.add(id); startSection(id); },
    referenceLoads: () => [...refLoads].filter(([id]) => state.reference?.sections[id].phase === 'loading').map(([, p]) => p),
    write: async (kind, scope, only) => {
      const now = new Date();
      if (kind === 'copyCsv') {
        await navigator.clipboard.writeText(exportCsv(state, scope, only));
        notify('Copied to the clipboard');
        return;
      }
      const report = buildReport(state, now, scope, only);
      const name = (ext: string) => exportFileName(report.device.name, now, ext, only && report.reference ? 'device' : only);
      if (kind === 'copyMarkdown') {
        await navigator.clipboard.writeText(toMarkdown(report));
        notify('Copied to the clipboard');
      } else if (kind === 'html') downloadText(document, name('html'), 'text/html', toHtml(report, openingFilter(state, scope, 'html', only)));
      else if (kind === 'markdown') downloadText(document, name('md'), 'text/markdown', toMarkdown(report));
      else {
        await chrome.storage.session.set({ [REPORT_KEY]: toHtml(report, openingFilter(state, scope, 'pdf', only)) });
        // Foreground: the print dialog needs the user.
        await chrome.tabs.create({ url: chrome.runtime.getURL('report.html'), active: true });
      }
    },
    failed: (kind, e) => notify(`${kind.startsWith('copy') ? 'Copy' : 'Export'} failed: ${e instanceof Error ? e.message : String(e)}`),
  });

  const showEntry = (section: SectionId, node: string) => {
    revealEntry(state, section, node);
    draw();
    document.getElementById(`b-${encodeURIComponent(node)}`)?.scrollIntoView({ block: 'center' });
  };

  actions = {
    signIn: async () => {
      try {
        await auth.signIn();
        await retry();
      } catch (e) {
        state.phase = 'signIn';
        state.message = `Sign-in did not complete: ${e instanceof Error ? e.message : String(e)}`;
        draw();
      }
    },
    // Refresh also sends the lazy sections back to "Open to load".
    refresh: async () => { exporter.cancel(); await cache.clear(); templates.deviceLeaves(true); state.openSections = new Set(['configuration']); await retry(); },
    openOptions: () => void chrome.runtime.openOptionsPage(),
    cycleTheme,
    openSection: (id, only) => {
      const open = state.openSections.has(id);
      if (open && only !== 'open') state.openSections.delete(id); else state.openSections.add(id);
      if (!open && state.sections[id].phase === 'idle') startSection(id);
      else if (!open && state.compareWith === 'reference') startReferenceSection(id);
      draw();
    },
    retrySection: (id) => startSection(id),
    grantSection: async (id) => {
      const src = SOURCES[id];
      if (!src) return;
      try {
        await auth.consent(src.scopes.map(graphScope));
        startSection(id);
      } catch (e) {
        state.sections[id] = { ...state.sections[id], message: `Access was not granted: ${e instanceof Error ? e.message : String(e)}` };
        draw();
      }
    },
    openItem: (section, id) => {
      const it = findItem(section, id) ?? (section === 'apps' ? { section, id, name: id, typeLabel: '' } : undefined);
      const url = it ? itemUrl(it) : null;
      if (url) void chrome.tabs.create(newTab(url, settings.backgroundTabs));
    },
    revealItem: (section, id) => { loadMore(section, id); showEntry(section, `item:${section}:${id}`); },
    revealProfile: (section, id) => showEntry(section, `prof:${id}`),
    setTab: (tab) => { state.tab = tab; state.exportMenu.open = false; draw(); },
    setFilter: (patch) => { applyFilter(state, patch); draw(); },
    setProfileFilter: (patch) => { state.profileFilter = { ...state.profileFilter, ...patch }; draw(); },
    toggle: (id) => {
      toggleNode(state, id, singleChildChain(settingsTree(state, allSettings()).roots, id));
      const m = /^item:([^:]+):(.+)$/.exec(id);
      if (m && state.expanded.has(id)) loadMore(m[1] as SectionId, m[2]);
      draw();
    },
    // open() is defined below; it runs only after setup.
    cancelCompare: () => { state.compareQueued = false; draw(); },
    loadPending: () => { if (state.pendingDevice) open(state.pendingDevice); },
    expandAll: () => { expandAll(state, visibleCategories()); draw(); },
    collapseAll: () => { collapseAll(state, visibleCategories()); draw(); },
    setExport: (patch) => { state.exportMenu = { ...state.exportMenu, ...patch }; draw(); },
    pickTemplate: (id) => {
      state.compareWith = 'template';
      state.filter = { ...state.filter, device: 'all' };
      void templates.pick(id);
    },
    pickReference: () => {
      state.compareWith = 'reference';
      state.filter = { ...state.filter, baseline: 'all' };
      startReferenceSections();
      draw();
    },
    pinReference: () => { if (deviceId && pin(state, deviceId, lastRaw)) draw(); },
    // Pins before open() runs, while the loaded device is still the model; an old reference's loads stop with it.
    compareWithPending: () => {
      const next = state.pendingDevice;
      // Still loading: wait for it (draw runs this again once it is done).
      if (next && !canPin(state)) { state.compareQueued = true; draw(); return; }
      state.compareQueued = false;
      if (!next || !deviceId || !pinAndCompare(state, deviceId, lastRaw)) return;
      refRun++;
      refLoads.clear();
      open(next);
    },
    loadSection: (id) => {
      if (state.sections[id].phase !== 'idle') return;
      // The device still loads: the section waits for it, and a second click takes it out again.
      if (ctx) startSection(id); else toggleQueued(state, id);
      draw();
    },
    unpinReference: () => { refRun++; refLoads.clear(); unpin(state); draw(); },
    reloadReference: async () => {
      const r = state.reference;
      if (!r || r.loading) return;
      const mine = ++refRun;
      const ok = () => mine === refRun && state.reference === r;
      r.loading = true;
      r.message = '';
      draw();
      try {
        const raw = await collect(r.deviceId, { graph: guard(graph, ok), cache, cacheHours: settings.cacheHours });
        if (!ok()) return;
        const model = await buildModel(structuredClone(raw));
        if (!ok()) return;
        // Its own sections from now on: the sections with settings load at once, the open lazy ones when chosen.
        const next = { ...r, model, raw, sections: initialSections(), loadedAt: new Date().toISOString(), loading: false, message: '' };
        state.reference = next;
        refLoads.clear();
        const refCtx = contextFromRaw(raw, graph, cache);
        const current = () => mine === refRun && state.reference === next;
        for (const s of shownSections(state.off)) {
          const src = SOURCES[s.id];
          if (!s.lazy && src) refLoads.set(s.id, loadSection(next.sections, src, { ...refCtx, graph: guard(graphFor(src.scopes), current) }, draw, current));
        }
        startReferenceSections();
      } catch (e) {
        if (ok()) { r.loading = false; r.message = `The reference device could not be reloaded: ${e instanceof Error ? e.message : String(e)}`; }
      }
      draw();
    },
    exportAs: (kind) => { void exporter.start(kind); },
    openProfile: (id, type, name) => {
      const imported = lastRaw?.admxPolicies.find((p) => p.id === id)?.policyConfigurationIngestionType === 'custom';
      const intent = lastRaw?.intentPolicies.find((p) => p.id === id);
      const url = profileUrl(type, id, name, imported, {
        platform: lastRaw?.platform,
        platforms: lastRaw?.catalogPolicies.find((p) => p.id === id)?.platforms,
        technologies: lastRaw?.catalogPolicies.find((p) => p.id === id)?.technologies,
        odataType: lastRaw?.legacyPolicies.find((p) => p.id === id)?.['@odata.type'],
        templateId: intent?.templateId,
        templateName: intent?.templateId ? lastRaw?.intentTemplates[intent.templateId]?.displayName : undefined,
        updateKind: lastRaw?.updatePolicies.find((p) => p.id === id)?.kind,
      });
      // Background tab by default (Options): the user stays on the device page the panel shows.
      if (url) void chrome.tabs.create(newTab(url, settings.backgroundTabs));
    },
    // Same tab choice as profile links.
    openDevice: (id) => { void chrome.tabs.create(newTab(deviceUrl(id), settings.backgroundTabs)); },
    openDefender: (machineId) => { void chrome.tabs.create(newTab(defenderUrl(machineId), settings.backgroundTabs)); },
    openEntra: async (entraId) => {
      try {
        const objectId = await entraObjectId(graph, entraId);
        if (objectId) void chrome.tabs.create(newTab(entraUrl(objectId, entraId), settings.backgroundTabs));
      } catch { /* no link: the device is gone from Entra or the token failed; the panel shows its own errors on reload */ }
    },
    reveal: (key) => {
      const all = allSettings();
      const s = all.find((x) => x.key === key);
      if (!s) return;
      state.tab = 'settings';
      state.filter = { ...emptyFilter(), showNotReported: unreported(s) };
      state.collapsed.clear();
      expandPath(s, all);
      draw();
      document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'center' });
    },
  };

  const open = (id: string) => {
    deviceId = id;
    state.pendingDevice = null;
    state.compareQueued = false;
    state.expanded.clear();
    state.collapsed.clear();
    state.tab = 'settings';
    state.filter = emptyFilter();
    state.profileFilter = { query: '', errors: false };
    state.openSections = new Set(['configuration']);
    void load();
  };
  const offerOrLoad = (id: string | null, source: DeviceSource) => {
    const step = deviceSeen(state, id, deviceId, source);
    if (step === 'load' && id) open(id);
    else draw();
    if (step === 'offer' && id && state.pendingPlatform === 'checking') {
      void managedDevicePlatform(graph, id).catch(() => 'unknown' as const).then((p) => {
        if (state.pendingDevice !== id) return;
        state.pendingPlatform = p;
        draw();
      });
    }
  };
  /** Shows a device page message only while no device is shown; a shown device stays, as for Intune pages. */
  const noDeviceYet = (phase: 'defenderWaiting' | 'notInIntune', message = '') => {
    if (deviceId) return;
    state.phase = phase;
    state.message = message;
    draw();
  };
  async function seen(t: Target | null): Promise<void> {
    lastTarget = t;
    const mine = ++seenRun;
    if (!t || t.kind === 'intune') {
      // Leaving a device page that had no device to show: back to "No device open".
      if (!t && !deviceId && state.phase !== 'config') { state.phase = 'noDevice'; state.message = ''; }
      offerOrLoad(t ? t.id : null, 'intune');
      return;
    }
    const portal = t.kind === 'defender' ? 'Defender' : 'Entra';
    try {
      let entra: string | null = t.kind === 'defender' ? pairs[t.machineId] ?? null : t.deviceId;
      if (!entra && t.kind === 'defender') { noDeviceYet('defenderWaiting'); return; }
      if (!entra && t.kind === 'entra') entra = await entraDeviceId(graph, t.objectId);
      if (mine !== seenRun) return;
      if (!entra) { noDeviceYet('notInIntune', portal); return; }
      if (!managed.has(entra)) managed.set(entra, await findManagedDevice(graph, entra));
      if (mine !== seenRun) return;
      const id = managed.get(entra) ?? null;
      if (!id) { noDeviceYet('notInIntune', portal); return; }
      offerOrLoad(id, t.kind);
    } catch (e) {
      if (mine !== seenRun || deviceId) return;
      if (e instanceof NeedsSignIn) { state.phase = 'signIn'; state.message = 'Sign in to read Intune data for this device.'; }
      else { state.phase = 'error'; state.message = e instanceof Error ? e.message : String(e); }
      draw();
    }
  }
  /** Sign in and Try again: reload the shown device, or look up the device page's device again when none is shown yet. */
  async function retry(): Promise<void> {
    if (!deviceId && lastTarget && lastTarget.kind !== 'intune') await seen(lastTarget);
    else await load();
  }
  const watcher = createTargetWatcher((t) => { void seen(t); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'session' || !changes[PAIRS_KEY]) return;
    pairs = (changes[PAIRS_KEY].newValue as Pairs | undefined) ?? {};
    showDefenderLink();
    // A Defender page that was waiting for its id can load now.
    if (lastTarget?.kind === 'defender' && pairs[lastTarget.machineId]) void seen(lastTarget);
    else draw();
  });
  document.addEventListener('pointerdown', (e) => closeExportMenu(root, state, e.target));
  const win = await chrome.windows.getCurrent();
  const pushActive = async () => {
    const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
    watcher.push(tab?.url);
  };
  chrome.tabs.onUpdated.addListener((_tabId, info, tab) => { if (info.url && tab.active && tab.windowId === win.id) watcher.push(info.url); });
  chrome.tabs.onActivated.addListener((info) => { if (info.windowId === win.id) void pushActive(); });
  draw();
  await pushActive();
}

main().catch((e: unknown) => {
  const root = document.getElementById('app');
  if (root) root.textContent = `The panel failed to start: ${e instanceof Error ? e.message : String(e)}`;
});
