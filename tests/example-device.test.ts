// @vitest-environment jsdom
// The example "Only the device comparison" in docs/examples (scripts/examples.mjs): made-up Contoso devices only.
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { withReference } from '../src/dev/reference';
import { fixtureRaw } from '../src/dev/fixture';
import { toHtml } from '../src/export/html';
import { toMarkdown } from '../src/export/markdown';
import { buildReport, openingFilter } from '../src/export/report';
import { initialState, type ViewState } from '../src/panel/state';

async function example() {
  const raw = await fixtureRaw({ legacy: true });
  const model = await buildModel(raw);
  const state: ViewState = withReference({ ...initialState(), phase: 'ready', model, loadedAt: model.collectedAt }, raw);
  const report = buildReport(state, new Date('2026-11-24T10:01:00Z'), 'all', true);
  return { state, report, html: toHtml(report, openingFilter(state, 'all', 'html', true)), markdown: toMarkdown(report) };
}

describe('the device comparison example', () => {
  it('compares CONTOSO-PC-002 with CONTOSO-PC-001, loaded before it', async () => {
    const { state, report } = await example();
    expect([report.device.name, report.reference?.name]).toEqual(['CONTOSO-PC-002', 'CONTOSO-PC-001']);
    expect(Date.parse(state.reference!.loadedAt!)).toBeLessThan(Date.parse(state.loadedAt!));
  });
  it('has a setting of each label', async () => {
    const { report } = await example();
    const labels = new Set(report.settings.flatMap((g) => g.settings.map((s) => s.match?.label)));
    expect([...labels].sort()).toEqual(['Different', 'Not compared', 'Only on reference', 'Only on this device', 'Same']);
  });
  it('holds no mail address outside contoso.test and no verdict words', async () => {
    const { html, markdown } = await example();
    for (const text of [html, markdown]) {
      expect((text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).filter((x) => !x.endsWith('@contoso.test'))).toEqual([]);
      expect(text).not.toMatch(/\bcompliant\b|\bpassed\b|\bfailed\b|\bscore\b/i);
    }
  });
});
