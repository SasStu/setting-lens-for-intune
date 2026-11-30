import { filterResultMap } from '../core/aggregate';
import { resolveAssignment } from '../core/assignment';
import {
  ADMX_BASE_TYPE, ADMX_SETTING_COLUMNS, CATALOG_BASE_TYPE, CATALOG_SETTING_COLUMNS, INTENT_BASE_TYPE, INTENT_SETTING_COLUMNS, INTENT_SETTING_REPORT,
  LEGACY_BASE_TYPE, LEGACY_SETTING_COLUMNS, LEGACY_SETTING_REPORT, MAINTENANCE_COLLECTION, POLICY_BASE_TYPES, POLICY_REPORT_COLUMNS, REPORT_CONCURRENCY, ZERO_GUID,
} from '../core/constants';
import { label } from '../core/generic';
import { normalizeUri } from '../core/legacy';
import { catalogMatches, legacyMatches, platformFor } from '../core/platform';
import type {
  AdmxDefinitionValue, AdmxPolicy, AdmxPresentationValue, Assignment, AssignmentFilter, CatalogPolicy, CatalogSetting, Category,
  FilterEvaluation, Group, IntentPolicy, IntentSetting, IntentTemplate, LegacyPolicy, ManagedDevice, Raw, ReportRow, UpdateKind, UpdatePolicy, User,
} from '../core/types';
import { GraphError } from '../graph/client';
import type { TenantCache } from './cache';
import { evaluateFilters, filterIds } from './filters';
import { mapLimit } from './limit';

export interface GraphLike {
  get<T>(path: string): Promise<T>;
  getAll<T>(path: string): Promise<T[]>;
  post<T>(path: string, body: unknown): Promise<T>;
  reportAll(report: string, body: { select: string[]; filter: string; orderBy?: string[] }, pageSize?: number): Promise<ReportRow[]>;
}

export class UnsupportedOsError extends Error { constructor(m: string) { super(m); this.name = 'UnsupportedOsError'; } }
export class DeviceNotFoundError extends Error { constructor(m: string) { super(m); this.name = 'DeviceNotFoundError'; } }

export interface CollectOptions {
  graph: GraphLike;
  cache: TenantCache;
  cacheHours: number;
  concurrency?: number;
  onUpdate?: (raw: Raw) => void;
  onProgress?: (message: string) => void;
  now?: () => Date;
}

const UPDATE_COLLECTIONS: { path: string; kind: UpdateKind }[] = [
  { path: '/deviceManagement/windowsFeatureUpdateProfiles', kind: 'Feature updates' },
  { path: '/deviceManagement/windowsQualityUpdateProfiles', kind: 'Quality updates' },
  { path: '/deviceManagement/windowsQualityUpdatePolicies', kind: 'Quality updates' },
  { path: '/deviceManagement/windowsDriverUpdateProfiles', kind: 'Driver updates' },
  ...(MAINTENANCE_COLLECTION ? [{ path: MAINTENANCE_COLLECTION, kind: 'Maintenance windows' as const }] : []),
];

const DEVICE_SELECT = 'id,deviceName,operatingSystem,osVersion,azureADDeviceId,lastSyncDateTime,serialNumber';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Policy ids compare without case: the device report may spell them differently from the profile lists (live check, macOS). */
const idOf = (v: unknown) => String(v ?? '').toLowerCase();

/**
 * A legacy or intent per-setting row with SettingId set to the settingIdHash of the row it belongs to (docs/graph-notes.md#reports-and-per-setting-status):
 * Custom rows carry the OMA-URI in SettingInstancePath ("...CustomConfiguration.Key='./Vendor/MSFT/...',Type=11"), template rows name
 * "<Type>.<Property>Backing", intent rows the definition id without its "deviceConfiguration--" prefix.
 */
export function legacyReportRow(baseType: string, r: ReportRow, intentDefinitionIds: string[] = []): ReportRow {
  const name = String(r.SettingName ?? '');
  if (baseType === INTENT_BASE_TYPE) {
    const n = name.toLowerCase();
    const def = intentDefinitionIds.find((d) => d.toLowerCase() === n || d.toLowerCase().endsWith(`--${n}`)) ?? `deviceConfiguration--${name}`;
    return { ...r, SettingId: def.toLowerCase(), SettingName: r.LocalizedSettingName_loc ?? name };
  }
  const uri = /Key='([^']+)'/.exec(String(r.SettingInstancePath ?? ''))?.[1];
  if (uri) return { ...r, SettingId: normalizeUri(uri), SettingName: uri };
  const prop = name.slice(name.indexOf('.') + 1).replace(/Backing$/, '');
  return { ...r, SettingId: prop.toLowerCase(), SettingName: label(prop) };
}

