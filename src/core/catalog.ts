import { categoryPath } from './categories';
import { REPEATABLE_PAYLOAD } from './constants';
import { settingIdHash } from './hash';
import { entryParts, payloadPart } from './match';
import { isDeploymentKey, secretId } from './secret';
import type { CatalogSetting, Category, SettingDefinition, SettingInstance, SettingRow } from './types';

type PendingRow = Omit<SettingRow, 'settingIdHash' | 'rootSettingIdHash'> & { rootDefinitionId?: string };
interface Ctx {
  /** Definition id of the profile setting being expanded (the one Intune reports status for). */
  root: string;
  defs: Map<string, SettingDefinition>;
  categories: Record<string, Category>;
  rows: PendingRow[];
  warnings: string[];
  /** Key to definition id, to spot children that share their parent's OMA-URI. */
  used: Map<string, string>;
  /** Prefix for group collection items: their position means nothing across profiles. */
  itemPrefix: string;
}

export function definitionMap(settings: CatalogSetting[]): Map<string, SettingDefinition> {
  const map = new Map<string, SettingDefinition>();
  for (const s of settings) for (const d of s.settingDefinitions ?? []) if (d?.id) map.set(d.id, d);
  return map;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function simpleValue(v: any): string {
  if (v === null || v === undefined) return '';
  if (String(v['@odata.type'] ?? '').includes('SecretSettingValue')) return '***';
  return v.value === null || v.value === undefined ? '' : String(v.value);
}

/** The plain values directly in a group item, by the last part of their definition id. */
const lookup = (children: SettingInstance[]) => (key: string): string | undefined => {
  const hit = children.find((c) => c.simpleSettingValue && String(c.settingDefinitionId).startsWith('com.apple.') && String(c.settingDefinitionId).toLowerCase().endsWith(`_${key}`));
  return hit ? simpleValue(hit.simpleSettingValue) : undefined;
};

/** The last part of a definition id names the setting. */
const isKey = (defId: string, value: string) => isDeploymentKey(defId.split('_').pop() ?? '', value);
/** Whether a setting, or one inside it, is a key. */
function holdsKey(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const n = node as Record<string, unknown>;
  const simple = [n.simpleSettingValue, ...(Array.isArray(n.simpleSettingCollectionValue) ? n.simpleSettingCollectionValue : [])].filter(Boolean);
  return simple.some((v) => isKey(String(n.settingDefinitionId), simpleValue(v))) || Object.values(n).some(holdsKey);
}

/** Everything a group item configures as text, whatever the order; null when a part of it is secret. */
function content(children: SettingInstance[]): string | null {
  const text = JSON.stringify(children.map((c) => JSON.stringify(c, (k, v) => (k === 'settingInstanceTemplateReference' || k === 'settingValueTemplateReference' ? undefined : v))).sort());
  return text.includes('SecretSettingValue') || children.some(holdsKey) ? null : text;
}

/** The match key part of every item of a group (core/match.ts). */
function itemParts(ctx: Ctx, defId: string, items: { children?: SettingInstance[] }[]): (string | null)[] {
  const of = items.map((x) => x.children ?? []);
  const payload = /^([^_]+)_\1$/.exec(defId);
  if (payload) return of.map((c) => payloadPart(payload[1], lookup(c), () => content(c)));
  if (items.length === 1 && ctx.defs.get(defId)?.maximumCount === 1) return [''];
  return entryParts(of.map((c) => ({ get: lookup(c), content: () => content(c) })));
}

/**
 * An Apple payload group (`<payload type>_<payload type>`, docs/graph-notes.md#platforms) holds one payload's keys, which mean
 * the same in every profile, so they are keyed like plain settings and can meet and conflict. Repeatable payloads stay per profile.
 */
function singlePayloadGroup(defId: string): boolean {
  const m = /^([^_]+)_\1$/.exec(defId);
  return m !== null && !REPEATABLE_PAYLOAD.test(m[1]);
}

/** The key of an entry in a list of free keys and values, such as the data of a single sign-on extension: Intune's definition for it ends like this. */
const FREE_KEY = /_keytobereplaced$/i;
/** Names the other settings of such an entry by its key: "Type (device_registration)". Without it nothing tells which value belongs to which key. */
function nameByKey(rows: PendingRow[], children: SettingInstance[], parentKey: string | null): void {
  const key = children.find((c) => FREE_KEY.test(String(c.settingDefinitionId)))?.simpleSettingValue;
  const text = key ? simpleValue(key).trim() : '';
  if (!text || text === '***') return;
  for (const r of rows) if (r.parentKey === parentKey && !FREE_KEY.test(r.definitionId)) r.displayName = `${r.displayName} (${text})`;
}

/** Dictionaries inside the declarative software update payload. The device combines them key by key, so they are no list either. */
const SOFTWARE_UPDATE_PART = /^softwareupdate_(automaticactions|deferrals|rapidsecurityresponse)$/i;

function addRow(ctx: Ctx, defId: string, values: string[], suffix: string, parentKey: string | null, match: string | null): string {
  const def = ctx.defs.get(defId);
  const base = def?.baseUri && def?.offsetUri ? def.baseUri + def.offsetUri : `def:${defId}`;
  const display: string[] = [];
  const raw: string[] = [];
  const plain = values.join('; ');
  const hide = !def?.options && plain !== '***' && isKey(defId, plain);
  if (hide) values = ['***'];
  for (const v of values) {
    const option = def?.options?.find((o) => o.itemId === v);
    if (option) {
      display.push(option.displayName ?? v);
      const ov = option.optionValue?.value;
      raw.push(ov === null || ov === undefined ? v : String(ov));
    } else {
      display.push(v);
      raw.push(v);
    }
  }
  // ADMX-backed catalog settings give a parent and its children the same OMA-URI.
  let key = base + suffix;
  const owner = ctx.used.get(key);
  if (owner !== undefined && owner !== defId) key = `${base}#${defId}${suffix}`;
  ctx.used.set(key, defId);
  ctx.rows.push({
    key,
    ...(match !== null && ctx.itemPrefix !== '' && suffix.includes(ctx.itemPrefix) ? { matchKey: `def:${defId}${match}` } : {}),
    parentKey,
    definitionId: defId,
    scope: defId.startsWith('user_') ? 'user' : 'device',
    displayName: def?.displayName || defId,
    categoryPath: categoryPath(def?.categoryId, ctx.categories),
    displayValue: display.join('; '),
    rawValue: raw.join('; '),
    values,
    ...(hide ? secretId(plain) : {}),
    ...(def?.options ? { options: def.options.map((o) => ({ id: o.itemId, name: o.displayName ?? o.itemId, value: String(o.optionValue?.value ?? o.itemId) })) } : {}),
    ...(defId !== ctx.root ? { rootDefinitionId: ctx.root } : {}),
  });
  return key;
}

function expand(ctx: Ctx, inst: SettingInstance | null | undefined, suffix: string, parentKey: string | null, match: string | null): void {
  if (!inst) return;
  const defId = String(inst.settingDefinitionId);
  const type = String(inst['@odata.type'] ?? '').replace(/^#microsoft\.graph\.deviceManagementConfiguration/, '');
  switch (type) {
    case 'ChoiceSettingInstance': {
      const v = inst.choiceSettingValue;
      const key = addRow(ctx, defId, [String(v?.value ?? '')], suffix, parentKey, match);
      for (const c of v?.children ?? []) expand(ctx, c, suffix, key, match);
      break;
    }
    case 'ChoiceSettingCollectionInstance': {
      const items: { value?: string; children?: SettingInstance[] }[] = inst.choiceSettingCollectionValue ?? [];
      const key = addRow(ctx, defId, items.map((i) => String(i.value ?? '')), suffix, parentKey, match);
      items.forEach((item, i) => { for (const c of item.children ?? []) expand(ctx, c, `${suffix}[${i}]`, key, match === null ? null : `${match}[${i}]`); });
      break;
    }
    case 'SimpleSettingInstance':
      addRow(ctx, defId, [simpleValue(inst.simpleSettingValue)], suffix, parentKey, match);
      break;
    case 'SimpleSettingCollectionInstance':
      addRow(ctx, defId, (inst.simpleSettingCollectionValue ?? []).map(simpleValue), suffix, parentKey, match);
      break;
    case 'GroupSettingInstance':
      for (const c of inst.groupSettingValue?.children ?? []) expand(ctx, c, suffix, parentKey, match);
      break;
    case 'GroupSettingCollectionInstance': {
      const items: { children?: SettingInstance[] }[] = inst.groupSettingCollectionValue ?? [];
      if (items.length === 1 && (singlePayloadGroup(defId) || (suffix === '' && SOFTWARE_UPDATE_PART.test(defId)))) {
        for (const c of items[0].children ?? []) expand(ctx, c, suffix, parentKey, match);
        break;
      }
      const parts = itemParts(ctx, defId, items);
      items.forEach((item, i) => {
        const part = match === null || parts[i] === null ? null : match + parts[i];
        const from = ctx.rows.length;
        for (const c of item.children ?? []) expand(ctx, c, `${suffix}[${ctx.itemPrefix}${i}]`, parentKey, part);
        nameByKey(ctx.rows.slice(from), item.children ?? [], parentKey);
      });
      break;
    }
    default:
      ctx.warnings.push(`Unsupported setting type ${type || 'unknown'} for ${defId}.`);
      addRow(ctx, defId, [`Unsupported (${type || 'unknown'})`], suffix, parentKey, match);
  }
}

export async function catalogRows(settings: CatalogSetting[], categories: Record<string, Category>, warnings: string[] = [], profileId?: string): Promise<SettingRow[]> {
  const ctx: Ctx = { root: '', defs: definitionMap(settings), categories, rows: [], warnings, used: new Map(), itemPrefix: profileId ? `${profileId}:` : '' };
  for (const s of settings) {
    ctx.root = String(s?.settingInstance?.settingDefinitionId ?? '');
    expand(ctx, s?.settingInstance, '', null, '');
  }
  const hashes = new Map<string, string>();
  const hash = async (id: string) => { if (!hashes.has(id)) hashes.set(id, await settingIdHash(id)); return hashes.get(id) as string; };
  const out: SettingRow[] = [];
  for (const { rootDefinitionId, ...r } of ctx.rows) {
    out.push({ ...r, settingIdHash: await hash(r.definitionId), ...(rootDefinitionId ? { rootSettingIdHash: await hash(rootDefinitionId) } : {}) });
  }
  return out;
}
