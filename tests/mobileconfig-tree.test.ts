// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { toCsv } from '../src/core/csv';
import { buildTree, categoryIds, type TreeNode, type TreeSetting } from '../src/core/tree';
import { initialState, noActions, toggleNode } from '../src/panel/state';
import { render } from '../src/panel/view';
import { fixtureRaw } from '../src/dev/fixture';

const find = (nodes: TreeNode[], name: string): TreeSetting | undefined => {
  for (const n of nodes) {
    if (n.kind === 'setting' && n.setting.displayName === name) return n;
    const hit = find(n.children, name);
    if (hit) return hit;
  }
  return undefined;
};

describe('arrays of dictionaries in a mobileconfig payload', () => {
  it('keep the keys of each item as its children in the Settings tree', async () => {
    const m = await buildModel(await fixtureRaw({ platform: 'macos' }));
    const rules = find(buildTree(m.settings), 'Rules');
    expect(rules?.children.map((c) => c.setting.displayName)).toEqual(['Item 1', 'Item 2']);
    expect(rules?.children[0].children.map((c) => [c.setting.displayName, c.setting.effectiveValue])).toEqual([
      ['Comment', 'Contoso agent'], ['RuleType', 'TeamIdentifier'], ['RuleValue', 'CONTOSO01'],
    ]);
    expect(rules?.children[1].children.map((c) => c.setting.displayName)).toEqual(['RuleType', 'RuleValue', 'TeamIdentifier']);
  });
});

describe('nested mobileconfig keys in the panel and the CSV', () => {
  const setup = async () => {
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app') as HTMLElement;
    const s = { ...initialState(), phase: 'ready' as const, model: await buildModel(await fixtureRaw({ platform: 'macos' })) };
    for (const id of categoryIds(buildTree(s.model.settings))) s.expanded.add(id);
    const a = { ...noActions(), toggle: (id: string) => { toggleNode(s, id); render(root, s, a); } };
    render(root, s, a);
    const row = (name: string) => [...root.querySelectorAll<HTMLButtonElement>('button.row.set')].find((b) => b.querySelector('.name')?.textContent === name);
    return { s, row };
  };
  it('marks settings that open to children with a chevron, and keeps names aligned with a spacer', async () => {
    const { row } = await setup();
    expect(row('Rules')?.querySelector('.twisty svg')).not.toBeNull();
    row('Rules')?.click();
    expect(row('Item 1')?.querySelector('.twisty svg')).not.toBeNull();
    row('Item 1')?.click();
    expect(row('RuleType')?.querySelector('.twisty')).toBeNull();
  });
  it('opens an item to show its keys', async () => {
    const { row } = await setup();
    row('Rules')?.click();
    row('Item 1')?.click();
    expect(row('RuleType')?.querySelector('.value')?.textContent).toBe('TeamIdentifier');
    expect(row('Comment')?.querySelector('.value')?.textContent).toBe('Contoso agent');
  });
  it('names nested keys by their path in the CSV', async () => {
    const m = await buildModel(await fixtureRaw({ platform: 'macos' }));
    const csv = toCsv(m.settings);
    expect(csv).toContain('Rules > Item 1 > RuleType');
    expect(csv).toContain('Rules > Item 2 > TeamIdentifier');
  });
});
