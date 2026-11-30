import { mapLimit } from '../collect/limit';
import { SCRIPTS_SCOPE } from '../core/constants';
import type { PlatformId } from '../core/platform';
import type { Assignment } from '../core/types';
import { byName, makeItem, message, resolveFor, note } from './context';
import { remediationRunStates, runStates, scriptList } from './endpoints';
import type { SectionSource } from './sections';
import type { AssignmentItem, DetailRow, ItemState } from './types';

interface Script { id: string; displayName: string; lastModifiedDateTime?: string; assignments?: Assignment[] }
interface RunState { id?: string; runState?: string; errorCode?: number | null; lastStateUpdateDateTime?: string }
interface RemediationState { id?: string; detectionState?: string; remediationState?: string; lastStateUpdateDateTime?: string }

const KINDS: { platform: PlatformId; collection: string; typeLabel: string; remediation?: true }[] = [
  { platform: 'windows', collection: 'deviceManagementScripts', typeLabel: 'Platform script' },
  { platform: 'windows', collection: 'deviceHealthScripts', typeLabel: 'Remediation', remediation: true },
  { platform: 'macos', collection: 'deviceShellScripts', typeLabel: 'Shell script' },
  { platform: 'macos', collection: 'deviceCustomAttributeShellScripts', typeLabel: 'Custom attribute' },
];

const RUN: Record<string, ItemState> = {
  success: { label: 'Succeeded', tone: 'ok' }, fail: { label: 'Failed', tone: 'err' }, scriptError: { label: 'Script error', tone: 'err' },
  pending: { label: 'Pending', tone: 'na' }, notApplicable: { label: 'Not applicable', tone: 'na' }, unknown: { label: 'Unknown', tone: 'warn' },
};
const DETECTION: Record<string, ItemState> = {
  success: { label: 'No issue found', tone: 'ok' }, fail: { label: 'Issue found', tone: 'warn' }, scriptError: { label: 'Script error', tone: 'err' },
  pending: { label: 'Pending', tone: 'na' }, notApplicable: { label: 'Not applicable', tone: 'na' }, unknown: { label: 'Unknown', tone: 'warn' },
};
const REMEDIATION: Record<string, ItemState> = {
  success: { label: 'Remediated', tone: 'ok' }, remediationFailed: { label: 'Remediation failed', tone: 'err' }, scriptError: { label: 'Script error', tone: 'err' },
  skipped: { label: 'Skipped', tone: 'na' }, unknown: { label: 'Unknown', tone: 'warn' },
};
const pick = (map: Record<string, ItemState>, v: string | undefined): ItemState => map[v ?? ''] ?? { label: v || 'Unknown', tone: 'warn' };

function remediationItemState(s: RemediationState): ItemState {
  const rem = pick(REMEDIATION, s.remediationState);
  if (s.remediationState && s.remediationState !== 'unknown' && s.remediationState !== 'skipped') return rem;
  return pick(DETECTION, s.detectionState);
}

/** Run state ids are <scriptId>:<managedDeviceId> (graph notes). */
const forDevice = <T extends { id?: string }>(rows: T[], scriptId: string, deviceId: string) =>
  rows.find((r) => r.id?.toLowerCase() === `${scriptId}:${deviceId}`.toLowerCase());

export const scriptsSource: SectionSource = {
  id: 'scripts', title: 'Scripts', scopes: [SCRIPTS_SCOPE], platforms: ['windows', 'macos'],
  async load(ctx, progress) {
    const incomplete: string[] = [];
    const kinds = KINDS.filter((k) => k.platform === ctx.platform.id);
    const items: AssignmentItem[] = [];
    for (const kind of kinds) {
      progress(`Reading ${kind.typeLabel.toLowerCase()}s`);
      const scripts = await ctx.graph.getAll<Script>(scriptList(kind.collection))
        .catch((e) => { note(incomplete, `${kind.typeLabel}s could not be read`, e); return [] as Script[]; });
      const found = await mapLimit(scripts, ctx.concurrency, async (s) => {
        const r = await resolveFor(ctx, s.assignments ?? [], s.id, incomplete);
        // States are read only for scripts whose assignments reach the device, so a large tenant does not cost a call per script.
        if (r.resolution === 'NotTargeted') return null;
        const base = { id: s.id, name: s.displayName, typeLabel: kind.typeLabel };
        if (kind.remediation) {
          // The per-device call returns the script output whatever $select says, so the device's row comes from the
          // remediation's own run states, which honor $select (graph notes).
          const rows = await ctx.graph.getAll<RemediationState>(remediationRunStates(s.id))
            .catch((e) => { note(incomplete, `Run state of ${s.displayName} could not be read`, e); return [] as RemediationState[]; });
          const st = forDevice(rows, s.id, ctx.deviceId);
          const detail: DetailRow[] = st ? [{ name: 'Detection', value: '', state: pick(DETECTION, st.detectionState) }, { name: 'Remediation', value: '', state: pick(REMEDIATION, st.remediationState) }] : [];
          return makeItem('scripts', base, r, st ? remediationItemState(st) : null, { detail, lastReported: st?.lastStateUpdateDateTime ?? null, lastModified: s.lastModifiedDateTime });
        }
        const runs = await ctx.graph.getAll<RunState>(runStates(kind.collection, s.id, ctx.deviceId))
          .catch((e) => { note(incomplete, `Run state of ${s.displayName} could not be read`, e); return [] as RunState[]; });
        const run = forDevice(runs, s.id, ctx.deviceId) ?? runs[0];
        return makeItem('scripts', base, r, run ? pick(RUN, run.runState) : null, {
          errorCode: run && run.errorCode ? run.errorCode : null, lastReported: run?.lastStateUpdateDateTime ?? null, lastModified: s.lastModifiedDateTime,
        });
      });
      items.push(...found.filter((x): x is AssignmentItem => x !== null));
    }
    return { items: items.sort(byName), incomplete };
  },
};
