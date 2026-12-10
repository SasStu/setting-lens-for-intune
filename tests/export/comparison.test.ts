// @vitest-environment jsdom
// "Only the template comparison": the template's settings with their labels, without the rest of the device report.
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyFilter } from '../../src/core/filter';
import type { Setting } from '../../src/core/types';
import { auditTemplate, auditTemplateItems, fixtureTemplate, fixtureTemplateItems } from '../../src/dev/template';
import { toHtml } from '../../src/export/html';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter, type ExportScope } from '../../src/export/report';
import { COMPARE_NOTE } from '../../src/panel/labels';
import type { ViewState } from '../../src/panel/state';
import { mixed, ready } from './cases';
import { load, search, visible } from './load';

const NOW = new Date('2026-11-28T10:00:00Z');
const picked = (s: ViewState, audit = false): ViewState => {
  const t = audit ? auditTemplate : fixtureTemplate;
  s.template = { list: [fixtureTemplate, auditTemplate], picked: t.id, items: audit ? auditTemplateItems({}) : fixtureTemplateItems({}), message: '' };
  return s;
};
const report = (s: ViewState, scope: ExportScope = 'all') => buildReport(s, NOW, scope, true);
const html = (s: ViewState, scope: ExportScope, kind: 'html' | 'pdf' = 'html') => toHtml(report(s, scope), openingFilter(s, scope, kind, true));
const listed = (s: ViewState, scope: ExportScope = 'all') => report(s, scope).settings.flatMap((g) => g.settings);
const rows = () => [...document.querySelectorAll('details.node')].filter(visible).map((r) => r.querySelector('.name')!.textContent);
const press = (key: string) => document.querySelector<HTMLButtonElement>(`[data-baseline="${key}"]`)!.click();

describe('comparison report', () => {
  let s: ViewState;
  beforeEach(async () => { s = picked(await ready({}, true)); });

  it('holds every setting of the template with its label and nothing else', () => {
    expect(listed(s).map((x) => [x.name, x.match?.label]).sort()).toEqual([
      ['Allow Archive Scanning', 'Different from template'], ['Bandwidth Throttling Start Time', 'Different from template'], ['Contoso Cloud Check > Wait in seconds', 'Not set by Intune'], ['Contoso Cloud Check', 'Not set by Intune'],
      ['Contoso Sign-in Notice', 'Not set by Intune'], ['Require Device Encryption', 'Same as template'], ['Startup page URL', 'Compare manually'], ['Startup page URL', 'Compare manually'],
    ]);
    const r = report(s);
    expect([r.counters, r.sections, r.issues, r.turnedOff, r.filters]).toEqual([[], [], [], [], []]);
    expect(r.template).toMatchObject({ name: 'Contoso template for Windows, Version 2', counts: { same: 1, different: 2, notSet: 3, manual: 2 } });
    expect(r.title).toBe('Setting Lens template comparison: CONTOSO-PC-001');
  });
  it('keeps value, outcome, status and each profile with its own label', () => {
    expect(listed(s).find((x) => x.name === 'Allow Archive Scanning')).toMatchObject({
      value: 'Conflict', outcome: 'Conflict', status: 'Error', match: { recommended: 'Allowed' }, sources: expect.arrayContaining([expect.objectContaining({ value: 'Allowed', match: 'Same as template' }), expect.objectContaining({ value: 'Not allowed', match: 'Different from template' })]),
    });
  });
  it('keeps what could not be read: it can make "Not set by Intune" wrong', () => {
    s.model!.incomplete = ['Contoso profile could not be read.'];
    expect(report(s).incomplete).toEqual(['Contoso profile could not be read.']);
    expect(toMarkdown(report(s))).toContain('- Contoso profile could not be read.');
    load(html(s, 'all'));
    expect(document.body.textContent).toContain('Contoso profile could not be read.');
  });
  it('names a parent that is not in the template only as part of the path', () => {
    s.template.items = s.template.items!.filter((i) => i.name === 'Contoso Cloud Check').map((i): typeof i => ({ ...i, id: 'device_vendor_msft_bitlocker_recoverykey', name: 'Recovery Key', parentId: null }));
    expect(listed(s).map((x) => x.name)).toEqual(['Require Device Encryption > Recovery Key']);
    expect(toMarkdown(report(s))).not.toContain('**Require Device Encryption**');
    expect(exportCsv(s, 'all', true).split('\r\n').slice(1).map((l) => l.split(',')[2])).toEqual(['Require Device Encryption > Recovery Key']);
  });
  it('needs a loaded template', async () => {
    s.template.items = null;
    expect(() => report(s)).toThrow('The template is not loaded.');
    expect(() => exportCsv(s, 'all', true)).toThrow('The template is not loaded.');
  });
});

