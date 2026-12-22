// Graph shapes (only the fields we read) and the model the view renders.
import type { PlatformId } from './platform';

export type Scope = 'device' | 'user';
export type Status = 'NotApplicable' | 'Succeeded' | 'Error' | 'NotReported' | 'Loading' | 'Unavailable' | `Unknown(${string})`;
export type Resolution = 'Applies' | 'Uncertain' | 'Excluded' | 'FilteredOut' | 'NotTargeted';
/** Merged: the profiles set different values and none fails: Intune applies all their lists (mergedList in aggregate.ts), or the device combines them (combineRule). */
export type Outcome = 'Single' | 'Duplicate' | 'Merged' | 'Conflict';
/** Script: a Catalog profile of the script template family (Linux custom configuration scripts). */
export type ProfileType = 'SettingsCatalog' | 'Script' | 'AdministrativeTemplates' | 'LegacyTemplate' | 'CustomOmaUri' | 'CustomMobileconfig' | 'AppPreferences' | 'EndpointSecurityIntent' | 'WindowsUpdate' | 'Compliance' | 'AppProtection' | 'Enrollment' | 'Unknown';
export type FilterResult = 'match' | 'notMatch' | 'unknown';

export interface AssignmentTarget {
  '@odata.type': string;
  groupId?: string | null;
  deviceAndAppManagementAssignmentFilterId?: string | null;
  deviceAndAppManagementAssignmentFilterType?: string | null;
}
export interface Assignment { id?: string; target: AssignmentTarget | null }

export interface SettingDefinition {
  id: string;
  displayName?: string;
  categoryId?: string;
  baseUri?: string;
  offsetUri?: string;
  options?: { itemId: string; displayName?: string; optionValue?: { value?: unknown } | null }[];
  /** Groups only: 1 for a fixed structure (a payload, a dictionary), more for a list (docs/graph-notes.md#platforms). */
  maximumCount?: number;
}
/** Setting instances are deeply polymorphic; we read them dynamically. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SettingInstance = { '@odata.type': string; settingDefinitionId: string; [key: string]: any };
export interface CatalogSetting { settingInstance: SettingInstance; settingDefinitions?: SettingDefinition[] }
export interface CatalogPolicy {
  id: string;
  name: string;
  platforms?: string;
  technologies?: string;
  /** Linux platform scripts carry templateFamily deviceConfigurationScripts (docs/graph-notes.md#platforms). */
  templateReference?: { templateId?: string; templateFamily?: string } | null;
  lastModifiedDateTime?: string;
  assignments?: Assignment[];
  settings?: CatalogSetting[];
}

export interface AdmxPresentationValue {
  '@odata.type'?: string;
  value?: unknown;
  values?: unknown[];
  presentation?: { label?: string } | null;
}
export interface AdmxDefinitionValue {
  id?: string;
  enabled: boolean;
  definition?: { id: string; displayName?: string; classType?: string; categoryPath?: string } | null;
  presentationValues?: AdmxPresentationValue[];
}
export interface AdmxPolicy {
  id: string;
  displayName: string;
  lastModifiedDateTime?: string;
  /** builtIn, custom (imported ADMX), mixed or unknown. Picks the portal link form. */
  policyConfigurationIngestionType?: string;
  assignments?: Assignment[];
  definitionValues?: AdmxDefinitionValue[];
}

export interface OmaSetting { '@odata.type'?: string; displayName?: string; omaUri: string; value?: unknown; isEncrypted?: boolean; secretReferenceValueId?: string | null }
/** A legacy deviceConfigurations profile. Typed properties vary by @odata.type; the generic reader walks them. */
export interface LegacyPolicy {
  '@odata.type': string;
  id: string;
  displayName: string;
  lastModifiedDateTime?: string;
  assignments?: Assignment[];
  omaSettings?: OmaSetting[];
  [key: string]: unknown;
}
export interface IntentSetting { definitionId: string; valueJson?: string | null }
export interface IntentPolicy { id: string; displayName: string; templateId?: string; lastModifiedDateTime?: string; assignments?: Assignment[]; settings?: IntentSetting[] }
export interface IntentTemplate { id: string; displayName: string; definitions: Record<string, { displayName: string; category: string }> }
export type UpdateKind = 'Feature updates' | 'Quality updates' | 'Driver updates' | 'Maintenance windows';
export interface UpdatePolicy {
  id: string;
  displayName: string;
  kind: UpdateKind;
  /** Graph collection the policy came from; its assignments live below it. */
  collection: string;
  lastModifiedDateTime?: string;
  assignments?: Assignment[];
  [key: string]: unknown;
}

