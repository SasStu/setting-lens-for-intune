// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { collect, DeviceNotFoundError, UnsupportedOsError, type GraphLike } from '../src/collect/collect';
import { platformById, type PlatformId } from '../src/core/platform';
import { MemoryStore, TenantCache } from '../src/collect/cache';
import { GraphError } from '../src/graph/client';
import { buildModel } from '../src/core/model';
import { fixtureRaw, FX } from '../src/dev/fixture';
import type { Raw } from '../src/core/types';

async function fakeGraph(patch?: (r: Raw) => void, opts: { legacy?: boolean; platform?: PlatformId } = {}) {
  const fx = await fixtureRaw(opts);
  patch?.(fx);
  const calls: string[] = [];
  const policyFromFilter = (f: string) => /PolicyId eq '([^']+)'/.exec(f)?.[1] ?? '';
  const graph: GraphLike = {
    get: vi.fn(async (p: string) => {
      calls.push(`GET ${p}`);
      if (p.startsWith(`/deviceManagement/managedDevices/${FX.deviceId}?`)) return fx.device;
      if (p.startsWith('/deviceManagement/configurationCategories/')) throw new GraphError('nope', 404, p);
      const dc = /^\/deviceManagement\/deviceConfigurations\/([^/?]+)$/.exec(p);
      if (dc) return fx.legacyPolicies.find((x) => x.id === dc[1]);
      const tpl = /^\/deviceManagement\/templates\/([^/?]+)\?/.exec(p);
      if (tpl) return { id: tpl[1], displayName: fx.intentTemplates[tpl[1]]?.displayName };
      throw new Error(`unexpected GET ${p}`);
    }) as GraphLike['get'],
    getAll: vi.fn(async (p: string) => {
      calls.push(`GETALL ${p}`);
      // Like Graph on groupPolicyConfigurations: "The maximum depth allowed is 1."
      if (/\$expand=[^&]*\(\$expand/.test(p)) throw new GraphError('Graph returned 400. The request includes a $expand path which is too deep.', 400, p);
      if (p.includes('/users?')) return [fx.user];
      if (p.startsWith('/devices(')) return fx.deviceGroups;
      if (p.startsWith('/users/')) return fx.userGroups;
      if (p.startsWith('/deviceManagement/configurationPolicies?')) return fx.catalogPolicies.map(({ settings: _s, ...rest }) => rest);
      if (p.startsWith('/deviceManagement/groupPolicyConfigurations?')) return fx.admxPolicies.map(({ definitionValues: _d, ...rest }) => rest);
      if (p.startsWith('/deviceManagement/assignmentFilters')) return fx.assignmentFilters;
      if (p.startsWith('/deviceManagement/configurationCategories?')) return Object.values(fx.categories);
      const s = /configurationPolicies\/([^/]+)\/settings/.exec(p);
      if (s) return fx.catalogPolicies.find((x) => x.id === s[1])?.settings ?? [];
      const pv = /groupPolicyConfigurations\/([^/]+)\/definitionValues\/([^/]+)\/presentationValues\?\$expand=presentation$/.exec(p);
      if (pv) return fx.admxPolicies.find((x) => x.id === pv[1])?.definitionValues?.find((v) => v.id === pv[2])?.presentationValues ?? [];
      const d = /groupPolicyConfigurations\/([^/]+)\/definitionValues\?/.exec(p);
      if (d) return (fx.admxPolicies.find((x) => x.id === d[1])?.definitionValues ?? []).map(({ presentationValues: _p, ...rest }) => rest);
      if (p.startsWith('/deviceManagement/deviceConfigurations?')) {
        return fx.legacyPolicies.map((x) => ({ '@odata.type': x['@odata.type'], id: x.id, displayName: x.displayName, lastModifiedDateTime: x.lastModifiedDateTime, assignments: x.assignments }));
      }
      if (p.startsWith('/deviceManagement/intents?')) return fx.intentPolicies.map(({ settings: _s, assignments: _a, ...rest }) => rest);
      const ia = /^\/deviceManagement\/intents\/([^/]+)\/assignments$/.exec(p);
      if (ia) return fx.intentPolicies.find((x) => x.id === ia[1])?.assignments ?? [];
      const is = /^\/deviceManagement\/intents\/([^/]+)\/settings$/.exec(p);
      if (is) return fx.intentPolicies.find((x) => x.id === is[1])?.settings ?? [];
      const cats = (tid: string) => [...new Set(Object.values(fx.intentTemplates[tid]?.definitions ?? {}).map((d) => d.category))];
      const tc = /^\/deviceManagement\/templates\/([^/]+)\/categories\?/.exec(p);
      if (tc) return cats(tc[1]).map((name, i) => ({ id: `${tc[1]}-c${i}`, displayName: name }));
      const td = /^\/deviceManagement\/templates\/([^/]+)\/categories\/[^/]+-c(\d+)\/settingDefinitions/.exec(p);
      if (td) {
        const name = cats(td[1])[Number(td[2])];
        return Object.entries(fx.intentTemplates[td[1]]?.definitions ?? {}).filter(([, d]) => d.category === name).map(([id, d]) => ({ id, displayName: d.displayName }));
      }
      const ua = /^(\/deviceManagement\/windows\w+)\/([^/]+)\/assignments$/.exec(p);
      if (ua) return fx.updatePolicies.find((x) => x.id === ua[2])?.assignments ?? [];
      if (/^\/deviceManagement\/windows\w+(Profiles|Policies)$/.test(p)) {
        return fx.updatePolicies.filter((x) => x.collection === p).map(({ assignments: _a, kind: _k, collection: _c, ...rest }) => rest);
      }
      throw new Error(`unexpected GETALL ${p}`);
    }) as GraphLike['getAll'],
    post: vi.fn(async (p: string, body: unknown) => {
      calls.push(`POST ${p}`);
      const id = (body as { payloadId: string }).payloadId;
      return { evalutionSummaries: fx.filterEvaluations[id] ?? [] };
    }) as GraphLike['post'],
    reportAll: vi.fn(async (report: string, body: { filter: string }) => {
      calls.push(`REPORT ${report} ${policyFromFilter(body.filter)}`);
      if (report === 'getConfigurationPoliciesReportForDevice') return fx.policyReport;
      return fx.settingReports[policyFromFilter(body.filter)] ?? [];
    }),
  };
  return { graph, calls, fx };
}

