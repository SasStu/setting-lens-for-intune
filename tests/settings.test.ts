import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadSettings, OPTIONAL_SECTION_IDS, parseSections, validateSettings, type StorageLike } from '../src/settings/settings';

const store = (data: Record<string, unknown>): StorageLike => ({ get: async () => data });
const failing: StorageLike = { get: async () => { throw new Error('no managed schema'); } };
const CID = '0b6b8f56-1d5e-4d1a-9a1e-111111111111';
const TID = '0b6b8f56-1d5e-4d1a-9a1e-222222222222';

describe('loadSettings', () => {
  it('prefers managed over sync over defaults and marks managed keys', async () => {
    const s = await loadSettings(store({ clientId: 'sync-id', tenantId: TID, cacheHours: 2 }), store({ clientId: CID }), { tenantId: 'default' });
    expect(s).toEqual({ clientId: CID, tenantId: TID, cacheHours: 2, backgroundTabs: true, sections: ['apps', 'scripts', 'enrollment', 'appProtection'], managed: { clientId: true, tenantId: false, cacheHours: false, backgroundTabs: false, sections: false } });
  });
  it('falls back to defaults and survives a failing managed store', async () => {
    const s = await loadSettings(store({}), failing, { clientId: CID, tenantId: TID });
    expect(s).toMatchObject({ clientId: CID, tenantId: TID, cacheHours: 24 });
  });
  it('rejects bad cache hours', async () => {
    expect((await loadSettings(store({ cacheHours: -1 }), null)).cacheHours).toBe(24);
  });
  it('opens links in background tabs by default', async () => {
    expect((await loadSettings(store({}), null)).backgroundTabs).toBe(true);
  });
  it('keeps a saved choice of foreground tabs', async () => {
    expect((await loadSettings(store({ backgroundTabs: false }), null)).backgroundTabs).toBe(false);
  });
  it('lets a managed value win over the saved choice', async () => {
    const s = await loadSettings(store({ backgroundTabs: false }), store({ backgroundTabs: true }));
    expect(s.backgroundTabs).toBe(true);
    expect(s.managed.backgroundTabs).toBe(true);
  });
});

describe('validateSettings', () => {
  const base = { clientId: CID, tenantId: TID, cacheHours: 24, backgroundTabs: true, sections: [...OPTIONAL_SECTION_IDS], managed: { clientId: false, tenantId: false, cacheHours: false, backgroundTabs: false, sections: false } };
  it('accepts GUIDs and tenant domains', () => {
    expect(validateSettings(base)).toEqual([]);
    expect(validateSettings({ ...base, tenantId: 'contoso.onmicrosoft.com' })).toEqual([]);
  });
  it('names each problem', () => {
    expect(validateSettings({ ...base, clientId: '', tenantId: 'not a tenant' })).toEqual([
      'The application (client) ID is missing or not a GUID.',
      'The directory (tenant) ID must be a GUID or a domain such as contoso.onmicrosoft.com.',
    ]);
  });
});

describe('sections setting', () => {
  const ALL = ['apps', 'scripts', 'enrollment', 'appProtection'];
  it('includes all four optional sections by default', async () => {
    expect((await loadSettings(store({}), null)).sections).toEqual(ALL);
  });
  it('keeps a saved choice, in the panel order', async () => {
    expect((await loadSettings(store({ sections: ['enrollment', 'apps'] }), null)).sections).toEqual(['apps', 'enrollment']);
  });
  it('lets a managed value win and marks it managed', async () => {
    const s = await loadSettings(store({ sections: ['apps'] }), store({ sections: ['scripts'] }));
    expect(s.sections).toEqual(['scripts']);
    expect(s.managed.sections).toBe(true);
  });
  it('drops unknown ids and keeps an empty list as all off', async () => {
    expect((await loadSettings(store({ sections: ['apps', 'compliance', 'nope', 7] }), null)).sections).toEqual(['apps']);
    expect((await loadSettings(store({ sections: [] }), null)).sections).toEqual([]);
  });
  it('treats a value that is not an array as missing', async () => {
    const s = await loadSettings(store({ sections: ['apps'] }), store({ sections: 'apps' }));
    expect(s.sections).toEqual(['apps']);
    expect(s.managed.sections).toBe(false);
  });
});

describe('parseSections', () => {
  it('returns null for anything but an array', () => {
    expect(parseSections(undefined)).toBeNull();
    expect(parseSections('apps')).toBeNull();
  });
  it('reads a comma list such as the preview parameter', () => {
    expect(parseSections('apps, scripts'.split(',').map((x) => x.trim()))).toEqual(['apps', 'scripts']);
  });
});

describe('managed schema', () => {
  it('offers the sections key with the four optional ids', () => {
    const schema = JSON.parse(readFileSync('src/managed-schema.json', 'utf8')) as { properties: Record<string, { type: string; items?: unknown }> };
    expect(schema.properties.sections.type).toBe('array');
    expect(schema.properties.sections.items).toEqual({ type: 'string', enum: [...OPTIONAL_SECTION_IDS] });
  });
});
