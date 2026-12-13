import { beforeEach, describe, expect, it, vi } from 'vitest';
import { permissionText } from '../../src/assign/sections';
import type { SectionId, SectionState } from '../../src/assign/types';
import { createExporter, type ExporterDeps, missingSections } from '../../src/export/run';
import { fixtureTemplate, fixtureTemplateItems } from '../../src/dev/template';
import type { ViewState } from '../../src/panel/state';
import { ready } from './cases';
import { compared } from '../reference-case';

const later = () => {
  let done = () => {};
  const promise = new Promise<void>((resolve) => { done = resolve; });
  return { promise, done };
};
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });
const done: SectionState = { phase: 'ready', data: { items: [], incomplete: [] }, message: '', progress: '' };

describe('missingSections', () => {
  const ids = (s: ViewState) => missingSections(s).map((x) => x.id);
  it('names the shown lazy sections that are not loaded yet', async () => {
    const s = await ready();
    expect(ids(s)).toEqual(['apps', 'scripts']);
    s.sections.apps = { ...done, phase: 'loading', data: null };
    expect(ids(s)).toEqual(['scripts']);
    s.sections.scripts = { ...done, phase: 'needsPermission', data: null };
    expect(ids(s)).toEqual([]);
  });
  it('leaves out turned-off sections and those with nothing for the platform', async () => {
    const s = await ready({ off: ['apps'] });
    expect(ids(s)).toEqual(['scripts']);
    s.model = { ...s.model!, platform: 'ios' };
    expect(ids(s)).toEqual([]);
  });
});

