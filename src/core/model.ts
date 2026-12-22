import { admxRows } from './admx';
import { activeSources, filterResultMap, filterWarning, formatVia, isCombined, mergedList, sameEntries, settingOutcome, winningSource, winningValue } from './aggregate';
import { resolveAssignment } from './assignment';
import { catalogRows } from './catalog';
import { UPDATES_ROOT } from './constants';
import { propertySettingRows } from './generic';
import { intentRows } from './intent';
import { catalogUriIndex, customKind, legacyRows, omaRows } from './legacy';
import { appPreferenceRows, catalogDefIndex, mobileconfigRows } from './mobileconfig';
import { platformById } from './platform';
import { resolveStatus, worstStatus } from './status';
import type { Outcome, Assignment, LinkInfo, Model, Profile, ProfileType, Raw, ReportRow, ReportedContext, Setting, SettingReport, SettingRow, Source, Status, StatusFrom } from './types';

function reportedContext(row: ReportRow): ReportedContext {
  return {
    context: row.UPN ? String(row.UPN) : 'System',
    userId: row.UserId ? String(row.UserId) : null,
    status: resolveStatus(row.PolicyStatus),
    lastReported: row.PspdpuLastModifiedTimeUtc ? String(row.PspdpuLastModifiedTimeUtc) : null,
  };
}

const byText = (a: string, b: string) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
};

interface Item { id: string; name: string; type: ProfileType; assignments: Assignment[]; rows: () => Promise<SettingRow[]>; link?: LinkInfo }

/** Linux platform scripts (docs/graph-notes.md#platforms): each profile runs its own script, so its settings are never compared with another's. */
const SCRIPT_FAMILY = 'deviceConfigurationScripts';
function perProfile(rows: SettingRow[], id: string, name: string): SettingRow[] {
  return rows.map(({ matchKey: _matchKey, ...r }) => ({ ...r, key: `${r.key}@${id}`, parentKey: r.parentKey === null ? null : `${r.parentKey}@${id}`, categoryPath: [...r.categoryPath, name] }));
}

/** A script body shows as its size only (design, "Linux scripts show name, run settings and size"). */
function hideValue(r: SettingRow, hidden: RegExp): SettingRow {
  if (!hidden.test(r.definitionId)) return r;
  let bytes = r.rawValue.length;
  try { bytes = atob(r.rawValue.replace(/\s+/g, '')).length; } catch { /* not base64: count the text */ }
  const text = `script, ${bytes} bytes`;
  return { ...r, displayValue: text, rawValue: text, values: [text] };
}

/** The outcome of a setting, with the combined list when Intune merges the lists of its profiles. */
function outcomeOf(key: string, sources: Source[], deviceReports: boolean): { outcome: Outcome; list: string[] | null } {
  const active = activeSources(sources, deviceReports);
  const outcome = settingOutcome(sources, deviceReports, winningValue(key, active.map((s) => s.rawValue)));
  if (outcome === 'Duplicate' && isCombined(key) && settingOutcome(sources, deviceReports) === 'Conflict') return { outcome: 'Merged', list: null };
  const list = outcome === 'Conflict' ? mergedList(key, sources, deviceReports) : null;
  if (!list) return { outcome, list };
  const same = active.every((s) => sameEntries(s.values ?? s.rawValue.split('|'), list));
  return { outcome: same ? 'Duplicate' : 'Merged', list };
}