describe('comparison with "Only what the filters show"', () => {
  let s: ViewState;
  beforeEach(async () => { s = picked(await ready()); });

  it('the search narrows it, set or not; the header names the filter and counts what is listed', () => {
    s.filter = { ...emptyFilter(), query: 'contoso cloud' };
    s.profileFilter = { query: 'x', errors: true };
    const r = report(s, 'filtered');
    expect(r.settings.flatMap((g) => g.settings).map((x) => x.name)).toEqual(['Contoso Cloud Check']);
    expect([r.filters, r.template?.counts]).toEqual([['Search settings: "contoso cloud"'], { same: 0, different: 0, notSet: 1, manual: 0 }]);
  });
  it('"All" is no template filter, and a setting no profile reports is not left out silently', () => {
    expect(listed(s, 'filtered').map((x) => x.name).sort()).toEqual(listed(s).map((x) => x.name).sort());
    expect(listed(s, 'filtered').find((x) => x.name === 'Require Device Encryption')?.status).toBe('Not reported');
  });
  it('a template filter and the chips narrow it', () => {
    s.filter = { ...emptyFilter(), baseline: 'notSet' };
    expect([listed(s, 'filtered').length, report(s, 'filtered').filters]).toEqual([3, ['Template: Not set']]);
    s.filter = { ...emptyFilter(), conflicts: true };
    expect(listed(s, 'filtered').map((x) => x.name)).toEqual(['Allow Archive Scanning']);
    expect(exportCsv(s, 'filtered', true).split('\r\n')).toHaveLength(2);
  });
  it('a filter does not change the comparison without the second checkbox', () => {
    const before = listed(s).length;
    s.filter = { ...emptyFilter(), query: 'cloud', baseline: 'different' };
    expect(listed(s)).toHaveLength(before);
  });
});