const cache = () => new TenantCache(new MemoryStore(), 'tenant-1');

describe('collect', () => {
  it('produces raw data that builds the same model as the fixture', async () => {
    const { graph, fx } = await fakeGraph();
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    const got = await buildModel(raw);
    const want = await buildModel(fx);
    expect(got.settings.map((s) => [s.key, s.outcome, s.reported])).toEqual(want.settings.map((s) => [s.key, s.outcome, s.reported]));
    expect(got.profiles.map((p) => [p.id, p.resolution, p.resolutionGap])).toEqual(want.profiles.map((p) => [p.id, p.resolution, p.resolutionGap]));
    expect(raw.pendingSettingReports).toEqual([]);
  });

  it('only reads settings of candidate policies and evaluates filters where needed', async () => {
    const { graph, calls } = await fakeGraph();
    await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(calls.some((c) => c.includes('configurationPolicies/p-n/settings'))).toBe(false);
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /deviceManagement/getAssignmentFiltersStatusDetails']);
  });

  it('reuses cached settings until a policy changes', async () => {
    const shared = cache();
    const first = await fakeGraph();
    await collect(FX.deviceId, { graph: first.graph, cache: shared, cacheHours: 24 });
    const second = await fakeGraph();
    await collect(FX.deviceId, { graph: second.graph, cache: shared, cacheHours: 24 });
    expect(second.calls.filter((c) => c.includes('/settings') || c.includes('/definitionValues') || c.includes('configurationCategories'))).toEqual([]);
    const third = await fakeGraph((r) => { r.catalogPolicies[0].lastModifiedDateTime = '2026-11-20T00:00:00Z'; });
    await collect(FX.deviceId, { graph: third.graph, cache: shared, cacheHours: 24 });
    expect(third.calls.filter((c) => c.includes('/settings'))).toEqual(['GETALL /deviceManagement/configurationPolicies/p-a/settings?$expand=settingDefinitions']);
  });

  it('reports progressively and records report failures', async () => {
    const { graph } = await fakeGraph();
    const original = graph.reportAll;
    graph.reportAll = vi.fn(async (report: string, body: { select: string[]; filter: string }) => {
      if (body.filter.includes("'a-1'")) throw new GraphError('Graph returned 500.', 500, report);
      return original(report, body);
    });
    const pendingSeen: string[][] = [];
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24, onUpdate: (r) => pendingSeen.push([...r.pendingSettingReports]) });
    expect(pendingSeen[0].sort()).toEqual(['a-1', 'p-a', 'p-b', 'p-u', 'p-x']);
    expect(pendingSeen.at(-1)).toEqual([]);
    expect(raw.settingReportErrors['a-1']).toContain('500');
  });

  it('reads template profile settings with one expand level per query', async () => {
    const { graph, fx } = await fakeGraph();
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(raw.incomplete).toEqual([]);
    expect(raw.admxPolicies.map((p) => p.definitionValues)).toEqual(fx.admxPolicies.map((p) => p.definitionValues));
  });

  it('reads legacy profiles, intents, update policies and EPM and builds the same model as the legacy fixture', async () => {
    const { graph, fx, calls } = await fakeGraph(undefined, { legacy: true });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    const got = await buildModel(raw);
    const want = await buildModel(fx);
    expect(got.settings.map((s) => [s.key, s.outcome])).toEqual(want.settings.map((s) => [s.key, s.outcome]));
    expect(got.profiles.map((p) => [p.id, p.type, p.resolution])).toEqual(want.profiles.map((p) => [p.id, p.type, p.resolution]));
    expect(raw.catalogPolicies.map((p) => p.id)).toContain('p-e');
    expect(calls).toContain('GET /deviceManagement/deviceConfigurations/l-c');
    expect(raw.incomplete).toEqual([]);
  });

  it('keeps only Windows legacy profiles', async () => {
    const { graph } = await fakeGraph((r) => { r.legacyPolicies.push({ '@odata.type': '#microsoft.graph.iosGeneralDeviceConfiguration', id: 'l-ios', displayName: 'iOS', assignments: [] }); }, { legacy: true });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(raw.legacyPolicies.map((p) => p.id)).not.toContain('l-ios');
  });

  it('carries on when a new source cannot be read', async () => {
    const { graph } = await fakeGraph(undefined, { legacy: true });
    const getAll = graph.getAll;
    graph.getAll = vi.fn(async (p: string) => {
      if (p.startsWith('/deviceManagement/intents?')) throw new GraphError('Graph returned 403.', 403, p);
      return getAll(p);
    }) as GraphLike['getAll'];
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(raw.incomplete.some((t) => t.startsWith('Endpoint security intents could not be read'))).toBe(true);
    expect(raw.legacyPolicies.length).toBeGreaterThan(0);
  });

  it('reads per-setting status of legacy profiles and intents with the reports the portal uses', async () => {
    const { graph, calls } = await fakeGraph(undefined, { legacy: true });
    const original = graph.reportAll;
    const bodies: Record<string, { select: string[]; filter: string }> = {};
    graph.reportAll = vi.fn(async (report: string, body: { select: string[]; filter: string }) => {
      const id = /PolicyId eq '([^']+)'/.exec(body.filter)?.[1] ?? '';
      if (report === 'getConfigurationSettingNoncomplianceReport') {
        bodies[id] = body;
        if (id === 'l-c') return [{ ErrorCode: -2016281112, SettingInstanceId: 'si-1', SettingName: 'Windows10CustomConfiguration', SettingStatus: 5,
          SettingInstancePath: "root\\ccm\\cimodels:CustomConfiguration.Key='./Vendor/MSFT/Recovery/PointInTimeRestore/EnablePointInTimeRestore',Type=11" }];
        if (id === 'l-r') return [{ ErrorCode: 0, SettingInstanceId: 'si-2', SettingStatus: 2,
          SettingName: 'WindowsUpdateForBusinessConfiguration.QualityUpdatesDeferralPeriodInDaysBacking', SettingInstancePath: './Vendor/MSFT/Policy/Config/Update/DeferQualityUpdatesPeriodInDays' }];
        return [];
      }
      if (report === 'getDeviceManagementIntentSettingsReport') {
        bodies[id] = body;
        return [{ ErrorCode: 0, SettingInstanceId: 'si-3', SettingStatus: 2, LocalizedSettingName: 'windows10EndpointProtectionConfiguration_smartScreenEnableInShell_DisplayName', LocalizedSettingName_loc: 'Turn on Windows SmartScreen',
          SettingName: 'windows10EndpointProtectionConfiguration_smartScreenEnableInShell' }];
      }
      return original(report, body);
    });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(bodies['l-c'].select).toEqual(['SettingName', 'SettingStatus', 'ErrorCode', 'SettingInstanceId', 'SettingInstancePath']);
    expect(bodies['l-c'].filter).toBe(`(PolicyId eq 'l-c') and (DeviceId eq '${FX.deviceId}') and (UserId eq '00000000-0000-0000-0000-000000000000')`);
    expect(bodies['i-1'].select).toEqual(['SettingName', 'SettingStatus', 'ErrorCode', 'SettingInstanceId', 'LocalizedSettingName']);
    expect(raw.settingReports['l-c']).toMatchObject([{ SettingId: 'device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore', SettingStatus: 5, ErrorCode: -2016281112 }]);
    expect(raw.settingReports['l-r']).toMatchObject([{ SettingId: 'qualityupdatesdeferralperiodindays', SettingStatus: 2 }]);
    expect(raw.settingReports['i-1']).toMatchObject([{ SettingId: 'deviceconfiguration--windows10endpointprotectionconfiguration_smartscreenenableinshell', SettingStatus: 2, SettingName: 'Turn on Windows SmartScreen' }]);
    expect(calls.some((c) => c.includes('getConfigurationSettingNoncomplianceReport l-1'))).toBe(false);
    const m = await buildModel(raw);
    expect(m.settings.find((s) => s.key === 'oma:device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore')!.reported).toBe('Error');
    expect(m.settings.find((s) => s.key.startsWith('intent:'))!.sources[0].statusFrom).toBeUndefined();
  });

  it('falls back to the profile status when a legacy per-setting report stays throttled', async () => {
    const { graph } = await fakeGraph(undefined, { legacy: true });
    const original = graph.reportAll;
    graph.reportAll = vi.fn(async (report: string, body: { select: string[]; filter: string }) => {
      if (report === 'getConfigurationSettingNoncomplianceReport' && body.filter.includes("'l-w'")) throw new GraphError('Graph returned 429.', 429, report);
      return original(report, body);
    });
    const pendingSeen: string[][] = [];
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24, onUpdate: (r) => pendingSeen.push([...r.pendingSettingReports]) });
    expect(pendingSeen[0]).toEqual(expect.arrayContaining(['l-c', 'l-w', 'i-1']));
    expect(pendingSeen.at(-1)).toEqual([]);
    expect(raw.settingReportErrors['l-w']).toContain('429');
    expect(raw.incomplete).toContain('Per-setting status of Contoso Wi-Fi is unavailable; showing the profile status.');
    const ssid = (await buildModel(raw)).settings.find((s) => s.key === 'legacy:windowsWifiConfiguration:l-w:ssid')!;
    expect(ssid.sources[0]).toMatchObject({ statusFrom: 'profile', reportedSummary: 'Succeeded' });
  });

  it('rejects devices of an OS outside the table and unknown devices', async () => {
    const mac = await fakeGraph((r) => { r.device.operatingSystem = 'ChromeOS'; });
    await expect(collect(FX.deviceId, { graph: mac.graph, cache: cache(), cacheHours: 24 })).rejects.toBeInstanceOf(UnsupportedOsError);
    const missing = await fakeGraph();
    missing.graph.get = vi.fn(async (p: string) => { throw new GraphError('Not found (404).', 404, p); }) as GraphLike['get'];
    await expect(collect(FX.deviceId, { graph: missing.graph, cache: cache(), cacheHours: 24 })).rejects.toBeInstanceOf(DeviceNotFoundError);
  });
});

