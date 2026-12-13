import { compareDevices, type DeviceComparison } from '../core/device';
import type { Setting } from '../core/types';
import { sectionSettings } from '../assign/sections';
import type { ViewState } from './state';

export type ReferenceChoice = 'none' | 'isReference' | 'otherPlatform' | 'ready';
/** Whether the open device can be compared with the pinned one. */
export function referenceChoice(state: ViewState): ReferenceChoice {
  const r = state.reference; const m = state.model;
  if (!r || !m) return 'none';
  if (r.model.device.id === m.device.id) return 'isReference';
  if ((r.model.platform ?? 'windows') !== (m.platform ?? 'windows')) return 'otherPlatform';
  return 'ready';
}
/** The open device's settings compared with the reference; null unless the reference is chosen and can be compared. */
export function deviceComparison(state: ViewState, settings: Setting[]): DeviceComparison | null {
  const r = state.reference;
  if (state.compareWith !== 'reference' || !r || referenceChoice(state) !== 'ready') return null;
  return compareDevices(
    { settings: [...r.model.settings, ...sectionSettings(r.sections)], incomplete: r.model.incomplete[0] ?? null },
    { settings, incomplete: state.model!.incomplete[0] ?? null },
  );
}
/** Whether the two devices have different primary users: user settings can differ for that alone. */
export const otherUser = (state: ViewState): boolean => referenceChoice(state) === 'ready' && (state.reference!.model.user?.id ?? null) !== (state.model!.user?.id ?? null);
