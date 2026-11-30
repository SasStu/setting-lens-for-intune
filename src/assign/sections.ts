import { NeedsConsent } from '../auth/auth';
import type { PlatformId } from '../core/platform';
import type { Setting } from '../core/types';
import { GraphError } from '../graph/client';
import { message, type AssignContext } from './context';
import { idleSection, type AssignmentItem, type DetailRow, type SectionData, type SectionId, type SectionState } from './types';

export interface SectionInfo { id: SectionId; title: string; lazy: boolean }
/**
 * Tab order. Configuration and Updates come from the model; the others have a source in registry.ts. Enrollment and
 * App protection load with the device although they are heavy, because their settings belong in the Settings tab.
 */
export const SECTIONS: readonly SectionInfo[] = [
  { id: 'configuration', title: 'Configuration', lazy: false },
  { id: 'compliance', title: 'Compliance', lazy: false },
  { id: 'updates', title: 'Updates', lazy: false },
  { id: 'apps', title: 'Apps', lazy: true },
  { id: 'scripts', title: 'Scripts and remediations', lazy: true },
  { id: 'enrollment', title: 'Enrollment', lazy: false },
  { id: 'appProtection', title: 'App protection', lazy: false },
];
export const sectionTitle = (id: SectionId) => SECTIONS.find((s) => s.id === id)?.title ?? id;

export interface SectionSource {
  id: SectionId;
  title: string;
  /** Delegated scope names beyond the base scopes; [] when the base scopes cover the section. */
  scopes: string[];
  platforms: PlatformId[];
  load(ctx: AssignContext, progress: (m: string) => void): Promise<SectionData>;
  /** Reads an item's `more` detail when it is opened. */
  more?(ctx: AssignContext, item: AssignmentItem): Promise<DetailRow[]>;
}

/** The Settings tab settings of every ready section. */
export const sectionSettings = (states: Record<SectionId, SectionState>): Setting[] =>
  SECTIONS.flatMap((s) => (states[s.id].phase === 'ready' ? states[s.id].data?.settings ?? [] : []));

export const initialSections = (): Record<SectionId, SectionState> =>
  Object.fromEntries(SECTIONS.map((s) => [s.id, idleSection()])) as Record<SectionId, SectionState>;

export const permissionText = (scopes: string[]) => (scopes.length > 0
  ? `Needs the delegated permission ${scopes.join(', ')}. Grant access, or ask an admin to add it to the app registration and grant consent.`
  : 'Access denied. Your account or the app registration is missing a permission.');

/** Loads one section into `states`. `isCurrent` is false once another device is shown; its result is then dropped. */
export async function loadSection(
  states: Record<SectionId, SectionState>, src: SectionSource, ctx: AssignContext, redraw: () => void, isCurrent: () => boolean,
): Promise<void> {
  if (!src.platforms.includes(ctx.platform.id)) {
    states[src.id] = { phase: 'ready', data: { items: [], incomplete: [], note: `No ${src.title.toLowerCase()} for ${ctx.platform.label} devices.` }, message: '', progress: '' };
    redraw();
    return;
  }
  states[src.id] = { phase: 'loading', data: null, message: '', progress: 'Loading' };
  redraw();
  try {
    const data = await src.load(ctx, (p) => {
      if (!isCurrent()) return;
      states[src.id].progress = p;
      redraw();
    });
    if (!isCurrent()) return;
    states[src.id] = { phase: 'ready', data, message: '', progress: '' };
  } catch (e) {
    if (!isCurrent()) return;
    const denied = e instanceof NeedsConsent || (e instanceof GraphError && e.status === 403);
    states[src.id] = { phase: denied ? 'needsPermission' : 'error', data: null, message: denied ? permissionText(src.scopes) : message(e), progress: '' };
  }
  redraw();
}
