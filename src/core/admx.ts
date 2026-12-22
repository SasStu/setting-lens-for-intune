import { ADMX_ROOT } from './constants';
import { isDeploymentKey, secretId } from './secret';
import type { AdmxDefinitionValue, AdmxPresentationValue, SettingRow } from './types';

function presentationText(pv: AdmxPresentationValue): string {
  if (Array.isArray(pv.values)) {
    return pv.values
      .map((v) => (v && typeof v === 'object' && 'name' in v ? `${String((v as { name: unknown }).name)}=${String((v as { value?: unknown }).value ?? '')}` : String(v)))
      .join(',');
  }
  return pv.value === null || pv.value === undefined ? '' : String(pv.value);
}

export function admxRows(values: AdmxDefinitionValue[]): SettingRow[] {
  const rows: SettingRow[] = [];
  for (const dv of values) {
    const d = dv?.definition;
    if (!d) continue;
    const scope = d.classType === 'user' ? 'user' : 'device';
    const parts = [dv.enabled ? 'Enabled' : 'Disabled'];
    const hidden: string[] = [];
    for (const pv of dv.presentationValues ?? []) {
      if (!pv) continue;
      const label = pv.presentation?.label || 'Value';
      const text = presentationText(pv);
      const hide = isDeploymentKey(label, text) || isDeploymentKey(d.displayName ?? '', text);
      if (hide) hidden.push(text);
      parts.push(`${label}=${hide ? '***' : text}`);
    }
    const value = parts.join('; ');
    rows.push({
      key: `admx:${scope}:${d.id}`,
      parentKey: null,
      definitionId: d.id,
      settingIdHash: d.id,
      scope,
      displayName: d.displayName || d.id,
      categoryPath: [ADMX_ROOT, ...String(d.categoryPath ?? '').split('\\').filter(Boolean)],
      displayValue: value,
      rawValue: value,
      ...(hidden.length ? secretId(JSON.stringify([value, ...hidden])) : {}),
    });
  }
  return rows;
}
