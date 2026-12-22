import { comparable as sameAs } from './aggregate';
import { APP_PREFS_ROOT, MOBILECONFIG_ROOT, REPEATABLE_PAYLOAD } from './constants';
import { entryParts, payloadPart } from './match';
import { decodePlist, type PlistDict, type PlistValue, type Unreadable } from './plist';
import { isDeploymentKey, isSecret, secretId } from './secret';
import type { LegacyPolicy, Scope, SettingRow } from './types';

const META = new Set(['PayloadType', 'PayloadVersion', 'PayloadIdentifier', 'PayloadUUID', 'PayloadDisplayName', 'PayloadDescription', 'PayloadOrganization', 'PayloadEnabled']);
/** Certificate payloads, whose content is masked. The firewall shares the prefix but holds plain settings. */
const CERTIFICATE = /^com\.apple\.security\.(?!firewall)/i;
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

/** match: how the match keys of a payload start (core/match.ts); left out when its keys are shared by all profiles or it cannot be matched. */
interface Ctx { prefix: string; path: string[]; scope: Scope; secret: boolean; match?: string; /** Its lists add up across profiles, so their items go by name. */ addsUp?: boolean }
type KeyRow = SettingRow & { plist: PlistValue };

/** Payloads whose lists add up across profiles. In any other, such as the Home Screen layout, a list counts as a whole and keeps its places. */
const addsUp = (type: string) => REPEATABLE_PAYLOAD.test(type) || /^com\.apple\.security\.firewall$/i.test(type);
/** Keys that name an item of such a list (the apps of a firewall payload): the same app in two profiles meets, different apps never do. */
const ITEM_ID = ['BundleID', 'BundleIdentifier', 'bundleID', 'Identifier', 'identifier'];

/** The name of every item, from the first key that all items have and that tells them apart; null to name them by place. */
function itemIds(items: PlistValue[]): string[] | null {
  for (const f of ITEM_ID) {
    const ids = items.map((x) => { const v = x.kind === 'dict' ? new Map(x.entries).get(f) : undefined; return v && scalar(v) ? plistText(v) : ''; });
    if (ids.every((v) => v !== '') && new Set(ids.map((v) => v.toLowerCase())).size === ids.length) return ids;
  }
  return null;
}

const lookup = (v: PlistValue) => (key: string): string | undefined => {
  const hit = v.kind === 'dict' ? v.entries.find(([n, x]) => n.toLowerCase() === key && scalar(x)) : undefined;
  return hit && plistText(hit[1]);
};

/** Everything a value holds as text, whatever the order of its keys; null when a part of it is secret or binary. */
function contentText(v: PlistValue): string | null {
  if (v.kind === 'data') return null;
  if (v.kind !== 'dict' && v.kind !== 'array') return JSON.stringify(sameAs(plistText(v)));
  const parts = v.kind === 'array' ? v.items.map(contentText)
    : [...v.entries].sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, x]) => { const t = isSecret(n, plistText(x)) || isDeploymentKey(n, plistText(x)) ? null : contentText(x); return t === null ? null : `${JSON.stringify(n)}:${t}`; });
  return parts.includes(null) ? null : `(${parts.join(',')})`;
}

