import { INTENT_ROOT } from './constants';
import { isSecretName, label } from './generic';
import type { IntentPolicy, IntentTemplate, SettingRow } from './types';

/** Intent values are JSON; null, "notConfigured", empty strings and empty lists mean not configured. */
function intentValue(json: string | null | undefined): string | null {
  if (json === null || json === undefined || json === '') return null;
  let v: unknown;
  try { v = JSON.parse(json); } catch { return json; }
  if (v === null || v === 'notConfigured' || v === '' || (Array.isArray(v) && v.length === 0)) return null;
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

export function intentRows(p: IntentPolicy, templates: Record<string, IntentTemplate>): SettingRow[] {
  const t = p.templateId ? templates[p.templateId] : undefined;
  const rows: SettingRow[] = [];
  for (const s of p.settings ?? []) {
    const value = intentValue(s.valueJson);
    if (value === null) continue;
    const def = t?.definitions[s.definitionId];
    const tail = s.definitionId.split(/[_-]/).filter(Boolean).pop() ?? s.definitionId;
    const shown = isSecretName(tail) ? '***' : value;
    rows.push({
      key: `intent:${s.definitionId}`, parentKey: null, definitionId: s.definitionId, settingIdHash: s.definitionId.toLowerCase(), scope: 'device',
      displayName: def?.displayName ?? label(tail), categoryPath: [INTENT_ROOT, t?.displayName ?? 'Unknown template', ...(def?.category ? [def.category] : [])],
      displayValue: shown, rawValue: shown,
    });
  }
  return rows;
}
