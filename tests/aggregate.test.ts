import { describe, expect, it } from 'vitest';
import { filterResultMap, formatVia, settingOutcome } from '../src/core/aggregate';
import type { Resolution, Status } from '../src/core/types';

const src = (rawValue: string, resolution: Resolution = 'Applies') => ({ rawValue, resolution });

describe('settingOutcome', () => {
  it('is Single for one applying source', () => expect(settingOutcome([src('1')])).toBe('Single'));
  it('treats true and false like 1 and 0 when comparing values', () => {
    expect(settingOutcome([{ rawValue: '1', resolution: 'Applies' }, { rawValue: 'true', resolution: 'Applies' }])).toBe('Duplicate');
    expect(settingOutcome([{ rawValue: '0', resolution: 'Applies' }, { rawValue: 'true', resolution: 'Applies' }])).toBe('Conflict');
  });
  it('is Duplicate for equal values', () => expect(settingOutcome([src('1'), src('1')])).toBe('Duplicate'));
  it('is Conflict for different values', () => expect(settingOutcome([src('1'), src('0')])).toBe('Conflict'));
  it('ignores sources that do not apply', () => expect(settingOutcome([src('1'), src('0', 'Excluded')])).toBe('Single'));
  it('uses all sources when none apply', () => expect(settingOutcome([src('1', 'Uncertain'), src('0', 'Uncertain')])).toBe('Conflict'));
  const rep = (rawValue: string, reportedSummary: Status) => ({ rawValue, resolution: 'Applies' as const, reportedSummary });
  it('leaves out a source Intune reports as not applicable', () => {
    expect(settingOutcome([rep('1', 'Succeeded'), rep('0', 'NotApplicable')])).toBe('Single');
    expect(settingOutcome([rep('1', 'NotApplicable'), rep('0', 'NotApplicable')])).toBe('Single');
  });
  it('leaves out a source Intune does not report while the device reports other profiles (live check, Android)', () => {
    expect(settingOutcome([rep('90', 'NotReported'), rep('60', 'NotReported')], true)).toBe('Single');
    expect(settingOutcome([rep('1', 'Succeeded'), rep('0', 'NotReported')], true)).toBe('Single');
  });
  it('still compares unreported sources while the device reports nothing yet', () => {
    expect(settingOutcome([rep('90', 'NotReported'), rep('60', 'NotReported')], false)).toBe('Conflict');
  });
  it('compares sources still loading or with an error', () => {
    expect(settingOutcome([rep('1', 'Loading'), rep('0', 'Error')], true)).toBe('Conflict');
  });
});

describe('filterResultMap', () => {
  it('normalizes results', () => {
    const m = filterResultMap([{ assignmentFilterId: 'a', evaluationResult: 'match' }, { assignmentFilterId: 'b', evaluationResult: 'notMatch' }, { assignmentFilterId: 'c', evaluationResult: 'failure' }]);
    expect([...m]).toEqual([['a', 'match'], ['b', 'notMatch'], ['c', 'unknown']]);
  });
});

describe('formatVia', () => {
  const groups = new Map([['g-dev', 'Contoso Devices']]);
  const filters = new Map([['f-1', 'Corporate devices']]);
  it('names groups and filters', () => {
    expect(formatVia({ kind: 'device', type: '#microsoft.graph.groupAssignmentTarget', groupId: 'g-dev', filterId: 'f-1', filterType: 'include', filterResult: 'match' }, groups, filters))
      .toBe("Group 'Contoso Devices' (device), filter include 'Corporate devices' = match");
  });
  it('names All devices and unknown groups', () => {
    expect(formatVia({ kind: 'device', type: '#microsoft.graph.allDevicesAssignmentTarget', groupId: null, filterId: null, filterType: null, filterResult: null }, groups, filters)).toBe('All devices (device)');
    expect(formatVia({ kind: 'user', type: '#microsoft.graph.groupAssignmentTarget', groupId: 'g-9', filterId: null, filterType: null, filterResult: null }, groups, filters)).toBe('Group g-9 (user)');
  });
});
