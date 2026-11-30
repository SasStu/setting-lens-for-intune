import { ZERO_GUID } from '../core/constants';
import { settingIdHash } from '../core/hash';
import type { PlatformId } from '../core/platform';
import type { AdmxPolicy, CatalogPolicy, IntentPolicy, IntentTemplate, LegacyPolicy, Raw, SettingDefinition, UpdatePolicy } from '../core/types';
import { choice, FX, group, reportRow, simple, T, target } from './builders';
import { platformFixture } from './platforms';

export { FX } from './builders';

const D: Record<string, SettingDefinition> = {
  allowArchive: {
    id: FX.allowArchive, displayName: 'Allow Archive Scanning', categoryId: 'c-def', baseUri: './Device/Vendor/MSFT/Policy', offsetUri: '/Config/Defender/AllowArchiveScanning',
    options: [
      { itemId: `${FX.allowArchive}_0`, displayName: 'Not allowed', optionValue: { value: 0 } },
      { itemId: `${FX.allowArchive}_1`, displayName: 'Allowed', optionValue: { value: 1 } },
    ],
  },
  requireEncryption: {
    id: FX.requireEncryption, displayName: 'Require Device Encryption', categoryId: 'c-bit', baseUri: './Device/Vendor/MSFT/BitLocker', offsetUri: '/RequireDeviceEncryption',
    options: [{ itemId: `${FX.requireEncryption}_1`, displayName: 'Enabled', optionValue: { value: 1 } }],
  },
  recoveryKey: { id: FX.recoveryKey, displayName: 'Recovery Key', categoryId: 'c-bit', baseUri: './Device/Vendor/MSFT/BitLocker', offsetUri: '/RecoveryKey' },
  bitsStart: { id: FX.bitsStart, displayName: 'Bandwidth Throttling Start Time', categoryId: 'c-bits', baseUri: './Device/Vendor/MSFT/Policy', offsetUri: '/Config/BITS/BandwidthThrottlingStartTime' },
  edgeGroup: { id: FX.edgeGroup, displayName: 'Startup pages', categoryId: 'c-edge-start', baseUri: './User/Vendor/MSFT/Policy', offsetUri: '/Config/Edge/Startup' },
  edgeUrl: { id: FX.edgeUrl, displayName: 'Startup page URL', categoryId: 'c-edge-start', baseUri: './User/Vendor/MSFT/Policy', offsetUri: '/Config/Edge/StartupUrl' },
  epm: {
    id: FX.epm, displayName: 'Endpoint Privilege Management', categoryId: 'c-epm', baseUri: './Device/Vendor/MSFT/Policy', offsetUri: '/Config/PrivilegeManagement/EnableEPM',
    options: [{ itemId: `${FX.epm}_1`, displayName: 'Enabled', optionValue: { value: 1 } }],
  },
};

