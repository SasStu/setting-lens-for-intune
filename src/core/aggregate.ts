import type { FilterEvaluation, FilterResult, Outcome, Resolution, Status, ViaEntry } from './types';

/** CSP booleans arrive as true/false from OMA-URI and as 1/0 from Catalog choice options. */
const comparable = (v: string) => (v === 'true' ? '1' : v === 'false' ? '0' : v);

/**
 * Compares the values of the sources that reach the device. A source Intune reports as not applicable is left out, and so is
 * one Intune does not report while the device reports other profiles (an Android Catalog profile on a personally owned
 * work profile device, live check): Intune does not apply it. While the device reports nothing yet, unreported sources count.
 */
export function settingOutcome(sources: { rawValue: string; resolution: Resolution; reportedSummary?: Status }[], deviceReports = false): Outcome {
  const compared = sources.filter((s) => s.reportedSummary !== 'NotApplicable' && !(deviceReports && s.reportedSummary === 'NotReported'));
  let active = compared.filter((s) => s.resolution === 'Applies');
  if (active.length === 0) active = compared;
  if (active.length <= 1) return 'Single';
  return new Set(active.map((s) => comparable(s.rawValue))).size > 1 ? 'Conflict' : 'Duplicate';
}

export function filterResultMap(evaluations: FilterEvaluation[]): Map<string, FilterResult> {
  const map = new Map<string, FilterResult>();
  for (const e of evaluations) {
    if (!e) continue;
    map.set(String(e.assignmentFilterId), e.evaluationResult === 'match' ? 'match' : e.evaluationResult === 'notMatch' ? 'notMatch' : 'unknown');
  }
  return map;
}

export function formatVia(entry: ViaEntry, groupNames: Map<string, string>, filterNames: Map<string, string>): string {
  let target: string;
  if (entry.type === '#microsoft.graph.allDevicesAssignmentTarget') target = 'All devices';
  else if (entry.type === '#microsoft.graph.allLicensedUsersAssignmentTarget') target = 'All users';
  else {
    const name = entry.groupId ? groupNames.get(entry.groupId) : undefined;
    target = name ? `Group '${name}'` : `Group ${entry.groupId}`;
  }
  let text = `${target} (${entry.kind})`;
  if (entry.filterId && entry.filterType && entry.filterType !== 'none') {
    text += `, filter ${entry.filterType} '${filterNames.get(entry.filterId) ?? entry.filterId}' = ${entry.filterResult ?? 'unknown'}`;
  }
  return text;
}
