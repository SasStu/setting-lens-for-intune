// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/core/model';
import { fixtureRaw, FX } from '../src/dev/fixture';
import { ADMX_ROOT, APP_PREFS_ROOT, CUSTOM_ROOT, INTENT_ROOT, LEGACY_ROOT, MOBILECONFIG_ROOT, UPDATES_ROOT, ZERO_GUID } from '../src/core/constants';
import { settingIdHash } from '../src/core/hash';

const find = async (patch?: (r: Awaited<ReturnType<typeof fixtureRaw>>) => void) => {
  const raw = await fixtureRaw();
  patch?.(raw);
  return buildModel(raw);
};

describe('buildModel', () => {
  it('keeps the Entra device id for the Defender and Entra links', async () => {
    const m = await buildModel(await fixtureRaw());
    expect(m.device.entraId).toBe('22222222-2222-4222-8222-222222222222');
  });
  it('lists targeted and reported profiles only', async () => {
    const m = await find();
    expect(m.profiles.map((p) => p.id).sort()).toEqual(['a-1', 'l-1', 'p-a', 'p-b', 'p-u', 'p-x']);
    expect(m.profiles.find((p) => p.id === 'l-1')).toMatchObject({ type: 'Unknown', resolution: 'NotResolved' });
    expect(m.profiles.find((p) => p.id === 'p-x')).toMatchObject({ resolution: 'Excluded', resolutionGap: true, settingCount: 1 });
    expect(m.profiles.find((p) => p.id === 'p-u')?.reported[0]).toMatchObject({ context: 'adele@contoso.test', status: 'Succeeded' });
  });

  it('matches report rows to profiles whatever the case of the policy id', async () => {
    const m = await find((r) => {
      for (const row of r.policyReport) if (row.PolicyId === 'p-b') row.PolicyId = 'P-B';
      r.settingReports['P-B'] = r.settingReports['p-b'];
      delete r.settingReports['p-b'];
    });
    expect(m.profiles.filter((p) => p.id.toLowerCase() === 'p-b').map((p) => p.type)).toEqual(['SettingsCatalog']);
    expect(m.profiles.find((p) => p.id === 'p-b')?.reported.length).toBeGreaterThan(0);
    expect(m.settings.find((x) => x.key.endsWith('/Defender/AllowArchiveScanning'))?.sources[1].reportedSummary).toBe('Error');
  });
  it('names the policy id of a reported profile it cannot resolve', async () => {
    const m = await find();
    expect(m.profiles.find((p) => p.id === 'l-1')?.reason).toContain('l-1');
  });

  it('detects the conflict and its error', async () => {
    const m = await find();
    const s = m.settings.find((x) => x.key.endsWith('/Defender/AllowArchiveScanning'))!;
    expect(s).toMatchObject({ outcome: 'Conflict', reported: 'Error', effectiveValue: 'Conflict', categoryPath: ['Defender'] });
    expect(s.sources.map((x) => [x.profileId, x.displayValue, x.reportedSummary])).toEqual([
      ['p-a', 'Allowed', 'Succeeded'], ['p-b', 'Not allowed', 'Error'],
    ]);
    expect(s.sources[1].via).toEqual(["All devices (device), filter include 'Corporate devices' = match"]);
  });

  it('gives nested settings the status Intune reports for their top-level setting (ASR rules)', async () => {
    const parentHash = await settingIdHash(FX.requireEncryption);
    const m = await find((r) => { r.settingReports['p-a'].push({ SettingId: parentHash, SettingStatus: 2, ErrorCode: 0, UserId: ZERO_GUID }); });
    expect(m.settings.find((x) => x.displayName === 'Require Device Encryption')!.reported).toBe('Succeeded');
    const child = m.settings.find((x) => x.displayName === 'Recovery Key')!;
    expect(child.reported).toBe('Succeeded');
    expect(child.sources[0].statusFrom).toBe('parent');
    expect(child.reportedFrom).toBe('parent');
    const parent = m.settings.find((x) => x.displayName === 'Require Device Encryption')!;
    expect(parent.sources[0].statusFrom).toBeUndefined();
    expect(parent.reportedFrom).toBeUndefined();
  });

  it('uses the profile status when Intune keeps no per-setting results for the profile (firewall rules)', async () => {
    const m = await find((r) => { r.settingReports['p-a'] = []; });
    const s = m.settings.find((x) => x.key.endsWith('/Defender/AllowArchiveScanning'))!;
    const src = s.sources.find((x) => x.profileId === 'p-a')!;
    expect(src.reportedSummary).toBe('Succeeded');
    expect(src.statusFrom).toBe('profile');
    expect(s.reportedFrom).toBeUndefined(); // p-b still reports this setting itself
  });

  it('keeps per-setting results when the profile has them', async () => {
    const m = await find();
    const src = m.settings.find((x) => x.key.endsWith('/Defender/AllowArchiveScanning'))!.sources.find((x) => x.profileId === 'p-a')!;
    expect(src.statusFrom).toBeUndefined();
  });

  it('keeps results Intune reports that match no setting of the profile', async () => {
    const m = await find((r) => {
      r.settingReports['p-a'].push({ SettingId: 'no-such-hash', SettingName: 'Tamper Protection Blob', SettingStatus: 2, ErrorCode: 0, UserId: ZERO_GUID });
    });
    expect(m.profiles.find((p) => p.id === 'p-a')!.unmatchedResults).toEqual([{ name: 'Tamper Protection Blob', status: 'Succeeded', errorCode: 0 }]);
  });

  it('keeps no unmatched results for profiles whose settings are not shown (filtered out)', async () => {
    const m = await find((r) => {
      r.filterEvaluations['p-b'] = r.filterEvaluations['p-b'].map((e) => ({ ...e, evaluationResult: 'notMatch' }));
    });
    const p = m.profiles.find((x) => x.id === 'p-b')!;
    expect(p.resolution).toBe('FilteredOut');
    expect(p.reported.length).toBeGreaterThan(0);
    expect(p.unmatchedResults).toEqual([]);
  });

  it('has no unmatched results when every result matches', async () => {
    const m = await find();
    expect(m.profiles.every((p) => p.unmatchedResults.length === 0)).toBe(true);
  });

  it('nests and masks the secret child', async () => {
    const m = await find();
    const parent = m.settings.find((x) => x.displayName === 'Require Device Encryption')!;
    const child = m.settings.find((x) => x.displayName === 'Recovery Key')!;
    expect(child).toMatchObject({ parentKey: parent.key, effectiveValue: '***', reported: 'NotReported' });
    expect(JSON.stringify(m)).not.toContain('not-a-real-secret');
  });

  it('keeps resolution gap sources and ADMX settings', async () => {
    const m = await find();
    expect(m.settings.find((x) => x.displayName === 'Bandwidth Throttling Start Time')!.sources[0]).toMatchObject({ resolution: 'Excluded', resolutionGap: true });
    expect(m.settings.find((x) => x.key === `admx:device:${FX.admxHome}`)).toMatchObject({
      categoryPath: [ADMX_ROOT, 'Microsoft Edge', 'Startup'], reported: 'Succeeded', scope: 'device',
    });
    expect(m.settings.filter((x) => x.scope === 'user').map((x) => x.effectiveValue)).toEqual(['https://a.contoso.test', 'https://b.contoso.test']);
    expect(m.settings).toHaveLength(7);
  });

  it('marks pending and failed reports', async () => {
    const m = await find((r) => { r.pendingSettingReports = ['p-a']; r.settingReportErrors = { 'a-1': 'Graph returned 500.' }; });
    const s = m.settings.find((x) => x.key.endsWith('/Defender/AllowArchiveScanning'))!;
    expect(s.sources[0].reportedSummary).toBe('Loading');
    expect(m.settings.find((x) => x.key.startsWith('admx:'))!.reported).toBe('Unavailable');
  });

  it('copies device and user', async () => {
    const m = await find();
    expect(m.device).toEqual({ id: FX.deviceId, name: 'CONTOSO-PC-001', osVersion: '10.0.26100.2033', lastSync: '2026-11-24T08:00:00Z', serialNumber: 'CONTOSO-SN-001', entraId: '22222222-2222-4222-8222-222222222222' });
    expect(m.user).toEqual({ id: 'u-1', upn: 'adele@contoso.test' });
  });
});

