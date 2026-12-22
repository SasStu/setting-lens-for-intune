import { describe, expect, it } from 'vitest';
import { resolveAssignment } from '../src/core/assignment';
import type { Assignment, FilterResult } from '../src/core/types';

const t = (type: string, extra: Record<string, string> = {}): Assignment => ({ target: { '@odata.type': `#microsoft.graph.${type}`, ...extra } });
const dev = new Set(['g-dev']);
const usr = new Set(['g-user']);
const run = (a: Assignment[], hasUser = true, filters: Record<string, FilterResult> = {}) =>
  resolveAssignment(a, dev, usr, hasUser, new Map(Object.entries(filters)));

describe('resolveAssignment', () => {
  it('applies through All devices', () => expect(run([t('allDevicesAssignmentTarget')]).state).toBe('Applies'));
  it('applies through All users only with a user', () => {
    expect(run([t('allLicensedUsersAssignmentTarget')]).via[0].kind).toBe('user');
    expect(run([t('allLicensedUsersAssignmentTarget')], false).state).toBe('NotTargeted');
  });
  it('applies through device and user groups', () => {
    expect(run([t('groupAssignmentTarget', { groupId: 'g-dev' })]).via[0].kind).toBe('device');
    expect(run([t('groupAssignmentTarget', { groupId: 'g-user' })]).via[0].kind).toBe('user');
  });
  it('is not targeted through other groups', () => expect(run([t('groupAssignmentTarget', { groupId: 'g-x' })]).state).toBe('NotTargeted'));
  it('is excluded by an exclusion of the same kind', () => {
    const r = run([t('groupAssignmentTarget', { groupId: 'g-dev' }), t('exclusionGroupAssignmentTarget', { groupId: 'g-dev' })]);
    expect(r.state).toBe('Excluded');
    expect(r.reason).toContain('g-dev');
  });
  it('is uncertain with an exclusion of another kind', () => {
    expect(run([t('groupAssignmentTarget', { groupId: 'g-dev' }), t('exclusionGroupAssignmentTarget', { groupId: 'g-user' })]).state).toBe('Uncertain');
  });
  it('evaluates filters', () => {
    const inc = t('allDevicesAssignmentTarget', { deviceAndAppManagementAssignmentFilterId: 'f', deviceAndAppManagementAssignmentFilterType: 'include' });
    const exc = t('allDevicesAssignmentTarget', { deviceAndAppManagementAssignmentFilterId: 'f', deviceAndAppManagementAssignmentFilterType: 'exclude' });
    expect(run([inc], true, { f: 'match' }).state).toBe('Applies');
    expect(run([inc], true, { f: 'notMatch' }).state).toBe('FilteredOut');
    expect(run([exc], true, { f: 'notMatch' }).state).toBe('Applies');
    expect(run([exc], true, { f: 'match' }).state).toBe('FilteredOut');
    const unknown = run([inc]);
    expect(unknown.state).toBe('Uncertain');
    expect(unknown.via[0].filterResult).toBe('unknown');
  });
  it('ignores filter type none', () => {
    expect(run([t('allDevicesAssignmentTarget', { deviceAndAppManagementAssignmentFilterId: 'f', deviceAndAppManagementAssignmentFilterType: 'none' })]).state).toBe('Applies');
  });
  it('skips assignments without a target', () => expect(run([{ target: null }]).state).toBe('NotTargeted'));
});

/** Microsoft's filter mode precedence when one policy reaches a device through several assignments: Exclude, then no filter, then Include. */
describe('resolveAssignment filter mode precedence', () => {
  const groups = new Set(['A', 'B', 'C']);
  const g = (groupId: string, filterId?: string, mode?: 'include' | 'exclude'): Assignment => ({
    target: { '@odata.type': '#microsoft.graph.groupAssignmentTarget', groupId, ...(filterId ? { deviceAndAppManagementAssignmentFilterId: filterId, deviceAndAppManagementAssignmentFilterType: mode } : {}) },
  });
  const run3 = (a: Assignment[], filters: Record<string, FilterResult> = {}) => resolveAssignment(a, groups, new Set(), false, new Map(Object.entries(filters)));

  it('a matching exclude filter wins over an assignment without a filter', () => {
    const r = run3([g('C'), g('B', 'fB', 'exclude')], { fB: 'match' });
    expect(r.state).toBe('FilteredOut');
    expect(r.via.map((v) => v.groupId)).toEqual(['B']);
  });
  it('a matching exclude filter wins over a matching include filter', () => {
    expect(run3([g('A', 'fA', 'include'), g('B', 'fB', 'exclude')], { fA: 'match', fB: 'match' }).state).toBe('FilteredOut');
  });
  it("Microsoft's example: include, exclude and no filter, and only the exclude filter decides", () => {
    const all = [g('A', 'fA', 'include'), g('B', 'fB', 'exclude'), g('C')];
    expect(run3(all, { fB: 'match' }).state).toBe('FilteredOut');
    const applies = run3(all, { fB: 'notMatch' });
    expect(applies.state).toBe('Applies');
    expect(applies.via.map((v) => v.groupId)).toEqual(['B']);
  });
  it('an exclude filter with an unknown result leaves it uncertain, also next to an assignment without a filter', () => {
    expect(run3([g('C'), g('B', 'fB', 'exclude')]).state).toBe('Uncertain');
  });
  it('with several exclude filters, one match is enough to keep it off the device', () => {
    expect(run3([g('A', 'fA', 'exclude'), g('B', 'fB', 'exclude')], { fA: 'notMatch', fB: 'match' }).state).toBe('FilteredOut');
    expect(run3([g('A', 'fA', 'exclude'), g('B', 'fB', 'exclude')], { fA: 'notMatch', fB: 'notMatch' }).state).toBe('Applies');
  });
  it('no filter wins over an include filter that does not match', () => {
    const r = run3([g('A', 'fA', 'include'), g('C')], { fA: 'notMatch' });
    expect(r.state).toBe('Applies');
    expect(r.via.map((v) => v.groupId)).toEqual(['C']);
  });
  it('include filters combine with OR', () => {
    expect(run3([g('A', 'fA', 'include'), g('B', 'fB', 'include')], { fA: 'notMatch', fB: 'match' }).state).toBe('Applies');
    expect(run3([g('A', 'fA', 'include'), g('B', 'fB', 'include')], { fA: 'notMatch', fB: 'notMatch' }).state).toBe('FilteredOut');
    expect(run3([g('A', 'fA', 'include'), g('B', 'fB', 'include')], { fA: 'notMatch' }).state).toBe('Uncertain');
  });
});
