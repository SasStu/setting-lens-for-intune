import type { FilterEvaluation, FilterResult, Outcome, Resolution, ResolutionResult, Setting, Source, Status, ViaEntry } from './types';

/** CSP booleans arrive as true/false from OMA-URI and as 1/0 from Catalog choice options. */
export const comparable = (v: string) => (v === 'true' ? '1' : v === 'false' ? '0' : v);

/**
 * The sources whose values count: those that reach the device. A source Intune reports as not applicable is left out, and so is
 * one Intune does not report while the device reports other profiles (an Android Catalog profile on a personally owned
 * work profile device, live check): Intune does not apply it. While the device reports nothing yet, unreported sources count.
 */
export function activeSources<T extends { resolution: Resolution; reportedSummary?: Status }>(sources: T[], deviceReports = false): T[] {
  const compared = sources.filter((s) => s.reportedSummary !== 'NotApplicable' && !(deviceReports && s.reportedSummary === 'NotReported'));
  const applying = compared.filter((s) => s.resolution === 'Applies');
  return applying.length > 0 ? applying : compared;
}

/**
 * The value that wins when profiles differ, for settings the device merges instead of failing on. Apple: "If more than one
 * profile contains this payload, the most restrictive union of settings will be used" (com.apple.security.firewall), so a
 * firewall switch that is on wins, and a blocked app wins over an allowed one. Catalog, custom profile (mobileconfig) keys.
 */
export function winningValue(key: string, values: string[] = []): string | undefined {
  if (/^def:com\.apple\.security\.firewall_(enablefirewall|blockallincoming|enablestealthmode)$/i.test(key)) return 'true';
  if (/^mc:com\.apple\.security\.firewall:(EnableFirewall|BlockAllIncoming|EnableStealthMode)$/i.test(key)) return 'true';
  if (/^mc:com\.apple\.security\.firewall:Applications\/[^/]+\/Allowed$/i.test(key)) return 'false';
  const rule = combineRule(key);
  if (rule === 'max') return values.length > 0 && values.every((v) => /^\d+$/.test(v)) ? String(Math.max(...values.map(Number))) : undefined;
  if (!rule || !values.every((v) => rule.some((x) => hasValue(v, x)))) return undefined;
  return [...rule].reverse().find((x) => values.some((v) => hasValue(v, x)));
}

/**
 * How the device combines a declarative software update setting of several profiles: the largest number, or the value that comes
 * last in the list. From "combinetype" in Apple's schema (docs/graph-notes.md#combined-software-update-settings).
 */
function combineRule(key: string): 'max' | string[] | undefined {
  const id = /^def:softwareupdate_(.+)$/i.exec(key)?.[1].toLowerCase();
  if (!id) return undefined;
  if (/^deferrals_(combined|major|minor|system)periodindays$/.test(id)) return 'max';
  if (/^automaticactions_(download|installosupdates|installsecurityupdate)$/.test(id)) return ['Allowed', 'AlwaysOn', 'AlwaysOff'];
  if (/^(notifications|allowstandarduserosupdates|rapidsecurityresponse_enable|rapidsecurityresponse_enablerollback)$/.test(id)) return ['true', 'false'];
  return id === 'recommendedcadence' ? ['All', 'Oldest', 'Newest'] : undefined;
}
export const isCombined = (key: string): boolean => combineRule(key) !== undefined;

/** What the panel says about a setting with the outcome 'Merged'. */
export function combinedNote(key: string): string {
  const rule = combineRule(key);
  if (!rule) return 'Intune merges the lists of these profiles into one.';
  if (rule === 'max') return 'The device combines these profiles: the longest deferral counts.';
  return `The device combines these profiles: ${rule[0] === 'true' ? 'off wins over on' : `${rule[2]} wins over ${rule[1]}, and ${rule[1]} over ${rule[0]}`}.`;
}

/** A Catalog choice may carry the item id "<setting id>_<value>" instead of the value (docs/graph-notes.md#platforms). */
const hasValue = (raw: string, value: string) => comparable(raw) === comparable(value) || raw.toLowerCase().endsWith(`_${value.toLowerCase()}`);

