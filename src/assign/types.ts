import type { Resolution, Setting } from '../core/types';

export type SectionId = 'configuration' | 'compliance' | 'updates' | 'apps' | 'scripts' | 'enrollment' | 'appProtection';
export type Tone = 'ok' | 'err' | 'warn' | 'na';
export interface ItemState { label: string; tone: Tone }
export const NOT_REPORTED: ItemState = { label: 'Not reported', tone: 'na' };

/** A child row of an item: a compliance setting, a remediation step, an app dependency. */
export interface DetailRow { name: string; value: string; state?: ItemState; errorCode?: number | null }

export interface AssignmentItem {
  id: string;
  section: SectionId;
  typeLabel: string;
  name: string;
  /** Apps: the intents that apply on the device, for example "Required" or "Required, Available". */
  intent?: string;
  resolution: Resolution;
  reason: string;
  via: string[];
  /** An assignment is overruled by the filter mode of another one, which is probably not meant (context.ts, Resolved). */
  filterWarning?: string;
  state: ItemState;
  /** Intune has a state for the item on this device (enrollment: the panel worked one out). Unreported items hide unless "Show not reported" is on. */
  reported: boolean;
  /** Reported by Intune although its assignments do not target the device. */
  gap: boolean;
  errorCode: number | null;
  lastReported: string | null;
  detail: DetailRow[];
  /** More detail read when the item is opened. */
  more?: 'appRelationships';
  odataType?: string;
  /** Settings Catalog compliance: the platform, which picks its admin center link form. */
  platform?: string;
  lastModified?: string;
}

export interface SectionData {
  items: AssignmentItem[];
  incomplete: string[];
  /** Shown above the list, for example "No primary user" or "Nothing of this kind for macOS devices". */
  note?: string;
  /** Settings for the Settings tab, under the section's own root (assignment settings design). */
  settings?: Setting[];
}
export type SectionPhase = 'idle' | 'loading' | 'ready' | 'needsPermission' | 'error';
export interface SectionState { phase: SectionPhase; data: SectionData | null; message: string; progress: string }
export const idleSection = (): SectionState => ({ phase: 'idle', data: null, message: '', progress: '' });
