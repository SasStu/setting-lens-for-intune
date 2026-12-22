// @vitest-environment jsdom
// Intune lets an exclude filter win over no filter, and no filter over an include filter: assignments that overrules are marked.
import { beforeEach, describe, expect, it } from 'vitest';
import { resolveIntents } from '../src/assign/apps';
import type { GraphLike } from '../src/collect/collect';
import { resolveAssignment } from '../src/core/assignment';
import { buildModel } from '../src/core/model';
import type { Assignment, FilterResult } from '../src/core/types';
import { fixtureContext } from '../src/dev/assignments';
import { fixtureRaw } from '../src/dev/fixture';
import { toHtml } from '../src/export/html';
import { toMarkdown } from '../src/export/markdown';
import { buildReport } from '../src/export/report';
import { issueLists } from '../src/panel/labels';
import { initialState, noActions, type ViewState } from '../src/panel/state';
import { render } from '../src/panel/view';

const T = '#microsoft.graph.';
type Mode = 'include' | 'exclude';
const to = (kind: 'allDevices' | 'allLicensedUsers', intent: string, filter?: [string, Mode]) => ({
  intent, target: { '@odata.type': `${T}${kind}AssignmentTarget`, ...(filter ? { deviceAndAppManagementAssignmentFilterId: filter[0], deviceAndAppManagementAssignmentFilterType: filter[1] } : {}) },
});
const graph = (results: Record<string, string>): GraphLike => ({
  get: async () => { throw new Error('not used'); }, getAll: async () => [], reportAll: async () => [],
  post: async <T>(_p: string, body: unknown) => ({ evalutionSummaries: (body as { assignmentFilterIds: string[] }).assignmentFilterIds.filter((i) => i in results).map((i) => ({ assignmentFilterId: i, evaluationResult: results[i] })) }) as T,
});
const full = (assignments: ReturnType<typeof to>[], results: Record<string, string> = {}) =>
  resolveIntents(fixtureContext(graph(results)), { '@odata.type': `${T}win32LobApp`, id: 'a', displayName: 'Contoso tool', assignments } as never, []);
const app = async (...args: Parameters<typeof full>) => (await full(...args)).r;

describe('Required for devices, Available for users: each filter decides only its own assignment', () => {
  it('Required with an include filter that does not match, next to Available without one: Available only', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available'), to('allDevices', 'required', ['f', 'include'])], { f: 'notMatch' });
    expect([r.resolution, intent, r.via]).toEqual(['Applies', 'Available', ['Available: All users (user)']]);
    expect(r.reason).toBe("Assigned. Not Required here, because its filter leaves this device out: All devices (device), filter include 'f' = notMatch.");
    expect(r.filterWarning).toBeUndefined();
  });
  it('the same when the filter of Available matches', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available', ['g', 'include']), to('allDevices', 'required', ['f', 'include'])], { f: 'notMatch', g: 'match' });
    expect([r.resolution, intent, r.filterWarning]).toEqual(['Applies', 'Available', undefined]);
  });
  it('the other way round the app is Required only', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available', ['f', 'include']), to('allDevices', 'required')], { f: 'notMatch' });
    expect([r.resolution, intent, r.via, r.filterWarning]).toEqual(['Applies', 'Required', ['Required: All devices (device)'], undefined]);
  });
  it('a matching exclude filter blocks only its own intent', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available'), to('allDevices', 'required', ['f', 'exclude'])], { f: 'match' });
    expect([r.resolution, intent, r.filterWarning]).toEqual(['Applies', 'Available', undefined]);
    expect(r.reason).toContain("Not Required here, because its filter leaves this device out: All devices (device), filter exclude 'f' = match.");
  });
  it('names both assignments when both apply', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available'), to('allDevices', 'required', ['f', 'include'])], { f: 'match' });
    expect([intent, r.reason, r.filterWarning]).toEqual(['Required, Available', 'Assigned.', undefined]);
    expect(r.via).toEqual(["Required: All devices (device), filter include 'f' = match", 'Available: All users (user)']);
  });
  it('an unknown filter result leaves only its own intent open', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available'), to('allDevices', 'required', ['f', 'include'])]);
    expect([r.resolution, intent, r.via]).toEqual(['Applies', 'Available', ['Available: All users (user)']]);
    expect(r.reason).toBe("Assigned. Whether it is Required here is not known: All devices (device), filter include 'f' = unknown.");
  });
  it('is uncertain when one filter does not match and the other result is unknown', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available', ['g', 'include']), to('allDevices', 'required', ['f', 'include'])], { f: 'notMatch' });
    expect([r.resolution, intent, r.via]).toEqual(['Uncertain', 'Available', ["Available: All users (user), filter include 'g' = unknown"]]);
  });
  it('is filtered out when neither filter matches', async () => {
    const { r, intent } = await full([to('allLicensedUsers', 'available', ['g', 'include']), to('allDevices', 'required', ['f', 'include'])], { f: 'notMatch', g: 'notMatch' });
    expect([r.resolution, intent, r.via.length, r.filterWarning]).toEqual(['FilteredOut', 'Required, Available', 2, undefined]);
  });
  it('still marks a filter that is ignored within one intent, and names the intent', async () => {
    const required = [to('allLicensedUsers', 'required'), to('allDevices', 'required', ['f', 'include'])];
    expect((await app([...required, to('allLicensedUsers', 'available')], { f: 'notMatch' })).filterWarning)
      .toBe("Required: All devices (device), filter include 'f' = notMatch. Intune ignores this filter, because an assignment without a filter also reaches this device and takes precedence.");
  });
  it('assignments of one intent follow the same order, without an intent in front', async () => {
    const r = await app([to('allLicensedUsers', 'required'), to('allDevices', 'required', ['f', 'include'])], { f: 'notMatch' });
    expect(r.via).toEqual(['All users (user)']);
    expect(r.filterWarning).toBe("All devices (device), filter include 'f' = notMatch. Intune ignores this filter, because an assignment without a filter also reaches this device and takes precedence.");
  });
});

