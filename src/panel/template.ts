import type { BaselineTemplate } from '../collect/baselines';
import { compareWithTemplate, type BaselineItem, type Comparison } from '../core/baseline';
import { filterSettings, type FilterState } from '../core/filter';
import { buildTree, type TreeCategory } from '../core/tree';
import type { Model, Setting } from '../core/types';
import { comparingReference, deviceComparison } from './reference';
import type { DeviceComparison } from '../core/device';
import type { ViewState } from './state';

/** Templates are for Windows devices only. */
export const hasTemplates = (m: Model | null) => m !== null && (m.platform ?? 'windows') === 'windows';

export const templateName = (t: BaselineTemplate) => [t.name, t.version].filter(Boolean).join(', ');
export const pickedTemplate = (state: ViewState): BaselineTemplate | null =>
  (hasTemplates(state.model) ? state.template.list?.find((t) => t.id === state.template.picked) ?? null : null);

/** Whether there is something to compare with: a template is picked and its settings are here. */
export const templateReady = (state: ViewState): boolean => pickedTemplate(state) !== null && state.template.items !== null;

/** The given settings compared with the picked template; null while none is picked or its content is not there. */
export function comparison(state: ViewState, settings: Setting[]): Comparison | null {
  if (comparingReference(state)) return null;
  const m = state.model;
  if (!m || !hasTemplates(m) || !state.template.items) return null;
  // Same rule as buildModel: unreported sources count only while the device reports nothing yet.
  return compareWithTemplate(settings, state.template.items, m.profiles.some((p) => p.reported.length > 0));
}

/** The filter the panel applies: a template filter waits until there is something to compare with. */
export function activeFilter(state: ViewState): FilterState {
  const reference = comparingReference(state);
  const f = state.template.items && hasTemplates(state.model) && !reference ? state.filter : { ...state.filter, baseline: 'all' as const };
  return reference ? f : { ...f, device: 'all' };
}

/** The tree of the Settings tab. Settings no profile sets are only here, not in the model, the counters or the issues. */
export function settingsTree(state: ViewState, settings: Setting[]): { roots: TreeCategory[]; compared: Comparison | null; device: DeviceComparison | null } {
  const device = deviceComparison(state, settings);
  const compared = comparison(state, settings);
  const list = device ? [...device.settings, ...device.rows] : compared ? [...compared.settings, ...compared.rows] : settings;
  return { compared, device, roots: buildTree(filterSettings(list, activeFilter(state))) };
}

export interface PickerDeps {
  state: ViewState;
  draw(): void;
  list(): Promise<BaselineTemplate[]>;
  items(template: BaselineTemplate): Promise<BaselineItem[]>;
}
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Loads the list once a Windows device is shown, and a template only after the user picked it. The choice stays for the
 * next device and after a refresh, until the panel closes. A load that is no longer wanted is dropped.
 */
export function createTemplatePicker({ state, draw, list, items }: PickerDeps) {
  let run = 0;
  const loadItems = async (mine: number): Promise<void> => {
    const t = state.template.list?.find((x) => x.id === state.template.picked);
    if (!t || state.template.items) return;
    try {
      const found = await items(t);
      if (mine !== run) return;
      state.template.items = found;
    } catch (e) {
      if (mine !== run) return;
      state.template.message = `The template could not be read: ${reason(e)}`;
    }
    draw();
  };
  return {
    /** The device is shown: reads what is still missing. */
    async deviceReady(): Promise<void> {
      if (!hasTemplates(state.model)) return;
      const mine = ++run;
      state.template.message = '';
      if (!state.template.list) {
        try {
          const found = await list();
          if (mine !== run) return;
          state.template.list = found;
        } catch (e) {
          if (mine !== run) return;
          state.template.message = `The templates could not be read: ${reason(e)}`;
          draw();
          return;
        }
        if (state.template.picked && !state.template.list.some((x) => x.id === state.template.picked)) {
          state.template.picked = null;
          state.template.message = 'The picked template is no longer in this tenant.';
        }
      }
      draw();
      await loadItems(mine);
    },
    /** Another device or a refresh (which also reads the templates again): running loads are dropped. */
    deviceLeaves(refresh = false): void {
      run++;
      if (refresh) { state.template.list = null; state.template.items = null; }
    },
    async pick(id: string | null): Promise<void> {
      const mine = ++run;
      state.template = { ...state.template, picked: id, items: null, message: '' };
      state.filter = { ...state.filter, baseline: 'all' };
      draw();
      await loadItems(mine);
    },
  };
}
