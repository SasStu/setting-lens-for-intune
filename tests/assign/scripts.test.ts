import { describe, expect, it } from 'vitest';
import { scriptsSource } from '../../src/assign/scripts';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

const load = async (platform: 'windows' | 'macos', deny?: RegExp) => {
  const { graph, calls } = fixtureGraph({ deny });
  return { data: await scriptsSource.load(fixtureContext(graph, platform), () => {}), calls };
};

describe('scripts', () => {
  it('lists Windows platform scripts and remediations with their last result', async () => {
    const { data } = await load('windows');
    expect(data.items.map((i) => [i.name, i.typeLabel, i.state.label, i.state.tone])).toEqual([
      ['Map drives', 'Platform script', 'Not reported', 'na'],
      ['Restart stale services', 'Remediation', 'Remediated', 'ok'],
      ['Set time zone', 'Platform script', 'Succeeded', 'ok'],
    ]);
    expect(data.items[1].detail.map((d) => `${d.name}: ${d.state?.label}`)).toEqual(['Detection: Issue found', 'Remediation: Remediated']);
  });
  it('lists macOS shell scripts and custom attributes', async () => {
    const { data } = await load('macos');
    expect(data.items.map((i) => [i.name, i.typeLabel, i.state.label, i.errorCode])).toEqual([
      ['Battery health', 'Custom attribute', 'Succeeded', null],
      ['Install Rosetta', 'Shell script', 'Failed', 1],
    ]);
  });
  it('reads remediation states per script with $select, never the per-device call that returns output', async () => {
    const { calls } = await load('windows');
    expect(calls.some((c) => c.includes('deviceHealthScriptStates'))).toBe(false);
    expect(calls.filter((c) => c.includes('/deviceHealthScripts/'))).toEqual([
      'GETALL /deviceManagement/deviceHealthScripts/rem-svc/deviceRunStates?$select=id,detectionState,remediationState,lastStateUpdateDateTime',
    ]);
  });
  it('never asks for script bodies or output', async () => {
    for (const p of ['windows', 'macos'] as const) {
      const { calls } = await load(p);
      expect(calls.filter((c) => /scriptContent|resultMessage|output|scriptError/i.test(c))).toEqual([]);
    }
  });
  it('keeps the remediation when its run states fail, and says so', async () => {
    const { data } = await load('windows', /rem-svc\/deviceRunStates/);
    expect(data.items.find((i) => i.id === 'rem-svc')?.state.label).toBe('Not reported');
    expect(data.incomplete).toEqual([expect.stringContaining('Run state of Restart stale services could not be read')]);
  });
});