describe('exporter', () => {
  let s: ViewState;
  let device: ReturnType<typeof later> | null;
  let loads: Map<SectionId, ReturnType<typeof later>>;
  const write = vi.fn(async (_kind: string, _scope: string, _only: boolean) => {});
  const opened: SectionId[] = [];
  const deps = (): ExporterDeps => ({
    state: s, draw: () => {}, write,
    deviceLoad: () => device?.promise ?? null,
    sectionLoad: (id) => loads.get(id)?.promise,
    openSection: (id) => {
      opened.push(id);
      loads.set(id, later());
      s.sections[id] = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    },
    failed: (kind, e) => { s.notice = `${kind}: ${(e as Error).message}`; },
  });
  const make = () => createExporter(deps());
  const finish = async (id: SectionId, state: SectionState = done) => {
    s.sections[id] = state;
    loads.get(id)!.done();
    await settle();
  };
  beforeEach(async () => {
    s = await ready();
    device = null;
    loads = new Map();
    opened.length = 0;
    write.mockReset();
    write.mockResolvedValue(undefined);
  });

  it('exports at once without the choice, whatever is missing, in the chosen scope', async () => {
    await make().start('html');
    s.exportMenu.filtered = true;
    await make().start('copyCsv');
    expect(write.mock.calls).toEqual([['html', 'all', false], ['copyCsv', 'filtered', false]]);
    expect(opened).toEqual([]);
  });
  it('exports only the comparison when that is ticked and a template is loaded, the device report otherwise', async () => {
    const list = [fixtureTemplate];
    const only = async (template: ViewState['template']) => { s.template = template; await make().start('html'); return write.mock.lastCall![2]; };
    const loaded = { list, picked: fixtureTemplate.id, items: fixtureTemplateItems({}), message: '' };
    expect(await only(loaded)).toBe(false);
    s.exportMenu.onlyTemplate = true;
    expect(await only(loaded)).toBe(true);
    expect(await only({ ...loaded, items: null })).toBe(false);
    expect(await only({ ...loaded, picked: null, items: null })).toBe(false);
    s.model!.platform = 'macos';
    expect(await only(loaded)).toBe(false);
  });
  it('exports only the device comparison when that is ticked and the reference is compared', async () => {
    const { state } = await compared();
    s = state;
    s.exportMenu.onlyTemplate = true;
    await make().start('html');
    s.compareWith = 'template';
    await make().start('html');
    expect(write.mock.calls.map((c) => c[2])).toEqual([true, false]);
  });
  it('waits for the device, then opens the missing sections and waits for every section still loading', async () => {
    s.exportMenu.loadFirst = true;
    device = later();
    void make().start('html');
    await settle();
    expect([opened.length, s.exportMenu.waiting]).toEqual([0, true]);
    loads.set('compliance', later());
    s.sections.compliance = { ...done, phase: 'loading', data: null };
    device.done();
    await settle();
    expect(opened).toEqual(['apps', 'scripts']);
    await finish('apps');
    await finish('scripts');
    expect(write).not.toHaveBeenCalled();
    await finish('compliance');
    expect(write.mock.calls).toEqual([['html', 'all', false]]);
    expect(s.exportMenu.waiting).toBe(false);
  });
  it('waits for the sections still loading for the reference device', async () => {
    s.exportMenu.loadFirst = true;
    s.sections.apps = done;
    s.sections.scripts = done;
    const ref = later();
    let refLoads = [ref.promise];
    const exporter = createExporter({ ...deps(), referenceLoads: () => refLoads });
    void exporter.start('html');
    await settle();
    expect(write).not.toHaveBeenCalled();
    refLoads = [];
    ref.done();
    await settle();
    expect(write.mock.calls).toEqual([['html', 'all', false]]);
  });
  it('waits for a section the user opens meanwhile', async () => {
    s.exportMenu.loadFirst = true;
    s.sections.scripts = done;
    void make().start('html');
    await settle();
    loads.set('enrollment', later());
    s.sections.enrollment = { ...done, phase: 'loading', data: null };
    await finish('apps');
    expect(write).not.toHaveBeenCalled();
    await finish('enrollment');
    expect(write).toHaveBeenCalledOnce();
  });
  it('goes on when a section needs a permission or fails', async () => {
    s.exportMenu.loadFirst = true;
    void make().start('markdown');
    await settle();
    await finish('apps', { phase: 'needsPermission', data: null, message: permissionText(['X']), progress: '' });
    await finish('scripts', { phase: 'error', data: null, message: 'Server error', progress: '' });
    expect(write).toHaveBeenCalledOnce();
  });
  it('keeps the scope of the click', async () => {
    s.exportMenu = { ...s.exportMenu, loadFirst: true, filtered: true };
    void make().start('html');
    await settle();
    s.exportMenu.filtered = false;
    await finish('apps');
    await finish('scripts');
    expect(write.mock.calls).toEqual([['html', 'filtered', false]]);
  });
  it('exports nothing when it is cancelled: a refresh or another device', async () => {
    s.exportMenu.loadFirst = true;
    const exporter = make();
    void exporter.start('html');
    await settle();
    exporter.cancel();
    expect(s.exportMenu.waiting).toBe(false);
    await finish('apps');
    await finish('scripts');
    expect(write).not.toHaveBeenCalled();
  });
  it('a cancelled export does not end the waiting of the next one', async () => {
    s.exportMenu.loadFirst = true;
    const exporter = make();
    device = later();
    void exporter.start('html');
    const old = device;
    exporter.cancel();
    device = later();
    void exporter.start('pdf');
    old.done();
    await settle();
    expect([s.exportMenu.waiting, opened.length]).toEqual([true, 0]);
    device.done();
    await settle();
    await finish('apps');
    await finish('scripts');
    expect(write.mock.calls).toEqual([['pdf', 'all', false]]);
  });
  it('exports nothing when the device fails to load', async () => {
    s.exportMenu.loadFirst = true;
    device = later();
    void make().start('html');
    s.model = null;
    device.done();
    await settle();
    expect([write.mock.calls.length, opened.length, s.exportMenu.waiting]).toEqual([0, 0, false]);
  });
  it('starts no second export while one waits', async () => {
    s.exportMenu.loadFirst = true;
    const exporter = make();
    void exporter.start('html');
    await exporter.start('pdf');
    await settle();
    await finish('apps');
    await finish('scripts');
    expect(write.mock.calls).toEqual([['html', 'all', false]]);
  });
  it('asks to copy again when the browser refuses the clipboard after a wait; the second click copies at once', async () => {
    s.exportMenu.loadFirst = true;
    const exporter = make();
    write.mockRejectedValueOnce(new Error('Document is not focused.'));
    void exporter.start('copyMarkdown');
    await settle();
    await finish('apps');
    await finish('scripts');
    expect(s.notice).toBe('Loaded, copy again');
    const again = exporter.start('copyMarkdown');
    expect([s.notice, s.exportMenu.waiting]).toEqual(['', false]);
    await again;
    expect(write).toHaveBeenCalledTimes(2);
  });
  it('reports any other failure as before', async () => {
    write.mockRejectedValue(new Error('No space'));
    await make().start('copyCsv');
    expect(s.notice).toBe('copyCsv: No space');
    s.exportMenu.loadFirst = true;
    s.sections.apps = done;
    s.sections.scripts = done;
    await make().start('html');
    expect(s.notice).toBe('html: No space');
  });
});
