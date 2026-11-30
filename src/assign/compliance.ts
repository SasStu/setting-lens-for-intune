import { mapLimit } from '../collect/limit';
import { catalogRows } from '../core/catalog';
import { COMPLIANCE_ROOT } from '../core/constants';
import { propertySettingRows } from '../core/generic';
import { catalogMatches, legacyMatches } from '../core/platform';
import type { Assignment, CatalogSetting, ReportRow, SettingRow, Status } from '../core/types';
import { byName, listed, makeItem, message, resolveFor, type AssignContext, type Resolved, note } from './context';
import {
  CATALOG_COMPLIANCE, catalogComplianceSettings, COMPLIANCE_POLICIES, COMPLIANCE_SETTINGS_COLUMNS, COMPLIANCE_SETTINGS_REPORT, complianceBody, complianceSettingsFilter, complianceStates,
} from './endpoints';
import type { SectionSource } from './sections';
import { itemSettings, type RowStatus } from './settings';
import type { AssignmentItem, DetailRow, ItemState } from './types';
import type { Setting } from '../core/types';

interface CompliancePolicy { '@odata.type': string; id: string; displayName: string; lastModifiedDateTime?: string; assignments?: Assignment[] }
interface CatalogCompliance { id: string; name: string; platforms?: string; technologies?: string; lastModifiedDateTime?: string; assignments?: Assignment[] }
/** settingStates is always empty (graph notes); the settings come from getDevicePolicySettingsComplianceReport. */
interface PolicyState { id: string; displayName?: string; state?: string }

const STATES: Record<string, ItemState> = {
  compliant: { label: 'Compliant', tone: 'ok' }, remediated: { label: 'Remediated', tone: 'ok' },
  nonCompliant: { label: 'Not compliant', tone: 'err' }, error: { label: 'Error', tone: 'err' }, conflict: { label: 'Conflict', tone: 'err' },
  inGracePeriod: { label: 'In grace period', tone: 'warn' }, unknown: { label: 'Unknown', tone: 'warn' },
  notApplicable: { label: 'Not applicable', tone: 'na' }, notAssigned: { label: 'Not assigned', tone: 'na' },
};
export const complianceState = (s: string | undefined): ItemState => STATES[s ?? ''] ?? { label: s || 'Unknown', tone: 'warn' };

/** SettingStatus numbers of the settings report (seen: 1, 2, 5); the rest follow Intune's compliance status order. */
const SETTING_STATUS: Record<number, string> = { 0: 'unknown', 1: 'notApplicable', 2: 'compliant', 3: 'remediated', 4: 'nonCompliant', 5: 'error', 6: 'conflict', 7: 'notAssigned' };
export const settingState = (status: unknown, text: string): ItemState => {
  const key = SETTING_STATUS[Number(status)];
  return key ? STATES[key] : { label: text || 'Unknown', tone: 'warn' };
};

/** A compliance state as a Settings tab status: red for anything not compliant. */
const asStatus = (s: ItemState): Status => (s.tone === 'ok' ? 'Succeeded' : s.tone === 'err' ? 'Error' : s.tone === 'na' ? 'NotApplicable' : `Unknown(${s.label})`);

async function reportRows(ctx: AssignContext, policyId: string, name: string, incomplete: string[]): Promise<ReportRow[]> {
  try {
    return await ctx.graph.reportAll(COMPLIANCE_SETTINGS_REPORT, { select: COMPLIANCE_SETTINGS_COLUMNS, filter: complianceSettingsFilter(ctx.deviceId, policyId) });
  } catch (e) {
    note(incomplete, `Settings of ${name} could not be read`, e);
    return [];
  }
}
const rowState = (r: ReportRow) => settingState(r.SettingStatus, String(r.SettingStatus_loc ?? ''));
const detailRows = (rows: ReportRow[]): DetailRow[] => rows.map((r) => ({
  name: String(r.SettingNm_loc || r.SettingName || 'Setting'), value: r.SettingValue == null ? '' : String(r.SettingValue),
  state: rowState(r), errorCode: r.ErrorCode == null ? null : Number(r.ErrorCode),
}));
/** "Windows10CompliancePolicy.OsMinimumVersion" names the property osMinimumVersion. */
const reportedProperty = (r: ReportRow) => String(r.SettingName ?? '').split('.').pop()?.toLowerCase() ?? '';

interface Listed { id: string; name: string; catalog: boolean; lastModified?: string }

/** The policy's own settings: its properties (legacy) or its Catalog settings, one branch per policy (assignment settings design). */
async function policyRows(ctx: AssignContext, p: Listed, incomplete: string[]): Promise<SettingRow[]> {
  const path = [COMPLIANCE_ROOT, p.name];
  try {
    if (p.catalog) {
      const settings = await ctx.cache.versioned(`ccsettings:${p.id}`, p.lastModified, () => ctx.graph.getAll<CatalogSetting>(catalogComplianceSettings(p.id)));
      const prefix = `compliance:${p.id}:`;
      return (await catalogRows(settings, {}, [], p.id)).map((r) => ({ ...r, key: prefix + r.key, parentKey: r.parentKey ? prefix + r.parentKey : null, categoryPath: path }));
    }
    const body = await ctx.cache.versioned(`compliance:${p.id}`, p.lastModified, () => ctx.graph.get<Record<string, unknown>>(complianceBody(p.id)));
    const { assignments: _a, scheduledActionsForRule: _s, ...props } = body;
    return propertySettingRows(props, `compliance:${p.id}`, path);
  } catch (e) {
    note(incomplete, `Settings of ${p.name} could not be read`, e);
    return [];
  }
}

