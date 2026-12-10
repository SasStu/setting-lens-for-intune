// @vitest-environment jsdom
// An audit template: the panel shows the recommendation with its number and level, the exports carry number, level and label only.
import { beforeEach, describe, expect, it } from 'vitest';
import { auditTemplate, auditTemplateItems } from '../../src/dev/template';
import { toHtml } from '../../src/export/html';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter } from '../../src/export/report';
import { noActions, type ViewState } from '../../src/panel/state';
import { render } from '../../src/panel/view';
import { ready } from './cases';

const NOW = new Date('2026-11-28T10:00:00Z');
async function picked(patch: Partial<ViewState['filter']> = {}): Promise<ViewState> {
  const s = await ready();
  s.template = { list: [auditTemplate], picked: auditTemplate.id, items: auditTemplateItems({}), message: '' };
  s.filter = { ...s.filter, ...patch };
  return s;
}
/** Only in the titles of the invented recommendations, not in any Intune setting of the fixture. */
const TITLE_ONLY = ['Contoso Spooler Service', '7 or fewer'];

describe('an audit template', () => {
  let root: HTMLElement;
  beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app')!; });

  it('panel: value, number and level of the recommendation', async () => {
    render(root, await picked({ baseline: 'different' }), noActions());
    expect(root.querySelector('.tree .match')?.textContent).toMatch(/^Different from template\. Recommended: .+\. Recommendation \d[\d.]* \((L1|L2|BL)\)$/);
    render(root, await picked({ baseline: 'manual' }), noActions());
    expect(root.textContent).toContain('Contoso Spooler Service');
    expect(root.textContent).toContain('No matching Intune setting');
  });
  it('exports: number, level and label, no title and no value from it', async () => {
    const s = await picked();
    const report = buildReport(s, NOW, 'all');
    for (const [kind, text] of Object.entries({ html: toHtml(report, openingFilter(s, 'all', 'html')), pdf: toHtml(report, openingFilter(s, 'all', 'pdf')), markdown: toMarkdown(report), csv: exportCsv(s, 'all') })) {
      for (const t of TITLE_ONLY) expect(text.toLowerCase(), kind).not.toContain(t.toLowerCase());
      expect(text, kind).toContain('Recommendation 5.1');
      expect(text, kind).toContain('Contoso audit template');
      expect(text, kind).not.toMatch(/compliant|passed|failed|score/i);
    }
    expect(toMarkdown(report)).toMatch(/Different from template\. Recommendation \d[\d.]* \(L1\)/);
  });
  it('CSV: a column for number and level', async () => {
    const lines = exportCsv(await picked(), 'all').split('\r\n');
    expect(lines[0]).toBe('Scope,Category,Setting,Value,Outcome,Status,Profiles,Comparison,Recommended,Recommendation,Template');
    expect(lines.find((l) => l.includes('5.1'))).toBe('device,No matching Intune setting,Recommendation 5.1,,,,,Compare manually,,5.1 (L2),"Contoso audit template, Version 1"');
  });
  it('a filtered export searches what the panel shows and still names no title', async () => {
    const s = await picked({ baseline: 'manual', query: 'spooler' });
    const csv = exportCsv(s, 'filtered');
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).not.toContain('Spooler');
  });
});
