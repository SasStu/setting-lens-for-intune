import { describe, expect, it, vi } from 'vitest';
import { NeedsConsent } from '../../src/auth/auth';
import { initialSections, loadSection, permissionText, SECTIONS, type SectionSource } from '../../src/assign/sections';
import { fixtureContext, fixtureGraph } from '../../src/dev/assignments';
import { GraphError } from '../../src/graph/client';

const source = (load: SectionSource['load'], platforms: SectionSource['platforms'] = ['windows']): SectionSource =>
  ({ id: 'apps', title: 'Apps', scopes: ['DeviceManagementApps.Read.All'], platforms, load });
const ctx = (p: 'windows' | 'macos' = 'windows') => fixtureContext(fixtureGraph().graph, p);

describe('sections', () => {
  it('lists the sections in tab order, with the heavy ones without settings lazy', () => {
    expect(SECTIONS.map((s) => `${s.id}${s.lazy ? '*' : ''}`)).toEqual(['configuration', 'compliance', 'updates', 'apps*', 'scripts*', 'enrollment', 'appProtection']);
    expect(Object.values(initialSections()).every((s) => s.phase === 'idle')).toBe(true);
  });
  it('goes from loading to ready and reports progress', async () => {
    const states = initialSections();
    const seen: string[] = [];
    await loadSection(states, source(async (_c, progress) => { progress('Reading apps'); return { items: [], incomplete: [] }; }), ctx(), () => seen.push(`${states.apps.phase}:${states.apps.progress}`), () => true);
    expect(seen).toEqual(['loading:Loading', 'loading:Reading apps', 'ready:']);
  });
  it('is ready with a note when the platform has nothing of the kind', async () => {
    const states = initialSections();
    const load = vi.fn();
    await loadSection(states, source(load), ctx('macos'), () => {}, () => true);
    expect(load).not.toHaveBeenCalled();
    expect([states.apps.phase, states.apps.data?.note]).toEqual(['ready', 'No apps for macOS devices.']);
  });
  it('needs permission on NeedsConsent or a 403', async () => {
    for (const err of [new NeedsConsent(['x']), new GraphError('Access denied (403).', 403, 'u')]) {
      const states = initialSections();
      await loadSection(states, source(async () => { throw err; }), ctx(), () => {}, () => true);
      expect([states.apps.phase, states.apps.message]).toEqual(['needsPermission', permissionText(['DeviceManagementApps.Read.All'])]);
    }
  });
  it('shows other errors with their message', async () => {
    const states = initialSections();
    await loadSection(states, source(async () => { throw new GraphError('Graph returned 500.', 500, 'u'); }), ctx(), () => {}, () => true);
    expect([states.apps.phase, states.apps.message]).toEqual(['error', 'Graph returned 500.']);
  });
  it('drops a result that belongs to a device no longer shown', async () => {
    const states = initialSections();
    await loadSection(states, source(async () => ({ items: [], incomplete: [] })), ctx(), () => {}, () => false);
    expect(states.apps.phase).toBe('loading');
  });
});