export interface Category { id: string; displayName: string; parentCategoryId?: string | null }
export interface Group { id: string; displayName?: string }
export interface AssignmentFilter { id: string; displayName: string }
export interface ManagedDevice {
  id: string;
  deviceName?: string;
  operatingSystem?: string;
  osVersion?: string;
  azureADDeviceId?: string;
  lastSyncDateTime?: string;
  serialNumber?: string;
}
export interface User { id: string; userPrincipalName?: string }
export type ReportRow = Record<string, unknown>;
export interface FilterEvaluation { assignmentFilterId: string; evaluationResult?: string }

/** Everything the collector gathers for one device. Filled progressively. */
export interface Raw {
  collectedAt: string;
  platform: PlatformId;
  device: ManagedDevice;
  user: User | null;
  deviceGroups: Group[];
  userGroups: Group[];
  assignmentFilters: AssignmentFilter[];
  catalogPolicies: CatalogPolicy[];
  admxPolicies: AdmxPolicy[];
  legacyPolicies: LegacyPolicy[];
  intentPolicies: IntentPolicy[];
  intentTemplates: Record<string, IntentTemplate>;
  updatePolicies: UpdatePolicy[];
  categories: Record<string, Category>;
  policyReport: ReportRow[];
  /** Per-setting report rows by policy id. Each row also carries UserId. */
  settingReports: Record<string, ReportRow[]>;
  /** Policy ids whose per-setting report failed, with the message. */
  settingReportErrors: Record<string, string>;
  /** Policy ids whose per-setting report is still loading. */
  pendingSettingReports: string[];
  filterEvaluations: Record<string, FilterEvaluation[]>;
  incomplete: string[];
}

/** One configured value of one setting in one profile. */
export interface SettingRow {
  key: string;
  /** Rows keyed per profile only: the same for the same entry of another profile (core/match.ts). For comparing two devices, never for conflicts. */
  matchKey?: string;
  parentKey: string | null;
  definitionId: string;
  settingIdHash: string;
  /** Nested catalog rows only: hash of the profile's top-level setting. Intune reports status for that one (for example ASR rules). */
  rootSettingIdHash?: string;
  scope: Scope;
  displayName: string;
  categoryPath: string[];
  /** A second tree place: a Custom OMA-URI joined into a Catalog setting is also listed under the Custom root. */
  alsoUnder?: string[];
  displayValue: string;
  rawValue: string;
  /** Catalog rows only: the option ids, numbers or texts as configured, one per entry (rawValue joins them). */
  values?: string[];
  /** Catalog choices only. */
  options?: SettingOption[];
  /** Set when the value, or a part of it, is a hidden key (core/secret.ts). */
  secretId?: string;
}
export interface SettingOption { id: string; name: string; value: string }

export interface ViaEntry {
  kind: Scope;
  type: string;
  groupId: string | null;
  filterId: string | null;
  filterType: string | null;
  filterResult: FilterResult | null;
}
export interface ResolutionResult {
  state: Resolution; reason: string; via: ViaEntry[];
  /**
   * Assignments that a filter mode with precedence overrules: include filters that do not match but are ignored (noFilter,
   * exclude), or assignments the matching exclude filter of another one blocks. Probably not meant, so the views mark them.
   */
  overruled?: { by: 'noFilter' | 'exclude' | 'blocked'; via: ViaEntry[] };
}

