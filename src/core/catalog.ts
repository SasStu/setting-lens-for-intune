import { categoryPath } from './categories';
import { REPEATABLE_PAYLOAD } from './constants';
import { settingIdHash } from './hash';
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

/**
 * An Apple payload group (`<payload type>_<payload type>`, docs/graph-notes.md#platforms) holds one payload's keys, which mean
 * the same in every profile, so they are keyed like plain settings and can meet and conflict. Repeatable payloads stay per profile.
 */
function singlePayloadGroup(defId: string): boolean {
  const m = /^([^_]+)_\1$/.exec(defId);
  return m !== null && !REPEATABLE_PAYLOAD.test(m[1]);
}

function addRow(ctx: Ctx, defId: string, values: string[], suffix: string, parentKey: string | null): string {
  const def = ctx.defs.get(defId);
  const base = def?.baseUri && def?.offsetUri ? def.baseUri + def.offsetUri : `def:${defId}`;
  const display: string[] = [];
  const raw: string[] = [];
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
    parentKey,
    definitionId: defId,
    scope: defId.startsWith('user_') ? 'user' : 'device',
    displayName: def?.displayName || defId,
    categoryPath: categoryPath(def?.categoryId, ctx.categories),
    displayValue: display.join('; '),
    rawValue: raw.join('; '),
    values,
    ...(def?.options ? { options: def.options.map((o) => ({ id: o.itemId, name: o.displayName ?? o.itemId, value: String(o.optionValue?.value ?? o.itemId) })) } : {}),
    ...(defId !== ctx.root ? { rootDefinitionId: ctx.root } : {}),
  });
  return key;
}

function expand(ctx: Ctx, inst: SettingInstance | null | undefined, suffix: string, parentKey: string | null): void {
  if (!inst) return;
  const defId = String(inst.settingDefinitionId);
  const type = String(inst['@odata.type'] ?? '').replace(/^#microsoft\.graph\.deviceManagementConfiguration/, '');
  switch (type) {
    case 'ChoiceSettingInstance': {
      const v = inst.choiceSettingValue;
      const key = addRow(ctx, defId, [String(v?.value ?? '')], suffix, parentKey);
      for (const c of v?.children ?? []) expand(ctx, c, suffix, key);
      break;
    }
    case 'ChoiceSettingCollectionInstance': {
      const items: { value?: string; children?: SettingInstance[] }[] = inst.choiceSettingCollectionValue ?? [];
      const key = addRow(ctx, defId, items.map((i) => String(i.value ?? '')), suffix, parentKey);
      items.forEach((item, i) => { for (const c of item.children ?? []) expand(ctx, c, `${suffix}[${i}]`, key); });
      break;
    }
    case 'SimpleSettingInstance':
      addRow(ctx, defId, [simpleValue(inst.simpleSettingValue)], suffix, parentKey);
      break;
    case 'SimpleSettingCollectionInstance':
      addRow(ctx, defId, (inst.simpleSettingCollectionValue ?? []).map(simpleValue), suffix, parentKey);
      break;
    case 'GroupSettingInstance':
      for (const c of inst.groupSettingValue?.children ?? []) expand(ctx, c, suffix, parentKey);
      break;
    case 'GroupSettingCollectionInstance': {
      const items: { children?: SettingInstance[] }[] = inst.groupSettingCollectionValue ?? [];
      if (items.length === 1 && singlePayloadGroup(defId)) {
        for (const c of items[0].children ?? []) expand(ctx, c, suffix, parentKey);
        break;
      }
      items.forEach((item, i) => { for (const c of item.children ?? []) expand(ctx, c, `${suffix}[${ctx.itemPrefix}${i}]`, parentKey); });
      break;
    }
    default:
      ctx.warnings.push(`Unsupported setting type ${type || 'unknown'} for ${defId}.`);
      addRow(ctx, defId, [`Unsupported (${type || 'unknown'})`], suffix, parentKey);
  }
}

export async function catalogRows(settings: CatalogSetting[], categories: Record<string, Category>, warnings: string[] = [], profileId?: string): Promise<SettingRow[]> {
  const ctx: Ctx = { root: '', defs: definitionMap(settings), categories, rows: [], warnings, used: new Map(), itemPrefix: profileId ? `${profileId}:` : '' };
  for (const s of settings) {
    ctx.root = String(s?.settingInstance?.settingDefinitionId ?? '');
    expand(ctx, s?.settingInstance, '', null);
  }
  const hashes = new Map<string, string>();
  const hash = async (id: string) => { if (!hashes.has(id)) hashes.set(id, await settingIdHash(id)); return hashes.get(id) as string; };
  const out: SettingRow[] = [];
  for (const { rootDefinitionId, ...r } of ctx.rows) {
    out.push({ ...r, settingIdHash: await hash(r.definitionId), ...(rootDefinitionId ? { rootSettingIdHash: await hash(rootDefinitionId) } : {}) });
  }
  return out;
}
