import { activeSources, comparable } from './aggregate';
import { categoryPath } from './categories';
import { normalizeUri } from './legacy';
import { judgeTitle, type Child, type TitleValue } from './title';
import type { BaselineLabel, BaselineMatch, Category, Setting, SettingDefinition, Source, TemplateRule } from './types';

/** A setting of a Graph template. Like setting instances, templates are deeply polymorphic and read dynamically. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TemplateInstance = { '@odata.type': string; settingDefinitionId: string; [key: string]: any };
export interface SettingTemplate { settingInstanceTemplate: TemplateInstance; settingDefinitions?: SettingDefinition[] }

/** What a configured value is compared with. options: any of these option ids; list: the same entries in any order. */
export type Expected =
  | { kind: 'options'; ids: string[] }
  | { kind: 'optionList'; ids: string[] }
  | { kind: 'value'; value: string }
  | { kind: 'list'; values: string[] }
  /** The value in a recommendation's title (core/title.ts). */
  | { kind: 'title'; value: TitleValue };
/** One setting of a template, whatever the template looks like in Graph. */
export interface BaselineItem {
  /** Setting definition id; it also tells device settings from user settings. '' when the template names no single setting. */
  id: string;
  /** Without an id: the settings its name may mean. */
  candidates?: string[];
  /** The setting this one belongs to. */
  parentId: string | null;
  name: string;
  category: string[];
  /** Normalized OMA-URI, to spot a Custom profile that sets it. */
  uri?: string;
  /** The recommended value as text, '' when the template gives none. */
  recommended: string;
  /** null: no rule covers it, the user compares. */
  expected: Expected | null;
  /** The recommendation, for an audit template. Several can be about one setting. */
  rule?: TemplateRule;
}
export type BaselineCounts = Record<BaselineLabel, number>;
export interface Comparison {
  /** The given settings; those the template has carry their comparison. */
  settings: Setting[];
  /** Settings of the template that no profile sets (or that only the user can judge), as rows of their own. */
  rows: Setting[];
  counts: BaselineCounts;
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** A Microsoft baseline as a neutral list: ids and values come from the template itself. */
export function baselineItems(templates: SettingTemplate[], categories: Record<string, Category>): BaselineItem[] {
  const items = new Map<string, BaselineItem>();
  const defs = new Map<string, SettingDefinition>();
  for (const t of templates) for (const d of t.settingDefinitions ?? []) if (d?.id) defs.set(d.id, d);

  const add = (id: string, parentId: string | null, values: string[], expected: Expected | null) => {
    const def = defs.get(id);
    const names = values.map((v) => def?.options?.find((o) => o.itemId === v)?.displayName ?? v);
    const known = items.get(id);
    if (known) {
      // Entries of a repeated group: which one belongs to which is not for us to decide.
      known.recommended = [known.recommended, ...names].filter(Boolean).join('; ');
      known.expected = null;
      return;
    }
    items.set(id, {
      id, parentId, name: def?.displayName || id, category: categoryPath(def?.categoryId, categories),
      ...(def?.baseUri && def.offsetUri ? { uri: normalizeUri(def.baseUri + def.offsetUri) } : {}),
      recommended: names.join('; '), expected,
    });
  };
  const visit = (t: TemplateInstance | null | undefined, parentId: string | null): void => {
    if (!t) return;
    const id = String(t.settingDefinitionId);
    const type = String(t['@odata.type'] ?? '').replace(/^#microsoft\.graph\.deviceManagementConfiguration/, '');
    switch (type) {
      case 'ChoiceSettingInstanceTemplate': {
        const d = t.choiceSettingValueTemplate?.defaultValue;
        const option = text(d?.settingDefinitionOptionId);
        add(id, parentId, option ? [option] : [], option ? { kind: 'options', ids: [option] } : null);
        for (const c of d?.children ?? []) visit(c, id);
        break;
      }
      case 'ChoiceSettingCollectionInstanceTemplate': {
        const list: (string | undefined)[] = (t.choiceSettingCollectionValueTemplate ?? []).map((x: TemplateInstance) => x?.defaultValue?.settingDefinitionOptionId);
        const ids = list.filter((x): x is string => !!x);
        add(id, parentId, ids, ids.length > 0 && ids.length === list.length ? { kind: 'optionList', ids } : null);
        break;
      }
      case 'SimpleSettingInstanceTemplate': {
        const v = plain(t.simpleSettingValueTemplate);
        add(id, parentId, v === null ? [] : [v], v === null ? null : { kind: 'value', value: v });
        break;
      }
      case 'SimpleSettingCollectionInstanceTemplate': {
        const list: (string | null)[] = (t.simpleSettingCollectionValueTemplate ?? []).map(plain);
        const values = list.filter((x): x is string => x !== null);
        add(id, parentId, values, values.length > 0 && values.length === list.length ? { kind: 'list', values } : null);
        break;
      }
      // A group has no value of its own; its settings are compared one by one.
      case 'GroupSettingCollectionInstanceTemplate':
        for (const g of t.groupSettingCollectionValueTemplate ?? []) for (const c of g?.children ?? []) visit(c, parentId);
        break;
      case 'GroupSettingInstanceTemplate':
        for (const c of t.groupSettingValueTemplate?.children ?? []) visit(c, parentId);
        break;
      default:
        add(id, parentId, [], null);
    }
  };
  for (const t of templates) visit(t.settingInstanceTemplate, null);
  return [...items.values()];
}

/** The constant of a number or text template; null without one, and for secrets. */
function plain(v: TemplateInstance | null | undefined): string | null {
  const value = v?.defaultValue?.constantValue;
  return value === null || value === undefined || /Secret/.test(String(v?.['@odata.type'] ?? '')) ? null : String(value);
}

/** Accounts a user rights list can name; Windows accepts the name or the SID. Names in other languages are not known here. */
const WELL_KNOWN: Record<string, string> = {
  everyone: 'S-1-1-0', 'authenticated users': 'S-1-5-11', service: 'S-1-5-6', 'local service': 'S-1-5-19', 'network service': 'S-1-5-20',
  administrators: 'S-1-5-32-544', users: 'S-1-5-32-545', guests: 'S-1-5-32-546', 'backup operators': 'S-1-5-32-551', 'remote desktop users': 'S-1-5-32-555',
  'local account': 'S-1-5-113', 'local account and member of administrators group': 'S-1-5-114', 'window manager group': 'S-1-5-90-0',
};
const SID = /^\*?(S-1-[\d-]+)$/i;
/** The SID an entry stands for, or null for a name that is not well known. */
export function accountSid(entry: string): string | null {
  const e = entry.trim();
  return SID.exec(e)?.[1].toUpperCase() ?? WELL_KNOWN[e.toLowerCase().replace(/^(builtin|nt authority|window manager)\\/, '')] ?? null;
}

const sameSet = (a: string[], b: string[]) => {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...x].every((v) => y.has(v));
};
const verdict = (same: boolean): BaselineLabel => (same ? 'same' : 'different');

/** The option ids a source sets. A joined OMA-URI gives the option's value instead; null when that names no single option. */
export function optionIds(source: Source, setting: Setting): string[] | null {
  if (source.values) return source.values;
  const hits = (setting.options ?? []).filter((o) => comparable(o.value) === comparable(source.rawValue.trim()));
  return hits.length === 1 ? [hits[0].id] : null;
}

function compareSource(source: Source, setting: Setting, expected: Expected | null, children: Child[]): BaselineLabel {
  if (!expected || source.rawValue === '***' || source.values?.includes('***')) return 'manual';
  switch (expected.kind) {
    case 'title':
      return judgeTitle(expected.value, source, setting, children);
    case 'options': {
      const ids = optionIds(source, setting);
      return ids?.length === 1 ? verdict(expected.ids.includes(ids[0])) : 'manual';
    }
    case 'optionList':
      return source.values ? verdict(sameSet(source.values, expected.ids)) : 'manual';
    case 'value': {
      const v = (source.values ? source.values[0] ?? '' : source.rawValue).trim();
      // An OMA-URI of an ADMX-backed policy holds XML.
      return !source.values && v.startsWith('<') ? 'manual' : verdict(v === expected.value.trim());
    }
    case 'list': {
      if (!source.values) return 'manual';
      const values = source.values.map((v) => v.trim());
      const wanted = expected.values.map((v) => v.trim());
      if (!wanted.some((v) => SID.test(v))) return verdict(sameSet(values, wanted));
      const [a, b] = [values.map(accountSid), wanted.map(accountSid)];
      return a.includes(null) || b.includes(null) ? 'manual' : verdict(sameSet(a as string[], b as string[]));
    }
  }
}

/** One source that differs decides, then one the user has to compare. */
const worst = (labels: (BaselineLabel | null)[]): BaselineLabel => (labels.includes('different') ? 'different' : labels.includes('manual') ? 'manual' : 'same');

const nameKey = (name: string, scope: string) => `${scope}:${name.toLowerCase().replace(/\s*\(user\)$/, '').replace(/[^\p{L}\p{N}]+/gu, '')}`;
const itemScope = (i: BaselineItem) => (i.id.startsWith('user_') ? 'user' : 'device');
/** Profiles whose settings may be a Catalog setting under another id. */
const OTHER_KINDS = new Set(['CustomOmaUri', 'AdministrativeTemplates', 'LegacyTemplate', 'EndpointSecurityIntent']);

/**
 * Compares what the profiles configure with a template. Only the sources that count for the shown value are compared,
 * as for the effective value. Nothing here reads the device, so "notSet" means: no Intune profile sets it.
 */
export function compareWithTemplate(settings: Setting[], items: BaselineItem[], deviceReports: boolean): Comparison {
  const byId = new Map<string, BaselineItem[]>();
  for (const i of items) for (const id of i.id ? [i.id] : i.candidates ?? []) byId.set(id, [...(byId.get(id) ?? []), i]);
  const named = items.filter((i) => i.id);
  const about = (list: BaselineItem[]) => ({
    recommended: [...new Set(list.map((i) => i.recommended).filter(Boolean))].join('; '),
    ...(list.some((i) => i.rule) ? { rules: list.flatMap((i) => (i.rule ? [i.rule] : [])) } : {}),
  });
  const childrenOf = new Map<string, Setting[]>();
  for (const s of settings) if (s.parentKey) childrenOf.set(s.parentKey, [...(childrenOf.get(s.parentKey) ?? []), s]);
  const children = (s: Setting, x: Source): Child[] =>
    (childrenOf.get(s.key) ?? []).flatMap((setting) => setting.sources.filter((y) => y.profileId === x.profileId).map((source) => ({ source, setting })));
  const byUri = new Map<string, BaselineItem>();
  // ADMX-backed settings share their OMA-URI with their sub-settings, which come later: the first one is meant.
  for (const i of named) if (i.uri && !byUri.has(`oma:${i.uri}`)) byUri.set(`oma:${i.uri}`, i);
  const byName = new Map<string, BaselineItem[]>();
  for (const i of named) byName.set(nameKey(i.name, itemScope(i)), [...(byName.get(nameKey(i.name, itemScope(i))) ?? []), i]);
  const entries = new Map<string, number>();
  const entryKey = (s: Setting, x: Source) => `${s.definitionId}|${x.profileId}`;
  for (const s of settings) if (s.definitionId) for (const x of s.sources) entries.set(entryKey(s, x), (entries.get(entryKey(s, x)) ?? 0) + 1);

  const counts: BaselineCounts = { same: 0, different: 0, notSet: 0, manual: 0 };
  const keys = new Map<string, string>();
  const configured = new Set(settings.map((s) => s.definitionId).filter((id) => id !== undefined));
  /** Settings that a profile of another kind may set, with the key of its row. */
  const maybeSet = new Map<string, string>();

  const match = (s: Setting): BaselineMatch | null => {
    const list = s.definitionId ? byId.get(s.definitionId) : undefined;
    if (s.definitionId && list) {
      if (!keys.has(s.definitionId)) keys.set(s.definitionId, s.key);
      // Several entries of a repeated group in one profile: no rule.
      const repeated = s.sources.some((x) => (entries.get(entryKey(s, x)) ?? 0) > 1);
      const counting = activeSources(s.sources, deviceReports && !(s.unreportedConflict && s.outcome === 'Conflict'));
      // When none counts, the value shown is still one of them.
      const applying = s.sources.filter((x) => x.resolution === 'Applies');
      const active = new Set(counting.length > 0 ? counting : applying.length > 0 ? applying : s.sources);
      const labels = s.sources.map((x) => (active.has(x) ? worst(list.map((i) => compareSource(x, s, repeated || !i.id ? null : i.expected, children(s, x)))) : null));
      return { label: worst(labels), ...about(list), sources: labels };
    }
    if (s.definitionId || !s.sources.some((x) => OTHER_KINDS.has(x.profileType))) return null;
    const uri = byUri.get(s.key);
    const hits = (uri ? named.filter((i) => i.id === uri.id) : byName.get(nameKey(s.displayName, s.scope)) ?? []).filter((i) => !configured.has(i.id));
    if (hits.length === 0) return null;
    for (const i of hits) if (!maybeSet.has(i.id)) maybeSet.set(i.id, s.key);
    const ids = new Set(hits.map((i) => i.id));
    return { label: 'manual', ...about(ids.size === 1 ? hits : hits.map((i) => ({ ...i, recommended: '' }))), sources: s.sources.map(() => 'manual') };
  };

  const compared = settings.map((s) => {
    const baseline = match(s);
    if (!baseline) return s;
    counts[baseline.label]++;
    return { ...s, baseline };
  });
  for (const [id, key] of maybeSet) keys.set(id, key);
  // A profile that may set a setting may set its sub-settings with it (the XML of an ADMX-backed OMA-URI holds both).
  const underMaybe = (i: BaselineItem): boolean => i.parentId !== null && (maybeSet.has(i.parentId) || named.some((p) => p.id === i.parentId && underMaybe(p)));
  const missing = new Map<string, BaselineItem[]>();
  for (const i of items) {
    if (i.id ? configured.has(i.id) || maybeSet.has(i.id) : i.candidates?.some((id) => configured.has(id))) continue;
    const key = `template:${i.id || `rule:${i.rule?.id}`}`;
    missing.set(key, [...(missing.get(key) ?? []), i]);
  }
  const rows = [...missing].map(([key, list]): Setting => {
    const [i] = list;
    // Without a single setting nobody can say that none is set.
    const label = !i.id || underMaybe(i) ? 'manual' : 'notSet';
    counts[label]++;
    if (i.id) keys.set(i.id, key);
    return {
      key, parentKey: null, scope: i.id ? itemScope(i) : '', displayName: i.name, categoryPath: i.category, outcome: 'Single', reported: 'Unavailable', effectiveValue: '', sources: [],
      templateRow: true, ...(i.id ? { definitionId: i.id } : {}), baseline: { label, ...about(list), sources: [] },
    };
  });
  // Below the parent, whether a profile sets that one or not.
  for (const r of rows) r.parentKey = keys.get(missing.get(r.key)?.[0].parentId ?? '') ?? null;
  return { settings: compared, rows, counts };
}
