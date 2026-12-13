import { shownSections } from '../assign/choice';
import { SOURCES } from '../assign/registry';
import type { SectionInfo } from '../assign/sections';
import type { SectionId } from '../assign/types';
import type { ExportKind, ViewState } from '../panel/state';
import { templateReady } from '../panel/template';
import { comparingReference } from '../panel/reference';
import type { ExportScope } from './report';

/** The sections "Load ... first" names: shown, loaded only when opened, with something for the platform, and not opened yet. */
export function missingSections(state: ViewState): SectionInfo[] {
  const platform = state.model?.platform ?? 'windows';
  return shownSections(state.off).filter((s) => s.lazy && state.sections[s.id].phase === 'idle' && SOURCES[s.id]?.platforms.includes(platform));
}

export interface ExporterDeps {
  state: ViewState;
  draw(): void;
  /** The device load that is running, or null when the device is loaded. */
  deviceLoad(): Promise<void> | null;
  /** The last load of a section. */
  sectionLoad(id: SectionId): Promise<void> | undefined;
  /** Opens and loads a section, as a click on it does. */
  openSection(id: SectionId): void;
  /** The section loads still running for the pinned reference device (panel/reference.ts). */
  referenceLoads?(): Promise<void>[];
  /** Builds the report, or with `only` just the template comparison, and saves, prints or copies it. */
  write(kind: ExportKind, scope: ExportScope, only: boolean): Promise<void>;
  failed(kind: ExportKind, e: unknown): void;
}

/**
 * Runs an export, after loading what is missing when "Load ... first" is ticked. A section that needs a permission or
 * fails does not stop it: the report names it. `cancel` (a refresh, another device) drops an export that still waits.
 */
export function createExporter(d: ExporterDeps) {
  const { state } = d;
  let run = 0;
  const waiting = (on: boolean) => {
    if (state.exportMenu.waiting === on) return;
    state.exportMenu = { ...state.exportMenu, waiting: on };
    d.draw();
  };

  /** True when something had to load; null when the export was cancelled or the device did not load. */
  async function loadFirst(mine: number): Promise<boolean | null> {
    let waited = false;
    const wait = async (loads: Promise<unknown>) => {
      waited = true;
      waiting(true);
      await loads;
      return mine === run;
    };
    // The sections need the groups and filters that come with the device.
    const device = d.deviceLoad();
    if (device && !(await wait(device))) return null;
    if (!state.model) return null;
    for (const s of missingSections(state)) d.openSection(s.id);
    for (;;) {
      // Asked again after each wait: the user can open another section meanwhile.
      const loads = [
        ...shownSections(state.off).filter((s) => state.sections[s.id].phase === 'loading').flatMap((s) => d.sectionLoad(s.id) ?? []),
        ...(d.referenceLoads?.() ?? []),
      ];
      if (loads.length === 0) return waited;
      if (!(await wait(Promise.all(loads)))) return null;
    }
  }

  return {
    async start(kind: ExportKind): Promise<void> {
      if (!state.model || state.exportMenu.waiting) return;
      const mine = ++run;
      const scope: ExportScope = state.exportMenu.filtered ? 'filtered' : 'all';
      // "Only the template comparison", or while the reference device is compared "Only the device comparison".
      const only = state.exportMenu.onlyTemplate && (comparingReference(state) || templateReady(state));
      state.notice = '';
      const waited = state.exportMenu.loadFirst ? await loadFirst(mine) : false;
      if (mine !== run) return;
      waiting(false);
      if (waited === null) return;
      try {
        await d.write(kind, scope, only);
      } catch (e) {
        // The browser lets a page copy only while its window has the focus, which the user may have moved since the click.
        if (waited && kind.startsWith('copy')) {
          state.notice = 'Loaded, copy again';
          d.draw();
        } else d.failed(kind, e);
      }
    },
    cancel(): void {
      run++;
      state.notice = '';
      state.exportMenu = { ...state.exportMenu, waiting: false };
    },
  };
}