export async function buildModel(raw: Raw): Promise<Model> {
  const incomplete = [...raw.incomplete];
  const groupNames = new Map([...raw.deviceGroups, ...raw.userGroups].map((g) => [g.id, g.displayName ?? g.id]));
  const filterNames = new Map(raw.assignmentFilters.map((f) => [f.id, f.displayName]));
  const deviceGroupIds = new Set(raw.deviceGroups.map((g) => g.id));
  const userGroupIds = new Set(raw.userGroups.map((g) => g.id));
  // Policy ids compare without case: the device report may spell them differently from the profile lists (live check, macOS).
  const idOf = (v: unknown) => String(v ?? '').toLowerCase();
  const byId = <T>(r: Record<string, T>) => new Map(Object.entries(r).map(([k, v]) => [idOf(k), v]));
  const settingReports = byId(raw.settingReports);
  const settingReportErrors = byId(raw.settingReportErrors);
  const filterEvaluations = byId(raw.filterEvaluations);
  const pending = new Set(raw.pendingSettingReports.map(idOf));
  const reportedByPolicy = new Map<string, ReportRow[]>();
  for (const r of raw.policyReport) {
    const id = idOf(r.PolicyId);
    reportedByPolicy.set(id, [...(reportedByPolicy.get(id) ?? []), r]);
  }

  // Custom OMA-URI rows join Catalog settings of the profiles that apply; catalog items come first, so it is filled before custom items run.
  const catalogIndex = new Map<string, SettingRow>();
  // Apple mobileconfig keys join Catalog settings by definition id (docs/graph-notes.md#platforms).
  const catalogDefs = new Map<string, SettingRow>();
  const platform = platformById(raw.platform ?? 'windows');
  const items: Item[] = [
    ...raw.catalogPolicies.map((p): Item => ({
      id: p.id, name: p.name, type: p.templateReference?.templateFamily === SCRIPT_FAMILY ? 'Script' : 'SettingsCatalog', assignments: p.assignments ?? [],
      ...(raw.platform && raw.platform !== 'windows' ? { link: { platform: raw.platform, platforms: p.platforms, technologies: p.technologies } } : {}),
      rows: async () => {
        const rows = await catalogRows(p.settings ?? [], raw.categories, incomplete, p.id);
        return p.templateReference?.templateFamily === SCRIPT_FAMILY ? perProfile(rows, p.id, p.name) : rows;
      },
    })),
    ...raw.admxPolicies.map((p): Item => ({
      id: p.id, name: p.displayName, type: 'AdministrativeTemplates', assignments: p.assignments ?? [],
      rows: async () => admxRows(p.definitionValues ?? []),
    })),
    ...raw.legacyPolicies.map((p): Item => {
      const kind = customKind(p);
      const type: ProfileType = kind === 'oma' ? 'CustomOmaUri' : kind === 'mobileconfig' ? 'CustomMobileconfig' : kind === 'appPrefs' ? 'AppPreferences' : 'LegacyTemplate';
      return {
        id: p.id, name: p.displayName, type, assignments: p.assignments ?? [],
        link: { odataType: p['@odata.type'], ...(raw.platform && raw.platform !== 'windows' ? { platform: raw.platform } : {}) },
        rows: async () => (kind === 'oma' ? omaRows(p, catalogIndex)
          : kind === 'mobileconfig' ? mobileconfigRows(p, catalogDefs, incomplete)
            : kind === 'appPrefs' ? appPreferenceRows(p, incomplete) : legacyRows(p)),
      };
    }),
    ...raw.intentPolicies.map((p): Item => ({
      id: p.id, name: p.displayName, type: 'EndpointSecurityIntent', assignments: p.assignments ?? [],
      link: { templateId: p.templateId, templateName: p.templateId ? raw.intentTemplates[p.templateId]?.displayName : undefined },
      rows: async () => intentRows(p, raw.intentTemplates),
    })),
    ...raw.updatePolicies.map((p): Item => ({
      id: p.id, name: p.displayName, type: 'WindowsUpdate', assignments: p.assignments ?? [], link: { updateKind: p.kind },
      rows: async () => propertySettingRows(p, `update:${p.kind}`, [UPDATES_ROOT, p.kind]),
    })),
  ];

  const antivirus = new Set(raw.catalogPolicies.filter((p) => p.templateReference?.templateFamily === 'endpointSecurityAntivirus').map((p) => p.id));
  const profiles: Profile[] = [];
  const pairs: { row: SettingRow; source: Source }[] = [];
  for (const item of items) {
    const res = resolveAssignment(item.assignments, deviceGroupIds, userGroupIds, raw.user !== null, filterResultMap(filterEvaluations.get(idOf(item.id)) ?? []));
    const reported = (reportedByPolicy.get(idOf(item.id)) ?? []).map(reportedContext);
    const gap = reported.length > 0 && (res.state === 'NotTargeted' || res.state === 'Excluded');
    const via = res.via.map((v) => formatVia(v, groupNames, filterNames));
    const warning = filterWarning(res, groupNames, filterNames);
    const relevant = res.state === 'Applies' || res.state === 'Uncertain' || gap;
    const built = relevant ? await item.rows() : [];
    const rows = platform.hiddenValue ? built.map((r) => hideValue(r, platform.hiddenValue as RegExp)) : built;
    if (item.type === 'SettingsCatalog') { catalogUriIndex(rows, catalogIndex); catalogDefIndex(rows, catalogDefs); }
    const profile: Profile = { id: item.id, name: item.name, type: item.type, resolution: res.state, reason: res.reason, via, reported, resolutionGap: gap, settingCount: rows.length, unmatchedResults: [], ...(warning ? { filterWarning: warning } : {}), ...(item.link ? { link: item.link } : {}) };
    if (res.state !== 'NotTargeted' || reported.length > 0) profiles.push(profile);
    const reportRows = settingReports.get(idOf(item.id)) ?? [];
    const reportError = settingReportErrors.get(idOf(item.id));
    // Legacy kinds fall back to the profile status when their per-setting report failed or has no row for a setting.
    const legacyKind = item.type === 'LegacyTemplate' || item.type === 'CustomOmaUri' || item.type === 'CustomMobileconfig' || item.type === 'AppPreferences' || item.type === 'EndpointSecurityIntent';
    const canUseProfile = !pending.has(idOf(item.id)) && reported.length > 0;
    // Some profile types (Windows Firewall Rules) have no per-setting results at all, only a profile status.
    const fromProfile = reportRows.length === 0 && (!reportError || legacyKind) && canUseProfile;
    const profileRep: SettingReport[] = reported.map((r) => ({ userId: r.userId, status: r.status, errorCode: null }));
    const matched = new Set<string>();
    for (const row of rows) {
      const byHash = (h: string) => reportRows.filter((r) => String(r.SettingId).toLowerCase() === h.toLowerCase());
      // Intune reports only the profile's top-level setting (for example "Attack Surface Reduction Rules", not each rule).
      const own = byHash(row.settingIdHash);
      if (own.length > 0) matched.add(row.settingIdHash.toLowerCase());
      const parentRows = own.length === 0 && row.rootSettingIdHash ? byHash(row.rootSettingIdHash) : [];
      if (parentRows.length > 0 && row.rootSettingIdHash) matched.add(row.rootSettingIdHash.toLowerCase());
      const rowFromProfile = fromProfile || (legacyKind && canUseProfile && own.length === 0 && parentRows.length === 0);
      const statusFrom: StatusFrom | undefined = rowFromProfile ? 'profile' : parentRows.length > 0 ? 'parent' : undefined;
      const rep: SettingReport[] = rowFromProfile ? profileRep : (own.length > 0 ? own : parentRows)
        .map((r) => ({
          userId: r.UserId === null || r.UserId === undefined ? null : String(r.UserId),
          status: resolveStatus(r.SettingStatus),
          errorCode: r.ErrorCode === null || r.ErrorCode === undefined ? null : Number(r.ErrorCode),
        }));
      const summary: Status = pending.has(idOf(item.id)) ? 'Loading' : reportError && !rowFromProfile ? 'Unavailable' : worstStatus(rep.map((r) => r.status));
      pairs.push({
        row,
        source: {
          profileId: item.id, profileName: item.name, profileType: item.type, resolution: res.state, resolutionGap: gap, via,
          displayValue: row.displayValue, rawValue: row.rawValue, ...(row.values ? { values: row.values } : {}), ...(row.secretId ? { secretId: row.secretId } : {}), reported: rep, reportedSummary: summary,
          ...(statusFrom ? { statusFrom } : {}),
          ...(antivirus.has(item.id) ? { antivirusPolicy: true as const } : {}),
        },
      });
    }
    const seen = new Set<string>();
    // A profile whose settings are not shown (filtered out, for example) has nothing to match against.
    for (const r of relevant ? reportRows : []) {
      if (matched.has(String(r.SettingId).toLowerCase())) continue;
      const entry = { name: String(r.SettingName ?? r.SettingId), status: resolveStatus(r.SettingStatus), errorCode: r.ErrorCode === null || r.ErrorCode === undefined ? null : Number(r.ErrorCode) };
      const id = JSON.stringify(entry);
      if (seen.has(id)) continue;
      seen.add(id);
      profile.unmatchedResults.push(entry);
    }
  }

  const known = new Set(items.map((i) => idOf(i.id)));
  for (const [id, rows] of reportedByPolicy) {
    if (known.has(id)) continue;
    profiles.push({
      id, name: String(rows[0].PolicyName ?? id), type: 'Unknown', resolution: 'NotResolved',
      reason: `Policy type ${String(rows[0].PolicyBaseTypeName)} is not resolved (policy id ${id}).`,
      via: [], reported: rows.map(reportedContext), resolutionGap: false, settingCount: 0, unmatchedResults: [],
    });
  }

  const byKey = new Map<string, { row: SettingRow; sources: Source[]; alsoUnder?: string[] }>();
  for (const { row, source } of pairs) {
    const entry = byKey.get(row.key);
    if (entry) {
      entry.sources.push(source);
      entry.alsoUnder ??= row.alsoUnder;
    } else byKey.set(row.key, { row, sources: [source], alsoUnder: row.alsoUnder });
  }
  const settings: Setting[] = [...byKey.values()].map(({ row, sources, alsoUnder }) => {
    const active = activeSources(sources, reportedByPolicy.size > 0);
    const wins = winningValue(row.key, active.map((s) => s.rawValue));
    const { outcome, list } = outcomeOf(row.key, sources, reportedByPolicy.size > 0);
    const unreportedConflict = outcome !== 'Conflict' && outcomeOf(row.key, sources, false).outcome === 'Conflict';
    const first = winningSource(active, wins) ?? sources.find((s) => s.resolution === 'Applies') ?? sources[0];
    return {
      key: row.key, parentKey: row.parentKey, scope: row.scope, displayName: row.displayName, categoryPath: row.categoryPath,
      outcome, reported: worstStatus(sources.map((s) => s.reportedSummary)),
      ...(sources.every((s) => s.statusFrom) ? { reportedFrom: sources.some((s) => s.statusFrom === 'profile') ? 'profile' as const : 'parent' as const } : {}),
      effectiveValue: outcome === 'Conflict' ? 'Conflict' : list ? list.join('; ') : first.displayValue, sources,
      ...(alsoUnder ? { alsoUnder } : {}),
      ...(row.matchKey ? { matchKey: row.matchKey } : {}),
      ...(unreportedConflict ? { unreportedConflict: true as const } : {}),
      ...(row.values ? { definitionId: row.definitionId } : {}), ...(row.options ? { options: row.options } : {}),
    };
  }).sort((a, b) => byText(a.key, b.key));

  return {
    collectedAt: raw.collectedAt,
    platform: platform.id,
    device: {
      id: raw.device.id, name: raw.device.deviceName ?? raw.device.id, osVersion: raw.device.osVersion ?? '',
      lastSync: raw.device.lastSyncDateTime ?? null, serialNumber: raw.device.serialNumber ?? '',
      entraId: raw.device.azureADDeviceId?.toLowerCase() || null,
    },
    user: raw.user ? { id: raw.user.id, upn: raw.user.userPrincipalName ?? raw.user.id } : null,
    profiles: profiles.sort((a, b) => byText(a.name, b.name)),
    settings,
    incomplete: [...new Set(incomplete)],
  };
}
