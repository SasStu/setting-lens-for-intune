// @vitest-environment jsdom
// The report's chips must keep the rules of the panel's: same rows for every combination, on the same settings.
import { describe, expect, it } from 'vitest';
import { filterItems } from '../../src/assign/filter';
import { sectionSettings } from '../../src/assign/sections';
import { emptyFilter, filterProfiles, filterSettings, withUnreportedConflicts, type FilterState } from '../../src/core/filter';
import { buildTree, totalCounts } from '../../src/core/tree';
import { toHtml } from '../../src/export/html';
import { buildReport } from '../../src/export/report';
import { mixed } from './cases';
import { chip, load, pressed, reading, search, visible } from './load';

const CHIPS = ['conflicts', 'multipleProfiles', 'errors', 'notReported', 'hideNotApplicable', 'showNotReported'] as const;
// All 64, each one chip away from the one before (Gray code), so a step is one click.
const combinations = Array.from({ length: 64 }, (_, n) => CHIPS.filter((_key, i) => ((n ^ (n >> 1)) >> i) & 1));
const choose = (on: readonly string[]) => CHIPS.forEach((key) => { if (pressed(key) !== on.includes(key)) chip(key).click(); });

describe('the report filters like the panel', () => {
  it('shows the same settings, values and conflict counts for all 64 chip combinations, with and without a search', async () => {
    const s = await mixed();
    const r = buildReport(s, new Date('2026-11-28T10:00:00Z'), 'all');
    load(toHtml(r));
    const keys = r.settings.flatMap((g) => g.settings).map((x) => x.key);
    const rows = [...document.querySelectorAll('[data-part="settings"] details.node')];
    expect(rows).toHaveLength(keys.length);
    const all = [...s.model!.settings, ...sectionSettings(s.sections)];
    const seen = new Set<number>();
    for (const q of ['', 'conflict', 'contoso b', '90', 'nested', 'device']) {
      choose(combinations[0]);
      search(q);
      for (const on of combinations) {
        const f: FilterState = { ...emptyFilter(), query: q, ...Object.fromEntries(on.map((key) => [key, true])) };
        choose(on);
        const expected = withUnreportedConflicts(all, f);
        const want = filterSettings(expected, f);
        const at = `${q || 'no search'}: ${on.join(', ') || 'no chip'}`;
        const shown = rows.flatMap((row, i) => (visible(row) ? [{ key: keys[i], value: reading(row.querySelector('summary .value')) }] : []));
        expect(shown.map((x) => x.key).sort(), at).toEqual(want.map((x) => x.key).sort());
        for (const x of shown) expect(x.value, at).toBe(want.find((w) => w.key === x.key)!.effectiveValue);
        expect(reading(document.querySelector('[data-switch="conflicts"]')), at).toBe(`${totalCounts(buildTree(expected)).conflicts}Conflicts`);
        seen.add(want.length);
      }
    }
    // The cases must tell the combinations apart, or the test proves nothing.
    expect(seen.size).toBeGreaterThan(10);
  }, 30_000);

  it('shows the same assignments for Errors and Show not reported', async () => {
    const s = await mixed({}, true);
    load(toHtml(buildReport(s, new Date('2026-11-28T10:00:00Z'), 'all')));
    const names = () => [...document.querySelectorAll('[data-part="assignments"] details.node')].filter(visible).map((x) => x.querySelector('.name')!.textContent).sort();
    for (const errors of [false, true]) {
      for (const showNotReported of [false, true]) {
        choose([...(errors ? ['errors'] : []), ...(showNotReported ? ['showNotReported'] : [])]);
        const f = { query: '', errors, showNotReported };
        const want = [...filterProfiles(s.model!.profiles, f), ...filterItems(s.sections.apps.data!.items, f)].map((x) => x.name).sort();
        expect(names(), JSON.stringify(f)).toEqual(want);
      }
    }
  });
});
