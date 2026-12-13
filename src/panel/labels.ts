import { SOURCES } from '../assign/registry';
import { shownSections } from '../assign/choice';
import { sectionSettings } from '../assign/sections';
import type { BaselineCounts } from '../core/baseline';
import type { BaselineFilter, FilterState } from '../core/filter';
import type { BaselineLabel, BaselineMatch, Model, ProfileType, Status, TemplateRule } from '../core/types';
import type { ViewState } from './state';

/** Labels and lists the panel and the export share. Must not import the view. */
export const STATUS_LABEL: Record<string, string> = {
  Succeeded: 'Succeeded', Error: 'Error', NotApplicable: 'Not applicable', NotReported: 'Not reported', Loading: 'Loading', Unavailable: 'Report unavailable',
};
export const statusLabel = (s: Status) => STATUS_LABEL[s] ?? s;
export const TYPE_LABEL: Record<ProfileType, string> = {
  SettingsCatalog: 'Settings catalog', Script: 'Script', AdministrativeTemplates: 'Templates', LegacyTemplate: 'Legacy template', CustomOmaUri: 'Custom OMA-URI',
  CustomMobileconfig: 'Custom (mobileconfig)', AppPreferences: 'Preference file', EndpointSecurityIntent: 'Endpoint security (legacy)', WindowsUpdate: 'Windows update',
  Compliance: 'Compliance policy', AppProtection: 'App protection', Enrollment: 'Enrollment', Unknown: 'Other type',
};
export const RESOLUTION_LABEL: Record<string, string> = {
  Applies: 'Applies', Uncertain: 'Uncertain', Excluded: 'Excluded', FilteredOut: 'Filtered out', NotTargeted: 'Not targeted', NotResolved: 'Not resolved',
};
export type ChipKey = keyof Omit<FilterState, 'query' | 'baseline' | 'device'>;
/** The filter chips, in the order the Settings tab and the HTML report show them. */
export const CHIP_LABEL: Record<ChipKey, string> = {
  conflicts: 'Conflicts', multipleProfiles: 'Multiple profiles', errors: 'Errors', notReported: 'Only not reported', hideNotApplicable: 'Hide not applicable', showNotReported: 'Show not reported',
};
/** "Compare with template". The words only say what the profiles configure, never whether that is good. */
export const BASELINE_LABEL: Record<BaselineLabel, string> = {
  same: 'Same as template', different: 'Different from template', notSet: 'Not set by Intune', manual: 'Compare manually',
};
export type BaselineChip = Exclude<BaselineFilter, 'any'>;
export const BASELINE_CHIP: Record<BaselineChip, string> = { all: 'All', different: 'Different', notSet: 'Not set', manual: 'Compare manually' };
export const COMPARE_NOTE = "Compares what Intune profiles configure with Microsoft's template. This is not a compliance result.";
export const countsLine = (c: BaselineCounts) => `${(Object.keys(BASELINE_LABEL) as BaselineLabel[]).map((k) => `${BASELINE_LABEL[k]} ${c[k]}`).join(', ')}.`;
/** Number and level of the recommendations of an audit template. */
export const ruleText = (rules: TemplateRule[]) => rules.map((r) => `${r.id} (${r.level})`).join(', ');
/** The label with the recommended value, which a setting that is the same does not need. */
export const matchText = (b: BaselineMatch) => [
  BASELINE_LABEL[b.label],
  b.label === 'same' || b.recommended === '' ? '' : `Recommended: ${b.recommended}`,
  b.rules?.length ? `Recommendation ${ruleText(b.rules)}` : '',
].filter(Boolean).join('. ');
export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'unknown');

export function formatErrorCode(code: number | null): string {
  if (code === null || Number.isNaN(code)) return 'unknown';
  return code < 0 ? `0x${(code >>> 0).toString(16).toUpperCase()} (${code})` : String(code);
}

/**
 * The lists the Issues tab shows; the Issues tab badge counts conflicts, errors (settings and loaded sections) and
 * resolution gaps. `notLoaded` names the lazy sections not loaded yet that have something for the platform.
 */
export function issueLists(m: Model, state: ViewState) {
  const platform = m.platform ?? 'windows';
  // An item whose error shows as a setting in red (a not compliant compliance setting) counts once, as that setting.
  const shownAsSettings = new Set(sectionSettings(state.sections).filter((x) => x.reported === 'Error').flatMap((x) => x.sources.map((src) => src.profileId)));
  return {
    conflicts: m.settings.filter((s) => s.outcome === 'Conflict'),
    errors: m.settings.filter((s) => s.reported === 'Error'),
    notReported: m.settings.filter((s) => s.reported === 'NotReported'),
    gaps: m.profiles.filter((p) => p.resolutionGap),
    unmatched: m.profiles.flatMap((p) => p.unmatchedResults.map((r) => ({ p, r }))),
    itemErrors: shownSections(state.off).filter((s) => s.id !== 'configuration' && s.id !== 'updates' && state.sections[s.id].phase === 'ready')
      .flatMap((s) => (state.sections[s.id].data?.items ?? []).filter((i) => i.reported && i.state.tone === 'err' && !shownAsSettings.has(i.id)).map((item) => ({ section: s.id, item }))),
    notLoaded: shownSections(state.off).filter((s) => s.lazy && state.sections[s.id].phase !== 'ready' && SOURCES[s.id]?.platforms.includes(platform)),
  };
}
