import { ZERO_GUID } from '../core/constants';
import type { Assignment, FilterEvaluation } from '../core/types';
import type { GraphLike } from './collect';

export function filterIds(assignments: Assignment[] | undefined): string[] {
  const ids = (assignments ?? [])
    .map((a) => a?.target)
    .filter((t) => t?.deviceAndAppManagementAssignmentFilterId && t.deviceAndAppManagementAssignmentFilterType !== 'none')
    .map((t) => String(t?.deviceAndAppManagementAssignmentFilterId));
  return [...new Set(ids)];
}

export async function evaluateFilters(graph: GraphLike, deviceId: string, userId: string | null, payloadId: string, assignmentFilterIds: string[]): Promise<FilterEvaluation[]> {
  const resp = await graph.post<{ evalutionSummaries?: FilterEvaluation[] }>('/deviceManagement/getAssignmentFiltersStatusDetails', {
    managedDeviceId: deviceId, payloadId, userId: userId ?? ZERO_GUID, assignmentFilterIds, skip: 0, top: 50,
  });
  // The API spells the property "evalutionSummaries".
  return (resp.evalutionSummaries ?? []).filter(Boolean).map((e) => ({ assignmentFilterId: e.assignmentFilterId, evaluationResult: e.evaluationResult }));
}
