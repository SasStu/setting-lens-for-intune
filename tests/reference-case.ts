// A pinned reference device and an open device, both made up from the Contoso fixture.
import { initialSections } from '../src/assign/sections';
import { buildModel } from '../src/core/model';
import type { Setting } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import type { ViewState } from '../src/panel/state';
import { ready } from './export/cases';

/** Top-level settings with a profile, no children and a name of their own, so one can change or go without touching others. */
const plain = (list: Setting[]) => list.filter((s) => s.sources.length > 0 && !s.parentKey && s.reported === 'Succeeded' && !list.some((x) => x.parentKey === s.key || (x !== s && x.displayName === s.displayName)));

/**
 * CONTOSO-PC-001 is the reference; the open device CONTOSO-PC-002 has one setting with another value, lacks one setting and
 * has one of its own. `apps` loads Apps on both devices: on the open device one app has another state and one is missing.
 */
export async function compared(patch: Partial<ViewState> = {}, apps = false) {
  const s = await ready(patch, apps);
  const raw = await fixtureRaw();
  const a = await buildModel(raw);
  const b = s.model!;
  const [changed, removed] = plain(b.settings);
  const added: Setting = { ...changed, key: 'case/only-b', displayName: 'Contoso setting only on this device', effectiveValue: 'On' };
  s.model = {
    ...b, device: { ...b.device, id: '00000000-0000-0000-0000-0000000000b2', name: 'CONTOSO-PC-002' },
    settings: [...b.settings.filter((x) => x.key !== removed.key).map((x) => (x.key === changed.key ? { ...x, effectiveValue: 'Contoso other value' } : x)), added],
  };
  const sections = initialSections();
  if (apps) {
    const items = s.sections.apps.data!.items;
    sections.apps = { ...s.sections.apps, data: { ...s.sections.apps.data!, items: [...items] } };
    s.sections.apps = { ...s.sections.apps, data: { ...s.sections.apps.data!, items: items.slice(1).map((x, i) => (i === 0 ? { ...x, state: { label: 'Contoso other state', tone: 'err' as const } } : x)) } };
  }
  s.reference = { deviceId: a.device.id, model: a, sections, raw, loadedAt: '2026-11-28T08:30:00Z', loading: false, message: '' };
  s.compareWith = 'reference';
  return { state: s, changed: changed.displayName, removed: removed.displayName, added: added.displayName };
}
