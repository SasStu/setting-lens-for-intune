// @vitest-environment jsdom
// "Compare with template" in the exports: the same labels, values and filter as the panel.
import { describe, expect, it } from 'vitest';
import { withUnreportedConflicts, type FilterState, filterSettings } from '../../src/core/filter';
import { fixtureTemplate, fixtureTemplateItems } from '../../src/dev/template';
import { toHtml } from '../../src/export/html';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter, type ExportScope } from '../../src/export/report';
import { COMPARE_NOTE } from '../../src/panel/labels';
import type { ViewState } from '../../src/panel/state';
import { comparison } from '../../src/panel/template';
import { mixed, ready } from './cases';
import { chip, load, pressed, search, visible } from './load';

const NOW = new Date('2026-11-28T10:00:00Z');
const pick = (s: ViewState): ViewState => { s.template = { list: [fixtureTemplate], picked: fixtureTemplate.id, items: fixtureTemplateItems({}), message: '' }; return s; };
/** The mixed device; its made-up cases are in the template too: some the same, some different, one for the user. */
async function compared(): Promise<ViewState> {
  const s = pick(await mixed());
  const cases = s.model!.settings.filter((x) => x.key.startsWith('case/'));
  const value = (name: string) => ({ Plain: 'On', 'Not applicable': 'Off', Unreported: 'On', 'Twice from one profile': null } as Record<string, string | null>)[name];
  for (const c of cases) {
    c.definitionId = c.key;
    s.template.items!.push({ id: c.key, parentId: null, name: c.displayName, category: ['Cases'], recommended: '90', expected: value(c.displayName) === null ? null : { kind: 'value', value: value(c.displayName) ?? '90' } });
  }
  for (const c of cases) for (const x of c.sources) x.values = [x.rawValue = x.displayValue];
  return s;
}
const report = (s: ViewState, scope: ExportScope = 'all') => buildReport(s, NOW, scope);
const html = (s: ViewState, scope: ExportScope, kind: 'html' | 'pdf') => toHtml(report(s, scope), openingFilter(s, scope, kind));
const group = (key: string) => document.querySelector<HTMLButtonElement>(`[data-baseline="${key}"]`)!;
const rows = () => [...document.querySelectorAll('[data-part="settings"] details.node')];
/** The label a reader sees: a conflict between unreported profiles has one per reading. */
const labelOf = (row: Element) => {
  const hidden = document.documentElement.getAttribute('data-unreported-conflicts') === 'off' ? 'uc-on' : 'uc-off';
  return [...row.querySelectorAll('.match')].find((m) => !m.classList.contains(hidden))?.textContent ?? '';
};
const names = () => rows().filter(visible).map((r) => r.querySelector('.name')!.textContent);

describe('report with a template', () => {
  it('names the template and version, the counts and what it is', async () => {
    const r = report(pick(await ready()));
    expect(r.template).toMatchObject({ name: 'Contoso template for Windows, Version 2', counts: { same: 1, different: 2, notSet: 3, manual: 2 } });
    expect(r.counters.find((c) => c.label === 'Settings')?.n).toBe(report(await ready()).counters.find((c) => c.label === 'Settings')?.n);
  });
  it('has the settings no profile sets in the full report; the filtered one holds what the panel shows', async () => {
    const s = pick(await ready());
    const listed = (scope: ExportScope) => report(s, scope).settings.flatMap((g) => g.settings).filter((x) => x.match?.label === 'Not set by Intune').map((x) => x.name);
    expect(listed('all')).toEqual(['Contoso Sign-in Notice', 'Contoso Cloud Check', 'Contoso Cloud Check > Wait in seconds']);
    expect(listed('filtered')).toEqual([]);
    s.filter.baseline = 'notSet';
    expect(listed('filtered')).toHaveLength(3);
    expect(report(s, 'filtered').filters).toContain('Template: Not set');
    expect(report(s, 'all').filters).toEqual([]);
  });
  it('says when the picked template is not there', async () => {
    const s = pick(await ready());
    s.template.items = null;
    const r = report(s);
    expect([r.template, r.incomplete.at(-1)]).toEqual([null, 'Contoso template for Windows, Version 2 was picked but not loaded, so nothing is compared with it.']);
  });
  it('is unchanged without a template', async () => {
    const s = await ready();
    s.template.list = [fixtureTemplate];
    const r = report(s);
    expect(r.template).toBeNull();
    expect(JSON.stringify(r.settings)).not.toContain('Contoso Cloud Check');
    for (const text of [toMarkdown(r), exportCsv(s, 'all')]) expect(text).not.toMatch(/template\b.*(Same|Different)|Recommended|Comparison/);
    load(toHtml(r));
    expect([document.querySelectorAll('[data-baseline]').length, document.body.textContent?.includes(COMPARE_NOTE)]).toEqual([0, false]);
    expect(exportCsv(s, 'all').split('\r\n')[0]).toBe('Scope,Category,Setting,Value,Outcome,Status,Profiles');
  });
});