export async function fixtureRaw(opts: { legacy?: boolean; platform?: PlatformId } = {}): Promise<Raw> {
  const catalogPolicies: CatalogPolicy[] = [
    {
      id: 'p-a', name: 'Contoso Defender baseline', platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-01T00:00:00Z',
      assignments: [group('g-dev')],
      settings: [
        { settingInstance: choice(D.allowArchive, `${FX.allowArchive}_1`), settingDefinitions: [D.allowArchive] },
        { settingInstance: choice(D.requireEncryption, `${FX.requireEncryption}_1`, [simple(D.recoveryKey, 'not-a-real-secret', 'SecretSettingValue')]), settingDefinitions: [D.requireEncryption, D.recoveryKey] },
      ],
    },
    {
      id: 'p-b', name: 'Contoso Defender strict', platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-02T00:00:00Z',
      assignments: [target('allDevicesAssignmentTarget', { deviceAndAppManagementAssignmentFilterId: 'f-1', deviceAndAppManagementAssignmentFilterType: 'include' })],
      settings: [{ settingInstance: choice(D.allowArchive, `${FX.allowArchive}_0`), settingDefinitions: [D.allowArchive] }],
    },
    {
      id: 'p-x', name: 'Contoso BITS pilot', platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-03T00:00:00Z',
      assignments: [group('g-dev'), target('exclusionGroupAssignmentTarget', { groupId: 'g-dev' })],
      settings: [{ settingInstance: simple(D.bitsStart, 8, 'IntegerSettingValue'), settingDefinitions: [D.bitsStart] }],
    },
    {
      id: 'p-n', name: 'Fabrikam only', platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-04T00:00:00Z',
      assignments: [group('g-other')],
      settings: [{ settingInstance: choice(D.allowArchive, `${FX.allowArchive}_0`), settingDefinitions: [D.allowArchive] }],
    },
    {
      id: 'p-u', name: 'Contoso Edge user', platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-05T00:00:00Z',
      assignments: [group('g-user')],
      settings: [{
        settingInstance: {
          '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: D.edgeGroup.id,
          groupSettingCollectionValue: [{ children: [simple(D.edgeUrl, 'https://a.contoso.test')] }, { children: [simple(D.edgeUrl, 'https://b.contoso.test')] }],
        },
        settingDefinitions: [D.edgeGroup, D.edgeUrl],
      }],
    },
  ];
  const admxPolicies: AdmxPolicy[] = [{
    id: 'a-1', displayName: 'Contoso Edge ADMX', lastModifiedDateTime: '2026-11-06T00:00:00Z',
    assignments: [group('g-dev')],
    definitionValues: [{
      id: 'dv-1',
      enabled: true,
      definition: { id: FX.admxHome, displayName: 'Configure the home page URL', classType: 'machine', categoryPath: '\\Microsoft Edge\\Startup' },
      presentationValues: [{ value: 'https://intranet.contoso.test', presentation: { label: 'Home page URL' } }],
    }],
  }];
  const legacy = (type: string, id: string, displayName: string, extra: Record<string, unknown>): LegacyPolicy => ({
    '@odata.type': `#microsoft.graph.${type}`, id, displayName, lastModifiedDateTime: '2026-11-10T00:00:00Z',
    version: 1, roleScopeTagIds: ['0'], supportsScopeTags: true, assignments: [group('g-dev')], ...extra,
  });
  const legacyPolicies: LegacyPolicy[] = opts.legacy ? [
    legacy('windows10CustomConfiguration', 'l-c', 'Contoso custom OMA-URI', {
      omaSettings: [
        { '@odata.type': '#microsoft.graph.omaSettingInteger', displayName: 'Archive', omaUri: './Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning', value: 1 },
        { '@odata.type': '#microsoft.graph.omaSettingBoolean', displayName: 'EnablePointInTimeRestore', omaUri: './Vendor/MSFT/Recovery/PointInTimeRestore/EnablePointInTimeRestore', value: true },
        { '@odata.type': '#microsoft.graph.omaSettingString', displayName: 'Token', omaUri: './Vendor/MSFT/Policy/Config/Contoso/Token', value: 'not-a-real-secret', isEncrypted: true },
        { '@odata.type': '#microsoft.graph.omaSettingString', omaUri: './User/Vendor/MSFT/Policy/Config/Contoso/Greeting', value: 'hello' },
      ],
    }),
    legacy('windowsUpdateForBusinessConfiguration', 'l-r', 'Contoso update ring', {
      qualityUpdatesDeferralPeriodInDays: 7, featureUpdatesDeferralPeriodInDays: 0, automaticUpdateMode: 'autoInstallAtMaintenanceTime', driversExcluded: false,
      installationSchedule: { '@odata.type': '#microsoft.graph.windowsUpdateActiveHoursInstall', activeHoursStart: '08:00:00.0000000', activeHoursEnd: '17:00:00.0000000' },
    }),
    legacy('windowsUpdateForBusinessConfiguration', 'l-r2', 'Contoso update ring pilot', { qualityUpdatesDeferralPeriodInDays: 3 }),
    legacy('windowsWifiConfiguration', 'l-w', 'Contoso Wi-Fi', { ssid: 'CONTOSO-TEST', connectAutomatically: false, wifiSecurityType: 'wpa2Personal', preSharedKey: 'not-a-real-psk' }),
    legacy('windows11FutureThingConfiguration', 'l-f', 'Contoso future profile', { futureSetting: 'on' }),
  ] : [];
  const intentPolicies: IntentPolicy[] = opts.legacy ? [{
    id: 'i-1', displayName: 'Contoso app control (older)', templateId: 't-1', lastModifiedDateTime: '2026-11-11T00:00:00Z', assignments: [group('g-dev')],
    settings: [
      { definitionId: 'deviceConfiguration--windows10EndpointProtectionConfiguration_smartScreenEnableInShell', valueJson: 'true' },
      { definitionId: 'deviceConfiguration--windows10EndpointProtectionConfiguration_appLockerApplicationControl', valueJson: '"notConfigured"' },
    ],
  }] : [];
  const intentTemplates: Record<string, IntentTemplate> = opts.legacy ? {
    't-1': { id: 't-1', displayName: 'Application control', definitions: {
      'deviceConfiguration--windows10EndpointProtectionConfiguration_smartScreenEnableInShell': { displayName: 'SmartScreen in the shell', category: 'Microsoft Defender Application Control' },
    } },
  } : {};
  const updatePolicies: UpdatePolicy[] = opts.legacy ? [{
    '@odata.type': '#microsoft.graph.windowsFeatureUpdateProfile', id: 'u-f', displayName: 'Contoso feature update 25H2', kind: 'Feature updates',
    collection: '/deviceManagement/windowsFeatureUpdateProfiles', lastModifiedDateTime: '2026-11-12T00:00:00Z', featureUpdateVersion: 'Windows 11, version 25H2', assignments: [group('g-dev')],
  }] : [];
  if (opts.legacy) {
    catalogPolicies.push({
      id: 'p-e', name: 'Contoso EPM elevation', platforms: 'windows10', technologies: 'endpointPrivilegeManagement', lastModifiedDateTime: '2026-11-13T00:00:00Z',
      assignments: [group('g-dev')], settings: [{ settingInstance: choice(D.epm, `${FX.epm}_1`), settingDefinitions: [D.epm] }],
    });
  }
  const legacyReport = opts.legacy ? [
    ...['l-c', 'l-r', 'l-r2', 'l-w', 'l-f'].map((id) => reportRow(id, legacyPolicies.find((p) => p.id === id)!.displayName, 2, 'Microsoft.Management.Services.Api.DeviceConfiguration')),
    reportRow('i-1', 'Contoso app control (older)', 2, 'Microsoft.Management.Services.Api.DeviceManagementIntent'),
    reportRow('p-e', 'Contoso EPM elevation', 2),
  ] : [];
  const allowArchiveHash = await settingIdHash(FX.allowArchive);
  const raw: Raw = {
    collectedAt: '2026-11-24T09:00:00Z',
    platform: 'windows',
    device: {
      id: FX.deviceId, deviceName: 'CONTOSO-PC-001', operatingSystem: 'Windows', osVersion: '10.0.26100.2033',
      azureADDeviceId: '22222222-2222-4222-8222-222222222222', lastSyncDateTime: '2026-11-24T08:00:00Z', serialNumber: 'CONTOSO-SN-001',
    },
    user: { id: 'u-1', userPrincipalName: 'adele@contoso.test' },
    deviceGroups: [{ id: 'g-dev', displayName: 'Contoso Devices' }],
    userGroups: [{ id: 'g-user', displayName: 'Contoso Users' }],
    assignmentFilters: [{ id: 'f-1', displayName: 'Corporate devices' }],
    catalogPolicies,
    admxPolicies,
    legacyPolicies, intentPolicies, intentTemplates, updatePolicies,
    categories: {
      'c-def': { id: 'c-def', displayName: 'Defender', parentCategoryId: ZERO_GUID },
      'c-bit': { id: 'c-bit', displayName: 'BitLocker', parentCategoryId: ZERO_GUID },
      'c-bits': { id: 'c-bits', displayName: 'BITS', parentCategoryId: ZERO_GUID },
      'c-edge': { id: 'c-edge', displayName: 'Microsoft Edge', parentCategoryId: ZERO_GUID },
      'c-edge-start': { id: 'c-edge-start', displayName: 'Startup', parentCategoryId: 'c-edge' },
      ...(opts.legacy ? { 'c-epm': { id: 'c-epm', displayName: 'Endpoint Privilege Management', parentCategoryId: ZERO_GUID } } : {}),
    },
    policyReport: [
      reportRow('p-a', 'Contoso Defender baseline', 2),
      reportRow('p-b', 'Contoso Defender strict', 5),
      reportRow('p-x', 'Contoso BITS pilot', 2),
      reportRow('p-u', 'Contoso Edge user', 2, 'DeviceManagementConfigurationPolicy', 'adele@contoso.test', 'u-1'),
      reportRow('a-1', 'Contoso Edge ADMX', 2, 'DeviceConfigurationAdmxPolicy'),
      reportRow('l-1', 'Contoso legacy restrictions', 2, 'Microsoft.Management.Services.Api.DeviceConfiguration'),
      ...legacyReport,
    ],
    settingReports: {
      'p-a': [{ SettingId: allowArchiveHash, SettingStatus: 2, ErrorCode: 0, UserId: ZERO_GUID }],
      'p-b': [{ SettingId: allowArchiveHash, SettingStatus: 5, ErrorCode: -2016281112, UserId: ZERO_GUID }],
      'p-x': [],
      'p-u': [],
      'a-1': [{ SettingId: FX.admxHome, SettingStatus: 2, ErrorCode: 200, UserId: ZERO_GUID }],
      ...(opts.legacy ? { 'p-e': [] } : {}),
    },
    settingReportErrors: {},
    pendingSettingReports: [],
    filterEvaluations: { 'p-b': [{ assignmentFilterId: 'f-1', evaluationResult: 'match' }] },
    incomplete: [],
  };
  return opts.platform && opts.platform !== 'windows' ? platformFixture(opts.platform, raw) : raw;
}
