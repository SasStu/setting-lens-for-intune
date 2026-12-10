// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildReport } from '../../src/export/report';
import { appsSource } from '../../src/assign/apps';
import { emptyFilter, filterSettings, withUnreportedConflicts } from '../../src/core/filter';
import { buildModel } from '../../src/core/model';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';
import { fixtureRaw } from '../../src/dev/fixture';
import { initialState, type ViewState } from '../../src/panel/state';

const NOW = new Date('2026-11-28T10:00:00Z');
async function ready(patch: Partial<ViewState> = {}): Promise<ViewState> {
  return { ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw()), loadedAt: '2026-11-28T09:00:00Z', ...patch };
}
async function withApps(): Promise<ViewState> {
  const s = await ready();
  const { graph } = fixtureGraph();
  s.sections.apps = { phase: 'ready', data: await appsSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
  return s;
}
const allSettings = (r: ReturnType<typeof buildReport>) => r.settings.flatMap((g) => g.settings);

describe('buildReport', () => {
  it('names the device and the times', async () => {
    const r = buildReport(await ready(), NOW, 'filtered');
    expect(r.device.name).toBe('CONTOSO-PC-001');
    expect(r.title).toBe('Setting Lens: CONTOSO-PC-001');
    expect(r.device.user).toBe('adele@contoso.test');
    expect(r.exportedAt).toBe(NOW.toISOString());
    expect(r.loadedAt).toBe('2026-11-28T09:00:00Z');
  });
  it('has the settings the panel shows, in tree order, grouped by category', async () => {
    const s = await ready();
    const r = buildReport(s, NOW, 'filtered');
    const shown = filterSettings(withUnreportedConflicts(s.model!.settings, s.filter), s.filter);
    expect(allSettings(r)).toHaveLength(shown.length);
    expect(r.settings.every((g) => g.category.length > 0 && g.settings.length > 0)).toBe(true);
  });
  it('applies the search and names the active filters', async () => {
    const r = buildReport(await ready({ filter: { ...emptyFilter(), query: 'archive', hideNotApplicable: true } }), NOW, 'filtered');
    expect(allSettings(r).map((x) => x.name)).toEqual(['Allow Archive Scanning']);
    expect(r.filters).toEqual(['Search settings: "archive"', 'Hide not applicable']);
  });
  it('names the Multiple profiles filter', async () => {
    const r = buildReport(await ready({ filter: { ...emptyFilter(), multipleProfiles: true } }), NOW, 'filtered');
    expect(r.filters).toEqual(['Only settings set by multiple profiles']);
    expect(allSettings(r).every((x) => new Set(x.sources.map((src) => src.profile)).size >= 2)).toBe(true);
  });
  it('lists each setting source with its value, status and assignment path', async () => {
    const r = buildReport(await ready({ filter: { ...emptyFilter(), query: 'archive' } }), NOW, 'filtered');
    const src = allSettings(r)[0].sources[0];
    expect(src).toEqual(expect.objectContaining({ profile: expect.any(String), type: expect.any(String), value: expect.any(String), status: expect.any(String) }));
    expect(src.via.length).toBeGreaterThan(0);
  });
  it('has a part per section: profiles for Configuration, items for loaded sections, the phase for the rest', async () => {
    const r = buildReport(await withApps(), NOW, 'filtered');
    const by = Object.fromEntries(r.sections.map((p) => [p.title, p]));
    expect(r.sections.map((p) => p.title)).toEqual(['Configuration', 'Compliance', 'Updates', 'Apps', 'Scripts and remediations', 'Enrollment', 'App protection']);
    expect(by.Configuration.status).toBe('loaded');
    expect(by.Configuration.items.length).toBeGreaterThan(0);
    expect(by.Apps.items.find((i) => i.name === '7-Zip')).toEqual(expect.objectContaining({ intent: 'Required', state: 'Failed', tone: 'err' }));
    expect(by['Scripts and remediations'].status).toBe('notLoaded');
  });
  it('marks sections that are still loading or need permission', async () => {
    const s = await ready();
    s.sections.scripts = { phase: 'loading', data: null, message: '', progress: 'Reading scripts' };
    s.sections.enrollment = { phase: 'needsPermission', data: null, message: 'Needs the delegated permission X.', progress: '' };
    const by = Object.fromEntries(buildReport(s, NOW, 'filtered').sections.map((p) => [p.title, p]));
    expect([by['Scripts and remediations'].status, by.Enrollment.status, by.Enrollment.message]).toEqual(['loading', 'needsPermission', 'Needs the delegated permission X.']);
  });
  it('carries issues, counters and incomplete data', async () => {
    const r = buildReport(await withApps(), NOW, 'filtered');
    expect(r.counters.map((c) => c.label)).toEqual(['Settings', 'Conflicts', 'Errors', 'Not reported', 'Gaps']);
    expect(r.issues.find((g) => g.title === 'Assignment errors')?.entries.map((e) => e.name)).toContain('7-Zip');
    expect(r.issues.find((g) => g.title === 'Conflicts')?.entries.map((e) => e.name)).toContain('Allow Archive Scanning');
    expect(Array.isArray(r.incomplete)).toBe(true);
  });
  it('gives each issue the key of the setting or item it names, so the file can link to it', async () => {
    // Not reported settings only have a row with Show not reported on; otherwise the file names them without a link.
    const s = await withApps();
    s.filter = { ...s.filter, showNotReported: true };
    const r = buildReport(s, NOW, 'filtered');
    const keys = new Set([...allSettings(r).map((s) => s.key), ...r.sections.flatMap((p) => p.items.map((i) => i.key))]);
    const entries = r.issues.flatMap((g) => g.entries);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(keys.has(e.key)).toBe(true);
    const conflict = r.issues.find((g) => g.title === 'Conflicts')!.entries.find((e) => e.name === 'Allow Archive Scanning')!;
    expect(allSettings(r).find((s) => s.key === conflict.key)?.name).toBe('Allow Archive Scanning');
    const sevenZip = r.issues.find((g) => g.title === 'Assignment errors')!.entries.find((e) => e.name === '7-Zip')!;
    expect(r.sections.find((p) => p.title === 'Apps')!.items.find((i) => i.key === sevenZip.key)?.name).toBe('7-Zip');
  });
  it('leaves out turned-off sections and names them', async () => {
    const r = buildReport(await ready({ off: ['apps', 'scripts'] }), NOW, 'filtered');
    expect(r.sections.map((p) => p.title)).toEqual(['Configuration', 'Compliance', 'Updates', 'Enrollment', 'App protection']);
    expect(r.turnedOff).toEqual(['Apps', 'Scripts and remediations']);
  });
  it('names no turned-off section when all are on', async () => {
    expect(buildReport(await ready(), NOW, 'filtered').turnedOff).toEqual([]);
  });
});
