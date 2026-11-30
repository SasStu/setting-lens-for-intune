import { APP_PREFS_ROOT, MOBILECONFIG_ROOT, REPEATABLE_PAYLOAD } from './constants';
import { decodePlist, type PlistDict, type PlistValue, type Unreadable } from './plist';
import type { LegacyPolicy, Scope, SettingRow } from './types';

const META = new Set(['PayloadType', 'PayloadVersion', 'PayloadIdentifier', 'PayloadUUID', 'PayloadDisplayName', 'PayloadDescription', 'PayloadOrganization', 'PayloadEnabled']);
const CERTIFICATE = /^com\.apple\.security\./i;
const SECRET = /password|secret|token|passphrase|sharedkey/i;
const REASON: Record<Unreadable, string> = {
  signed: 'The file is signed, so its contents are not readable.',
  binary: 'The file is a binary property list, which is not read.',
  invalid: 'The file is not a valid property list.',
  empty: 'The profile has no file.',
};

const scalar = (v: PlistValue) => v.kind !== 'dict' && v.kind !== 'array';

export function plistText(v: PlistValue): string {
  switch (v.kind) {
    case 'bool': return v.value ? 'true' : 'false';
    case 'data': return `binary data, ${v.bytes} bytes`;
    case 'array': return v.items.every(scalar) ? v.items.map(plistText).join(', ') : '';
    case 'dict': return '';
    default: return v.text;
  }
}

interface Ctx { prefix: string; path: string[]; scope: Scope; secret: boolean }
type KeyRow = SettingRow & { plist: PlistValue };

/** One row per key; nested dictionaries and arrays of dictionaries become child rows ("Item 1", ...). */
export function plistRows(entries: [string, PlistValue][], ctx: Ctx): KeyRow[] {
  const rows: KeyRow[] = [];
  const add = (name: string, v: PlistValue, parent: string | null, masked: boolean) => {
    const key = parent ? `${parent}/${name}` : `${ctx.prefix}:${name}`;
    const hide = masked || SECRET.test(name);
    const text = hide && scalar(v) ? '***' : plistText(v);
    rows.push({ key, parentKey: parent, definitionId: key.toLowerCase(), settingIdHash: key.toLowerCase(), scope: ctx.scope, displayName: name, categoryPath: ctx.path, displayValue: text, rawValue: text, plist: v });
    if (v.kind === 'dict') for (const [n, c] of v.entries) add(n, c, key, hide);
    if (v.kind === 'array' && !v.items.every(scalar)) v.items.forEach((c, i) => add(`Item ${i + 1}`, c, key, hide));
  };
  for (const [name, v] of entries) add(name, v, null, ctx.secret);
  return rows;
}

const strip = ({ plist: _plist, ...r }: KeyRow): SettingRow => r;

function unreadable(p: LegacyPolicy, root: string, branch: string, reason: Unreadable, incomplete: string[]): SettingRow[] {
  incomplete.push(`${p.displayName}: ${REASON[reason]}`);
  const key = `unreadable:${p.id}`;
  return [{ key, parentKey: null, definitionId: key, settingIdHash: key, scope: 'device', displayName: 'Contents not readable', categoryPath: [root, branch], displayValue: REASON[reason], rawValue: REASON[reason] }];
}

