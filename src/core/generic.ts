import type { SettingRow } from './types';

/** Top-level keys that describe the profile, not a setting. */
const META = new Set([
  'id', 'displayName', 'description', 'version', 'createdDateTime', 'lastModifiedDateTime', 'roleScopeTagIds', 'supportsScopeTags',
  'assignments', 'omaSettings', 'kind', 'collection', 'templateId', 'isAssigned',
]);
const SECRET = /(password|secret|presharedkey|privatekey|token|passphrase)/i;
export const isSecretName = (name: string) => SECRET.test(name);

/** "passwordMinimumLength" -> "Password minimum length"; all-caps words (VPN) stay as they are. */
export function label(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s_]+/).filter(Boolean);
  return words.map((w, i) => (w.length > 1 && w === w.toUpperCase() ? w : i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');
}

export interface PropertyRow { path: string; labels: string[]; value: string }

/** Legacy templates store "not configured" as null, "notConfigured", "deviceDefault" (the portal's "Device default"), empty values or false. */
const unset = (v: unknown) => v === null || v === undefined || v === '' || v === false || v === 'notConfigured' || v === 'deviceDefault' || (Array.isArray(v) && v.length === 0);

export function propertyRows(obj: Record<string, unknown>): PropertyRow[] {
  const out: PropertyRow[] = [];
  const walk = (o: Record<string, unknown>, path: string, labels: string[]) => {
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('@odata') || k.includes('@odata.')) continue;
      if (path === '' && (META.has(k) || k.startsWith('deviceManagementApplicabilityRule'))) continue;
      if (unset(v)) continue;
      const p = path ? `${path}.${k}` : k;
      const l = [...labels, label(k)];
      if (isSecretName(k)) out.push({ path: p, labels: l, value: '***' });
      else if (Array.isArray(v)) {
        if (v.every((x) => x === null || typeof x !== 'object')) out.push({ path: p, labels: l, value: v.map(String).join('; ') });
        else v.forEach((x, i) => { if (x && typeof x === 'object') walk(x as Record<string, unknown>, `${p}[${i}]`, [...labels, `${label(k)} ${i + 1}`]); });
      } else if (typeof v === 'object') walk(v as Record<string, unknown>, p, l);
      else out.push({ path: p, labels: l, value: String(v) });
    }
  };
  walk(obj, '', []);
  return out;
}

/** Property rows as setting rows. Profiles of the same kind share keys, so they merge and can conflict. */
export function propertySettingRows(obj: Record<string, unknown>, keyPrefix: string, categoryPath: string[]): SettingRow[] {
  return propertyRows(obj).map((r) => ({
    key: `${keyPrefix}:${r.path}`, parentKey: null, definitionId: r.path, settingIdHash: r.path.toLowerCase(), scope: 'device',
    displayName: r.labels.join(' > '), categoryPath, displayValue: r.value, rawValue: r.value,
  }));
}