describe('Required and Available both through the user: Intune evaluates their filters together', () => {
  const users = 'allLicensedUsers';
  it('Required with an include filter that does not match, next to Available without one: the app is Required here too', async () => {
    const { r, intent } = await full([to(users, 'available'), to(users, 'required', ['f', 'include'])], { f: 'notMatch' });
    expect([r.resolution, intent, r.via]).toEqual(['Applies', 'Required, Available', ['Available: All users (user)']]);
    expect(r.filterWarning).toBe("Required: All users (user), filter include 'f' = notMatch. Required and Available both reach this device through its user, so Intune evaluates their filters together: this filter is ignored, and the app counts as Required here too.");
  });
  it('one matching include filter is enough for both', async () => {
    const { r, intent } = await full([to(users, 'available', ['g', 'include']), to(users, 'required', ['f', 'include'])], { f: 'notMatch', g: 'match' });
    expect(intent).toBe('Required, Available');
    expect(r.filterWarning).toContain('so Intune evaluates their filters together: one matching include filter is enough for both, and the app counts as Required here too.');
  });
  it('a matching exclude filter on one blocks the other as well', async () => {
    const { r } = await full([to(users, 'available'), to(users, 'required', ['f', 'exclude'])], { f: 'match' });
    expect(r.resolution).toBe('FilteredOut');
    expect(r.filterWarning).toBe('Available: All users (user). Required and Available both reach this device through its user, so Intune evaluates their filters together: the exclude filter of the other assignment blocks this one too.');
  });
  it('marks nothing when both apply on their own', async () => {
    const list = [to(users, 'available'), to(users, 'required', ['f', 'include'])];
    const both = await full(list, { f: 'match' });
    expect([both.intent, both.r.filterWarning]).toEqual(['Required, Available', undefined]);
    expect(both.r.via).toEqual(["Required: All users (user), filter include 'f' = match", 'Available: All users (user)']);
  });
  it('marks a filter Intune did not evaluate because the other assignment has none', async () => {
    const list = [to(users, 'available'), to(users, 'required', ['f', 'include'])];
    for (const results of [{ f: 'notEvaluated' }, {}] as Record<string, string>[]) {
      const { r, intent } = await full(list, results);
      expect([r.resolution, intent, r.via]).toEqual(['Applies', 'Required, Available', ['Available: All users (user)']]);
      expect(r.filterWarning).toBe("Required: All users (user), filter include 'f' = unknown. Required and Available both reach this device through its user, so Intune evaluates their filters together: this filter is ignored, and the app counts as Required here too.");
    }
  });
  it('leaves it open when only include filters are left and one is unknown', async () => {
    const { r } = await full([to(users, 'available', ['g', 'include']), to(users, 'required', ['f', 'include'])], { g: 'match' });
    expect([r.resolution, r.filterWarning]).toEqual(['Applies', undefined]);
  });
  it('does not mark a Required filter that does not match when another Required filter does', async () => {
    expect((await app([to(users, 'available'), to(users, 'required', ['f', 'include']), to('allDevices', 'required', ['g', 'include'])], { f: 'notMatch', g: 'match' })).filterWarning).toBeUndefined();
  });
});

