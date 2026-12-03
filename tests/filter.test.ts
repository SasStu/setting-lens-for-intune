import { describe, expect, it } from 'vitest';
import { emptyFilter, filterProfiles, filterSettings, isFiltering, profileCount, withUnreportedConflicts } from '../src/core/filter';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';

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
});