/** Apple Catalog rows by setting definition id (they have no OMA-URI, so their key is "def:<id>"). */
export function catalogDefIndex(rows: SettingRow[], into = new Map<string, SettingRow>()): Map<string, SettingRow> {
  for (const r of rows) if (r.key.startsWith('def:') && !/[#[]/.test(r.key) && !into.has(r.definitionId.toLowerCase())) into.set(r.definitionId.toLowerCase(), r);
  return into;
}

/**
 * The value a mobileconfig key would have in the Catalog setting `hit`, or null when the two cannot be compared.
 * Catalog choices carry the option value ("true", "false") or, without option values, the item id "<id>_<value>" (docs/graph-notes.md#platforms).
 */
function comparable(r: KeyRow, hit: SettingRow): string | null {
  const raw = hit.rawValue.toLowerCase();
  const item = `${hit.definitionId.toLowerCase()}_`;
  if (r.plist.kind === 'bool') {
    if (raw === 'true' || raw === 'false') return r.rawValue;
    if (raw === `${item}true` || raw === `${item}false`) return `${item}${r.rawValue}`;
    return null;
  }
  if (raw.startsWith(item)) return null;
  return scalar(r.plist) ? r.rawValue : null;
}

/** A top-level key whose Catalog setting id is "<payload type>_<key>" (docs/graph-notes.md#platforms) joins that setting as one more source. */
function joinCatalog(r: KeyRow, type: string, catalog: Map<string, SettingRow>): SettingRow {
  const id = `${type}_${r.displayName}`.toLowerCase();
  const hit = catalog.get(id);
  const value = hit ? comparable(r, hit) : null;
  if (!hit || value === null) return strip(r);
  return { ...strip(r), key: hit.key, parentKey: hit.parentKey, definitionId: id, settingIdHash: id, scope: hit.scope,
    displayName: hit.displayName, categoryPath: hit.categoryPath, alsoUnder: r.categoryPath, rawValue: value };
}

export function mobileconfigRows(p: LegacyPolicy, catalog: Map<string, SettingRow>, incomplete: string[]): SettingRow[] {
  const branch = String(p.payloadName ?? p.displayName);
  const decoded = decodePlist(typeof p.payload === 'string' ? p.payload : null);
  if (!decoded.ok) return unreadable(p, MOBILECONFIG_ROOT, branch, decoded.reason, incomplete);
  if (decoded.root.kind !== 'dict') return unreadable(p, MOBILECONFIG_ROOT, branch, 'invalid', incomplete);
  const top = new Map(decoded.root.entries);
  const scopeValue = top.get('PayloadScope');
  const scope: Scope = scopeValue && plistText(scopeValue).toLowerCase() === 'user' ? 'user' : 'device';
  const content = top.get('PayloadContent');
  const payloads = content?.kind === 'array' ? content.items.filter((x): x is PlistDict => x.kind === 'dict') : [];
  const typeOf = (d: PlistDict) => { const t = new Map(d.entries).get('PayloadType'); return t ? plistText(t) : 'unknown'; };
  const count = new Map<string, number>();
  for (const d of payloads) count.set(typeOf(d), (count.get(typeOf(d)) ?? 0) + 1);
  return payloads.flatMap((d, i) => {
    const type = typeOf(d);
    const meta = new Map(d.entries);
    const repeat = REPEATABLE_PAYLOAD.test(type) || (count.get(type) ?? 0) > 1;
    const name = meta.get('PayloadDisplayName');
    const display = name ? plistText(name) : type;
    const rows = plistRows(d.entries.filter(([k]) => !META.has(k)), {
      prefix: repeat ? `mc:${type}:${p.id}:${i}` : `mc:${type}`, path: repeat ? [MOBILECONFIG_ROOT, type, display] : [MOBILECONFIG_ROOT, type],
      scope, secret: CERTIFICATE.test(type),
    });
    if (repeat) return rows.map(strip);
    const parents = new Set(rows.map((r) => r.parentKey));
    return rows.map((r) => (r.parentKey === null && !parents.has(r.key) ? joinCatalog(r, type, catalog) : strip(r)));
  });
}

export function appPreferenceRows(p: LegacyPolicy, incomplete: string[]): SettingRow[] {
  const bundle = String(p.bundleId ?? p.displayName);
  const decoded = decodePlist(typeof p.configurationXml === 'string' ? p.configurationXml : null);
  if (!decoded.ok) return unreadable(p, APP_PREFS_ROOT, bundle, decoded.reason, incomplete);
  if (decoded.root.kind !== 'dict') return unreadable(p, APP_PREFS_ROOT, bundle, 'invalid', incomplete);
  return plistRows(decoded.root.entries, { prefix: `pref:${bundle}`, path: [APP_PREFS_ROOT, bundle], scope: 'device', secret: false }).map(strip);
}
