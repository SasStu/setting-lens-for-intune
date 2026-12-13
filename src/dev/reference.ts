import type { Model, Raw, Setting } from '../core/types';
import type { ViewState } from '../panel/state';

/** Top-level settings with a profile, no children and a name of their own, so one can change or go without touching others. */
const plain = (list: Setting[]) => list.filter((s) => s.sources.length > 0 && !s.parentKey && s.reported === 'Succeeded'
  && !list.some((x) => x.parentKey === s.key || (x !== s && x.displayName === s.displayName)));

/**
 * A made-up pair for the preview and the example report: the fixture device as the pinned reference CONTOSO-PC-001, and a
 * copy of it as the open device CONTOSO-PC-002 with one setting set to another value, one setting missing and one of its own.
 */
export function referencePair(m: Model): { open: Model; reference: Model } {
  const [changed, removed] = plain(m.settings);
  const added: Setting = { ...changed, key: 'contoso/only-on-pc-002', displayName: 'Contoso setting only on this device', effectiveValue: 'On' };
  const reference: Model = { ...m, device: { ...m.device, name: 'CONTOSO-PC-001' } };
  const open: Model = {
    ...m,
    device: { ...m.device, id: '00000000-0000-0000-0000-0000000000b2', name: 'CONTOSO-PC-002', serialNumber: 'CONTOSO-SN-002' },
    settings: [...m.settings.filter((s) => s.key !== removed.key).map((s) => (s.key === changed.key ? { ...s, effectiveValue: 'Contoso other value' } : s)), added],
  };
  return { open, reference };
}

/**
 * The state "Compare with" shows for the example: the given device as CONTOSO-PC-002, compared with CONTOSO-PC-001, which
 * was pinned half an hour before. Both share the loaded sections.
 */
export function withReference(state: ViewState, raw: Raw): ViewState {
  const { open, reference } = referencePair(state.model!);
  const loadedAt = state.loadedAt ? new Date(Date.parse(state.loadedAt) - 30 * 60000).toISOString() : null;
  return { ...state, model: open, compareWith: 'reference', reference: { deviceId: reference.device.id, model: reference, sections: state.sections, raw, loadedAt, loading: false, message: '' } };
}
