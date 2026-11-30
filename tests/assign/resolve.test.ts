import { describe, expect, it } from 'vitest';
import { resolveFor, makeItem } from '../../src/assign/context';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';
import { group, target } from '../../src/dev/builders';

const filtered = (id: string, type = 'include') =>
  target('groupAssignmentTarget', { groupId: 'g-dev', deviceAndAppManagementAssignmentFilterId: id, deviceAndAppManagementAssignmentFilterType: type });

describe('resolveFor', () => {
  it('resolves with the existing resolver and names groups and filters', async () => {
    const { graph, calls } = fixtureGraph();
    const r = await resolveFor(fixtureContext(graph), [filtered('f-laptops')], 'fx-filter-match', []);
    expect(r.resolution).toBe('Applies');
    expect(r.via).toEqual(["Group 'Contoso devices' (device), filter include 'Contoso laptops' = match"]);
    expect(calls).toEqual(['POST /deviceManagement/getAssignmentFiltersStatusDetails']);
  });
  it('does not evaluate filters for assignments that miss the device', async () => {
    const { graph, calls } = fixtureGraph();
    const r = await resolveFor(fixtureContext(graph), [group('g-other')], 'x', []);
    expect(r.resolution).toBe('NotTargeted');
    expect(calls).toEqual([]);
  });
  it('notes a failed filter evaluation and stays uncertain', async () => {
    const { graph } = fixtureGraph({ deny: /getAssignmentFiltersStatusDetails/ });
    const incomplete: string[] = [];
    const r = await resolveFor(fixtureContext(graph), [filtered('f-laptops')], 'fx-filter-match', incomplete);
    expect(r.resolution).toBe('Uncertain');
    expect(incomplete).toHaveLength(1);
  });
});

describe('makeItem', () => {
  it('marks a reported item that its assignments do not target as a gap', () => {
    const it1 = makeItem('compliance', { id: 'a', name: 'A', typeLabel: 'T' }, { resolution: 'NotTargeted', reason: 'x', via: [] }, { label: 'Compliant', tone: 'ok' });
    expect([it1.gap, it1.reported, it1.reason]).toEqual([true, true, 'Reported by Intune for this device, but not targeted according to its assignments.']);
  });
  it('shows an item without a state as not reported', () => {
    const it2 = makeItem('apps', { id: 'b', name: 'B', typeLabel: 'T' }, { resolution: 'Applies', reason: 'Assigned.', via: [] }, null);
    expect([it2.reported, it2.state]).toEqual([false, { label: 'Not reported', tone: 'na' }]);
  });
});
