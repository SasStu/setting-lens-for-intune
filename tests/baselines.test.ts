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
  it('lists the active Microsoft baselines by name, all pages', async () => {
    const g = graph({
      configurationPolicyTemplates: { value: [raw('b', 'Zeta baseline')], '@odata.nextLink': 'https://graph.microsoft.com/beta/next' },
      next: { value: [raw('a', 'Alpha baseline')] },
    });
    expect(await loadTemplates(g, cache(), HOURS)).toEqual([
      { id: 'a', name: 'Alpha baseline', version: 'Version 2', settings: 2 }, { id: 'b', name: 'Zeta baseline', version: 'Version 2', settings: 2 },
    ]);
    const url = decodeURIComponent(g.calls.mock.calls[0][0]);
    expect(url).toContain("templateFamily eq 'baseline' and lifecycleState eq 'active'");
    expect(url).toContain('$select=');
  });
  it('marks audit templates and leaves the STIG one out', async () => {
    const audit = (id: string, name: string) => raw(id, name, { technologies: 'extensibility' });
    const g = graph({ configurationPolicyTemplates: { value: [audit('a1', 'Contoso Audit'), audit('a2', 'Contoso STIG Audit'), audit('a3', 'Security Technical Implementation Guide'), raw('x', 'Odd', { technologies: 'none' })] } });
    expect(await loadTemplates(g, cache(), HOURS)).toEqual([{ id: 'a1', name: 'Contoso Audit', version: 'Version 2', settings: 2, audit: true }]);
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

describe('loadTemplateItems for an audit template', () => {
  const A: BaselineTemplate = { id: 't2', name: 'Contoso Audit', version: 'Version 1', settings: 2, audit: true };
  const rule = (ruleId: string, ruleName: string, ruleSeverity = 'L1') => ({ settingInstanceTemplate: {
    '@odata.type': `${T}ChoiceSettingInstanceTemplate`, settingDefinitionId: 'audit', choiceSettingValueTemplate: { defaultValue: { settingDefinitionOptionId: 'every_24_hours', children: [] } },
    auditRuleInformation: { auditRuleMetadata: { ruleId, ruleName, ruleSeverity, ruleDescription: 'a long text the panel does not need' } },
  } });
  const rules = { value: [rule('l1-0.2', "Ensure 'Contoso Mode' is set to 'Enabled'"), rule('bl-3', "Ensure 'Contoso Service' is set to 'Disabled'", 'BL')] };
  const names = [{ id: 'device_mode', displayName: 'Contoso Mode', rootDefinitionId: 'device_mode', categoryId: 'c1', baseUri: './Device/Contoso', offsetUri: '/Mode' }, { id: 'device_rest', displayName: 'Contoso Rest', rootDefinitionId: 'device_rest', categoryId: 'c9' }];
  const answers = (patch: object = {}) => ({ settingTemplates: rules, configurationSettings: { value: names, '@odata.count': 2, ...patch } });

  it('finds the settings by name, reads only the categories it needs and keeps no description', async () => {
    const store = new MemoryStore();
    const g = graph(answers());
    const items = await loadTemplateItems(g, new TenantCache(store, 'tenant'), HOURS, A, CATS);
    expect(items).toMatchObject([
      { id: 'device_mode', category: ['Contoso'], recommended: 'Enabled', uri: 'device/contoso/mode', rule: { id: '0.2', level: 'L1' } },
      { id: '', name: 'Contoso Service', recommended: 'Disabled', rule: { id: '3', level: 'BL' } },
    ]);
    const kept = JSON.stringify(await Promise.all((await store.keys()).map((k) => store.get(k))));
    for (const gone of ['long text', 'every_24_hours', 'Contoso Rest']) expect(kept).not.toContain(gone);
    const urls = g.calls.mock.calls.map(([p]) => decodeURIComponent(p));
    expect(urls[0]).not.toContain('$expand');
    expect(urls.find((u) => u.includes('configurationSettings'))).toMatch(/\$filter=applicability\/platform has 'windows10' and applicability\/technologies has 'mdm'&\$select=id,displayName,rootDefinitionId,categoryId,baseUri,offsetUri&\$top=25000&\$count=true/);
    expect(urls.some((u) => u.includes('configurationCategories'))).toBe(false);
  });
  it('reads the names in pages too', async () => {
    const g = graph({ ...answers({ value: [names[1]], '@odata.nextLink': 'https://graph.microsoft.com/beta/more' }), more: { value: [names[0]] } });
    expect((await loadTemplateItems(g, cache(), HOURS, A, CATS))[0].id).toBe('device_mode');
  });
  it('refuses a cut-off list of names: a missing name would read as no setting', async () => {
    await expect(loadTemplateItems(graph(answers({ '@odata.count': 15403 })), cache(), HOURS, A, CATS)).rejects.toThrow('2 of 15403');
    const round = Array.from({ length: 1000 }, (_, i) => ({ ...names[1], id: `device_${i}` }));
    await expect(loadTemplateItems(graph(answers({ value: round, '@odata.count': undefined })), cache(), HOURS, A, CATS)).rejects.toThrow('may be cut off');
  });
});
