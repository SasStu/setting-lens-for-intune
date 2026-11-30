import type { ReportRow } from '../core/types';

export interface ReportPage { total: number; rows: ReportRow[] }

export function parseReport(text: string): ReportPage {
  const json = JSON.parse(text) as { TotalRowCount?: number; Schema?: { Column: string }[]; Values?: unknown[][] };
  const columns = (json.Schema ?? []).map((s) => s.Column);
  const rows = (json.Values ?? []).map((values) => Object.fromEntries(columns.map((c, i) => [c, values[i]])));
  return { total: Number(json.TotalRowCount ?? rows.length), rows };
}