/** What some portal link forms need beyond id and name (docs/graph-notes.md#admin-center-link-forms). */
export interface LinkInfo { platform?: PlatformId; platforms?: string; technologies?: string; odataType?: string; templateId?: string; templateName?: string; updateKind?: UpdateKind }
export interface ReportedContext { context: string; userId: string | null; status: Status; lastReported: string | null }
export interface Profile {
  id: string;
  name: string;
  type: ProfileType;
  resolution: Resolution | 'NotResolved';
  reason: string;
  via: string[];
  /** An assignment is overruled by the filter mode of another one, which is probably not meant (aggregate.ts, filterWarning). */
  filterWarning?: string;
  reported: ReportedContext[];
  resolutionGap: boolean;
  settingCount: number;
  /** Per-setting results Intune reports for the profile that match none of its settings (for example "Tamper Protection Blob"). */
  unmatchedResults: UnmatchedResult[];
  link?: LinkInfo;
}
export interface UnmatchedResult { name: string; status: Status; errorCode: number | null }
export interface SettingReport { userId: string | null; status: Status; errorCode: number | null }
export interface Source {
  profileId: string;
  profileName: string;
  profileType: ProfileType;
  resolution: Resolution;
  resolutionGap: boolean;
  via: string[];
  displayValue: string;
  rawValue: string;
  /** Catalog sources only, as in SettingRow. */
  values?: string[];
  /** As in SettingRow. */
  secretId?: string;
  reported: SettingReport[];
  reportedSummary: Status;
  /**
   * Set when Intune reports no status for this setting itself. 'parent': the status of the profile's top-level
   * setting (ASR rules). 'profile': the status of the whole profile (Windows Firewall Rules keep no per-setting results).
   */
  statusFrom?: StatusFrom;
  /** An endpoint security Antivirus policy, whose exclusions Intune merges. */
  antivirusPolicy?: true;
  /** Apps the value names (the apps an enrollment status page waits for): shown as links to their admin center page. */
  apps?: { id: string; name: string }[];
}
export type StatusFrom = 'parent' | 'profile';
/** How a setting compares with the picked template. Never a compliance result: it only says what the profiles configure. */
export type BaselineLabel = 'same' | 'different' | 'notSet' | 'manual';
/** A recommendation of an audit template: its number and level (L1, L2, BL). */
export interface TemplateRule { id: string; level: string }
export interface BaselineMatch {
  label: BaselineLabel;
  /** The recommended value as text, '' when the template gives none. */
  recommended: string;
  /** One per source; null for a source that does not count for the shown value. */
  sources: (BaselineLabel | null)[];
  rules?: TemplateRule[];
}
/** How a setting, profile or entry of the open device compares with the reference device (core/device.ts). */
/** `different`: what is configured differs (value, conflict, targeting). `differentStatus`: only the reported status or state differs. */
export type DeviceLabel = 'same' | 'different' | 'differentStatus' | 'onlyA' | 'onlyB' | 'notCompared';
export type DeviceCounts = Record<DeviceLabel, number>;
/** The reference device's side, shown under the open device's row. */
export interface ReferenceSide { value: string; status: Status; profiles: string[]; via: string[] }
export interface DeviceMatch {
  label: DeviceLabel;
  /** Different: what differs ('value', 'conflict', 'status'). Not compared: the reason as text. */
  why: string[];
  /** Same value, set by another profile. */
  otherProfile?: true;
  /** A status is still open on one side, so only the value was compared. */
  statusOpen?: true;
  /** null when the reference device does not have it. */
  reference: ReferenceSide | null;
}
export interface Setting {
  key: string;
  /** As in SettingRow. */
  matchKey?: string;
  parentKey: string | null;
  /** Empty for a template recommendation without a single matching setting: nobody knows it. */
  scope: Scope | '';
  displayName: string;
  categoryPath: string[];
  outcome: Outcome;
  reported: Status;
  /** Set when no source has a status of its own for this setting ('profile' wins over 'parent'). */
  reportedFrom?: StatusFrom;
  effectiveValue: string;
  sources: Source[];
  alsoUnder?: string[];
  /** Profiles Intune does not report for the device set different values: shown as a conflict while not reported settings are shown. */
  unreportedConflict?: true;
  /** Set when a Catalog profile sets it. */
  definitionId?: string;
  options?: SettingOption[];
  /** Only while a template is picked, for settings the template has (core/baseline.ts). */
  baseline?: BaselineMatch;
  /** A setting of the picked template that is in no profile: not part of the model, the counters or the issues. */
  templateRow?: true;
  /** Only while the reference device is compared, for every setting (core/device.ts). */
  device?: DeviceMatch;
  /** A setting only the reference device has, listed under the open device. */
  referenceRow?: true;
}
export interface Model {
  collectedAt: string;
  /** Missing in models built before the platform table: Windows. */
  platform?: PlatformId;
  /** entraId: the Entra device id (azureADDeviceId), for the Entra and Defender links; missing in models built before it. */
  device: { id: string; name: string; osVersion: string; lastSync: string | null; serialNumber: string; entraId?: string | null };
  user: { id: string; upn: string } | null;
  profiles: Profile[];
  settings: Setting[];
  incomplete: string[];
}
