import { describe, expect, it } from 'vitest';
import { NeedsConsent } from '../../src/auth/auth';
import { SOURCES } from '../../src/assign/registry';
import { initialSections, loadSection } from '../../src/assign/sections';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';

describe('missing consent', () => {
  for (const id of ['apps', 'scripts', 'enrollment', 'appProtection'] as const) {
    it(`makes ${id} ask for permission instead of listing partial data`, async () => {
      const { graph } = fixtureGraph({ consent: /./ });
      const states = initialSections();
      await loadSection(states, SOURCES[id]!, fixtureContext(graph, id === 'appProtection' ? 'ios' : 'windows'), () => {}, () => true);
      expect(states[id].phase).toBe('needsPermission');
    });
  }
  it('throws NeedsConsent from a partial read', async () => {
    const { graph } = fixtureGraph({ consent: /deviceRunStates/ });
    await expect(SOURCES.scripts!.load(fixtureContext(graph), () => {})).rejects.toBeInstanceOf(NeedsConsent);
  });
});
