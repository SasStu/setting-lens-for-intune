import { describe, expect, it } from 'vitest';
import { type DeviceFilter, emptyFilter, type FilterState, filterProfiles, filterSettings, isFiltering, profileCount, settingMatches, unreported, withUnreportedConflicts } from '../src/core/filter';
import { buildModel } from '../src/core/model';
import type { DeviceLabel, Setting } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { set } from './device-setting';

const settings = async () => (await buildModel(await fixtureRaw())).settings;
const names = (list: { displayName: string }[]) => list.map((s) => s.displayName).sort();
const every = () => ({ ...emptyFilter(), showNotReported: true });

describe('withUnreportedConflicts', () => {
  it('shows a conflict between unreported profiles only while not reported settings are shown', async () => {
    const base = (await settings())[0];
    const s = { ...base, outcome: 'Duplicate' as const, effectiveValue: '90', unreportedConflict: true as const };
    expect(withUnreportedConflicts([s], emptyFilter())[0]).toMatchObject({ outcome: 'Duplicate', effectiveValue: '90' });
    expect(withUnreportedConflicts([s], every())[0]).toMatchObject({ outcome: 'Conflict', effectiveValue: 'Conflict' });
    expect(withUnreportedConflicts([s], { ...emptyFilter(), notReported: true })[0].outcome).toBe('Conflict');
    expect(withUnreportedConflicts([base], every())[0]).toBe(base);
  });
});

describe('filterSettings', () => {
  it('returns everything when not reported settings are shown', async () => {
    expect(await settings()).toHaveLength(7);
    expect(filterSettings(await settings(), every())).toHaveLength(7);
  });
  it('hides settings that no profile reports by default', async () => {
    const all = await settings();
    const shown = filterSettings(all, emptyFilter());
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(all.length);
    expect(shown.every((s) => s.sources.some((x) => x.reportedSummary !== 'NotReported'))).toBe(true);
    expect(isFiltering(emptyFilter())).toBe(false);
    expect(isFiltering(every())).toBe(false);
  });
  it('searches names, values and profile names', async () => {
    const all = await settings();
    expect(names(filterSettings(all, { ...every(), query: 'ARCHIVE' }))).toEqual(['Allow Archive Scanning']);
    expect(names(filterSettings(all, { ...every(), query: 'bits pilot' }))).toEqual(['Bandwidth Throttling Start Time']);
    expect(names(filterSettings(all, { ...every(), query: 'intranet' }))).toEqual(['Configure the home page URL']);
  });
  it('applies chips', async () => {
    const all = await settings();
    expect(filterSettings(all, { ...every(), conflicts: true })).toHaveLength(1);
    expect(filterSettings(all, { ...every(), errors: true })).toHaveLength(1);
    expect(filterSettings(all, { ...every(), notReported: true })).toHaveLength(2);
    expect(filterSettings(all, { ...every(), notReported: true, query: 'recovery' })).toHaveLength(1);
    expect(isFiltering({ ...emptyFilter(), errors: true })).toBe(true);
  });
  it('does not treat chips that only hide or show rows as a search (the tree stays as the user left it)', () => {
    expect(isFiltering({ ...emptyFilter(), hideNotApplicable: true })).toBe(false);
    expect(isFiltering({ ...emptyFilter(), showNotReported: true })).toBe(false);
  });
  it('shows not reported settings with the Not reported chip even when they are hidden by default', async () => {
    const all = await settings();
    expect(filterSettings(all, { ...emptyFilter(), notReported: true })).toHaveLength(2);
  });
  it('shows only settings set by multiple profiles: duplicates and conflicts, sources of one profile counted once', async () => {
    const base = (await settings())[0];
    const src = (profileId: string) => ({ ...base.sources[0], profileId, reportedSummary: 'Succeeded' as const });
    const dup = { ...base, displayName: 'dup', outcome: 'Duplicate' as const, sources: [src('p1'), src('p2')] };
    const conflict = { ...base, displayName: 'conflict', outcome: 'Conflict' as const, sources: [src('p1'), src('p3')] };
    const single = { ...base, displayName: 'single', outcome: 'Single' as const, sources: [src('p1')] };
    const sameProfile = { ...base, displayName: 'same', outcome: 'Duplicate' as const, sources: [src('p4'), src('p4')] };
    expect([dup, conflict, single, sameProfile].map(profileCount)).toEqual([2, 2, 1, 1]);
    expect(names(filterSettings([dup, conflict, single, sameProfile], { ...every(), multipleProfiles: true }))).toEqual(['conflict', 'dup']);
    expect(filterSettings([dup, conflict, single, sameProfile], every())).toHaveLength(4);
    expect(emptyFilter().multipleProfiles).toBe(false);
    expect(isFiltering({ ...emptyFilter(), multipleProfiles: true })).toBe(true);
  });
  it('narrows only what is shown: unreported settings stay hidden by default', async () => {
    const all = await settings();
    const shown = filterSettings(all, { ...emptyFilter(), multipleProfiles: true });
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((s) => profileCount(s) >= 2 && s.sources.some((x) => x.reportedSummary !== 'NotReported'))).toBe(true);
  });
  it('shows the settings of update profiles by default, but still hides other unreported settings', async () => {
    const all = (await buildModel(await fixtureRaw({ legacy: true }))).settings;
    const shown = filterSettings(all, emptyFilter());
    const version = all.find((s) => s.key === 'update:Feature updates:featureUpdateVersion')!;
    expect(version.reported).toBe('NotReported');
    expect(unreported(version)).toBe(false);
    expect(shown).toContain(version);
    expect(shown.length).toBeLessThan(all.length);
  });
  it('hides NotApplicable', async () => {
    const all = await settings();
    all[0].reported = 'NotApplicable';
    expect(filterSettings(all, { ...every(), hideNotApplicable: true })).toHaveLength(6);
  });
});

