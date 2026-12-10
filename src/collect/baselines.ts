import { baselineItems, type BaselineItem, type SettingTemplate } from '../core/baseline';
import type { Category } from '../core/types';
import type { TenantCache } from './cache';
import { addCategories } from './categories';
import type { GraphLike } from './collect';

/** A baseline template of the tenant, named as Microsoft names it. */
export interface BaselineTemplate { id: string; name: string; version: string; /** How many settings Graph says it has. */ settings: number }
type Graph = Pick<GraphLike, 'get'>;
interface RawTemplate { id: string; displayName?: string; displayVersion?: string; technologies?: string; settingTemplateCount?: number }

const HOUR = 3_600_000;
const TEMPLATES = '/deviceManagement/configurationPolicyTemplates';
const ACTIVE_BASELINES = encodeURIComponent("templateFamily eq 'baseline' and lifecycleState eq 'active'");
const byName = (a: BaselineTemplate, b: BaselineTemplate) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en');

async function readAll<T>(graph: Graph, path: string): Promise<T[]> {
  const out: T[] = [];
  for (let next: string | undefined = path; next;) {
    const page: { value: T[]; '@odata.nextLink'?: string } = await graph.get(next);
    out.push(...page.value);
    next = page['@odata.nextLink'];
  }
  return out;
}

/** Microsoft's own baselines: their settings carry ids and values. Audit templates (technology extensibility) have neither. */
const isBaseline = (t: RawTemplate) => /\bmdm\b/.test(t.technologies ?? '');

/** The active baseline templates of the tenant, for the picker. All of them are for Windows. */
export async function loadTemplates(graph: Graph, cache: TenantCache, cacheHours: number): Promise<BaselineTemplate[]> {
  const hit = await cache.getFresh<BaselineTemplate[]>('baselines', cacheHours * HOUR);
  if (hit) return hit;
  const list = (await readAll<RawTemplate>(graph, `${TEMPLATES}?$filter=${ACTIVE_BASELINES}&$select=id,displayName,displayVersion,technologies,settingTemplateCount`))
    .filter(isBaseline)
    .map((t) => ({ id: t.id, name: t.displayName ?? t.id, version: t.displayVersion ?? '', settings: t.settingTemplateCount ?? 0 }))
    .sort(byName);
  await cache.put('baselines', list);
  return list;
}

/** The settings of one template, read once it is picked and cached in their compact form (a template is 2 MB in Graph). */
export async function loadTemplateItems(graph: Graph, cache: TenantCache, cacheHours: number, template: BaselineTemplate, categories: Record<string, Category>): Promise<BaselineItem[]> {
  const key = `baseline:${template.id}`;
  const hit = await cache.getFresh<BaselineItem[]>(key, cacheHours * HOUR);
  if (hit) return hit;
  const settings = await readAll<SettingTemplate>(graph, `${TEMPLATES}/${template.id}/settingTemplates?$expand=settingDefinitions`);
  // A setting missing from the list would silently not be compared.
  if (settings.length < template.settings) throw new Error(`Graph returned ${settings.length} of ${template.settings} settings of the template.`);
  const cats = { ...categories };
  await addCategories(graph, [...new Set(settings.flatMap((s) => s.settingDefinitions ?? []).map((d) => d.categoryId).filter((id): id is string => !!id))], cats);
  const items = baselineItems(settings, cats);
  await cache.put(key, items);
  return items;
}
