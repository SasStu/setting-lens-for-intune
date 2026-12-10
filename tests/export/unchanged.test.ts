// The full and the filtered export as they were before "Only the template comparison". Each text stands for one export of
// the fixture device; a change that is meant to alter an export updates them (npx vitest run -u tests/export/unchanged.test.ts).
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { emptyFilter, type FilterState } from '../../src/core/filter';
import { auditTemplate, auditTemplateItems, fixtureTemplate, fixtureTemplateItems } from '../../src/dev/template';
import { toHtml } from '../../src/export/html';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter } from '../../src/export/report';
import type { ViewState } from '../../src/panel/state';
import { mixed } from './cases';

// The exports write dates for the reader's place and language.
beforeAll(() => { vi.spyOn(Date.prototype, 'toLocaleString').mockImplementation(function (this: Date) { return this.toISOString(); }); });
afterAll(() => { vi.restoreAllMocks(); });

const list = [fixtureTemplate, auditTemplate];
const TEMPLATES: Record<string, ViewState['template']> = {
  'no template': { list, picked: null, items: null, message: '' },
  'template still loading': { list, picked: fixtureTemplate.id, items: null, message: '' },
  template: { list, picked: fixtureTemplate.id, items: fixtureTemplateItems({}), message: '' },
  'audit template': { list, picked: auditTemplate.id, items: auditTemplateItems({}), message: '' },
};
const FILTERS: Record<string, Partial<FilterState>> = { 'no filter': {}, search: { query: 'contoso', showNotReported: true }, different: { baseline: 'different' } };
/** Without the style and the script, which are code and not content. */
const content = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<script>[\s\S]*?<\/script>/, '');
const short = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

it('keeps the exports as they are', async () => {
  const seen: Record<string, string> = {};
  for (const [t, template] of Object.entries(TEMPLATES)) {
    for (const [f, filter] of Object.entries(FILTERS)) {
      const s = await mixed({ filter: { ...emptyFilter(), ...filter } }, true);
      s.template = template;
      for (const scope of ['all', 'filtered'] as const) {
        const report = buildReport(s, new Date('2026-11-28T10:00:00Z'), scope);
        const made = { html: content(toHtml(report, openingFilter(s, scope, 'html'))), pdf: content(toHtml(report, openingFilter(s, scope, 'pdf'))), markdown: toMarkdown(report), csv: exportCsv(s, scope) };
        seen[`${t}, ${f}, ${scope}`] = Object.entries(made).map(([kind, text]) => `${kind} ${short(text)}`).join(' ');
      }
    }
  }
  expect(Object.keys(seen)).toHaveLength(24);
  expect(seen).toMatchSnapshot();
});
