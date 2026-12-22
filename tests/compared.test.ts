// @vitest-environment jsdom
// The comparison chips in Assignments and Issues: one pure rule each (src/panel/compared.ts).
import { describe, expect, it } from 'vitest';
import type { ItemMatch } from '../src/assign/compare';
import type { AssignmentItem } from '../src/assign/types';
import type { BaselineLabel, DeviceLabel, Profile, Setting } from '../src/core/types';
import { fixtureTemplate } from '../src/dev/template';
import { comparisonFilter, entryShown, filterIssues, hiddenLine, profileHasLabel, profileShown, settingShown, type ComparisonFilter } from '../src/panel/compared';
import { BASELINE_CHIP, type BaselineChip, type IssueLists } from '../src/panel/labels';
import { set, src } from './device-setting';
import { compared } from './reference-case';

const profile = (id: string) => ({ id, name: `Contoso ${id}`, unmatchedResults: [] }) as unknown as Profile;
const match = (label: DeviceLabel): ItemMatch => ({ label, why: [], reference: null });
const template = (label: BaselineLabel): ComparisonFilter => ({ kind: 'template', label });
const device = (...labels: DeviceLabel[]): ComparisonFilter => ({ kind: 'device', labels });
/** A setting of profile p1 (and p2) with a template label. */
const labelled = (key: string, label: BaselineLabel, profiles = ['p1']): Setting =>
  set(key, 'v', { baseline: { label, recommended: '', sources: profiles.map(() => label) } }, profiles.map((p) => src(p, 'v')));

describe('comparisonFilter', () => {
  it('is null while nothing is compared or All is chosen', async () => {
    const { state } = await compared();
    expect(comparisonFilter(state)).toBeNull();
    state.compareWith = 'template';
    state.filter.device = 'different';
    expect(comparisonFilter(state)).toBeNull();
  });
  it('names the device chip while the reference device is compared', async () => {
    const { state } = await compared();
    state.filter.device = 'onlyA';
    expect(comparisonFilter(state)).toEqual(device('onlyA'));
    state.filter.device = 'differences';
    expect(comparisonFilter(state)).toEqual(device('different', 'differentStatus', 'onlyA', 'onlyB'));
  });
  it('names the template chip only while the template is there to compare with', async () => {
    const { state } = await compared();
    state.compareWith = 'template';
    state.filter.baseline = 'notSet';
    expect(comparisonFilter(state)).toBeNull();
    state.template = { list: [fixtureTemplate], picked: fixtureTemplate.id, items: [], message: '' };
    expect(comparisonFilter(state)).toEqual(template('notSet'));
  });
});

describe('a profile under a template chip', () => {
  const settings = [labelled('a', 'same', ['p1', 'p2']), labelled('b', 'different', ['p2']), labelled('c', 'manual', ['p3']), set('d', 'v', {}, [src('p4', 'v')])];
  it('counts when its own source of a setting has the label', () => {
    expect(['p1', 'p2', 'p3', 'p4'].map((id) => profileHasLabel(profile(id), settings, 'different'))).toEqual([false, true, false, false]);
    expect(['p1', 'p2', 'p3', 'p4'].map((id) => profileHasLabel(profile(id), settings, 'same'))).toEqual([true, true, false, false]);
  });
  it('never counts for Not set: those settings belong to no profile', () => {
    expect(['p1', 'p2', 'p3', 'p4'].some((id) => profileHasLabel(profile(id), [...settings, set('e', '', { templateRow: true, baseline: { label: 'notSet', recommended: '1', sources: [] } }, [])], 'notSet'))).toBe(false);
  });
});

describe('a profile by its own source of a setting', () => {
  /** One setting set by several profiles, each source with its own label; the setting has the worst. */
  const mixed = (key: string, label: BaselineLabel, sources: [string, BaselineLabel | null][]): Setting =>
    set(key, 'v', { baseline: { label, recommended: '1', sources: sources.map(([, l]) => l) } }, sources.map(([p]) => src(p, 'v')));
  /** The profiles each template chip shows. */
  const byChip = (settings: Setting[], ids: string[]) => Object.fromEntries((Object.keys(BASELINE_CHIP) as BaselineChip[]).filter((k) => k !== 'all')
    .map((k) => [k, ids.filter((id) => profileShown(template(k as BaselineLabel), profile(id), settings, undefined))]));
  it('shows only the profile that sets a setting differently; Same has no chip', () => {
    const settings = [mixed('x', 'different', [['p1', 'same'], ['p2', 'different']])];
    expect(byChip(settings, ['p1', 'p2'])).toEqual({ different: ['p2'], notSet: [], manual: [] });
    expect(Object.keys(BASELINE_CHIP)).not.toContain('same');
  });
  it('never shows a source that does not count for the shown value', () => {
    const settings = [mixed('x', 'different', [['p1', 'different'], ['p3', null]])];
    expect(byChip(settings, ['p1', 'p3'])).toEqual({ different: ['p1'], notSet: [], manual: [] });
  });
  it('applies to resolution gaps and unmatched results in Issues', () => {
    const settings = [mixed('x', 'different', [['p1', 'same'], ['p2', 'different']])];
    const lists = { conflicts: [], errors: [], notReported: [], gaps: [profile('p1'), profile('p2')], unmatched: [{ p: profile('p1'), r: { name: 'Contoso result', status: 'Error', errorCode: 1 } }], itemErrors: [], filterWarnings: [], profileFilterWarnings: [], notLoaded: [] } as unknown as IssueLists;
    const { lists: l } = filterIssues(lists, template('different'), { labelled: settings, profileMatch: () => undefined, itemMatch: () => undefined });
    expect([l.gaps.map((p) => p.id), l.unmatched]).toEqual([['p2'], []]);
  });
});