describe('one policy, several assignments', () => {
  const resolve = (list: ReturnType<typeof to>[], results: Record<string, FilterResult>) =>
    resolveAssignment(list as Assignment[], new Set(), new Set(), true, new Map(Object.entries(results))).overruled;
  const plain = to('allLicensedUsers', ''); const include = to('allDevices', '', ['f', 'include']);
  it('no filter wins over an include filter that does not match', () => {
    const o = resolve([plain, include], { f: 'notMatch' });
    expect([o?.by, o?.via.map((v) => v.filterId)]).toEqual(['noFilter', ['f']]);
  });
  it('an exclude filter that does not match wins over it too', () => {
    expect(resolve([to('allLicensedUsers', '', ['x', 'exclude']), include], { x: 'notMatch', f: 'notMatch' })?.by).toBe('exclude');
  });
  it('an exclude filter that matches blocks an assignment that would apply', () => {
    const o = resolve([plain, to('allDevices', '', ['x', 'exclude'])], { x: 'match' });
    expect([o?.by, o?.via.map((v) => v.kind)]).toEqual(['blocked', ['user']]);
  });
  it('a filter without a result is overruled too, because Intune does not evaluate it next to a stronger assignment', () => {
    expect(resolve([plain, include], {})?.by).toBe('noFilter');
    expect(resolve([plain, include], { f: 'unknown' })?.by).toBe('noFilter');
    expect(resolve([to('allLicensedUsers', '', ['x', 'exclude']), include], { x: 'notMatch' })?.by).toBe('exclude');
    expect(resolve([include, to('allLicensedUsers', '', ['x', 'exclude'])], { x: 'match' })?.by).toBe('blocked');
  });
  it('nothing is overruled when the filter matches, stands alone, or adds up with another include filter', () => {
    expect(resolve([plain, include], { f: 'match' })).toBeUndefined();
    expect(resolve([include], {})).toBeUndefined();
    expect(resolve([include], { f: 'notMatch' })).toBeUndefined();
    expect(resolve([to('allLicensedUsers', '', ['g', 'include']), include], { f: 'notMatch', g: 'match' })).toBeUndefined();
    expect(resolve([to('allLicensedUsers', '', ['x', 'exclude']), include], { f: 'notMatch', x: 'match' })).toBeUndefined();
  });
});

describe('a configuration profile', () => {
  it('is marked in the panel, in Issues and in the exports, also when Intune reports nothing for it', async () => {
    document.body.innerHTML = '<div id="r"></div>'; const root = document.getElementById('r')!;
    const raw = await fixtureRaw();
    const p = raw.catalogPolicies[0];
    p.assignments = [to('allLicensedUsers', ''), to('allDevices', '', ['f-old', 'include'])] as never;
    raw.assignmentFilters.push({ id: 'f-old', displayName: 'Contoso 23H2' } as never);
    raw.filterEvaluations[p.id] = [{ assignmentFilterId: 'f-old', evaluationResult: 'notMatch' }] as never;
    const state = initialState(); state.phase = 'ready'; state.model = await buildModel(raw);
    const profile = state.model.profiles.find((x) => x.id === p.id)!;
    expect(profile.filterWarning).toContain("All devices (device), filter include 'Contoso 23H2' = notMatch. Intune ignores this filter");
    profile.reported = [];
    state.openSections.add('configuration'); state.tab = 'assignments'; state.expanded.add(`prof:${p.id}`);
    render(root, state, noActions());
    expect([...root.querySelectorAll('.row .bdg.warn')].filter((e) => e.textContent === 'Check filters')).toHaveLength(1);
    expect(root.querySelector('.detail .warn')?.textContent).toContain('Contoso 23H2');
    const shown: string[][] = [];
    state.tab = 'issues'; render(root, state, { ...noActions(), revealProfile: (section, id) => { shown.push([section, id]); }, toggle: () => { shown.push(['toggle']); } });
    expect(root.textContent).toContain('Filters to check');
    [...root.querySelectorAll<HTMLButtonElement>('#filters-to-check button.link')].find((b) => b.textContent === profile.name)!.click();
    expect(shown).toEqual([['configuration', p.id]]);
    const r = buildReport(state, new Date('2026-12-21T09:00:00Z'), 'all');
    expect(r.issues.find((g) => g.title === 'Filters to check')?.entries.map((e) => e.name)).toEqual([profile.name]);
    expect(toMarkdown(r)).toContain('Check filters: ');
  });
});