describe('filterProfiles', () => {
  const profiles = async () => (await buildModel(await fixtureRaw())).profiles;
  const all = { query: '', errors: false, showNotReported: true };
  it('returns all profiles without a filter', async () => {
    const p = await profiles();
    expect(filterProfiles(p, all)).toHaveLength(p.length);
  });
  it('searches profile names, assignment and reason, case-insensitive', async () => {
    const p = await profiles();
    expect(filterProfiles(p, { ...all, query: 'DEFENDER' }).map((x) => x.name).sort()).toEqual(['Contoso Defender baseline', 'Contoso Defender strict']);
    expect(filterProfiles(p, { ...all, query: 'corporate devices' }).map((x) => x.name)).toEqual(['Contoso Defender strict']);
    expect(filterProfiles(p, { ...all, query: 'g-dev' }).map((x) => x.name)).toEqual(['Contoso BITS pilot']);
  });
  it('keeps only profiles with an error', async () => {
    expect(filterProfiles(await profiles(), { ...all, errors: true }).map((x) => x.name)).toEqual(['Contoso Defender strict']);
  });
  it('hides profiles Intune does not report unless asked', async () => {
    const p = await profiles();
    p[0].reported = [];
    expect(filterProfiles(p, { ...all, showNotReported: false })).toHaveLength(p.length - 1);
  });
  it('shows update profiles without "Show not reported": the device report never has a status for them', async () => {
    const p = (await buildModel(await fixtureRaw({ legacy: true }))).profiles;
    const update = p.find((x) => x.id === 'u-f')!;
    expect(update.reported).toEqual([]);
    expect(filterProfiles(p, { ...all, showNotReported: false }).map((x) => x.id)).toContain('u-f');
  });
});

describe('template filter', () => {
  const s = (label?: 'same' | 'different' | 'notSet' | 'manual', templateRow = false): Setting => ({
    key: 'k', parentKey: null, scope: 'device', displayName: 'Contoso', categoryPath: ['C'], outcome: 'Single', reported: templateRow ? 'Unavailable' : 'Succeeded', effectiveValue: '', sources: [],
    ...(label ? { baseline: { label, recommended: 'On', sources: [] } } : {}), ...(templateRow ? { templateRow: true as const } : {}),
  });
  const at = (baseline: FilterState['baseline'], patch: Partial<FilterState> = {}): FilterState => ({ ...emptyFilter(), baseline, ...patch });
  it('shows one label at a time; All leaves the settings no profile sets out', () => {
    expect(emptyFilter().baseline).toBe('all');
    const rows = [s(), s('same'), s('different'), s('manual'), s('notSet', true), s('manual', true)];
    const shown = (f: FilterState['baseline']) => rows.map((x) => (settingMatches(x, at(f)) ? 1 : 0)).join('');
    expect([shown('all'), shown('different'), shown('notSet'), shown('manual'), shown('any')]).toEqual(['111100', '001000', '000010', '000101', '111111']);
  });
  it('combines with the chips and the search', () => {
    expect(settingMatches(s('different'), at('different', { errors: true }))).toBe(false);
    expect(settingMatches({ ...s('different'), reported: 'Error' }, at('different', { errors: true }))).toBe(true);
    expect(settingMatches(s('notSet', true), at('notSet', { query: 'conto' }))).toBe(true);
    expect(settingMatches(s('notSet', true), at('notSet', { query: 'other' }))).toBe(false);
    expect(settingMatches(s('notSet', true), at('notSet', { notReported: true }))).toBe(false);
  });
  it('a label also shows settings no profile reports, so its number is what it lists', () => {
    const hidden = { ...s('different'), reported: 'NotReported' as const, sources: [{ reportedSummary: 'NotReported' }] as never };
    expect([settingMatches(hidden, at('all')), settingMatches(hidden, at('different'))]).toEqual([false, true]);
  });
  it('opens the tree like the other filters', () => {
    expect([isFiltering(at('all')), isFiltering(at('any')), isFiltering(at('notSet'))]).toEqual([false, false, true]);
  });
});

describe('device filter', () => {
  const s = (key: string, label: DeviceLabel, referenceRow = false): Setting => ({ ...set(key, 'On'), device: { label, why: [], reference: null }, ...(referenceRow ? { referenceRow: true as const } : {}) });
  const list = [s('a', 'same'), s('b', 'different'), s('c', 'onlyB'), s('d', 'onlyA', true), s('e', 'notCompared')];
  const keys = (device: DeviceFilter) => filterSettings(list, { ...emptyFilter(), device }).map((x) => x.key);
  it('All hides the reference rows; a label shows only its settings', () => {
    expect(keys('all')).toEqual(['a', 'b', 'c', 'e']);
    expect(keys('different')).toEqual(['b']);
    expect(keys('onlyA')).toEqual(['d']);
    expect(keys('notCompared')).toEqual(['e']);
    expect(keys('any')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('All differences shows Different, Only on reference and Only on this device, without Not compared', () => {
    expect(keys('differences')).toEqual(['b', 'c', 'd']);
  });
  it('a label counts as filtering', () => {
    expect([isFiltering({ ...emptyFilter(), device: 'all' }), isFiltering({ ...emptyFilter(), device: 'onlyB' }), isFiltering({ ...emptyFilter(), device: 'differences' })]).toEqual([false, true, true]);
  });
});
