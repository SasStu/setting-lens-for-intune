import { describe, expect, it } from 'vitest';
import { resolveStatus, statusLabel, worstStatus } from '../src/core/status';

describe('resolveStatus', () => {
  it('maps the confirmed codes', () => {
    expect(resolveStatus(1)).toBe('NotApplicable');
    expect(resolveStatus(2)).toBe('Succeeded');
    expect(resolveStatus(5)).toBe('Error');
    expect(resolveStatus('2')).toBe('Succeeded');
  });
  it('keeps unknown codes visible', () => expect(resolveStatus(3)).toBe('Unknown(3)'));
  it('treats missing as NotReported', () => {
    expect(resolveStatus(null)).toBe('NotReported');
    expect(resolveStatus(undefined)).toBe('NotReported');
    expect(resolveStatus('')).toBe('NotReported');
  });
});

describe('statusLabel', () => {
  it('says that Intune shows no status for 8', () => expect(statusLabel(resolveStatus(8))).toBe('No status in Intune (8)'));
  it('keeps the number of any other code it does not know', () => expect(statusLabel(resolveStatus(3))).toBe('Unknown(3)'));
});

describe('worstStatus', () => {
  it('returns NotReported for nothing', () => expect(worstStatus([])).toBe('NotReported'));
  it('ranks Error highest', () => expect(worstStatus(['Succeeded', 'Error', 'Unknown(3)'])).toBe('Error'));
  it('ranks Unknown above NotReported', () => expect(worstStatus(['NotReported', 'Unknown(7)'])).toBe('Unknown(7)'));
  it('ranks Unavailable like Unknown', () => expect(worstStatus(['NotReported', 'Unavailable'])).toBe('Unavailable'));
  it('ranks NotReported above Loading above Succeeded', () => {
    expect(worstStatus(['Loading', 'NotReported'])).toBe('NotReported');
    expect(worstStatus(['Succeeded', 'Loading'])).toBe('Loading');
  });
  it('ranks Succeeded above NotApplicable', () => expect(worstStatus(['NotApplicable', 'Succeeded'])).toBe('Succeeded'));
});