describe('other platforms', () => {
  const cache = () => new TenantCache(new MemoryStore(), 't');
  it('collects an iOS device without the Windows-only sources', async () => {
    const { graph, calls } = await fakeGraph(undefined, { platform: 'ios' });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(raw.platform).toBe('ios');
    expect(calls.some((c) => c.includes('/intents') || c.includes('groupPolicyConfigurations') || /windows\w+(Profiles|Policies)/.test(c))).toBe(false);
    expect(calls.find((c) => c.includes('/configurationCategories?'))).toContain("platforms has 'iOS'");
    expect(raw.legacyPolicies.map((p) => p.id).sort()).toEqual(['ios-l1', 'ios-l2', 'ios-l3']);
    const m = await buildModel(raw);
    expect(m.settings.find((s) => s.key === 'def:com.apple.applicationaccess_allowcamera')?.outcome).toBe('Conflict');
  });
  it('keeps Windows profiles out of a Linux device and Windows legacy profiles out of iOS', async () => {
    const linux = await fakeGraph((r) => { r.catalogPolicies.push({ ...r.catalogPolicies[0], id: 'win-extra', platforms: 'windows10', technologies: 'mdm' }); }, { platform: 'linux' });
    const raw = await collect(FX.deviceId, { graph: linux.graph, cache: cache(), cacheHours: 24 });
    expect(raw.catalogPolicies.map((p) => p.id).sort()).toEqual(['lin-c1', 'lin-c2']);
    expect(linux.calls.some((c) => c.includes('/deviceConfigurations'))).toBe(false);
    expect(linux.calls.find((c) => c.includes('/configurationPolicies?'))).toContain('templateReference');
    const ios = await fakeGraph((r) => {
      r.legacyPolicies.push({ '@odata.type': '#microsoft.graph.windows10CustomConfiguration', id: 'win-l', displayName: 'Windows custom', assignments: r.legacyPolicies[0].assignments });
    }, { platform: 'ios' });
    const iosRaw = await collect(FX.deviceId, { graph: ios.graph, cache: cache(), cacheHours: 24 });
    expect(iosRaw.legacyPolicies.map((p) => p.id)).not.toContain('win-l');
  });
  it('reads categories per platform', async () => {
    const store = new MemoryStore();
    const ios = await fakeGraph(undefined, { platform: 'ios' });
    await collect(FX.deviceId, { graph: ios.graph, cache: new TenantCache(store, 't'), cacheHours: 24 });
    const mac = await fakeGraph(undefined, { platform: 'macos' });
    await collect(FX.deviceId, { graph: mac.graph, cache: new TenantCache(store, 't'), cacheHours: 24 });
    expect(mac.calls.find((c) => c.includes('/configurationCategories?'))).toContain("platforms has 'macOS'");
  });
  it('keeps a Catalog profile the device report names although its platform values are not the expected ones', async () => {
    const { graph } = await fakeGraph((r) => {
      const c1 = r.catalogPolicies.find((p) => p.id === 'mac-c1');
      if (c1) c1.technologies = 'mdm2';
      r.catalogPolicies.push({ ...r.catalogPolicies[0], id: 'mac-unreported', technologies: 'mdm2' });
    }, { platform: 'macos' });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(raw.catalogPolicies.map((p) => p.id)).toContain('mac-c1');
    expect(raw.catalogPolicies.map((p) => p.id)).not.toContain('mac-unreported');
    expect(raw.incomplete.some((m) => m.includes('"macOS"') && m.includes('"mdm2"'))).toBe(true);
    const m = await buildModel(raw);
    expect(m.profiles.find((p) => p.id === 'mac-c1')?.type).toBe('SettingsCatalog');
  });
  it('treats a report policy id in other case as the same profile', async () => {
    const { graph, calls } = await fakeGraph((r) => {
      for (const row of r.policyReport) if (row.PolicyId === 'mac-c1') row.PolicyId = 'MAC-C1';
      for (const p of r.catalogPolicies) if (p.id === 'mac-c1') p.assignments = [];
    }, { platform: 'macos' });
    const raw = await collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 });
    expect(calls.some((c) => c.includes('configurationPolicies/mac-c1/settings'))).toBe(true);
    expect(Object.keys(raw.settingReports)).not.toContain('MAC-C1');
    const m = await buildModel(raw);
    expect(m.profiles.filter((p) => p.id.toLowerCase() === 'mac-c1').map((p) => [p.type, p.resolutionGap])).toEqual([['SettingsCatalog', true]]);
  });
  it('names the OS when it is not supported', async () => {
    const { graph } = await fakeGraph((r) => { r.device.operatingSystem = 'ChromeOS'; });
    await expect(collect(FX.deviceId, { graph, cache: cache(), cacheHours: 24 })).rejects.toThrow(/ChromeOS/);
  });
});

