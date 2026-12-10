import { describe, expect, it, vi } from 'vitest';
import { loadTemplateItems, loadTemplates, type BaselineTemplate } from '../src/collect/baselines';
import { MemoryStore, TenantCache } from '../src/collect/cache';
import { T } from '../src/dev/builders';

const HOURS = 24;
const raw = (id: string, name: string, extra: object = {}) => ({ id, displayName: name, displayVersion: 'Version 2', technologies: 'mdm', platforms: 'windows10', settingTemplateCount: 2, ...extra });
const setting = (n: number, categoryId = 'c1') => ({
  settingInstanceTemplate: { '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: `device_${n}`, simpleSettingValueTemplate: { defaultValue: { constantValue: n } } },
  settingDefinitions: [{ id: `device_${n}`, displayName: `Contoso ${n}`, categoryId, description: 'a long text the panel does not need' }],
});
const T1: BaselineTemplate = { id: 't1', name: 'Contoso baseline', version: 'Version 2', settings: 2 };
const CATS = { c1: { id: 'c1', displayName: 'Contoso', parentCategoryId: null } };
function graph(answers: Record<string, unknown>) {
  const get = vi.fn(async (path: string) => {
    const hit = Object.entries(answers).find(([k]) => path.includes(k));
    if (!hit) throw new Error(`no answer for ${path}`);
    if (hit[1] instanceof Error) throw hit[1];
    return hit[1];
  });
  return { get: get as never, calls: get };
}
const cache = (now = () => 0) => new TenantCache(new MemoryStore(), 'tenant', now);

describe('loadTemplates', () => {
  it('lists the active Microsoft baselines by name, all pages, and leaves audit templates out', async () => {
    const g = graph({
      configurationPolicyTemplates: { value: [raw('b', 'Zeta baseline'), raw('a1', 'Contoso audit', { technologies: 'extensibility' })], '@odata.nextLink': 'https://graph.microsoft.com/beta/next' },
      next: { value: [raw('a', 'Alpha baseline')] },
    });
    expect(await loadTemplates(g, cache(), HOURS)).toEqual([
      { id: 'a', name: 'Alpha baseline', version: 'Version 2', settings: 2 }, { id: 'b', name: 'Zeta baseline', version: 'Version 2', settings: 2 },
    ]);
    const url = decodeURIComponent(g.calls.mock.calls[0][0]);
    expect(url).toContain("templateFamily eq 'baseline' and lifecycleState eq 'active'");
    expect(url).toContain('$select=');
  });
  it('is read once per cache lifetime', async () => {
    let now = 0;
    const c = cache(() => now);
    const g = graph({ configurationPolicyTemplates: { value: [raw('a', 'Alpha')] } });
    await loadTemplates(g, c, HOURS);
    await loadTemplates(g, c, HOURS);
    expect(g.calls).toHaveBeenCalledTimes(1);
    now = (HOURS + 1) * 3_600_000;
    await loadTemplates(g, c, HOURS);
    expect(g.calls).toHaveBeenCalledTimes(2);
  });
});

describe('loadTemplateItems', () => {
  it('follows all pages and keeps only what the comparison needs', async () => {
    const store = new MemoryStore();
    const g = graph({ settingTemplates: { value: [setting(1)], '@odata.nextLink': 'https://graph.microsoft.com/beta/next' }, next: { value: [setting(2)] } });
    const items = await loadTemplateItems(g, new TenantCache(store, 'tenant'), HOURS, T1, CATS);
    expect(items.map((i) => [i.id, i.name, i.category, i.recommended])).toEqual([['device_1', 'Contoso 1', ['Contoso'], '1'], ['device_2', 'Contoso 2', ['Contoso'], '2']]);
    expect(decodeURIComponent(g.calls.mock.calls[0][0])).toMatch(/configurationPolicyTemplates\/t1\/settingTemplates\?\$expand=settingDefinitions/);
    expect(JSON.stringify(await store.get((await store.keys())[0]))).not.toContain('long text');
  });
  it('comes from the cache the second time', async () => {
    const c = cache();
    const g = graph({ settingTemplates: { value: [setting(1), setting(2)] } });
    const first = await loadTemplateItems(g, c, HOURS, T1, CATS);
    expect(await loadTemplateItems(g, c, HOURS, T1, CATS)).toEqual(first);
    expect(g.calls).toHaveBeenCalledTimes(1);
  });
  it('refuses a cut-off answer and does not keep it', async () => {
    const c = cache();
    const g = graph({ settingTemplates: { value: [setting(1)] } });
    await expect(loadTemplateItems(g, c, HOURS, T1, CATS)).rejects.toThrow('1 of 2');
    await expect(loadTemplateItems(g, c, HOURS, T1, CATS)).rejects.toThrow('1 of 2');
    expect(g.calls).toHaveBeenCalledTimes(2);
  });
  it('reads a category the device load did not bring, with its parents; without it the setting is uncategorized', async () => {
    const g = graph({
      settingTemplates: { value: [setting(1, 'c9'), setting(2, 'gone')] },
      'configurationCategories/c9': { id: 'c9', displayName: 'Deep', parentCategoryId: 'c8' }, 'configurationCategories/c8': { id: 'c8', displayName: 'Top', parentCategoryId: null },
      'configurationCategories/gone': new Error('404'),
    });
    expect((await loadTemplateItems(g, cache(), HOURS, T1, CATS)).map((i) => i.category)).toEqual([['Top', 'Deep'], ['Uncategorized']]);
    expect(Object.keys(CATS)).toEqual(['c1']);
  });
});
