// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildTree, byName, categoryId, categoryIds, singleChildChain, totalCounts, type TreeCategory, type TreeSetting } from '../src/core/tree';
import { buildModel } from '../src/core/model';
import type { Setting } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { ADMX_ROOT, APP_PREFS_ROOT, CUSTOM_ROOT, INTENT_ROOT, LEGACY_ROOT, MOBILECONFIG_ROOT, TEMPLATE_ROOTS, UPDATES_ROOT } from '../src/core/constants';

const tree = async () => buildTree((await buildModel(await fixtureRaw())).settings);

describe('byName', () => {
  it('sorts case-insensitively like the picker', () => {
    expect(['BITS', 'BitLocker', 'Bluetooth', 'Accounts', 'Above Lock'].sort(byName)).toEqual(['Above Lock', 'Accounts', 'BitLocker', 'BITS', 'Bluetooth']);
  });
});

describe('buildTree', () => {
  it('sorts roots and puts the template profiles root last', async () => {
    expect((await tree()).map((r) => r.name)).toEqual(['BitLocker', 'BITS', 'Defender', 'Microsoft Edge', ADMX_ROOT]);
  });
  it('nests child settings under their parent', async () => {
    const bitlocker = (await tree())[0];
    const parent = bitlocker.children[0] as TreeSetting;
    expect(parent.setting.displayName).toBe('Require Device Encryption');
    expect(parent.children.map((c) => c.setting.displayName)).toEqual(['Recovery Key']);
    expect(bitlocker.children).toHaveLength(1);
  });
  it('nests categories and builds stable ids', async () => {
    const edge = (await tree())[3];
    const startup = edge.children[0] as TreeCategory;
    expect(startup).toMatchObject({ kind: 'category', name: 'Startup', id: 'cat:["Microsoft Edge","Startup"]' });
    expect(startup.children).toHaveLength(2);
  });
  it('counts issues per category and in total', async () => {
    const roots = await tree();
    expect(roots[2].counts).toEqual({ settings: 1, conflicts: 1, errors: 1, notReported: 0, gaps: 0 });
    expect(totalCounts(roots)).toEqual({ settings: 7, conflicts: 1, errors: 1, notReported: 2, gaps: 1 });
  });
});

describe('second place', () => {
  const setting = (key: string, categoryPath: string[], alsoUnder?: string[]): Setting => ({
    key, parentKey: null, scope: 'device', displayName: key, categoryPath, outcome: 'Conflict', reported: 'Succeeded', effectiveValue: 'Conflict', sources: [],
    ...(alsoUnder ? { alsoUnder } : {}),
  });
  it('lists a setting in its second place too but counts it once in total', () => {
    const roots = buildTree([setting('a', ['Start'], [CUSTOM_ROOT, 'Start']), setting('b', [CUSTOM_ROOT, 'Other'])]);
    expect(roots.map((r) => r.name)).toEqual(['Start', CUSTOM_ROOT]);
    const custom = roots[1];
    const start = custom.children.find((c) => c.kind === 'category' && c.name === 'Start') as TreeCategory;
    expect(start.children).toEqual([expect.objectContaining({ kind: 'setting', alias: true })]);
    expect((start.children[0] as TreeSetting).setting.key).toBe('a');
    expect(custom.counts).toMatchObject({ settings: 2, conflicts: 2 });
    expect(totalCounts(roots)).toMatchObject({ settings: 2, conflicts: 2 });
  });
});

describe('categoryIds', () => {
  it('lists every category at every level', () => {
    const s = (key: string, categoryPath: string[]) => ({ key, parentKey: null, categoryPath, displayName: key, sources: [] } as unknown as Parameters<typeof buildTree>[0][number]);
    const ids = categoryIds(buildTree([s('a', ['Edge', 'Startup']), s('b', ['BITS'])]));
    expect(ids.sort()).toEqual([categoryId(['BITS']), categoryId(['Edge']), categoryId(['Edge', 'Startup'])].sort());
  });
});

describe('singleChildChain', () => {
  it('follows nodes with a single child down to the last one', async () => {
    const roots = await tree();
    const bitlocker = roots[0];
    const parent = bitlocker.children[0] as TreeSetting;
    expect(singleChildChain(roots, bitlocker.id)).toEqual([`set:${parent.setting.key}`, `set:${parent.children[0].setting.key}`]);
  });
  it('stops at a node with several children', async () => {
    const startup = (await tree())[3].children[0] as TreeCategory;
    expect(singleChildChain(await tree(), startup.id)).toEqual([]);
  });
});

describe('template roots', () => {
  it('puts the template roots after the catalog roots in a fixed order', async () => {
    const names = buildTree((await buildModel(await fixtureRaw({ legacy: true }))).settings).map((r) => r.name);
    const first = names.indexOf(ADMX_ROOT);
    expect(names.slice(first)).toEqual([ADMX_ROOT, CUSTOM_ROOT, LEGACY_ROOT, INTENT_ROOT, UPDATES_ROOT]);
    expect(names.slice(0, first)).toEqual([...names.slice(0, first)].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
  });
});

describe('Apple template roots', () => {
  it('puts the mobileconfig and app preference roots after the Catalog roots, in TEMPLATE_ROOTS order', async () => {
    const ios = buildTree((await buildModel(await fixtureRaw({ platform: 'ios' }))).settings).map((r) => r.name);
    const i = ios.indexOf(MOBILECONFIG_ROOT);
    expect(i).toBeGreaterThan(0);
    expect(ios.indexOf(LEGACY_ROOT)).toBeGreaterThan(i);
    expect(ios.slice(0, i).every((n) => !TEMPLATE_ROOTS.includes(n))).toBe(true);
    const mac = buildTree((await buildModel(await fixtureRaw({ platform: 'macos' }))).settings).map((r) => r.name);
    expect(mac.indexOf(APP_PREFS_ROOT)).toBeLessThan(mac.indexOf(LEGACY_ROOT));
    expect(mac.indexOf(APP_PREFS_ROOT)).toBeGreaterThan(0);
  });
});
