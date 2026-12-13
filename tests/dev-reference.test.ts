// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { compareDevices } from '../src/core/device';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { referencePair } from '../src/dev/reference';

describe('referencePair', () => {
  it('makes CONTOSO-PC-001 the reference and CONTOSO-PC-002 the open device, with one setting of each kind', async () => {
    const { open, reference } = referencePair(await buildModel(await fixtureRaw()));
    expect([reference.device.name, open.device.name]).toEqual(['CONTOSO-PC-001', 'CONTOSO-PC-002']);
    expect([open.device.id === reference.device.id, open.device.serialNumber]).toEqual([false, 'CONTOSO-SN-002']);
    const c = compareDevices({ settings: reference.settings, incomplete: null }, { settings: open.settings, incomplete: null });
    expect([c.counts.different, c.counts.onlyA, c.counts.onlyB]).toEqual([1, 1, 1]);
    expect(c.counts.same).toBeGreaterThan(0);
    expect(JSON.stringify({ open, reference }).match(/[\w.-]+@[\w.-]+/g)?.filter((x) => !x.endsWith('contoso.test')) ?? []).toEqual([]);
  });
});