describe('legacy and newer profile types', () => {
  const model = async () => buildModel(await fixtureRaw({ legacy: true }));

  it('resolves each new source with its type and assignment', async () => {
    const byId = new Map((await model()).profiles.map((p) => [p.id, p]));
    expect(byId.get('l-c')?.type).toBe('CustomOmaUri');
    expect(byId.get('l-r')).toMatchObject({ type: 'LegacyTemplate', resolution: 'Applies' });
    expect(byId.get('i-1')?.type).toBe('EndpointSecurityIntent');
    expect(byId.get('u-f')?.type).toBe('WindowsUpdate');
    expect(byId.get('p-e')?.type).toBe('SettingsCatalog');
    expect(byId.get('l-1')).toMatchObject({ type: 'Unknown', resolution: 'NotResolved' });
    expect(byId.get('l-1')?.reason).toBe('Policy type Microsoft.Management.Services.Api.DeviceConfiguration is not resolved (policy id l-1).');
  });

  it('merges a matching OMA-URI into the Settings Catalog setting with the profile status', async () => {
    const archive = (await model()).settings.find((s) => s.displayName === 'Allow Archive Scanning')!;
    expect(archive.sources.map((s) => s.profileId).sort()).toEqual(['l-c', 'p-a', 'p-b']);
    expect(archive.outcome).toBe('Conflict');
    expect(archive.sources.find((s) => s.profileId === 'l-c')).toMatchObject({ profileType: 'CustomOmaUri', rawValue: '1', statusFrom: 'profile', reportedSummary: 'Succeeded' });
    expect(archive.alsoUnder).toEqual([CUSTOM_ROOT, 'Defender']);
  });

  it('uses per-setting rows of a Custom profile matched by normalized OMA-URI', async () => {
    const raw = await fixtureRaw({ legacy: true });
    raw.settingReports['l-c'] = [{ SettingId: 'device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore', SettingStatus: 5, ErrorCode: -2016281112, UserId: ZERO_GUID }];
    const s = (await buildModel(raw)).settings.find((x) => x.key === 'oma:device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore')!;
    expect(s.reported).toBe('Error');
    expect(s.sources.find((x) => x.profileId === 'l-c')?.statusFrom).toBeUndefined();
  });

  it('shows the profile status for legacy settings Intune reports no row for', async () => {
    const raw = await fixtureRaw({ legacy: true });
    raw.settingReports['l-c'] = [{ SettingId: 'device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore', SettingStatus: 2, ErrorCode: 0, UserId: ZERO_GUID }];
    raw.settingReports['i-1'] = [];
    const m = await buildModel(raw);
    const token = m.settings.find((x) => x.key === 'oma:device/vendor/msft/policy/config/contoso/token')!.sources.find((x) => x.profileId === 'l-c');
    expect(token).toMatchObject({ statusFrom: 'profile', reportedSummary: 'Succeeded' });
    const intent = m.settings.find((x) => x.key.startsWith('intent:'))!.sources[0];
    expect(intent).toMatchObject({ statusFrom: 'profile', reportedSummary: 'Succeeded' });
  });

  it('shows the profile status when the per-setting report of a legacy profile failed', async () => {
    const raw = await fixtureRaw({ legacy: true });
    raw.settingReportErrors['l-r'] = 'Graph returned 429.';
    const src = (await buildModel(raw)).settings.find((x) => x.key === 'legacy:windowsUpdateForBusinessConfiguration:automaticUpdateMode')!.sources[0];
    expect(src).toMatchObject({ profileId: 'l-r', statusFrom: 'profile', reportedSummary: 'Succeeded' });
  });

  it('places the other new settings under their roots', async () => {
    const m = await model();
    const branches = new Set(m.settings.map((s) => s.categoryPath.slice(0, 2).join(' / ')));
    for (const b of [`${CUSTOM_ROOT} / Recovery`, `${LEGACY_ROOT} / Update rings`, `${LEGACY_ROOT} / Wi-Fi`, `${LEGACY_ROOT} / Windows11 future thing configuration`,
      `${INTENT_ROOT} / Application control`, `${UPDATES_ROOT} / Feature updates`]) expect(branches).toContain(b);
    expect(m.settings.find((s) => s.key === 'legacy:windowsUpdateForBusinessConfiguration:qualityUpdatesDeferralPeriodInDays')!.outcome).toBe('Conflict');
    expect(m.settings.find((s) => s.key === 'legacy:windowsWifiConfiguration:l-w:preSharedKey')!.effectiveValue).toBe('***');
    expect(m.settings.find((s) => s.key === 'update:Feature updates:featureUpdateVersion')!.reported).toBe('NotReported');
  });
});

