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
import { toCsv } from '../core/csv';
import { downloadText, exportFileName } from '../export/files';
import { toHtml } from '../export/html';
import { toMarkdown } from '../export/markdown';
import { buildReport } from '../export/report';
import { emptyFilter, filterSettings, unreported } from '../core/filter';
import { buildModel } from '../core/model';
import { buildTree, categoryId, categoryIds, singleChildChain } from '../core/tree';
import type { Raw, Setting } from '../core/types';
import { createTargetWatcher } from '../core/url';
import { createLimiter, GraphClient, guard } from '../graph/client';
import { loadSettings, validateSettings } from '../settings/settings';
import { deviceUrl, itemUrl, newTab, profileUrl } from './links';
import { applyFilter, collapseAll, deviceSeen, expandAll, initialState, noActions, toggleNode, type Actions } from './state';
import { followStoredTheme, nextTheme } from './theme';
import { render } from './view';
import { REPORT_KEY } from '../report/show';

declare const DEV_DEFAULTS: Record<string, unknown>;

async function main(): Promise<void> {
  const root = document.getElementById('app') as HTMLElement;
  const state = initialState();
  // The theme is a per-browser display choice, so it lives in storage.local (changes to sync reload the panel).
  // Auto follows the admin center's mode, which the content script stores; followStoredTheme applies both.
  let drawn = false;
  await followStoredTheme(document.documentElement, chrome.storage, (t) => { state.theme = t; if (drawn) draw(); });
  const cycleTheme = () => { void chrome.storage.local.set({ theme: nextTheme(state.theme) }); };
  let actions: Actions = { ...noActions(), openOptions: () => void chrome.runtime.openOptionsPage(), cycleTheme };
  const draw = () => { drawn = true; render(root, state, actions); };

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
  const startSection = (id: SectionId) => {
    const src = SOURCES[id];
    if (!src || !ctx || state.off.includes(id)) return;
    const mine = run;
    // A superseded run stops calling Graph instead of finishing in the background.
    void loadSection(state.sections, src, { ...ctx, graph: guard(graphFor(src.scopes), () => mine === run) }, draw, () => mine === run);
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

  async function load(): Promise<void> {
    const mine = ++run;
    const current = () => mine === run;
    state.model = null;
    state.progress = '';
    state.sections = initialSections();
    state.more.clear();
    ctx = null;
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
    const show = (raw: Raw) => {
      const snapshot = structuredClone(raw);
      lastRaw = snapshot;
      chain = chain.then(async () => {
        if (!current()) return;
        state.model = await buildModel(snapshot);
        state.phase = 'ready';
        state.loadedAt = new Date().toISOString();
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
      // The sections with settings load with the device, Apps, and Scripts and remediations, when they are opened (and those already open).
      ctx = contextFromRaw(raw, graph, cache);
      const shown = shownSections(state.off);
      for (const s of shown) if (!s.lazy) startSection(s.id);
      for (const id of state.openSections) if (shown.find((s) => s.id === id)?.lazy) startSection(id);
      await chain;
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
  const visibleCategories = () => categoryIds(buildTree(filterSettings(allSettings(), state.filter)));

  actions = {
    signIn: async () => {
      try {
        await auth.signIn();
        await load();
      } catch (e) {
        state.phase = 'signIn';
        state.message = `Sign-in did not complete: ${e instanceof Error ? e.message : String(e)}`;
        draw();
      }
    },
    // Refresh also sends the lazy sections back to "Open to load".
    refresh: async () => { await cache.clear(); state.openSections = new Set(['configuration']); await load(); },
    openOptions: () => void chrome.runtime.openOptionsPage(),
    cycleTheme,
    openSection: (id, only) => {
      const open = state.openSections.has(id);
      if (open && only !== 'open') state.openSections.delete(id); else state.openSections.add(id);
      if (!open && state.sections[id].phase === 'idle') startSection(id);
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
    revealItem: (section, id) => {
      state.tab = 'assignments';
      state.openSections.add(section);
      state.expanded.add(`item:${section}:${id}`);
      loadMore(section, id);
      draw();
      document.getElementById(`b-${encodeURIComponent(`item:${section}:${id}`)}`)?.scrollIntoView({ block: 'center' });
    },
    setTab: (tab) => { state.tab = tab; draw(); },
    setFilter: (patch) => { applyFilter(state, patch); draw(); },
    setProfileFilter: (patch) => { state.profileFilter = { ...state.profileFilter, ...patch }; draw(); },
    toggle: (id) => {
      toggleNode(state, id, singleChildChain(buildTree(filterSettings(allSettings(), state.filter)), id));
      const m = /^item:([^:]+):(.+)$/.exec(id);
      if (m && state.expanded.has(id)) loadMore(m[1] as SectionId, m[2]);
      draw();
    },
    // open() is defined below; it runs only after setup.
    loadPending: () => { if (state.pendingDevice) open(state.pendingDevice); },
    expandAll: () => { expandAll(state, visibleCategories()); draw(); },
    collapseAll: () => { collapseAll(state, visibleCategories()); draw(); },
    exportAs: async (kind) => {
      if (!state.model) return;
      const now = new Date();
      const notify = (text: string) => {
        state.progress = text;
        draw();
        setTimeout(() => { if (state.progress === text) { state.progress = ''; draw(); } }, 2500);
      };
      try {
        if (kind === 'copyCsv') {
          await navigator.clipboard.writeText(toCsv(filterSettings(allSettings(), state.filter), allSettings()));
          notify('Copied to the clipboard');
          return;
        }
        const report = buildReport(state, now);
        const name = (ext: string) => exportFileName(report.device.name, now, ext);
        if (kind === 'copyMarkdown') {
          await navigator.clipboard.writeText(toMarkdown(report));
          notify('Copied to the clipboard');
        } else if (kind === 'html') downloadText(document, name('html'), 'text/html', toHtml(report));
        else if (kind === 'markdown') downloadText(document, name('md'), 'text/markdown', toMarkdown(report));
        else {
          await chrome.storage.session.set({ [REPORT_KEY]: toHtml(report) });
          // Foreground: the print dialog needs the user.
          await chrome.tabs.create({ url: chrome.runtime.getURL('report.html'), active: true });
        }
      } catch (e) {
        notify(`${kind.startsWith('copy') ? 'Copy' : 'Export'} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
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
    // Wired to Defender and Entra in the panel wiring commit.
    openDefender: () => {},
    openEntra: () => {},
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
    state.expanded.clear();
    state.collapsed.clear();
    state.tab = 'settings';
    state.filter = emptyFilter();
    state.profileFilter = { query: '', errors: false };
    state.openSections = new Set(['configuration']);
    void load();
  };
  const watcher = createTargetWatcher((t) => {
    const id = t?.kind === 'intune' ? t.id : null;
    const step = deviceSeen(state, id, deviceId);
    if (step === 'load' && id) open(id);
    else draw();
  });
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
