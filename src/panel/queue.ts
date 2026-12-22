import { SOURCES } from '../assign/registry';
import { shownSections } from '../assign/choice';
import type { SectionId } from '../assign/types';
import type { PlatformId } from '../core/platform';
import type { ViewState } from './state';

/**
 * Apps, and Scripts and remediations, need the device's groups and filters, so they cannot load before the device has. Asked
 * for earlier (their button, or their section opened) they wait here and load right after it.
 */
export const isQueued = (state: ViewState, id: SectionId): boolean =>
  state.sections[id].phase === 'idle' && (state.queued.has(id) || state.openSections.has(id));

export function toggleQueued(state: ViewState, id: SectionId): void {
  if (!state.queued.delete(id)) state.queued.add(id);
}

/** The sections to load now that the device has; the queue is empty afterwards. */
export function takeQueued(state: ViewState, platform: PlatformId): SectionId[] {
  const ids = shownSections(state.off).filter((s) => s.lazy && (state.openSections.has(s.id) || (state.queued.has(s.id) && SOURCES[s.id]?.platforms.includes(platform)))).map((s) => s.id);
  state.queued.clear();
  return ids;
}
