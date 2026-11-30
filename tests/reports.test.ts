import { describe, expect, it } from 'vitest';
import { parseReport } from '../src/graph/reports';

const body = JSON.stringify({
  TotalRowCount: 3,
  Schema: [{ Column: 'ErrorCode' }, { Column: 'PolicyId' }, { Column: 'PolicyStatus' }, { Column: 'UnifiedPolicyType_loc' }],
  Values: [[0, 'p-1', 2, 'Settings catalog'], [0, 'p-2', 5, 'Settings catalog']],
});

describe('parseReport', () => {
  it('maps values by schema column', () => {
    const page = parseReport(body);
    expect(page.total).toBe(3);
    expect(page.rows).toEqual([
      { ErrorCode: 0, PolicyId: 'p-1', PolicyStatus: 2, UnifiedPolicyType_loc: 'Settings catalog' },
      { ErrorCode: 0, PolicyId: 'p-2', PolicyStatus: 5, UnifiedPolicyType_loc: 'Settings catalog' },
    ]);
  });
  it('handles an empty report', () => {
    expect(parseReport(JSON.stringify({ TotalRowCount: 0, Schema: [{ Column: 'A' }], Values: [] }))).toEqual({ total: 0, rows: [] });
  });
  it('falls back to the row count when TotalRowCount is missing', () => {
    expect(parseReport(JSON.stringify({ Schema: [{ Column: 'A' }], Values: [[1]] })).total).toBe(1);
  });
});
