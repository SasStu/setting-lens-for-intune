// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { fixtureRaw, FX } from '../src/dev/fixture';
import { settingIdHash } from '../src/core/hash';

describe('fixtureRaw', () => {
  it('uses real setting hashes in the reports', async () => {
    const raw = await fixtureRaw();
    expect(raw.settingReports['p-a'][0].SettingId).toBe(await settingIdHash(FX.allowArchive));
  });
  it('contains no tenant-looking domains', async () => {
    const text = JSON.stringify(await fixtureRaw());
    expect(text).toContain('contoso.test');
    expect(text).not.toMatch(/onmicrosoft\.com/);
  });
});

describe('legacy fixture', () => {
  it('adds legacy, intent and update profiles only when asked', async () => {
    const base = await fixtureRaw();
    expect(base.legacyPolicies).toEqual([]);
    expect(base.intentPolicies).toEqual([]);
    expect(base.updatePolicies).toEqual([]);
    const legacy = await fixtureRaw({ legacy: true });
    expect(legacy.legacyPolicies.map((p) => p.id)).toEqual(['l-c', 'l-r', 'l-r2', 'l-w', 'l-f']);
    expect(legacy.intentPolicies.map((p) => p.id)).toEqual(['i-1']);
    expect(Object.keys(legacy.intentTemplates)).toEqual(['t-1']);
    expect(legacy.updatePolicies.map((p) => p.id)).toEqual(['u-f']);
    expect(legacy.catalogPolicies.map((p) => p.id)).toContain('p-e');
  });
});

describe('platform fixtures', () => {
  it('builds one device per platform with its own profiles', async () => {
    for (const [platform, os] of [['ios', 'iOS'], ['macos', 'macOS'], ['android', 'AndroidEnterprise'], ['linux', 'Linux']] as const) {
      const raw = await fixtureRaw({ platform });
      expect(raw.platform).toBe(platform);
      expect(raw.device.operatingSystem).toBe(os);
      expect(raw.catalogPolicies.length).toBeGreaterThan(0);
      expect(raw.admxPolicies).toEqual([]);
      expect(raw.intentPolicies).toEqual([]);
      expect(raw.updatePolicies).toEqual([]);
    }
  });
});
