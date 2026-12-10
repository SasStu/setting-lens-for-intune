import { baselineItems, type BaselineItem, type SettingTemplate } from '../core/baseline';
import { titleItems, type AuditRule, type IndexEntry } from '../core/title';
import type { Category } from '../core/types';
import type { TenantCache } from './cache';
import { addCategories } from './categories';
import type { GraphLike } from './collect';

/** A baseline template of the tenant, named as Microsoft names it. */
export interface BaselineTemplate { id: string; name: string; version: string; /** How many settings Graph says it has. */ settings: number; /** Its settings are recommendations with a title (core/title.ts). */ audit?: true }
type Graph = Pick<GraphLike, 'get'>;
interface RawTemplate { id: string; displayName?: string; displayVersion?: string; technologies?: string; settingTemplateCount?: number }

const HOUR = 3_600_000;
const TEMPLATES = '/deviceManagement/configurationPolicyTemplates';
const ACTIVE_BASELINES = encodeURIComponent("templateFamily eq 'baseline' and lifecycleState eq 'active'");
const byName = (a: BaselineTemplate, b: BaselineTemplate) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en');

async function readAll<T>(graph: Graph, path: string, first: (total: number | undefined) => void = () => {}): Promise<T[]> {
  const out: T[] = [];
  for (let next: string | undefined = path; next;) {
    const page: { value: T[]; '@odata.nextLink'?: string; '@odata.count'?: number } = await graph.get(next);
    if (next === path) first(page['@odata.count']);
    out.push(...page.value);
    next = page['@odata.nextLink'];
  }
  return out;
}

/** Microsoft's own baselines: their settings carry ids and values. Audit templates have neither, only titles. */
const isBaseline = (t: RawTemplate) => /\bmdm\b/.test(t.technologies ?? '');
/** The STIG template checks registry values that rarely name a setting, so it is left out. */
const isAudit = (t: RawTemplate) => /\bextensibility\b/.test(t.technologies ?? '') && !/\bSTIG\b|Security Technical Implementation Guide/i.test(t.displayName ?? '');

/** The active baseline templates of the tenant, for the picker. All of them are for Windows. */
export async function loadTemplates(graph: Graph, cache: TenantCache, cacheHours: number): Promise<BaselineTemplate[]> {
  const hit = await cache.getFresh<BaselineTemplate[]>('baselines', cacheHours * HOUR);
  if (hit) return hit;
  const list = (await readAll<RawTemplate>(graph, `${TEMPLATES}?$filter=${ACTIVE_BASELINES}&$select=id,displayName,displayVersion,technologies,settingTemplateCount`))
    .filter((t) => isBaseline(t) || isAudit(t))
    .map((t) => ({ id: t.id, name: t.displayName ?? t.id, version: t.displayVersion ?? '', settings: t.settingTemplateCount ?? 0, ...(isBaseline(t) ? {} : { audit: true as const }) }))
    .sort(byName);
  await cache.put('baselines', list);
  return list;
}

/** "l1-1.2" in Graph: the level, then the number of the recommendation. */
function auditRule(t: SettingTemplate['settingInstanceTemplate']): AuditRule {
  const m = t.auditRuleInformation?.auditRuleMetadata ?? {};
  return { id: String(m.ruleId ?? '').replace(/^[a-z]+\d*-/i, ''), level: String(m.ruleSeverity ?? ''), name: String(m.ruleName ?? '') };
}
const PAGE = 25_000;
const WINDOWS_SETTINGS = encodeURIComponent("applicability/platform has 'windows10' and applicability/technologies has 'mdm'");
/**
 * Every Windows setting by id and name, so a title finds its setting and a name of two settings is seen as such. With a
 * smaller page Graph returns that many and no next link (live check), so the list is checked against its own total.
 */
async function loadIndex(graph: Graph): Promise<IndexEntry[]> {
  let total: number | undefined;
  const index = await readAll<IndexEntry>(graph, `/deviceManagement/configurationSettings?$filter=${WINDOWS_SETTINGS}&$select=id,displayName,rootDefinitionId,categoryId,baseUri,offsetUri&$top=${PAGE}&$count=true`, (n) => { total = n; });
  if (total !== undefined && index.length < total) throw new Error(`Graph returned ${index.length} of ${total} setting names.`);
  if (total === undefined && index.length % 1000 === 0) throw new Error(`Graph returned ${index.length} setting names; the list may be cut off.`);
  return index;
}

/** The settings of one template, read once it is picked and cached in their compact form (a template is 2 MB in Graph). */
export async function loadTemplateItems(graph: Graph, cache: TenantCache, cacheHours: number, template: BaselineTemplate, categories: Record<string, Category>): Promise<BaselineItem[]> {
  const key = `baseline:${template.id}`;
  const hit = await cache.getFresh<BaselineItem[]>(key, cacheHours * HOUR);
  if (hit) return hit;
  const settings = await readAll<SettingTemplate>(graph, `${TEMPLATES}/${template.id}/settingTemplates${template.audit ? '' : '?$expand=settingDefinitions'}`);
  // A setting missing from the list would silently not be compared.
  if (settings.length < template.settings) throw new Error(`Graph returned ${settings.length} of ${template.settings} settings of the template.`);
  const cats = { ...categories };
  const need = (ids: (string | null | undefined)[]) => addCategories(graph, [...new Set(ids.filter((id): id is string => !!id))], cats);
  let items: BaselineItem[];
  if (template.audit) {
    const rules = settings.map((s) => auditRule(s.settingInstanceTemplate));
    const index = await loadIndex(graph);
    const used = new Set(titleItems(rules, index, {}).map((i) => i.id));
    await need(index.filter((d) => used.has(d.id)).map((d) => d.categoryId));
    items = titleItems(rules, index, cats);
  } else {
    await need(settings.flatMap((s) => s.settingDefinitions ?? []).map((d) => d.categoryId));
    items = baselineItems(settings, cats);
  }
  await cache.put(key, items);
  return items;
}