/** One row per key; nested dictionaries and arrays of dictionaries become child rows, "Item 1", ..., or in lists that add up their bundle id or identifier. */
export function plistRows(entries: [string, PlistValue][], ctx: Ctx): KeyRow[] {
  const rows: KeyRow[] = [];
  const add = (name: string, v: PlistValue, parent: string | null, masked: boolean, match: string | null) => {
    const key = parent ? `${parent}/${name}` : `${ctx.prefix}:${name}`;
    const plain = plistText(v);
    const hide = masked || isSecret(name, plain);
    const isKey = !hide && isDeploymentKey(name, plain);
    const text = isKey || (hide && (scalar(v) || plain !== '')) ? '***' : plain;
    rows.push({ key, ...(match === null ? {} : { matchKey: match }), parentKey: parent, definitionId: key.toLowerCase(), settingIdHash: key.toLowerCase(), scope: ctx.scope, displayName: name, categoryPath: ctx.path, displayValue: text, rawValue: text, ...(isKey ? secretId(plain) : {}), plist: v });
    if (v.kind === 'dict') for (const [n, c] of v.entries) add(n, c, key, hide, match === null ? null : `${match}/${n}`);
    if (v.kind === 'array' && !v.items.every(scalar)) {
      const ids = hide || !ctx.addsUp ? null : itemIds(v.items);
      const parts = hide || match === null ? null : entryParts(v.items.map((x) => ({ get: lookup(x), content: () => contentText(x) })));
      v.items.forEach((c, i) => add(ids ? ids[i] : `Item ${i + 1}`, c, key, hide, parts?.[i] ? match + parts[i] : null));
    }
  };
  for (const [name, v] of entries) add(name, v, null, ctx.secret, ctx.match === undefined ? null : `${ctx.match}:${name}`);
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

const MANAGED_PREFERENCES = 'com.apple.ManagedClient.preferences';
const child = (v: PlistValue | undefined, key: string) => (v?.kind === 'dict' ? v.entries.find(([k]) => k === key)?.[1] : undefined);

/** The forced settings of one app domain, or null when there are none or they are not plain (the same key twice, other content). */
function forcedSettings(domain: PlistValue): [string, PlistValue][] | null {
  const forced = child(domain, 'Forced');
  if (forced?.kind !== 'array' || forced.items.length === 0) return null;
  const all: [string, PlistValue][] = [];
  for (const item of forced.items) {
    const settings = child(item, 'mcx_preference_settings');
    if (item.kind !== 'dict' || item.entries.length !== 1 || settings?.kind !== 'dict') return null;
    all.push(...settings.entries);
  }
  return new Set(all.map(([k]) => k)).size === all.length ? all : null;
}

/**
 * Managed preferences hold the forced settings of any number of app domains. To the app that is the same as a payload of the type
 * <domain>, so each becomes one, and both formats meet. What is not forced (Set-Once) or not understood stays in the original payload.
 */
function splitManagedPreferences(d: PlistDict): PlistDict[] {
  const meta = new Map(d.entries);
  const type = meta.get('PayloadType');
  const domains = meta.get('PayloadContent');
  if (!type || plistText(type) !== MANAGED_PREFERENCES || domains?.kind !== 'dict') return [d];
  const own: PlistDict[] = [];
  const rest: [string, PlistValue][] = [];
  for (const [domain, v] of domains.entries) {
    const forced = forcedSettings(v);
    if (!forced) { rest.push([domain, v]); continue; }
    own.push({ kind: 'dict', entries: [['PayloadType', { kind: 'string', text: domain }], ...forced.filter(([k]) => !META.has(k))] });
    const others = v.kind === 'dict' ? v.entries.filter(([k]) => k !== 'Forced') : [];
    if (others.length > 0) rest.push([domain, { kind: 'dict', entries: others }]);
  }
  if (own.length === 0) return [d];
  return rest.length === 0 ? own : [...own, { kind: 'dict', entries: d.entries.map(([k, v]) => [k, k === 'PayloadContent' ? { kind: 'dict', entries: rest } : v]) }];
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
  const payloads = content?.kind === 'array' ? content.items.filter((x): x is PlistDict => x.kind === 'dict').flatMap(splitManagedPreferences) : [];
  const typeOf = (d: PlistDict) => { const t = new Map(d.entries).get('PayloadType'); return t ? plistText(t) : 'unknown'; };
  const count = new Map<string, number>();
  for (const d of payloads) count.set(typeOf(d), (count.get(typeOf(d)) ?? 0) + 1);
  return payloads.flatMap((d, i) => {
    const type = typeOf(d);
    const meta = new Map(d.entries);
    const repeat = REPEATABLE_PAYLOAD.test(type) || (count.get(type) ?? 0) > 1;
    const name = meta.get('PayloadDisplayName');
    const display = name ? plistText(name) : type;
    const own: PlistDict = { ...d, entries: d.entries.filter(([k]) => !META.has(k)) };
    const secret = CERTIFICATE.test(type);
    const part = repeat && !secret ? payloadPart(type, lookup(own), () => contentText(own)) : null;
    const rows = plistRows(own.entries, {
      prefix: repeat ? `mc:${type}:${p.id}:${i}` : `mc:${type}`, path: repeat ? [MOBILECONFIG_ROOT, type, display] : [MOBILECONFIG_ROOT, type],
      scope, secret, addsUp: addsUp(type), ...(part === null ? {} : { match: `mc:${type}${part}` }),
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