describe('Markdown and CSV with a template', () => {
  it('Markdown: name, counts, and a column with label and recommended value', async () => {
    const text = toMarkdown(report(pick(await ready())));
    expect(text).toContain('Compared with Contoso template for Windows, Version 2. Same as template 1, Different from template 2, Not set by Intune 3, Compare manually 2.');
    expect(text).toContain(COMPARE_NOTE);
    expect(text).toContain('| Setting | Value | Outcome | Status | Assignment | Template |');
    expect(text).toMatch(/\*\*Bandwidth Throttling Start Time\*\* .*\| Different from template\. Recommended: 9 \|/);
    expect(text).toMatch(/\*\*Contoso Sign-in Notice\*\* \(device\) \|  \|  \|  \|  \| Not set by Intune\. Recommended: On \|/);
    // Each table row has as many cells as its head.
    const tables = text.split('\n').filter((l) => l.startsWith('|'));
    expect(new Set(tables.slice(0, 4).map((l) => l.split(' | ').length)).size).toBe(1);
  });
  it('CSV: label, recommended value, template name and version', async () => {
    const lines = exportCsv(pick(await ready()), 'all').split('\r\n');
    expect(lines[0]).toBe('Scope,Category,Setting,Value,Outcome,Status,Profiles,Comparison,Recommended,Template');
    expect(lines.find((l) => l.includes('Bandwidth'))).toMatch(/,Different from template,9,"Contoso template for Windows, Version 2"$/);
    expect(lines.find((l) => l.includes('Wait in seconds'))).toMatch(/^device,[^,]+,Contoso Cloud Check > Wait in seconds,,,,,Not set by Intune,50,/);
    expect(lines.filter((l) => l.endsWith(',,,')).length).toBeGreaterThan(0);
  });
});

describe('HTML report with a template', () => {
  it('shows label and recommended value, per profile when there are several', async () => {
    load(html(pick(await ready()), 'all', 'html'));
    const row = rows().find((r) => r.querySelector('.name')?.textContent?.startsWith('Allow Archive Scanning'))!;
    expect(row.querySelector('.match')?.textContent).toBe('Different from template. Recommended: Allowed');
    expect([...row.querySelectorAll('.source dd')].map((d) => d.textContent)).toEqual(expect.arrayContaining(['Same as template', 'Different from template']));
    expect(document.querySelector('header')?.textContent).toContain('Compared with Contoso template for Windows, Version 2.');
  });
  it('a setting no profile sets has no status or outcome of its own', async () => {
    const s = pick(await ready());
    s.filter.baseline = 'notSet';
    load(html(s, 'all', 'html'));
    const row = rows().find((r) => r.querySelector('.name')?.textContent === 'Contoso Sign-in Notice')!;
    expect([visible(row), row.querySelector('.st, .sources'), /Single|unavailable/.test(row.textContent ?? '')]).toEqual([true, null, false]);
  });
  it('opens on the panel filter; a print and the filtered report show all they hold', async () => {
    const s = pick(await ready());
    load(html(s, 'all', 'html'));
    expect([group('all').getAttribute('aria-pressed'), names().includes('Contoso Sign-in Notice')]).toEqual(['true', false]);
    load(html(s, 'all', 'pdf'));
    expect(names()).toContain('Contoso Sign-in Notice');
    s.filter.baseline = 'notSet';
    load(html(s, 'all', 'html'));
    expect([group('notSet').getAttribute('aria-pressed'), names().length]).toEqual(['true', 3]);
    expect(document.getElementById('showing')?.textContent).toBe('Filtered in this report: Template: Not set');
    load(html(s, 'filtered', 'html'));
    expect(names()).toHaveLength(3);
  });
  it('filters like the panel, also together with chips and search', async () => {
    const s = await compared();
    const r = report(s);
    load(toHtml(r, openingFilter(s, 'all', 'html')));
    const keys = r.settings.flatMap((g) => g.settings).map((x) => x.key);
    const seen = new Set<number>();
    const chips = [[], ['errors'], ['conflicts'], ['notReported'], ['showNotReported'], ['hideNotApplicable', 'showNotReported']] as const;
    for (const baseline of ['all', 'different', 'notSet', 'manual'] as const) {
      group(baseline).click();
      expect([...document.querySelectorAll('[data-baseline][aria-pressed="true"]')].map((b) => b.getAttribute('data-baseline'))).toEqual([baseline]);
      for (const on of chips) {
        for (const key of ['conflicts', 'errors', 'notReported', 'showNotReported', 'hideNotApplicable']) if (pressed(key) !== (on as readonly string[]).includes(key)) chip(key).click();
        for (const q of ['', 'contoso', '90']) {
          search(q);
          const f: FilterState = { ...s.filter, query: q, baseline, ...Object.fromEntries(on.map((k) => [k, true])) };
          const c = comparison(s, withUnreportedConflicts(s.model!.settings, f))!;
          const want = filterSettings([...c.settings, ...c.rows], f);
          const at = `${baseline} ${on.join('+')} "${q}"`;
          const shown = rows().flatMap((row, i) => (visible(row) ? [[keys[i], labelOf(row)]] : []));
          expect(shown.map((x) => x[0]).sort(), at).toEqual(want.map((x) => x.key).sort());
          for (const [key, label] of shown) expect(label.split('.')[0], `${at} ${key}`).toBe({ same: 'Same as template', different: 'Different from template', notSet: 'Not set by Intune', manual: 'Compare manually', none: '' }[want.find((w) => w.key === key)!.baseline?.label ?? 'none']);
          seen.add(want.length);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(6);
  }, 30_000);
  it('the Settings counter shows all again, and an issue link clears the template filter', async () => {
    const s = pick(await ready());
    load(html(s, 'all', 'html'));
    group('notSet').click();
    document.querySelector<HTMLButtonElement>('[data-switch=""]')!.click();
    expect(group('all').getAttribute('aria-pressed')).toBe('true');
    group('notSet').click();
    document.querySelector<HTMLAnchorElement>('a[data-reveal]')!.click();
    expect(group('all').getAttribute('aria-pressed')).toBe('true');
  });
});