describe('comparison as Markdown and CSV', () => {
  it('Markdown: says what it is, no assignments, issues or counters', async () => {
    const text = toMarkdown(report(picked(await ready())));
    expect(text.split('\n')[0]).toBe('# Template comparison: CONTOSO-PC-001');
    expect(text).toContain('Compared with Contoso template for Windows, Version 2. Same as template 1,');
    expect(text).toContain(COMPARE_NOTE);
    expect(text).toContain('## Settings of the template');
    expect(text).not.toMatch(/## Assignments|## Issues|\*\*\d+\*\* Settings|undefined/);
    expect(text).not.toMatch(/\n\n\n/);
  });
  it('CSV: the same columns, only the settings of the template', async () => {
    const s = picked(await ready());
    const [all, only] = [exportCsv(s, 'all').split('\r\n'), exportCsv(s, 'all', true).split('\r\n')];
    expect(only[0]).toBe(all[0]);
    expect(only.slice(1)).toEqual(all.slice(1).filter((l) => l.includes('Contoso template for Windows')));
    expect(only).toHaveLength(9);
  });
});

describe('comparison as HTML', () => {
  it('opens with every row, whatever the panel filters, and "All" shows them all again', async () => {
    const s = picked(await ready());
    s.filter = { ...emptyFilter(), query: 'cloud', baseline: 'different' };
    for (const kind of ['html', 'pdf'] as const) {
      load(html(s, 'all', kind));
      expect(rows()).toHaveLength(8);
    }
    press('notSet');
    expect(rows()).toHaveLength(3);
    press('all');
    expect(rows()).toHaveLength(8);
    search('cloud');
    expect(rows()).toEqual(['Contoso Cloud Check']);
    press('different');
    expect(rows()).toEqual([]);
  });
  it('has a heading of its own and only its own parts', async () => {
    load(html(picked(await ready({}, true)), 'all'));
    expect(document.querySelector('h1')?.textContent).toBe('Template comparison: CONTOSO-PC-001');
    expect([...document.querySelectorAll('h2')].map((x) => x.textContent)).toEqual(['Settings of the template']);
    expect(document.querySelectorAll('.counters, .counter, [data-switch], [data-goto], a[data-reveal], [data-part="assignments"], [data-part="issues"]')).toHaveLength(0);
  });
  it('offers only the chips that have rows to act on', async () => {
    const chips = () => [...document.querySelectorAll('[data-chip]')].map((c) => c.getAttribute('data-chip'));
    load(html(picked(await ready()), 'all'));
    expect(chips()).toEqual(['conflicts', 'multipleProfiles', 'errors', 'notReported', 'showNotReported']);
    const s = picked(await ready());
    s.template.items = s.template.items!.filter((i) => i.name.startsWith('Contoso'));
    load(html(s, 'all'));
    expect([chips(), rows().length]).toEqual([[], 2]);
    press('different');
    expect(rows()).toHaveLength(0);
  });
  it('a conflict between unreported profiles keeps both readings, with the chip that switches them', async () => {
    const s = picked(await mixed());
    const c = s.model!.settings.find((x) => x.displayName === 'Conflict with an unreported profile') as Setting;
    c.definitionId = 'device_case';
    s.template.items = [{ id: 'device_case', parentId: null, name: c.displayName, category: ['Cases'], recommended: '90', expected: { kind: 'value', value: '90' } }];
    for (const x of c.sources) Object.assign(x, { rawValue: x.displayValue, values: [x.displayValue] });
    load(html(s, 'all'));
    const chip = document.querySelector<HTMLButtonElement>('[data-chip="showNotReported"]')!;
    const label = () => [...document.querySelectorAll('.match')].find((m) => !m.classList.contains(document.documentElement.hasAttribute('data-unreported-conflicts') ? 'uc-on' : 'uc-off'))?.textContent;
    expect([chip.getAttribute('aria-pressed'), label()]).toEqual(['true', 'Different from template. Recommended: 90']);
    chip.click();
    expect(label()).toBe('Same as template');
  });
});

describe('comparison with an audit template', () => {
  it('shows no scope for a recommendation without a matching setting, and no empty brackets or cells in its place', async () => {
    const s = picked(await ready(), true);
    for (const only of [true, false]) {
      const r = buildReport(s, NOW, 'all', only);
      expect(r.settings.flatMap((g) => g.settings).filter((x) => x.scope === '').map((x) => x.name)).toEqual(['Recommendation 5.1']);
      const md = toMarkdown(r);
      expect(md).toContain('| **Recommendation 5.1** |');
      expect(md).toMatch(/\| \*\*Contoso Cloud Check\*\* \(device\) \|/);
      const csv = exportCsv(s, 'all', only).split('\r\n');
      expect(csv.filter((l) => l.startsWith(','))).toEqual([expect.stringMatching(/^,No matching Intune setting,Recommendation 5\.1,/)]);
      for (const kind of ['html', 'pdf'] as const) {
        const doc = new DOMParser().parseFromString(toHtml(r, openingFilter(s, 'all', kind, only)), 'text/html');
        const row = (name: string) => [...doc.querySelectorAll('summary.set')].find((x) => x.querySelector('.name')!.textContent === name)!;
        expect(row('Recommendation 5.1').querySelector('.scope')).toBeNull();
        expect(row('Contoso Cloud Check').querySelector('.scope')!.textContent).toBe('device');
      }
    }
  });
  it('carries number, level and label, never a title or its value', async () => {
    const s = picked(await ready(), true);
    for (const scope of ['all', 'filtered'] as const) {
      for (const text of [html(s, scope), html(s, scope, 'pdf'), toMarkdown(report(s, scope)), exportCsv(s, scope, true)]) {
        for (const gone of ['contoso spooler', '7 or fewer', 'ensure ']) expect(text.toLowerCase()).not.toContain(gone);
        expect(text).toContain('Recommendation 5.1');
        expect(text.replace(/<(style|script)>[\s\S]*?<\/\1>/g, '')).not.toMatch(/complian(?!ce result)|passed|failed|meets|score|\d ?%/i);
      }
    }
  });
});
