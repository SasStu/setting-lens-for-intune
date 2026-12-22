// @vitest-environment jsdom
// "Compare with" the pinned reference device in the exports: the panel's labels, and both devices named.
import { describe, expect, it } from 'vitest';
import { exportFileName } from '../../src/export/files';
import { toHtml } from '../../src/export/html';
import { toMarkdown } from '../../src/export/markdown';
import { buildReport, exportCsv, openingFilter } from '../../src/export/report';
import { DEVICE_NOTE } from '../../src/panel/labels';
import { compared } from '../reference-case';
import { src } from '../device-setting';
import { load, visible } from './load';

const NOW = new Date('2026-11-28T10:00:00Z');
const row = (name: string) => [...document.querySelectorAll<HTMLElement>('details.node')].find((d) => d.querySelector('.name')?.textContent === name) ?? null;
const labelChip = (text: string) => [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Device comparison"] [data-baseline]')].find((b) => b.textContent === text)!;

describe('only the device comparison', () => {
  it('names both devices, labels every compared setting and lists what only the reference has', async () => {
    const c = await compared();
    const r = buildReport(c.state, NOW, 'all', true);
    expect(r.title).toBe('Setting Lens device comparison: CONTOSO-PC-002');
    expect(r.reference).toEqual({
      name: 'CONTOSO-PC-001', loadedAt: '2026-11-28T08:30:00Z', user: c.state.reference!.model.user?.upn, otherUser: false,
      counts: { same: 4, different: 1, differentStatus: 0, onlyA: 1, onlyB: 1, notCompared: 1 },
    });
    expect([r.template, r.counters, r.sections, r.issues, r.comparison]).toEqual([null, [], [], [], true]);
    const rows = r.settings.flatMap((g) => g.settings);
    const by = (name: string) => rows.find((x) => x.name === name);
    expect(by(c.changed)?.match).toMatchObject({ label: 'Different', device: true });
    expect(by(c.changed)?.flags).toContain('deviceDifferent');
    expect(by(c.removed)?.flags).toEqual(expect.arrayContaining(['onlyA', 'referenceRow']));
    expect(by(c.added)?.match?.label).toBe('Only on this device');
    expect(rows.every((x) => x.match?.device)).toBe(true);
  });
  it('says Not compared, never Only on, when the reference is incomplete', async () => {
    const c = await compared();
    c.state.reference!.model = { ...c.state.reference!.model, incomplete: ['Contoso p9 could not be read'] };
    const rows = buildReport(c.state, NOW, 'all', true).settings.flatMap((g) => g.settings);
    expect(rows.find((x) => x.name === c.added)?.flags).toContain('notCompared');
  });
  it('writes CSV with the reference value and status', async () => {
    const c = await compared();
    const [head, ...lines] = exportCsv(c.state, 'all', true).split('\r\n');
    expect(head.endsWith('Comparison,Value on reference,Status on reference,Profiles on reference,Reference device')).toBe(true);
    const changed = lines.find((l) => l.includes(c.changed))!;
    const was = c.state.reference!.model.settings.find((s) => s.displayName === c.changed)!.effectiveValue;
    expect([changed.includes(',Different,'), changed.includes(was), changed.endsWith(',CONTOSO-PC-001')]).toEqual([true, true, true]);
  });
  it('writes CSV with the profiles of the reference, and the values of a conflict there', async () => {
    const c = await compared();
    const ref = c.state.reference!;
    ref.model = { ...ref.model, settings: ref.model.settings.map((s) => (s.displayName === c.changed
      ? { ...s, outcome: 'Conflict' as const, effectiveValue: 'Conflict', sources: [src('r1', '0'), src('r2', '10')] } : s)) };
    const line = exportCsv(c.state, 'all', true).split('\r\n').find((l) => l.includes(c.changed) && l.includes(',Different,'))!;
    expect(line.endsWith(',Different,Conflict: 0 | 10,Succeeded,Contoso r1; Contoso r2,CONTOSO-PC-001')).toBe(true);
  });
  it('adds the serial number of the reference when both devices have the same name', async () => {
    const c = await compared();
    const ref = c.state.reference!;
    ref.model = { ...ref.model, device: { ...ref.model.device, name: 'CONTOSO-PC-002', serialNumber: 'CONTOSO-SN-009' } };
    expect(exportCsv(c.state, 'all', true).split('\r\n')[1].endsWith(',CONTOSO-PC-002 (CONTOSO-SN-009)')).toBe(true);
    expect(buildReport(c.state, NOW, 'all', true).reference?.name).toBe('CONTOSO-PC-002 (CONTOSO-SN-009)');
  });
  it('writes Markdown that names the reference device, with a Comparison column', async () => {
    const c = await compared();
    const text = toMarkdown(buildReport(c.state, NOW, 'all', true));
    expect(text.split('\n')[0]).toBe('# Device comparison: CONTOSO-PC-002');
    expect(text).toContain(`Compared with the reference device CONTOSO-PC-001, loaded ${new Date('2026-11-28T08:30:00Z').toLocaleString()}.`);
    expect(text).toContain(DEVICE_NOTE);
    expect(text).toContain('| Setting | Value | Outcome | Status | Assignment | Comparison |');
    expect(text).not.toMatch(/\bcompliant\b|\bpassed\b|\bfailed\b|\bscore\b/i);
  });
  it('writes HTML with the label chips, which filter the rows', async () => {
    const c = await compared();
    load(toHtml(buildReport(c.state, NOW, 'all', true), openingFilter(c.state, 'all', 'html', true)));
    expect(document.querySelector('h1')?.textContent).toBe('Device comparison: CONTOSO-PC-002');
    expect(document.body.textContent).toContain(DEVICE_NOTE);
    expect([...document.querySelectorAll('[aria-label="Device comparison"] [data-baseline]')].map((b) => b.textContent))
      .toEqual(['All', 'All differences', 'Different', 'Different status', 'Only on reference', 'Only on this device', 'Not compared']);
    expect([row(c.changed)?.getAttribute('data-flags')?.split(' '), row(c.added)?.getAttribute('data-flags')?.split(' ')])
      .toEqual([expect.arrayContaining(['deviceDifferent']), expect.arrayContaining(['onlyB'])]);
    expect(visible(row(c.removed))).toBe(true);
    labelChip('Different').click();
    expect([visible(row(c.changed)), visible(row(c.added)), visible(row(c.removed))]).toEqual([true, false, false]);
    expect(document.getElementById('showing')?.textContent).toBe('Filtered in this report: Reference device: Different');
    labelChip('All differences').click();
    expect([visible(row(c.changed)), visible(row(c.added)), visible(row(c.removed))]).toEqual([true, true, true]);
    expect(document.getElementById('showing')?.textContent).toBe('Filtered in this report: Reference device: All differences');
  });
  it('flags a setting whose status alone differs, under Different status and All differences', async () => {
    const c = await compared();
    const ref = c.state.reference!.model.settings;
    const target = c.state.model!.settings.find((s) => s.reported === 'Succeeded' && !s.parentKey && s.displayName !== c.changed
      && ref.some((r) => r.key === s.key && r.effectiveValue === s.effectiveValue && r.reported === 'Succeeded'))!;
    c.state.model = { ...c.state.model!, settings: c.state.model!.settings.map((s) => (s.key === target.key ? { ...s, reported: 'Error' as const } : s)) };
    load(toHtml(buildReport(c.state, NOW, 'all', true), openingFilter(c.state, 'all', 'html', true)));
    expect(row(target.displayName)?.getAttribute('data-flags')?.split(' ')).toEqual(expect.arrayContaining(['deviceDifferentStatus', 'deviceDifference']));
    labelChip('Different status').click();
    expect([visible(row(target.displayName)), visible(row(c.changed))]).toEqual([true, false]);
    labelChip('Different').click();
    expect([visible(row(target.displayName)), visible(row(c.changed))]).toEqual([false, true]);
  });
  it('opens the full report with All differences pressed when the panel had it', async () => {
    const c = await compared();
    c.state.filter = { ...c.state.filter, device: 'differences' };
    load(toHtml(buildReport(c.state, NOW, 'all'), openingFilter(c.state, 'all', 'html')));
    expect(labelChip('All differences').getAttribute('aria-pressed')).toBe('true');
    expect([visible(row(c.changed)), visible(row(c.added)), visible(row(c.removed))]).toEqual([true, true, true]);
  });
  it('names the file as a device comparison', () => {
    expect(exportFileName('CONTOSO-PC-002', NOW, 'html', 'device')).toBe('SettingLens_CONTOSO-PC-002_device-comparison_2026-11-28.html');
  });
});

describe('the full report while the reference is compared', () => {
  it('labels settings and assignments, and lists what only the reference has', async () => {
    const c = await compared({}, true);
    const r = buildReport(c.state, NOW, 'all');
    expect([r.title, r.reference?.name, r.template]).toEqual(['Setting Lens: CONTOSO-PC-002', 'CONTOSO-PC-001', null]);
    expect(r.settings.flatMap((g) => g.settings).find((x) => x.name === c.removed)?.flags).toContain('referenceRow');
    const part = (title: string) => r.sections.find((p) => p.title === title)!;
    expect(part('Configuration').items.every((i) => i.device?.label === 'Same')).toBe(true);
    expect(part('Apps').items.filter((i) => i.device?.label === 'Different status').length).toBe(1);
    expect(part('Apps').items.filter((i) => i.fromReference).map((i) => [i.device?.label, i.flags.includes('onlyA')])).toEqual([['Only on reference', true]]);
  });
  it('hides the rows only the reference has until their chip, as the panel does', async () => {
    const c = await compared();
    load(toHtml(buildReport(c.state, NOW, 'all'), openingFilter(c.state, 'all', 'html')));
    expect(visible(row(c.removed))).toBe(false);
    labelChip('Only on reference').click();
    expect([visible(row(c.removed)), visible(row(c.changed))]).toEqual([true, false]);
  });
  it('names the device chip of a filtered export', async () => {
    const c = await compared();
    c.state.filter = { ...c.state.filter, device: 'different' };
    expect(buildReport(c.state, NOW, 'filtered').filters).toContain('Reference device: Different');
    c.state.filter = { ...c.state.filter, device: 'differences' };
    const report = buildReport(c.state, NOW, 'filtered');
    expect(report.filters).toContain('Reference device: All differences');
    expect(report.settings.flatMap((g) => g.settings.map((s) => s.match?.label)).sort()).toEqual(['Different', 'Only on reference', 'Only on this device']);
  });
});
