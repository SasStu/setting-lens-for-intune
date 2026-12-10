import { appsSource } from '../../src/assign/apps';
import { buildModel } from '../../src/core/model';
import type { Setting, Status } from '../../src/core/types';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';
import { fixtureRaw } from '../../src/dev/fixture';
import { initialState, type ViewState } from '../../src/panel/state';

/** The fixture device, ready to export; Apps loaded when asked. */
export async function ready(patch: Partial<ViewState> = {}, apps = false): Promise<ViewState> {
  const s: ViewState = { ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw()), loadedAt: '2026-11-28T09:00:00Z', ...patch };
  if (apps) s.sections.apps = { phase: 'ready', data: await appsSource.load(fixtureContext(fixtureGraph().graph), () => {}), message: '', progress: '' };
  return s;
}

interface Case { name: string; outcome?: Setting['outcome']; reported: Status; sources: [profile: string, value: string, reported: Status][]; unreportedConflict?: true }
/** Every mix the filter chips tell apart, also two at once; the fixture device has no such conflicts or not applicable settings. */
const CASES: Case[] = [
  { name: 'Plain', reported: 'Succeeded', sources: [['A', 'On', 'Succeeded']] },
  { name: 'Conflict', outcome: 'Conflict', reported: 'Succeeded', sources: [['A', '1', 'Succeeded'], ['B', '2', 'Succeeded']] },
  { name: 'Conflict in error', outcome: 'Conflict', reported: 'Error', sources: [['A', '1', 'Error'], ['B', '2', 'Succeeded']] },
  { name: 'Conflict no profile reports', outcome: 'Conflict', reported: 'NotReported', sources: [['A', '1', 'NotReported'], ['B', '2', 'NotReported']] },
  { name: 'Unreported conflict', outcome: 'Duplicate', reported: 'NotReported', sources: [['A', '90', 'NotReported'], ['B', '30', 'NotReported']], unreportedConflict: true },
  { name: 'Conflict with an unreported profile', outcome: 'Single', reported: 'NotReported', sources: [['A', '90', 'Succeeded'], ['B', '30', 'NotReported']], unreportedConflict: true },
  { name: 'Unreported conflict in error', outcome: 'Single', reported: 'Error', sources: [['A', '90', 'Error'], ['B', '30', 'NotReported']], unreportedConflict: true },
  { name: 'Unreported', reported: 'NotReported', sources: [['A', 'Off', 'NotReported']] },
  { name: 'Duplicate', outcome: 'Duplicate', reported: 'Succeeded', sources: [['A', 'On', 'Succeeded'], ['B', 'On', 'Succeeded']] },
  { name: 'Twice from one profile', outcome: 'Duplicate', reported: 'Succeeded', sources: [['A', 'On', 'Succeeded'], ['A', 'On', 'Succeeded']] },
  { name: 'Error', reported: 'Error', sources: [['A', 'On', 'Error']] },
  { name: 'Not applicable', reported: 'NotApplicable', sources: [['A', 'On', 'NotApplicable']] },
  { name: 'Not applicable conflict', outcome: 'Conflict', reported: 'NotApplicable', sources: [['A', '1', 'NotApplicable'], ['B', '2', 'NotApplicable']] },
  { name: 'Unknown status', reported: 'Unknown(7)', sources: [['A', 'On', 'Unknown(7)']] },
];

/** The fixture device with the cases above added to its settings; "Plain" also has a nested setting. */
export async function mixed(patch: Partial<ViewState> = {}, apps = false): Promise<ViewState> {
  const s = await ready(patch, apps);
  const model = s.model!;
  const like = model.settings.find((x) => x.sources.length > 0)!;
  const made = CASES.map((c): Setting => {
    const { unreportedConflict: _, parentKey: __, alsoUnder: ___, reportedFrom: ____, ...base } = like;
    return {
      ...base, key: `case/${c.name}`, parentKey: null, displayName: c.name, categoryPath: ['Cases', c.name.startsWith('Unreported') ? 'Unreported' : 'Other'],
      outcome: c.outcome ?? 'Single', reported: c.reported, effectiveValue: c.outcome === 'Conflict' ? 'Conflict' : c.sources[0][1],
      sources: c.sources.map(([p, value, reported]) => ({ ...like.sources[0], profileId: `case-${p}`, profileName: `Contoso ${p}`, displayValue: value, reportedSummary: reported })),
      ...(c.unreportedConflict ? { unreportedConflict: true as const } : {}),
    };
  });
  const child: Setting = { ...made[0], key: 'case/child', parentKey: made[0].key, displayName: 'Nested' };
  s.model = { ...model, settings: [...model.settings, ...made, child] };
  return s;
}
