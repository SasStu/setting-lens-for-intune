import { valueText } from './aggregate';
import { statusLabel } from './status';
import type { Setting } from './types';

function field(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** More columns at the end, for a picked template. */
export interface CsvColumns { head: string[]; cells(s: Setting): string[] }
/**
 * One line per setting. A nested setting is written with its parent settings ("Domain Profile > Allow Local Policy
 * Merge"), looked up in `all` so the path is complete when the list is filtered.
 */
export function toCsv(settings: Setting[], all: Setting[] = settings, extra: CsvColumns = { head: [], cells: () => [] }): string {
  const byKey = new Map(all.map((s) => [s.key, s]));
  const path = (s: Setting): string => {
    const names = [s.displayName];
    for (let p = s.parentKey ? byKey.get(s.parentKey) : undefined; p; p = p.parentKey ? byKey.get(p.parentKey) : undefined) {
      names.unshift(p.displayName);
    }
    return names.join(' > ');
  };
  const lines = [['Scope', 'Category', 'Setting', 'Value', 'Outcome', 'Status', 'Profiles', ...extra.head].join(',')];
  for (const s of settings) {
    lines.push([
      s.scope, s.categoryPath.join(' > '), path(s), valueText(s), s.templateRow ? '' : s.outcome, s.templateRow ? '' : statusLabel(s.reported),
      s.sources.map((x) => x.profileName).join('; '), ...extra.cells(s),
    ].map(field).join(','));
  }
  return lines.join('\r\n');
}