describe('panel and exports', () => {
  let root: HTMLElement; let state: ViewState;
  beforeEach(async () => {
    document.body.innerHTML = '<div id="r"></div>'; root = document.getElementById('r')!;
    state = initialState(); state.phase = 'ready'; state.model = await buildModel(await fixtureRaw());
    const item = (id: string, name: string, filterWarning?: string) => ({
      id, section: 'apps' as const, typeLabel: 'Win32 app', name, intent: 'Required, Available', resolution: 'Applies' as const, reason: 'Assigned.', via: ['Available: All users (user)'],
      state: { label: 'Available', tone: 'na' as const }, reported: true, gap: false, errorCode: null, lastReported: null, detail: [], ...(filterWarning ? { filterWarning } : {}),
    });
    state.sections.apps = { phase: 'ready', message: '', progress: '', data: { incomplete: [], items: [item('a', 'Contoso tool', 'Contoso warning.'), item('b', 'Contoso other')] } };
    state.openSections.add('apps');
  });
  it('marks the row and explains it when opened', () => {
    state.tab = 'assignments'; state.expanded.add('item:apps:a').add('item:apps:b');
    render(root, state, noActions());
    expect([...root.querySelectorAll('.row .bdg.warn')].map((e) => e.textContent)).toEqual(['Check filters']);
    expect([...root.querySelectorAll('.detail .warn')].map((e) => e.textContent)).toEqual(['Contoso warning.']);
  });
  it('lists it in Issues and counts it in the tab badge', () => {
    expect(issueLists(state.model!, state).filterWarnings.map((x) => x.item.name)).toEqual(['Contoso tool']);
    const badge = () => { render(root, state, noActions()); return Number([...root.querySelectorAll('[role="tab"] .bdg.warn')].map((e) => e.textContent)[0] ?? 0); };
    state.tab = 'issues'; const n = badge();
    expect(root.textContent).toContain('Filters to check');
    expect(root.textContent).toContain('Contoso warning.');
    delete state.sections.apps.data!.items[0].filterWarning;
    expect(badge()).toBe(n - 1);
  });
  it('has a counter at the top as soon as there is something to check, which opens Issues', () => {
    let opened = '';
    const tile = () => { render(root, state, { ...noActions(), setTab: (t) => { opened = t; } }); return [...root.querySelectorAll<HTMLButtonElement>('.counter')].find((e) => e.textContent?.includes('Check filters')); };
    const t = tile()!;
    expect([t.querySelector('.n')!.textContent, t.classList.contains('warn'), t.getAttribute('aria-label')]).toEqual(['1', true, '1 filters to check, open Issues']);
    t.click();
    expect(opened).toBe('issues');
    state.sections.apps = { phase: 'idle', message: '', progress: '', data: null };
    expect(tile()).toBeUndefined();
  });
  it('has the counter in the report too, which goes to the group', () => {
    const report = () => buildReport(state, new Date('2026-12-21T09:00:00Z'), 'all');
    expect(report().counters.at(-1)).toEqual({ label: 'Check filters', n: 1 });
    const doc = new DOMParser().parseFromString(toHtml(report()), 'text/html');
    const to = [...doc.querySelectorAll('.counter')].find((e) => e.textContent?.includes('Check filters'))!.getAttribute('data-goto')!;
    expect(doc.getElementById(to)?.textContent).toContain('Filters to check');
    delete state.sections.apps.data!.items[0].filterWarning;
    expect(report().counters.map((c) => c.label)).not.toContain('Check filters');
  });
  it('is in every export', () => {
    const r = buildReport(state, new Date('2026-12-21T09:00:00Z'), 'all');
    expect(r.issues.find((g) => g.title === 'Filters to check')?.entries.map((e) => [e.name, e.detail])).toEqual([['Contoso tool', 'Contoso warning.']]);
    expect(toHtml(r).match(/Contoso warning\./g)!.length).toBeGreaterThan(1);
    expect(toMarkdown(r).match(/Contoso warning\./g)).toHaveLength(2);
  });
});
