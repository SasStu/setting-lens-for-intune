import type { AssignmentItem } from './types';

export interface ItemFilter { query: string; errors: boolean; showNotReported: boolean }

/** An item in red, or with a child row in red (a not compliant setting, a failed remediation). */
export const hasError = (i: AssignmentItem) => i.state.tone === 'err' || i.detail.some((d) => d.state?.tone === 'err');

/** Same rules as the profile list: unreported hidden unless asked, Errors keeps red states, search over every visible text. */
export function filterItems(items: AssignmentItem[], f: ItemFilter): AssignmentItem[] {
  const q = f.query.trim().toLowerCase();
  return items.filter((i) => {
    // An entry with a filter to check shows even when Intune reports no state for it.
    if (!f.showNotReported && !i.reported && !i.filterWarning) return false;
    if (f.errors && !hasError(i)) return false;
    if (!q) return true;
    return [i.name, i.typeLabel, i.intent ?? '', i.reason, i.state.label, ...i.via].some((t) => t.toLowerCase().includes(q));
  });
}
