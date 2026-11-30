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