/** Per-setting state from the report where it has a row for the property; otherwise the policy's state (PROFILE badge). */
function settingsOf(rows: SettingRow[], report: ReportRow[], item: { id: string; name: string; resolution: Resolved['resolution']; via: string[] }, state: ItemState | null): Setting[] {
  const byProperty = new Map(report.map((r) => [reportedProperty(r), r]));
  return itemSettings(rows, item, 'Compliance', (row): RowStatus => {
    const r = byProperty.get(row.definitionId.split(/[.[]/)[0].toLowerCase()) ?? byProperty.get(row.definitionId.toLowerCase());
    if (r) return { status: asStatus(rowState(r)), errorCode: r.ErrorCode == null ? null : Number(r.ErrorCode) };
    return { status: state ? asStatus(state) : 'NotReported', errorCode: null, fromProfile: true };
  });
}

export const complianceSource: SectionSource = {
  id: 'compliance', title: 'Compliance', scopes: [], platforms: ['windows', 'ios', 'macos', 'android', 'linux'],
  async load(ctx, progress) {
    const incomplete: string[] = [];
    progress('Reading compliance policies');
    const [legacy, catalog, states] = await Promise.all([
      ctx.graph.getAll<CompliancePolicy>(COMPLIANCE_POLICIES),
      ctx.graph.getAll<CatalogCompliance>(CATALOG_COMPLIANCE)
        .catch((e) => { note(incomplete, `Settings Catalog compliance policies could not be read`, e); return [] as CatalogCompliance[]; }),
      ctx.graph.getAll<PolicyState>(complianceStates(ctx.deviceId))
        .catch((e) => { note(incomplete, `Compliance state could not be read`, e); return [] as PolicyState[]; }),
    ]);
    const stateOf = new Map(states.map((s) => [s.id.toLowerCase(), s]));
    const policies = [
      ...legacy.filter((p) => legacyMatches(ctx.platform, p['@odata.type'])).map((p) => ({ id: p.id, name: p.displayName, typeLabel: 'Compliance policy', catalog: false, assignments: p.assignments ?? [], odataType: p['@odata.type'] as string | undefined, lastModified: p.lastModifiedDateTime })),
      ...catalog.filter((p) => catalogMatches(ctx.platform, p)).map((p) => ({ id: p.id, name: p.name, typeLabel: 'Compliance (settings catalog)', catalog: true, assignments: p.assignments ?? [], odataType: undefined as string | undefined, lastModified: p.lastModifiedDateTime })),
    ];
    progress('Resolving compliance assignments');
    const settings: Setting[] = [];
    const found = await mapLimit(policies, ctx.concurrency, async (p) => {
      const r = await resolveFor(ctx, p.assignments, p.id, incomplete);
      const st = stateOf.get(p.id.toLowerCase());
      if (!listed(r, st !== undefined)) return null;
      const report = st ? await reportRows(ctx, p.id, p.name, incomplete) : [];
      const state = st ? complianceState(st.state) : null;
      settings.push(...settingsOf(await policyRows(ctx, p, incomplete), report, { id: p.id, name: p.name, resolution: r.resolution, via: r.via }, state));
      return makeItem('compliance', p, r, state, { detail: detailRows(report), odataType: p.odataType, lastModified: p.lastModified, ...(p.catalog ? { platform: ctx.platform.id } : {}) });
    });
    const items = found.filter((x): x is AssignmentItem => x !== null);
    // States without a listed policy: the built-in default policy, or one the lists have not returned. A policy of another
    // platform that is assigned to all devices also reports (as not applicable); it is in the lists and stays out.
    const known = new Set([...legacy.map((p) => p.id), ...catalog.map((p) => p.id)].map((id) => id.toLowerCase()));
    for (const st of states.filter((s) => !known.has(s.id.toLowerCase()))) {
      const builtIn = /default device compliance/i.test(st.displayName ?? '');
      const name = st.displayName ?? st.id;
      const r: Resolved = { resolution: 'Applies', reason: builtIn ? 'Built-in policy: Intune evaluates it for every enrolled device.' : 'Reported by Intune for this device.', via: [] };
      const report = await reportRows(ctx, st.id, name, incomplete);
      // No policy object to read: its settings are its report rows.
      const rows: SettingRow[] = report.map((x) => {
        const n = String(x.SettingName ?? x.SettingNm_loc ?? 'setting');
        const v = x.SettingValue == null ? '' : String(x.SettingValue);
        return { key: `compliance:${st.id}:${n}`, parentKey: null, definitionId: n, settingIdHash: n.toLowerCase(), scope: 'device', displayName: String(x.SettingNm_loc || n), categoryPath: [COMPLIANCE_ROOT, name], displayValue: v, rawValue: v };
      });
      settings.push(...settingsOf(rows, report, { id: st.id, name, resolution: 'Applies', via: [] }, complianceState(st.state)));
      items.push(makeItem('compliance', { id: st.id, name, typeLabel: builtIn ? 'Built-in' : 'Compliance policy' }, r, complianceState(st.state), { detail: detailRows(report) }));
    }
    // Policies by name, built-in last.
    const builtIns = items.filter((i) => i.typeLabel === 'Built-in');
    return { items: [...items.filter((i) => i.typeLabel !== 'Built-in').sort(byName), ...builtIns], incomplete, settings };
  },
};