/** The source whose value wins (winningValue), if any has it. */
export function winningSource<T extends { rawValue: string }>(sources: T[], wins: string | undefined): T | undefined {
  return wins === undefined ? undefined : sources.find((s) => hasValue(s.rawValue, wins));
}

/** Compares the values of the sources that count. Different values are no conflict when one of them wins (winningValue). */
export function settingOutcome(sources: { rawValue: string; secretId?: string; resolution: Resolution; reportedSummary?: Status }[], deviceReports = false, wins?: string): Outcome {
  const active = activeSources(sources, deviceReports);
  if (active.length <= 1) return 'Single';
  if (new Set(active.map((s) => s.secretId ?? comparable(s.rawValue))).size === 1) return 'Duplicate';
  return winningSource(active, wins) ? 'Duplicate' : 'Conflict';
}

/** Antivirus exclusions, which Intune merges (docs/graph-notes.md#merged-antivirus-exclusions). */
export const isMergedList = (key: string): boolean => /^\.\/Device\/Vendor\/MSFT\/Policy\/Config\/Defender\/Excluded(Paths|Extensions|Processes)$/i.test(key);

/**
 * The combined list of the sources that count, or null when they are not merged. Microsoft names the endpoint security Antivirus
 * policies only; for any other profile the merge is taken from Intune's own result: every source succeeded for this very setting,
 * although their lists differ.
 */
export function mergedList(key: string, sources: Source[], deviceReports: boolean): string[] | null {
  if (!isMergedList(key)) return null;
  const active = activeSources(sources, deviceReports);
  const applied = active.every((s) => s.reportedSummary === 'Succeeded' && s.statusFrom === undefined);
  if (active.length < 2 || !(applied || active.every((s) => s.antivirusPolicy))) return null;
  const lists = active.map((s) => uniqueEntries(s.values ?? s.rawValue.split('|')));
  return lists.some((l) => l.includes('***')) ? null : uniqueEntries(lists.flat());
}
/** The entries of a list without repeats; Windows paths and names have no case. */
export function uniqueEntries(list: string[]): string[] {
  const seen = new Set<string>();
  return list.map((v) => v.trim()).filter((v) => v !== '' && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
}
/** Whether two lists hold the same entries, in any order. */
export function sameEntries(a: string[], b: string[]): boolean {
  const norm = (l: string[]) => uniqueEntries(l).map((v) => v.toLowerCase()).sort().join('|');
  return norm(a) === norm(b);
}

export function filterResultMap(evaluations: FilterEvaluation[]): Map<string, FilterResult> {
  const map = new Map<string, FilterResult>();
  for (const e of evaluations) {
    if (!e) continue;
    map.set(String(e.assignmentFilterId), e.evaluationResult === 'match' ? 'match' : e.evaluationResult === 'notMatch' ? 'notMatch' : 'unknown');
  }
  return map;
}

/** What to check when a filter mode with precedence overrules an assignment; undefined when none is. */
export function filterWarning(r: ResolutionResult, groupNames: Map<string, string>, filterNames: Map<string, string>): string | undefined {
  if (!r.overruled) return undefined;
  const { by, via } = r.overruled;
  const what = [...new Set(via.map((v) => formatVia(v, groupNames, filterNames)))].join('; ');
  if (by === 'blocked') return `${what}. Intune blocks this assignment too, because the exclude filter of another assignment matches this device and takes precedence.`;
  return `${what}. Intune ignores this filter, because an assignment ${by === 'exclude' ? 'with an exclude filter' : 'without a filter'} also reaches this device and takes precedence.`;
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

/** The value as a line of text: for a conflict what each profile sets, in the order of the profiles. */
export const valueText = (s: Setting): string =>
  (s.outcome === 'Conflict' && s.sources.length > 1 ? `${s.effectiveValue}: ${s.sources.map((x) => x.displayValue || '(empty)').join(' | ')}` : s.effectiveValue);
