import { isDeploymentKey, isSecret, secretId } from './secret';
import type { SettingRow } from './types';

/** Top-level keys that describe the profile, not a setting. */
const META = new Set([
  'id', 'displayName', 'description', 'version', 'createdDateTime', 'lastModifiedDateTime', 'roleScopeTagIds', 'supportsScopeTags',
  'assignments', 'omaSettings', 'kind', 'collection', 'templateId', 'isAssigned',
]);

/** "passwordMinimumLength" -> "Password minimum length"; all-caps words (VPN) stay as they are. */
export function label(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s_]+/).filter(Boolean);
  return words.map((w, i) => (w.length > 1 && w === w.toUpperCase() ? w : i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');
}

export interface PropertyRow { path: string; labels: string[]; value: string; secretId?: string }

/** Legacy templates store "not configured" as null, "notConfigured", "deviceDefault" (the portal's "Device default"), empty values or false. */
const unset = (v: unknown) => v === null || v === undefined || v === '' || v === false || v === 'notConfigured' || v === 'deviceDefault' || (Array.isArray(v) && v.length === 0);

/**
 * Lists of the Apple templates that add up across profiles, with the field that names an item (an app, a path, a printer).
 * Their items are keyed by it: the same app in two profiles meets, different apps never do. Every other list keeps its places,
 * so different ones conflict: a device has one Home Screen layout, and an allowed or blocked app list counts as a whole.
 */
const ITEM_ID: Record<string, string> = {
  privacyAccessControls: 'identifier', appleEventsAllowedReceivers: 'identifier', airPrintDestinations: 'ipAddress', notificationSettings: 'bundleID',
  autoLaunchItems: 'path', appAssociatedDomains: 'applicationIdentifier', firewallApplications: 'bundleId', kernelExtensionsAllowed: 'bundleId', systemExtensionsAllowed: 'bundleId',
};
/** A single sign-on extension: Apple allows several, one per extension, so two profiles meet only for the same extension. */
const extensionId = (o: Record<string, unknown>) => (typeof o.extensionIdentifier === 'string' && o.extensionIdentifier !== '' ? o.extensionIdentifier : null);

/** The name of every item, when the list adds up and the names tell all items apart; null to key by place. */
function itemIds(name: string, list: unknown[]): string[] | null {
  const f = Object.hasOwn(ITEM_ID, name) ? ITEM_ID[name] : null;
  if (!f) return null;
  const ids = list.map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[f] : undefined));
  return ids.every((v): v is string => typeof v === 'string' && v !== '') && new Set(ids.map((v) => v.toLowerCase())).size === ids.length ? ids : null;
}

export function propertyRows(obj: Record<string, unknown>): PropertyRow[] {
  const out: PropertyRow[] = [];
  const walk = (o: Record<string, unknown>, path: string, labels: string[]) => {
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith('@odata') || k.includes('@odata.')) continue;
      if (path === '' && (META.has(k) || k.startsWith('deviceManagementApplicabilityRule'))) continue;
      if (unset(v)) continue;
      const p = path ? `${path}.${k}` : k;
      const l = [...labels, label(k)];
      if (isSecret(k, typeof v === 'object' ? '' : String(v))) out.push({ path: p, labels: l, value: '***' });
      else if (Array.isArray(v)) {
        if (v.every((x) => x === null || typeof x !== 'object')) out.push({ path: p, labels: l, value: v.map(String).join('; ') });
        else {
          const ids = itemIds(k, v);
          v.forEach((x, i) => {
            if (!x || typeof x !== 'object') return;
            walk(x as Record<string, unknown>, `${p}[${ids ? ids[i] : i}]`, [...labels, ids ? `${label(k)} (${ids[i]})` : `${label(k)} ${i + 1}`]);
          });
        }
      } else if (typeof v === 'object') {
        const id = extensionId(v as Record<string, unknown>);
        walk(v as Record<string, unknown>, id ? `${p}[${id}]` : p, id ? [...labels, `${label(k)} (${id})`] : l);
      }
      // App settings are pairs, { name, value }: there the name of the setting is a value of its own.
      else if (isDeploymentKey(k, String(v)) || (k === 'value' && typeof o.name === 'string' && (isDeploymentKey(o.name, String(v)) || isSecret(o.name, String(v))))) out.push({ path: p, labels: l, value: '***', ...secretId(String(v)) });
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
    displayName: r.labels.join(' > '), categoryPath, displayValue: r.value, rawValue: r.value, ...(r.secretId ? { secretId: r.secretId } : {}),
  }));
}
