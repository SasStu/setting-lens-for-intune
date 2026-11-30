import { TEMPLATE_ROOTS } from './constants';
import type { Setting } from './types';

export interface Counts { settings: number; conflicts: number; errors: number; notReported: number; gaps: number }
/** `alias` marks the second place of a setting (Setting.alsoUnder); it counts in its category but not in the total. */
export interface TreeSetting { kind: 'setting'; setting: Setting; children: TreeSetting[]; alias?: boolean }
export interface TreeCategory { kind: 'category'; id: string; name: string; children: TreeNode[]; counts: Counts }
export type TreeNode = TreeCategory | TreeSetting;

/** Case-insensitive ordinal comparison; matches the Settings Catalog picker. */
export function byName(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Stable id of a category node; the panel uses it to expand a path. */
export const categoryId = (path: string[]) => `cat:${JSON.stringify(path)}`;

const emptyCounts = (): Counts => ({ settings: 0, conflicts: 0, errors: 0, notReported: 0, gaps: 0 });
function add(into: Counts, c: Counts): void {
  into.settings += c.settings;
  into.conflicts += c.conflicts;
  into.errors += c.errors;
  into.notReported += c.notReported;
  into.gaps += c.gaps;
}
const settingOrder = (a: TreeSetting, b: TreeSetting) => byName(a.setting.displayName, b.setting.displayName) || byName(a.setting.key, b.setting.key);

function tally(s: Setting, counts: Counts): void {
  counts.settings++;
  if (s.outcome === 'Conflict') counts.conflicts++;
  if (s.reported === 'Error') counts.errors++;
  if (s.reported === 'NotReported') counts.notReported++;
  if (s.sources.some((x) => x.resolutionGap)) counts.gaps++;
}

function finishSetting(node: TreeSetting, counts: Counts): void {
  tally(node.setting, counts);
  node.children.sort(settingOrder);
  for (const c of node.children) finishSetting(c, counts);
}

function finishCategory(cat: TreeCategory): void {
  const cats = cat.children.filter((c): c is TreeCategory => c.kind === 'category').sort((a, b) => byName(a.name, b.name));
  const sets = cat.children.filter((c): c is TreeSetting => c.kind === 'setting').sort(settingOrder);
  cat.children = [...cats, ...sets];
  cat.counts = emptyCounts();
  for (const c of cats) { finishCategory(c); add(cat.counts, c.counts); }
  for (const s of sets) finishSetting(s, cat.counts);
}

export function buildTree(settings: Setting[]): TreeCategory[] {
  const roots = new Map<string, TreeCategory>();
  const byId = new Map<string, TreeCategory>();
  const category = (path: string[]): TreeCategory => {
    let parent: TreeCategory | null = null;
    for (let i = 0; i < path.length; i++) {
      const id = categoryId(path.slice(0, i + 1));
      let node = byId.get(id);
      if (!node) {
        node = { kind: 'category', id, name: path[i], children: [], counts: emptyCounts() };
        byId.set(id, node);
        if (parent) parent.children.push(node);
        else roots.set(path[i], node);
      }
      parent = node;
    }
    return parent as TreeCategory;
  };
  const nodes = new Map<string, TreeSetting>(settings.map((s) => [s.key, { kind: 'setting', setting: s, children: [] }]));
  for (const s of settings) {
    const node = nodes.get(s.key) as TreeSetting;
    const parent = s.parentKey ? nodes.get(s.parentKey) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else category(s.categoryPath.length ? s.categoryPath : ['Uncategorized']).children.push(node);
    if (s.alsoUnder?.length) category(s.alsoUnder).children.push({ kind: 'setting', setting: s, children: [], alias: true });
  }
  const ordered = [...roots.values()].filter((r) => !TEMPLATE_ROOTS.includes(r.name)).sort((a, b) => byName(a.name, b.name));
  for (const name of TEMPLATE_ROOTS) {
    const r = roots.get(name);
    if (r) ordered.push(r);
  }
  for (const r of ordered) finishCategory(r);
  return ordered;
}

/** Every setting once: second places (aliases) are left out. */
export function totalCounts(roots: TreeCategory[]): Counts {
  const c = emptyCounts();
  const walkSetting = (n: TreeSetting) => { tally(n.setting, c); n.children.forEach(walkSetting); };
  const walk = (n: TreeNode) => { if (n.kind === 'category') n.children.forEach(walk); else if (!n.alias) walkSetting(n); };
  roots.forEach(walk);
  return c;
}

/** Ids of every category in the tree, for "Expand all" and "Collapse all". */
export function categoryIds(roots: TreeCategory[]): string[] {
  const ids: string[] = [];
  const walk = (c: TreeCategory) => { ids.push(c.id); for (const n of c.children) if (n.kind === 'category') walk(n); };
  roots.forEach(walk);
  return ids;
}

/** Panel id of a tree node: the category id, or set:<key> for a setting. */
export const nodeId = (n: TreeNode) => (n.kind === 'category' ? n.id : `set:${n.setting.key}`);

/**
 * Ids below the node `id` that have no siblings: while a node has exactly one child, that child is part of the chain.
 * Opening the node opens the chain too, so a lone setting shows its profiles in one click.
 */
export function singleChildChain(roots: TreeCategory[], id: string): string[] {
  const find = (nodes: TreeNode[]): TreeNode | undefined => {
    for (const n of nodes) {
      if (nodeId(n) === id) return n;
      const hit = find(n.children);
      if (hit) return hit;
    }
    return undefined;
  };
  const chain: string[] = [];
  for (let n = find(roots); n && n.children.length === 1; ) {
    n = n.children[0];
    chain.push(nodeId(n));
  }
  return chain;
}
