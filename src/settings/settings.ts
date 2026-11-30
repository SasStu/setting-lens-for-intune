import type { SectionId } from '../assign/types';
import { DEFAULT_CACHE_HOURS } from '../core/constants';

export interface StorageLike { get(keys: string[]): Promise<Record<string, unknown>> }
type Key = 'clientId' | 'tenantId' | 'cacheHours' | 'backgroundTabs' | 'sections';
const KEYS: Key[] = ['clientId', 'tenantId', 'cacheHours', 'backgroundTabs', 'sections'];

/** Sections that need an added permission, in the panel's tab order; the user or the organization chooses them. */
export const OPTIONAL_SECTION_IDS = ['apps', 'scripts', 'enrollment', 'appProtection'] as const satisfies readonly SectionId[];
export type OptionalSectionId = (typeof OPTIONAL_SECTION_IDS)[number];

/** The known optional ids in `value`, in panel order; null when `value` is not an array (the setting is missing). */
export function parseSections(value: unknown): OptionalSectionId[] | null {
  if (!Array.isArray(value)) return null;
  return OPTIONAL_SECTION_IDS.filter((id) => value.includes(id));
}

export interface ExtSettings {
  clientId: string;
  tenantId: string;
  cacheHours: number;
  /** Links open in a background tab unless this is false. */
  backgroundTabs: boolean;
  /** The optional sections the panel includes; the others are hidden completely. */
  sections: OptionalSectionId[];
  managed: Record<Key, boolean>;
}

export const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i;

const present = (v: unknown) => v !== undefined && v !== null && v !== '';

export async function loadSettings(sync: StorageLike, managed: StorageLike | null, defaults: Partial<Record<Key, unknown>> = {}): Promise<ExtSettings> {
  const m: Record<string, unknown> = managed ? await managed.get(KEYS).catch(() => ({})) : {};
  const s: Record<string, unknown> = await sync.get(KEYS).catch(() => ({}));
  const pick = (k: Key) => (present(m[k]) ? { value: m[k], managed: true } : { value: present(s[k]) ? s[k] : defaults[k], managed: false });
  const clientId = pick('clientId');
  const tenantId = pick('tenantId');
  const cacheHours = pick('cacheHours');
  const backgroundTabs = pick('backgroundTabs');
  const hours = Number(cacheHours.value);
  // Not through pick: a managed value that is not an array counts as missing.
  const managedSections = parseSections(m.sections);
  const sections = managedSections ?? parseSections(s.sections) ?? [...OPTIONAL_SECTION_IDS];
  return {
    clientId: String(clientId.value ?? '').trim(),
    tenantId: String(tenantId.value ?? '').trim(),
    cacheHours: Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_CACHE_HOURS,
    backgroundTabs: backgroundTabs.value !== false,
    sections,
    managed: { clientId: clientId.managed, tenantId: tenantId.managed, cacheHours: cacheHours.managed, backgroundTabs: backgroundTabs.managed, sections: managedSections !== null },
  };
}

export function validateSettings(s: ExtSettings): string[] {
  const errors: string[] = [];
  if (!GUID_RE.test(s.clientId)) errors.push('The application (client) ID is missing or not a GUID.');
  if (!GUID_RE.test(s.tenantId) && !DOMAIN_RE.test(s.tenantId)) errors.push('The directory (tenant) ID must be a GUID or a domain such as contoso.onmicrosoft.com.');
  return errors;
}
