// Which optional assignment sections are included (the sections setting), and what the options page shows about them.
import { SOURCES } from './registry';
import { SECTIONS, type SectionInfo } from './sections';
import type { SectionId } from './types';

export interface OptionalSection { id: SectionId; title: string; scopes: string[] }
/** Sections whose source needs an added permission, in tab order. */
export const OPTIONAL_SECTIONS: readonly OptionalSection[] = SECTIONS.flatMap((s) => {
  const scopes = SOURCES[s.id]?.scopes ?? [];
  return scopes.length > 0 ? [{ id: s.id, title: s.title, scopes }] : [];
});

export const offSections = (included: readonly SectionId[]): SectionId[] => OPTIONAL_SECTIONS.map((s) => s.id).filter((id) => !included.includes(id));
/** The sections the panel lists, in tab order: every section except the turned-off ones. */
export const shownSections = (off: readonly SectionId[]): SectionInfo[] => SECTIONS.filter((s) => !off.includes(s.id));

export type PermissionStatus = 'granted' | 'missing' | 'unknown';
export interface SectionRow extends OptionalSection { included: boolean; status: PermissionStatus }

const has = (granted: readonly string[], scope: string) => granted.some((g) => g.toLowerCase() === scope.toLowerCase());

/** One row per optional section; `granted` is null while nobody is signed in. */
export const sectionRows = (included: readonly SectionId[], granted: readonly string[] | null): SectionRow[] =>
  OPTIONAL_SECTIONS.map((s) => ({
    ...s,
    included: included.includes(s.id),
    status: granted === null ? 'unknown' : s.scopes.every((x) => has(granted, x)) ? 'granted' : 'missing',
  }));

/** The distinct scopes that included sections lack, in tab order, for one consent window. */
export function scopesToGrant(included: readonly SectionId[], granted: readonly string[]): string[] {
  const out: string[] = [];
  for (const s of OPTIONAL_SECTIONS) {
    if (!included.includes(s.id)) continue;
    for (const x of s.scopes) if (!has(granted, x) && !out.includes(x)) out.push(x);
  }
  return out;
}