describe('profiles and entries by the comparison filter', () => {
  const settings = [labelled('a', 'different', ['p1'])];
  it('shows everything without a filter', () => {
    expect([profileShown(null, profile('p9'), settings, undefined), entryShown(null, undefined)]).toEqual([true, true]);
  });
  it('filters by their own label against the reference device; Only on reference shows the reference rows', () => {
    expect([profileShown(device('different'), profile('p1'), [], match('different')), profileShown(device('different'), profile('p1'), [], match('same'))]).toEqual([true, false]);
    expect([entryShown(device('onlyA'), match('onlyA')), entryShown(device('onlyA'), match('onlyB')), entryShown(device('notCompared'), undefined)]).toEqual([true, false, false]);
  });
  it('shows a profile by its settings under a template chip, and hides apps, scripts and other entries', () => {
    expect([profileShown(template('different'), profile('p1'), settings, undefined), profileShown(template('different'), profile('p2'), settings, undefined)]).toEqual([true, false]);
    expect(entryShown(template('different'), undefined)).toBe(false);
  });
  it('filters a setting by its own label of either kind', () => {
    const s = { ...labelled('a', 'manual'), device: { label: 'onlyB' as const, why: [], reference: null } };
    expect([settingShown(null, s), settingShown(template('manual'), s), settingShown(template('same'), s), settingShown(device('onlyB'), s), settingShown(device('same'), s), settingShown(device('same'), undefined)])
      .toEqual([true, true, false, true, false, false]);
  });
});

describe('the issue lists under the comparison filter', () => {
  const item = (id: string) => ({ id, name: `Contoso ${id}` }) as AssignmentItem;
  const lists = (): IssueLists => ({
    conflicts: [set('c1', 'v'), set('c2', 'v')],
    errors: [set('e1', 'v')],
    notReported: [set('n1', 'v')],
    gaps: [profile('p1'), profile('p2')],
    unmatched: [{ p: profile('p1'), r: { name: 'Contoso result', status: 'Error', errorCode: 1 } }] as IssueLists['unmatched'],
    itemErrors: [{ section: 'apps', item: item('i1') }, { section: 'apps', item: item('i2') }] as IssueLists['itemErrors'],
    filterWarnings: [{ section: 'apps', item: item('i2') }] as IssueLists['filterWarnings'],
    profileFilterWarnings: [profile('p2')],
    notLoaded: [],
  });
  const withDevice = (key: string, label: DeviceLabel) => ({ ...set(key, 'v'), device: { label, why: [], reference: null } });
  const by = {
    labelled: [withDevice('c1', 'different'), withDevice('c2', 'same'), withDevice('e1', 'same'), withDevice('n1', 'different')],
    profileMatch: (p: Profile) => match(p.id === 'p1' ? 'different' : 'same'),
    itemMatch: (_: string, i: AssignmentItem) => match(i.id === 'i2' ? 'different' : 'notCompared'),
  };
  it('keeps every list as it is without a filter', () => {
    expect(filterIssues(lists(), null, by)).toEqual({ lists: lists(), hidden: 0 });
  });
  it('filters settings, assignment errors, gaps and unmatched results by their label against the reference device', () => {
    const { lists: l, hidden } = filterIssues(lists(), device('different'), by);
    expect([l.conflicts.map((s) => s.key), l.errors, l.notReported.map((s) => s.key), l.gaps.map((p) => p.id), l.unmatched.length, l.itemErrors.map((x) => x.item.id), l.filterWarnings.length, l.profileFilterWarnings.length])
      .toEqual([['c1'], [], ['n1'], ['p1'], 1, ['i2'], 1, 0]);
    expect(hidden).toBe(5);
  });
  it('hides assignment errors under a template chip and keeps profiles by their settings', () => {
    const t = { ...by, labelled: [labelled('c1', 'different', ['p2']), labelled('c2', 'same'), labelled('e1', 'same'), labelled('n1', 'same')] };
    const { lists: l, hidden } = filterIssues(lists(), template('different'), t);
    expect([l.conflicts.map((s) => s.key), l.errors, l.notReported, l.gaps.map((p) => p.id), l.unmatched, l.itemErrors]).toEqual([['c1'], [], [], ['p2'], [], []]);
    expect(hidden).toBe(8);
  });
  it('keeps every difference under All differences, and leaves out what is not compared', () => {
    const differences = device('different', 'onlyA', 'onlyB');
    expect([entryShown(differences, match('onlyA')), entryShown(differences, match('onlyB')), entryShown(differences, match('different')), entryShown(differences, match('notCompared')), entryShown(differences, match('same'))])
      .toEqual([true, true, true, false, false]);
    expect([profileShown(differences, profile('p1'), [], match('different')), profileShown(differences, profile('p1'), [], match('same'))]).toEqual([true, false]);
    const { lists: l, hidden } = filterIssues(lists(), differences, by);
    expect([l.conflicts.map((s) => s.key), l.errors, l.notReported.map((s) => s.key), l.gaps.map((p) => p.id), l.unmatched.length, l.itemErrors.map((x) => x.item.id), hidden])
      .toEqual([['c1'], [], ['n1'], ['p1'], 1, ['i2'], 5]);
  });
  it('says how many issues the filter hides', () => {
    expect([hiddenLine(0), hiddenLine(1), hiddenLine(4)]).toEqual([null, '1 issue hidden by the comparison filter', '4 issues hidden by the comparison filter']);
  });
});