describe('per-setting status per platform', () => {
  it('skips per-setting calls a platform does not answer and falls back to the profile status', async () => {
    const linux = platformById('linux');
    const before = linux.settingReports.catalog;
    linux.settingReports.catalog = false;
    try {
      const { graph, calls } = await fakeGraph(undefined, { platform: 'linux' });
      const raw = await collect(FX.deviceId, { graph, cache: new TenantCache(new MemoryStore(), 't'), cacheHours: 24 });
      expect(calls.some((c) => c.includes('getConfigurationSettingsReport'))).toBe(false);
      expect(raw.incomplete).toContain('Per-setting status is not available for Linux Settings Catalog profiles; settings show the profile status.');
      const m = await buildModel(raw);
      expect(m.settings.length).toBeGreaterThan(0);
      expect(m.settings.every((s) => s.sources.every((src) => src.statusFrom === 'profile'))).toBe(true);
    } finally { linux.settingReports.catalog = before; }
  });
  it('asks for per-setting status where the platform answers', async () => {
    const { graph, calls } = await fakeGraph(undefined, { platform: 'ios' });
    await collect(FX.deviceId, { graph, cache: new TenantCache(new MemoryStore(), 't'), cacheHours: 24 });
    expect(calls.some((c) => c.includes('getConfigurationSettingsReport ios-c1'))).toBe(true);
    expect(calls.some((c) => c.includes('getConfigurationSettingNoncomplianceReport ios-l2'))).toBe(true);
  });
});
