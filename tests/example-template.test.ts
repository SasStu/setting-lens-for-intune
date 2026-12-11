// The template and profiles behind docs/examples/*_template-comparison_example.* (scripts/examples.mjs).
import { beforeAll, describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import type { Raw } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { exampleRaw, exampleTemplate, exampleTemplateItems } from '../src/dev/template';
import { toHtml } from '../src/export/html';
import { buildReport, openingFilter, type Report } from '../src/export/report';
import { initialState } from '../src/panel/state';

describe('example template comparison', () => {
  let raw: Raw;
  let report: Report;
  let html: string;
  beforeAll(async () => {
    raw = await exampleRaw(await fixtureRaw({ legacy: true }));
    const s = initialState();
    s.phase = 'ready';
    s.model = await buildModel(raw);
    s.template = { list: [exampleTemplate], picked: exampleTemplate.id, items: exampleTemplateItems(raw.categories), message: '' };
    report = buildReport(s, new Date('2026-11-24T09:01:00Z'), 'all', true);
    html = toHtml(report, openingFilter(s, 'all', 'html', true));
  });
  const rows = () => report.settings.flatMap((g) => g.settings);

  it('has 20 to 25 settings in several categories and shows every label, mostly "Same as template"', () => {
    const items = exampleTemplateItems(raw.categories);
    expect(items.length).toBeGreaterThanOrEqual(20);
    expect(items.length).toBeLessThanOrEqual(25);
    expect(report.settings.length).toBeGreaterThanOrEqual(6);
    expect(report.template!.counts).toEqual({ same: 14, different: 4, notSet: 4, manual: 3 });
    expect(rows()).toHaveLength(25);
  });
  it('shows a setting of two profiles with a label each, and one Intune does not report', () => {
    const archive = rows().find((r) => r.name === 'Allow Archive Scanning')!;
    expect(new Set(archive.sources.map((x) => x.match))).toEqual(new Set(['Same as template', 'Different from template']));
    expect(rows().find((r) => r.name === 'Allow notifications on the lock screen')!.sources.map((x) => x.match)).toEqual(['Same as template', 'Same as template']);
    expect(rows().filter((r) => r.status === 'Not reported').map((r) => r.name)).toEqual(['Block copying to USB drives']);
  });
  it('resolves every category and every option to its name', () => {
    expect(report.settings.map((g) => g.category).join()).not.toMatch(/x-|unknown|template/i);
    expect(rows().map((r) => `${r.value} ${r.match?.recommended ?? ''}`).join()).not.toMatch(/device_|_\d/);
  });
  it('uses neutral words and leaves the shared fixture as it is', async () => {
    expect(html.replace(/<(style|script)>[\s\S]*?<\/\1>/g, '')).not.toMatch(/complian(?!ce result)|passed|failed|score|\bCIS\b/i);
    const before = await fixtureRaw({ legacy: true });
    const copy = structuredClone(before);
    await exampleRaw(before);
    expect(before).toEqual(copy);
  });
});