describe('other platforms', () => {
  it('gives iOS a mobileconfig with two Wi-Fi payloads, a restrictions key that conflicts with the Catalog, and a signed file', async () => {
    const m = await buildModel(await fixtureRaw({ platform: 'ios' }));
    expect(m.settings.filter((s) => s.displayName === 'SSID_STR')).toHaveLength(2);
    const camera = m.settings.find((s) => s.key === 'def:com.apple.applicationaccess_allowcamera');
    expect(camera?.outcome).toBe('Conflict');
    expect(camera?.sources.map((s) => s.profileType).sort()).toEqual(['CustomMobileconfig', 'SettingsCatalog']);
    expect(camera?.alsoUnder).toEqual([MOBILECONFIG_ROOT, 'com.apple.applicationaccess']);
    expect(m.settings.some((s) => s.displayName === 'Contents not readable')).toBe(true);
    expect(JSON.stringify(m)).not.toContain('not-a-real-psk');
  });
  it('does not count a conflict with a profile Intune does not report while it reports others', async () => {
    const raw = await fixtureRaw({ platform: 'ios' });
    const before = (await buildModel(raw)).settings.find((s) => s.key === 'def:com.apple.applicationaccess_allowcamera')!;
    const catalogId = before.sources.find((s) => s.profileType === 'SettingsCatalog')!.profileId;
    raw.policyReport = raw.policyReport.filter((r) => String(r.PolicyId) !== catalogId);
    expect(raw.policyReport.length).toBeGreaterThan(0);
    const camera = (await buildModel(raw)).settings.find((s) => s.key === 'def:com.apple.applicationaccess_allowcamera')!;
    expect(camera.sources).toHaveLength(2);
    expect(camera.outcome).not.toBe('Conflict');
    expect(camera.unreportedConflict).toBe(true);
    expect(before.unreportedConflict).toBeUndefined();
  });
  it('labels Apple custom profiles and keeps Windows output unchanged', async () => {
    const ios = await buildModel(await fixtureRaw({ platform: 'ios' }));
    expect(ios.profiles.find((p) => p.id === 'ios-l2')?.type).toBe('CustomMobileconfig');
    expect(ios.profiles.find((p) => p.id === 'ios-l2')?.link).toEqual({ odataType: '#microsoft.graph.iosCustomConfiguration', platform: 'ios' });
    expect(ios.incomplete.some((x) => x.includes('signed'))).toBe(true);
    const mac = await buildModel(await fixtureRaw({ platform: 'macos' }));
    expect(mac.profiles.find((p) => p.id === 'mac-l1')?.type).toBe('AppPreferences');
    expect(mac.settings.find((s) => s.displayName === 'HomepageLocation')?.categoryPath).toEqual([APP_PREFS_ROOT, 'com.microsoft.Edge']);
    const win = await buildModel(await fixtureRaw({ legacy: true }));
    expect(win.profiles.every((p) => p.type !== 'CustomMobileconfig' && p.type !== 'AppPreferences')).toBe(true);
  });
  it('gives Android custom OMA-URI rows', async () => {
    const android = await buildModel(await fixtureRaw({ platform: 'android' }));
    expect(android.settings.some((s) => s.categoryPath[0] === CUSTOM_ROOT)).toBe(true);
    expect(android.profiles.find((p) => p.id === 'and-l2')?.type).toBe('CustomOmaUri');
  });
  it('shows each Linux script per profile, by size and run settings, never its body', async () => {
    const linux = await buildModel(await fixtureRaw({ platform: 'linux' }));
    const scripts = linux.settings.filter((s) => s.displayName === 'Bash Script');
    expect(scripts).toHaveLength(2);
    for (const s of scripts) {
      expect(s.outcome).not.toBe('Conflict');
      expect(s.effectiveValue).toMatch(/^script, \d+ bytes$/);
      // The body is not kept anywhere, also not as the value a template comparison reads.
      expect(s.sources.every((x) => x.values?.[0] === x.rawValue)).toBe(true);
    }
    expect(scripts.map((s) => s.categoryPath.at(-1)).sort()).toEqual(['Contoso Linux banner', 'Contoso Linux cleanup']);
    expect(linux.settings.filter((s) => s.displayName === 'Execution frequency').every((s) => s.outcome !== 'Conflict')).toBe(true);
    expect(JSON.stringify(linux)).not.toContain('contoso-cache');
    expect(JSON.stringify(linux)).not.toContain(btoa('#!/bin/bash'));
    expect(linux.profiles.filter((p) => p.id.startsWith('lin-c')).map((p) => p.type)).toEqual(['Script', 'Script']);
  });
});

