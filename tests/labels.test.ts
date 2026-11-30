import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { issueLists } from '../src/panel/labels';
import { initialState } from '../src/panel/state';

describe('issueLists with turned-off sections', () => {
  it('does not name a turned-off section as not loaded', async () => {
    const m = await buildModel(await fixtureRaw());
    const on = issueLists(m, { ...initialState(), model: m });
    const off = issueLists(m, { ...initialState(), model: m, off: ['apps'] });
    expect(on.notLoaded.map((s) => s.id)).toContain('apps');
    expect(off.notLoaded.map((s) => s.id)).not.toContain('apps');
    expect(off.notLoaded.map((s) => s.id)).toContain('scripts');
  });
});
