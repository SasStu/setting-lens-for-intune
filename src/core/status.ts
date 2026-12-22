import type { Status } from './types';

/** The words the panel and the exports use. `8` has none in Intune: its portal shows a grey dot without a text. */
const STATUS_LABEL: Record<string, string> = {
  Succeeded: 'Succeeded', Error: 'Error', NotApplicable: 'Not applicable', NotReported: 'Not reported', Loading: 'Loading', Unavailable: 'Report unavailable',
  'Unknown(8)': 'No status in Intune (8)',
};
export const statusLabel = (s: Status) => STATUS_LABEL[s] ?? s;

export function resolveStatus(code: unknown): Status {
  if (code === null || code === undefined || code === '') return 'NotReported';
  switch (Number(code)) {
    case 1: return 'NotApplicable';
    case 2: return 'Succeeded';
    case 5: return 'Error';
    default: return `Unknown(${String(code)})`;
  }
}

function rank(s: Status): number {
  if (s === 'Error') return 6;
  if (s === 'Unavailable' || s.startsWith('Unknown(')) return 5;
  if (s === 'NotReported') return 4;
  if (s === 'Loading') return 3;
  if (s === 'Succeeded') return 2;
  if (s === 'NotApplicable') return 1;
  return 0;
}

export function worstStatus(statuses: Status[]): Status {
  const list = statuses.filter(Boolean);
  if (list.length === 0) return 'NotReported';
  return list.reduce((worst, s) => (rank(s) > rank(worst) ? s : worst));
}