describe('Apple firewall across profiles', () => {
  it('shows the most restrictive value and no conflict, like Apple merges firewall payloads', async () => {
    const raw = await fixtureRaw({ platform: 'macos' });
    const base = raw.legacyPolicies.find((p) => p.id === 'mac-l3')!;
    const fw = (id: string, on: boolean, allowed: boolean) => ({
      ...base, id, displayName: `Contoso firewall ${id}`, payloadName: `Contoso firewall ${id}`,
      payload: btoa(`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>PayloadType</key><string>Configuration</string><key>PayloadContent</key><array>`
        + `<dict><key>PayloadType</key><string>com.apple.security.firewall</string><key>PayloadUUID</key><string>${id}</string><key>EnableFirewall</key><${on}/>`
        + `<key>Applications</key><array><dict><key>BundleID</key><string>com.contoso.agent</string><key>Allowed</key><${allowed}/></dict></array></dict></array></dict></plist>`),
    });
    raw.legacyPolicies.push(fw('fw-a', false, true), fw('fw-b', true, false));
    const report = raw.policyReport.find((r) => String(r.PolicyId) === 'mac-l3');
    if (report) raw.policyReport.push({ ...report, PolicyId: 'fw-a' }, { ...report, PolicyId: 'fw-b' });
    const m = await buildModel(raw);
    const on = m.settings.find((s) => s.key === 'mc:com.apple.security.firewall:EnableFirewall')!;
    expect(on.sources).toHaveLength(2);
    expect(on).toMatchObject({ outcome: 'Duplicate', effectiveValue: 'true' });
    const app = m.settings.find((s) => s.key === 'mc:com.apple.security.firewall:Applications/com.contoso.agent/Allowed')!;
    expect(app).toMatchObject({ outcome: 'Duplicate', effectiveValue: 'false' });
  });
});