export async function collect(deviceId: string, o: CollectOptions): Promise<Raw> {
  const limit = o.concurrency ?? REPORT_CONCURRENCY;
  const progress = o.onProgress ?? (() => {});
  const { graph, cache } = o;

  progress('Reading the device');
  let device: ManagedDevice;
  try {
    device = await graph.get<ManagedDevice>(`/deviceManagement/managedDevices/${deviceId}?$select=${DEVICE_SELECT}`);
  } catch (e) {
    if (e instanceof GraphError && e.status === 404) {
      throw new DeviceNotFoundError('This device was not found in the tenant set in the extension options. Check that the options use the same tenant as the admin center.');
    }
    throw e;
  }
  const platform = platformFor(device.operatingSystem);
  if (!platform) {
    throw new UnsupportedOsError(`${device.deviceName ?? 'This device'} runs ${device.operatingSystem ?? 'an unknown OS'}. The panel supports Windows, iOS/iPadOS, macOS, Android and Linux devices.`);
  }
  const none = <T>() => Promise.resolve([] as T[]);

  const raw: Raw = {
    collectedAt: (o.now?.() ?? new Date()).toISOString(), platform: platform.id, device, user: null, deviceGroups: [], userGroups: [], assignmentFilters: [],
    catalogPolicies: [], admxPolicies: [], legacyPolicies: [], intentPolicies: [], intentTemplates: {}, updatePolicies: [], categories: {}, policyReport: [], settingReports: {}, settingReportErrors: {},
    pendingSettingReports: [], filterEvaluations: {}, incomplete: [],
  };

  progress('Reading groups, profiles and the device report');
  const users = await graph.getAll<User>(`/deviceManagement/managedDevices/${deviceId}/users?$select=id,userPrincipalName`)
    .catch((e) => { raw.incomplete.push(`The primary user could not be read: ${message(e)}`); return [] as User[]; });
  raw.user = users[0] ?? null;
  if (!raw.user) raw.incomplete.push('No primary user. User-scoped assignments are not resolved.');
  if (!device.azureADDeviceId) raw.incomplete.push('The device has no Entra device id. Device group memberships are not resolved.');

  const optional = <T>(what: string, p: Promise<T[]>) => p.catch((e) => { raw.incomplete.push(`${what} could not be read: ${message(e)}`); return [] as T[]; });
  const typeClause = POLICY_BASE_TYPES.map((t) => `(PolicyBaseTypeName eq '${t}')`).join(' or ');
  const [deviceGroups, userGroups, catalog, admx, filters, policyReport, legacy, intents, updates] = await Promise.all([
    device.azureADDeviceId ? graph.getAll<Group>(`/devices(deviceId='${device.azureADDeviceId}')/transitiveMemberOf/microsoft.graph.group?$select=id,displayName`) : Promise.resolve([] as Group[]),
    raw.user ? graph.getAll<Group>(`/users/${raw.user.id}/transitiveMemberOf/microsoft.graph.group?$select=id,displayName`) : Promise.resolve([] as Group[]),
    graph.getAll<CatalogPolicy>('/deviceManagement/configurationPolicies?$select=id,name,platforms,technologies,templateReference,lastModifiedDateTime&$expand=assignments'),
    platform.windowsSources
      ? graph.getAll<AdmxPolicy>('/deviceManagement/groupPolicyConfigurations?$select=id,displayName,lastModifiedDateTime,policyConfigurationIngestionType&$expand=assignments')
      : none<AdmxPolicy>(),
    graph.getAll<AssignmentFilter>('/deviceManagement/assignmentFilters?$select=id,displayName'),
    graph.reportAll('getConfigurationPoliciesReportForDevice', {
      select: POLICY_REPORT_COLUMNS, filter: `(${typeClause}) and (IntuneDeviceId eq '${deviceId}')`, orderBy: ['PolicyName'],
    }),
    platform.legacyType
      ? optional('Legacy profiles', graph.getAll<LegacyPolicy>('/deviceManagement/deviceConfigurations?$select=id,displayName,lastModifiedDateTime&$expand=assignments'))
      : none<LegacyPolicy>(),
    platform.windowsSources
      ? optional('Endpoint security intents', graph.getAll<IntentPolicy>('/deviceManagement/intents?$select=id,displayName,templateId,lastModifiedDateTime'))
      : none<IntentPolicy>(),
    platform.windowsSources
      ? Promise.all(UPDATE_COLLECTIONS.map((c) => optional(c.kind, graph.getAll<UpdatePolicy>(c.path))
        .then((list) => list.map((p) => ({ ...p, kind: c.kind, collection: c.path }))))).then((x) => x.flat())
      : none<UpdatePolicy>(),
  ]);
  raw.deviceGroups = deviceGroups;
  raw.userGroups = userGroups;
  // Endpoint Privilege Management policies carry the technology endpointPrivilegeManagement instead of mdm (platform table).
  // A profile the device report names applies to the device, whatever its platform values say (live check, macOS).
  const reported = new Set(policyReport.map((r) => idOf(r.PolicyId)));
  raw.catalogPolicies = catalog.filter((p) => {
    if (catalogMatches(platform, p)) return true;
    if (!reported.has(idOf(p.id))) return false;
    raw.incomplete.push(`${p.name} has platforms "${p.platforms ?? ''}" and technologies "${p.technologies ?? ''}", which the panel does not expect for ${platform.label}. It is shown because Intune reports it for this device.`);
    return true;
  });
  raw.legacyPolicies = legacy.filter((p) => legacyMatches(platform, String(p['@odata.type'] ?? '')));
  raw.intentPolicies = intents;
  raw.updatePolicies = updates;
  await mapLimit([...raw.intentPolicies.map((p) => ({ p, base: '/deviceManagement/intents' })), ...raw.updatePolicies.map((p) => ({ p, base: p.collection }))], limit, async ({ p, base }) => {
    p.assignments = await graph.getAll<Assignment>(`${base}/${p.id}/assignments`)
      .catch((e) => { raw.incomplete.push(`Assignments of ${p.displayName} could not be read: ${message(e)}`); return [] as Assignment[]; });
  });
  raw.admxPolicies = admx;
  raw.assignmentFilters = filters;
  raw.policyReport = policyReport;

  const devIds = new Set(deviceGroups.map((g) => g.id));
  const usrIds = new Set(userGroups.map((g) => g.id));
  const hasUser = raw.user !== null;
  const reportedIds = new Set(policyReport.map((r) => idOf(r.PolicyId)));
  const all: { id: string; assignments?: Assignment[] }[] = [...raw.catalogPolicies, ...raw.admxPolicies, ...raw.legacyPolicies, ...raw.intentPolicies, ...raw.updatePolicies];

  progress('Evaluating assignment filters');
  const needFilters = all.filter((p) => {
    const pre = resolveAssignment(p.assignments ?? [], devIds, usrIds, hasUser);
    return pre.state !== 'NotTargeted' && pre.state !== 'Excluded' && filterIds(p.assignments).length > 0;
  });
  await mapLimit(needFilters, limit, async (p) => {
    try {
      raw.filterEvaluations[p.id] = await evaluateFilters(graph, deviceId, raw.user?.id ?? null, p.id, filterIds(p.assignments));
    } catch (e) {
      raw.incomplete.push(`Assignment filter evaluation failed for profile ${p.id}: ${message(e)}`);
    }
  });

  const isCandidate = (p: { id: string; assignments?: Assignment[] }) => {
    const r = resolveAssignment(p.assignments ?? [], devIds, usrIds, hasUser, filterResultMap(raw.filterEvaluations[p.id] ?? []));
    return r.state === 'Applies' || r.state === 'Uncertain' || reportedIds.has(idOf(p.id));
  };
  const cached = <T>(name: string, version: string | undefined, fetcher: () => Promise<T>) => cache.versioned(name, version, fetcher);

  // groupPolicyConfigurations allow one $expand level only ("The maximum depth allowed is 1"), so the
  // presentation labels come from one call per definition value.
  const admxValues = async (policyId: string) => {
    const base = `/deviceManagement/groupPolicyConfigurations/${policyId}/definitionValues`;
    const values = await graph.getAll<AdmxDefinitionValue>(`${base}?$expand=definition($select=id,displayName,classType,categoryPath,policyType)`);
    await mapLimit(values, limit, async (v) => {
      v.presentationValues = v.id ? await graph.getAll<AdmxPresentationValue>(`${base}/${v.id}/presentationValues?$expand=presentation`) : [];
    });
    return values;
  };

  progress('Reading profile settings');
  await mapLimit(raw.catalogPolicies.filter(isCandidate), limit, async (p) => {
    p.settings = await cached(`settings:${p.id}`, p.lastModifiedDateTime,
      () => graph.getAll<CatalogSetting>(`/deviceManagement/configurationPolicies/${p.id}/settings?$expand=settingDefinitions`))
      .catch((e) => { raw.incomplete.push(`Settings of ${p.name} could not be read: ${message(e)}`); return []; });
  });
  await mapLimit(raw.admxPolicies.filter(isCandidate), limit, async (p) => {
    p.definitionValues = await cached(`admx:${p.id}`, p.lastModifiedDateTime,
      () => admxValues(p.id))
      .catch((e) => { raw.incomplete.push(`Settings of ${p.displayName} could not be read: ${message(e)}`); return []; });
  });
  await mapLimit(raw.legacyPolicies.filter(isCandidate), limit, async (p) => {
    const full = await cached(`legacy:${p.id}`, p.lastModifiedDateTime, () => graph.get<LegacyPolicy>(`/deviceManagement/deviceConfigurations/${p.id}`))
      .catch((e) => { raw.incomplete.push(`Settings of ${p.displayName} could not be read: ${message(e)}`); return null; });
    if (full) Object.assign(p, { ...full, assignments: p.assignments });
  });
  const intentCandidates = raw.intentPolicies.filter(isCandidate);
  await mapLimit(intentCandidates, limit, async (p) => {
    p.settings = await cached(`intent:${p.id}`, p.lastModifiedDateTime, () => graph.getAll<IntentSetting>(`/deviceManagement/intents/${p.id}/settings`))
      .catch((e) => { raw.incomplete.push(`Settings of ${p.displayName} could not be read: ${message(e)}`); return [] as IntentSetting[]; });
  });
  const templateIds = [...new Set(intentCandidates.map((p) => p.templateId).filter((x): x is string => !!x))];
  await mapLimit(templateIds, limit, async (tid) => {
    const hit = await cache.getFresh<IntentTemplate>(`template:${tid}`, o.cacheHours * 3_600_000);
    if (hit) { raw.intentTemplates[tid] = hit; return; }
    try {
      const t = await graph.get<{ id: string; displayName: string }>(`/deviceManagement/templates/${tid}?$select=id,displayName`);
      const categories = await graph.getAll<{ id: string; displayName: string }>(`/deviceManagement/templates/${tid}/categories?$select=id,displayName`);
      const definitions: IntentTemplate['definitions'] = {};
      for (const c of categories) {
        const defs = await graph.getAll<{ id: string; displayName?: string }>(`/deviceManagement/templates/${tid}/categories/${c.id}/settingDefinitions?$select=id,displayName`);
        for (const d of defs) definitions[d.id] = { displayName: d.displayName ?? d.id, category: c.displayName };
      }
      raw.intentTemplates[tid] = { id: tid, displayName: t.displayName, definitions };
      await cache.put(`template:${tid}`, raw.intentTemplates[tid]);
    } catch (e) {
      raw.incomplete.push(`Endpoint security template ${tid} could not be read: ${message(e)}`);
    }
  });

  progress('Reading setting categories');
  const needed = new Set(raw.catalogPolicies.flatMap((p) => p.settings ?? []).flatMap((s) => s.settingDefinitions ?? []).map((d) => d.categoryId).filter((id): id is string => !!id));
  const missing = (cats: Record<string, Category>) => [...needed].filter((id) => !cats[id]);
  // Windows keeps its old cache name, so an existing cache stays valid.
  const catsKey = platform.id === 'windows' ? 'categories' : `categories:${platform.id}`;
  let cats = await cache.getFresh<Record<string, Category>>(catsKey, o.cacheHours * 3_600_000);
  if (!cats || missing(cats).length > 0) {
    const list = await graph.getAll<Category>(`/deviceManagement/configurationCategories?$filter=${platform.categoryFilter}&$select=id,displayName,parentCategoryId`)
      .catch((e) => { raw.incomplete.push(`Setting categories could not be read: ${message(e)}`); return [] as Category[]; });
    cats = Object.fromEntries(list.map((c) => [c.id, { id: c.id, displayName: c.displayName, parentCategoryId: c.parentCategoryId ?? null }]));
    const queue = missing(cats);
    while (queue.length > 0) {
      const id = queue.shift() as string;
      if (cats[id]) continue;
      try {
        const c = await graph.get<Category>(`/deviceManagement/configurationCategories/${id}?$select=id,displayName,parentCategoryId`);
        cats[id] = { id: c.id, displayName: c.displayName, parentCategoryId: c.parentCategoryId ?? null };
        if (c.parentCategoryId && c.parentCategoryId !== ZERO_GUID && !cats[c.parentCategoryId]) queue.push(c.parentCategoryId);
      } catch {
        raw.incomplete.push(`Setting category ${id} could not be read.`);
      }
    }
    // The Linux filter returns nothing (docs/graph-notes.md#settings-catalog-order-and-categories); its categories come from the per-id reads above.
    if (Object.keys(cats).length > 0) await cache.put(catsKey, cats);
  }
  raw.categories = cats;

  const legacyIds = new Set(raw.legacyPolicies.map((p) => idOf(p.id)));
  const intentDefs = new Map(raw.intentPolicies.map((p) => [idOf(p.id), (p.settings ?? []).map((s) => s.definitionId)]));
  const names = new Map([...raw.legacyPolicies, ...raw.intentPolicies].map((p) => [idOf(p.id), p.displayName]));
  // A platform whose per-setting report does not answer shows the profile status for every setting (docs/graph-notes.md#reports-and-per-setting-status).
  const unanswered = new Set<string>();
  const answers = (r: ReportRow, base: string, ok: boolean, kind: string) => {
    if (r.PolicyBaseTypeName !== base) return false;
    if (!ok) unanswered.add(kind);
    return ok;
  };
  const rows = policyReport.filter((r) => answers(r, CATALOG_BASE_TYPE, platform.settingReports.catalog, 'Settings Catalog') || r.PolicyBaseTypeName === ADMX_BASE_TYPE
    || (legacyIds.has(idOf(r.PolicyId)) && answers(r, LEGACY_BASE_TYPE, platform.settingReports.legacy, 'template and custom'))
    || (r.PolicyBaseTypeName === INTENT_BASE_TYPE && intentDefs.has(idOf(r.PolicyId))));
  for (const kind of unanswered) raw.incomplete.push(`Per-setting status is not available for ${platform.label} ${kind} profiles; settings show the profile status.`);
  const remaining = new Map<string, number>();
  for (const r of rows) remaining.set(idOf(r.PolicyId), (remaining.get(idOf(r.PolicyId)) ?? 0) + 1);
  raw.pendingSettingReports = [...remaining.keys()];
  o.onUpdate?.(raw);

  progress('Reading per-setting status');
  await mapLimit(rows, limit, async (row) => {
    const id = String(row.PolicyId);
    const key = idOf(id);
    const base = String(row.PolicyBaseTypeName);
    const legacyKind = base === LEGACY_BASE_TYPE || base === INTENT_BASE_TYPE;
    const [report, select] = base === CATALOG_BASE_TYPE ? ['getConfigurationSettingsReport', CATALOG_SETTING_COLUMNS]
      : base === ADMX_BASE_TYPE ? ['getGroupPolicySettingsDeviceSettingsReport', ADMX_SETTING_COLUMNS]
        : base === LEGACY_BASE_TYPE ? [LEGACY_SETTING_REPORT, LEGACY_SETTING_COLUMNS] : [INTENT_SETTING_REPORT, INTENT_SETTING_COLUMNS];
    const userId = row.UserId ? String(row.UserId) : ZERO_GUID;
    try {
      const found = await graph.reportAll(report as string, {
        select: select as string[],
        filter: `(PolicyId eq '${id}') and (DeviceId eq '${deviceId}') and (UserId eq '${userId}')`,
      });
      const mapped = legacyKind ? found.map((r) => legacyReportRow(base, r, intentDefs.get(key))) : found;
      raw.settingReports[key] = [...(raw.settingReports[key] ?? []), ...mapped.map((r) => ({ ...r, UserId: userId }))];
    } catch (e) {
      raw.settingReportErrors[key] = message(e);
      const note = `Per-setting status of ${names.get(key) ?? id} is unavailable; showing the profile status.`;
      if (legacyKind && !raw.incomplete.includes(note)) raw.incomplete.push(note);
    }
    const left = (remaining.get(key) ?? 1) - 1;
    remaining.set(key, left);
    if (left === 0) {
      raw.pendingSettingReports = raw.pendingSettingReports.filter((x) => x !== key);
      o.onUpdate?.(raw);
    }
  });
  return raw;
}
