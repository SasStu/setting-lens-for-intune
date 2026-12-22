// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyFilter } from '../../src/core/filter';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter, type ExportScope } from '../../src/export/report';
import type { ViewState } from '../../src/panel/state';
import { mixed, ready } from './cases';

const NOW = new Date('2026-11-28T10:00:00Z');
const settings = (s: ViewState, scope: ExportScope) => buildReport(s, NOW, scope).settings.flatMap((g) => g.settings);
const byName = (s: ViewState, scope: ExportScope, name: string) => settings(s, scope).find((x) => x.name === name);
const counter = (s: ViewState, scope: ExportScope, label: string) => buildReport(s, NOW, scope).counters.find((c) => c.label === label);

describe('export scope: all', () => {
  it('has every setting whatever the panel filters, and names no panel filter', async () => {
    const s = await mixed({ filter: { ...emptyFilter(), query: 'archive', conflicts: true, hideNotApplicable: true }, profileFilter: { query: 'zip', errors: true } });
    const r = buildReport(s, NOW, 'all');
    expect(settings(s, 'all')).toHaveLength(s.model!.settings.length);
    expect(r.filters).toEqual([]);
    expect(byName(s, 'all', 'Unreported')?.status).toBe('Not reported');
  });
  it('has every assignment, also those no profile reports', async () => {
    const s = await ready({ profileFilter: { query: 'nothing has this name', errors: true } }, true);
    const r = buildReport(s, NOW, 'all');
    const items = (title: string) => r.sections.find((p) => p.title === title)!.items;
    expect(items('Configuration').length + items('Updates').length).toBe(s.model!.profiles.length);
    expect(items('Apps')).toHaveLength(s.sections.apps.data!.items.length);
    expect(r.sections.flatMap((p) => p.items).some((i) => i.flags.includes('unreported') && i.state === 'Not reported')).toBe(true);
  });
  it('counts a conflict between unreported profiles and keeps how it reads while it does not count', async () => {
    const s = await mixed();
    expect(byName(s, 'all', 'Conflict with an unreported profile')).toEqual(expect.objectContaining({ value: 'Conflict', outcome: 'Conflict', own: { value: '90', outcome: 'Single' } }));
    expect(byName(s, 'all', 'Conflict')?.own).toBeNull();
    const c = counter(s, 'all', 'Conflicts')!;
    expect(c.n - c.own!).toBe(3);
    expect(counter(s, 'all', 'Settings')?.own).toBeUndefined();
    const conflicts = buildReport(s, NOW, 'all').issues.find((g) => g.title === 'Conflicts')!.entries;
    expect(conflicts.filter((e) => e.unreportedConflict).map((e) => e.name).sort()).toEqual(['Conflict with an unreported profile', 'Unreported conflict', 'Unreported conflict in error']);
  });
  it('flags what the chips test', async () => {
    const s = await mixed();
    const flags = (name: string) => byName(s, 'all', name)?.flags;
    expect(flags('Plain')).toEqual([]);
    expect(flags('Conflict in error')).toEqual(['conflict', 'multiple', 'error']);
    expect(flags('Unreported conflict')).toEqual(['conflict', 'multiple', 'notReported', 'unreported']);
    expect(flags('Conflict with an unreported profile')).toEqual(['conflict', 'multiple', 'notReported']);
    expect(flags('Twice from one profile')).toEqual([]);
    expect(flags('Not applicable')).toEqual(['notApplicable']);
  });
  it('flags an app in red by its own state or a child row in red', async () => {
    const s = await ready({}, true);
    const items = s.sections.apps.data!.items;
    items[0] = { ...items[0], state: { label: 'Installed', tone: 'ok' }, detail: [{ name: 'Step', value: '', state: { label: 'Failed', tone: 'err' } }] };
    items[1] = { ...items[1], state: { label: 'Not applicable', tone: 'na' }, detail: [], reported: true };
    const apps = buildReport(s, NOW, 'all').sections.find((p) => p.title === 'Apps')!.items;
    expect(apps[0].flags).toEqual(['error']);
    expect(apps[1].flags).toEqual(['notApplicable']);
  });
});

describe('export scope: filtered', () => {
  it('has only what the panel shows and names its filters', async () => {
    const s = await mixed({ filter: { ...emptyFilter(), errors: true } });
    expect(settings(s, 'filtered').every((x) => x.status === 'Error')).toBe(true);
    expect(buildReport(s, NOW, 'filtered').filters).toEqual(['Only errors']);
  });
  it('reads an unreported conflict as the panel does, with no second reading', async () => {
    const off = await mixed();
    expect(byName(off, 'filtered', 'Conflict with an unreported profile')).toEqual(expect.objectContaining({ value: '90', outcome: 'Single', own: null }));
    expect(byName(off, 'filtered', 'Unreported')).toBeUndefined();
    expect(counter(off, 'filtered', 'Conflicts')?.own).toBeUndefined();
    const on = await mixed({ filter: { ...emptyFilter(), showNotReported: true } });
    expect(byName(on, 'filtered', 'Conflict with an unreported profile')).toEqual(expect.objectContaining({ value: 'Conflict', own: null }));
    expect(buildReport(on, NOW, 'filtered').issues.flatMap((g) => g.entries).some((e) => e.unreportedConflict)).toBe(false);
  });
});

describe('what the HTML report opens with', () => {
  it('takes over the panel search and chips for the full download only', async () => {
    const filter = { ...emptyFilter(), query: 'archive', conflicts: true };
    const s = await ready({ filter, profileFilter: { query: 'zip', errors: true } });
    const everything = { ...emptyFilter(), showNotReported: true, baseline: 'any' as const, device: 'any' as const };
    expect(openingFilter(s, 'all', 'html')).toEqual(filter);
    expect(openingFilter(s, 'all', 'pdf')).toEqual(everything);
    expect(openingFilter(s, 'filtered', 'html')).toEqual(everything);
    expect(openingFilter(s, 'filtered', 'pdf')).toEqual(everything);
  });
});

describe('Markdown and CSV follow the scope', () => {
  it('Markdown: everything, or the filtered view with its Filters line', async () => {
    const s = await mixed({ filter: { ...emptyFilter(), errors: true } });
    const all = toMarkdown(buildReport(s, NOW, 'all'));
    expect(all).toContain('**Unreported** ');
    expect(all).not.toContain('Filters: ');
    const filtered = toMarkdown(buildReport(s, NOW, 'filtered'));
    expect(filtered).not.toContain('**Unreported** ');
    expect(filtered).toContain('Filters: Only errors');
  });
  it('CSV: everything, or the filtered view', async () => {
    const s = await mixed({ filter: { ...emptyFilter(), query: 'Unreported conflict', showNotReported: true } });
    const lines = (scope: ExportScope) => exportCsv(s, scope).split('\r\n').slice(1);
    expect(lines('all')).toHaveLength(s.model!.settings.length);
    expect(lines('all').find((l) => l.includes('Conflict with an unreported profile'))).toContain(',Conflict: 90 | 30,Conflict,Not reported,');
    // As the panel shows them: with Show not reported on, a conflict between unreported profiles is a conflict.
    expect(lines('filtered')).toHaveLength(2);
    expect(lines('filtered').every((l) => /,Conflict: [^,]+ \| [^,]+,Conflict,/.test(l))).toBe(true);
  });
  it('CSV: a nested setting keeps its parent path when the parent is filtered out', async () => {
    const s = await mixed({ filter: { ...emptyFilter(), query: 'nested' } });
    expect(exportCsv(s, 'filtered')).toContain('Plain > Nested');
  });
});
