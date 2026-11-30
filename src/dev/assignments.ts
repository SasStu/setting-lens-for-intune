import { MemoryStore, TenantCache } from '../collect/cache';
import type { GraphLike } from '../collect/collect';
import type { AssignContext } from '../assign/context';
import { platformById, type PlatformId } from '../core/platform';
import type { FilterEvaluation, ReportRow } from '../core/types';
import { NeedsConsent } from '../auth/auth';
import { GraphError } from '../graph/client';
import { FX, simple } from './builders';

/** Synthetic assignment fixtures (contoso.test, made-up ids) for the tests and the preview. */
export const DEVICE = { serial: 'CNT-0001', aadId: '22222222-2222-4222-8222-222222222222', userId: '33333333-3333-4333-8333-333333333333' };
const OS: Record<PlatformId, string> = { windows: 'Windows', ios: 'iOS', macos: 'macOS', android: 'Android', linux: 'Linux (ubuntu)' };

export function fixtureContext(graph: GraphLike, platform: PlatformId = 'windows', opts: { user?: boolean } = {}): AssignContext {
  return {
    graph, cache: new TenantCache(new MemoryStore(), 'tenant-1'), deviceId: FX.deviceId,
    device: { id: FX.deviceId, deviceName: 'CONTOSO-PC-001', operatingSystem: OS[platform], serialNumber: DEVICE.serial, azureADDeviceId: DEVICE.aadId },
    platform: platformById(platform), user: opts.user === false ? null : { id: DEVICE.userId, userPrincipalName: 'adele@contoso.test' },
    deviceGroupIds: new Set(['g-dev']), userGroupIds: new Set(['g-usr']),
    groupNames: new Map([['g-dev', 'Contoso devices'], ['g-usr', 'Contoso users'], ['g-other', 'Contoso other']]),
    filterNames: new Map([['f-laptops', 'Contoso laptops']]), concurrency: 2,
  };
}

/** Filter results per payload id. */
const FILTER_EVALS: Record<string, FilterEvaluation[]> = {
  'fx-filter-match': [{ assignmentFilterId: 'f-laptops', evaluationResult: 'match' }],
  'app-cad': [{ assignmentFilterId: 'f-laptops', evaluationResult: 'notMatch' }],
};

const T = (t: string) => `#microsoft.graph.${t}`;
const grp = (groupId: string) => ({ target: { '@odata.type': T('groupAssignmentTarget'), groupId } });
const excl = (groupId: string) => ({ target: { '@odata.type': T('exclusionGroupAssignmentTarget'), groupId } });
const allDevices = { target: { '@odata.type': T('allDevicesAssignmentTarget') } };

export const COMPLIANCE = [
  { '@odata.type': T('windows10CompliancePolicy'), id: 'cp-win', displayName: 'Contoso Windows compliance', lastModifiedDateTime: '2026-11-01T00:00:00Z', assignments: [grp('g-dev')] },
  { '@odata.type': T('windows10CompliancePolicy'), id: 'cp-ex', displayName: 'Contoso kiosk compliance', assignments: [grp('g-dev'), excl('g-dev')] },
  { '@odata.type': T('iosCompliancePolicy'), id: 'cp-ios', displayName: 'Contoso iOS compliance', assignments: [grp('g-dev')] },
  { '@odata.type': T('macOSCompliancePolicy'), id: 'cp-mac', displayName: 'Contoso macOS compliance', assignments: [allDevices] },
];
/** Full compliance policies by id: their properties become the settings in the Settings tab (assignment settings design). */
const COMPLIANCE_BODIES: Record<string, unknown> = {
  'cp-win': { '@odata.type': T('windows10CompliancePolicy'), id: 'cp-win', displayName: 'Contoso Windows compliance', version: 3, lastModifiedDateTime: '2026-11-01T00:00:00Z',
    osMinimumVersion: '10.0.26100', bitLockerEnabled: true, passwordRequired: false, osMaximumVersion: null },
  'cp-ex': { '@odata.type': T('windows10CompliancePolicy'), id: 'cp-ex', displayName: 'Contoso kiosk compliance', secureBootEnabled: true },
};
const LINUX_PASSWORD = { id: 'linux_passwordpolicy_minimumlength', displayName: 'Minimum password length', categoryId: 'linux-cat' };
const CATALOG_COMPLIANCE = [{ id: 'ccp-lin', name: 'Contoso Linux compliance', platforms: 'linux', technologies: 'linuxMdm', lastModifiedDateTime: '2026-11-03T00:00:00Z', assignments: [grp('g-dev')] }];
const CATALOG_COMPLIANCE_SETTINGS = [{ settingInstance: simple(LINUX_PASSWORD, 12, 'IntegerSettingValue'), settingDefinitions: [LINUX_PASSWORD] }];
/** settingStates is always empty in Graph (checked); the settings come from the report. A policy for all devices of another platform still reports. */
const COMPLIANCE_STATES = [
  { id: 'cp-win', displayName: 'Contoso Windows compliance', state: 'nonCompliant', platformType: 'windows10AndLater', settingCount: 2, settingStates: [] },
  { id: 'cp-mac', displayName: 'Contoso macOS compliance', state: 'notApplicable', platformType: 'macOS', settingCount: 0, settingStates: [] },
  { id: 'ccp-lin', displayName: 'Contoso Linux compliance', state: 'compliant', platformType: 'linux', settingCount: 1, settingStates: [] },
  { id: 'default-1', displayName: 'Default Device Compliance Policy', state: 'compliant', platformType: 'all', settingCount: 1, settingStates: [] },
];
/** getDevicePolicySettingsComplianceReport rows per policy id. */
const COMPLIANCE_SETTINGS: Record<string, ReportRow[]> = {
  'cp-win': [
    { SettingName: 'Windows10CompliancePolicy.OsMinimumVersion', SettingNm_loc: 'Minimum OS version', SettingStatus: 2, SettingStatus_loc: 'Compliant', ErrorCode: 0, SettingValue: '10.0.26100' },
    { SettingName: 'Windows10CompliancePolicy.BitLockerEnabled', SettingNm_loc: 'Require BitLocker', SettingStatus: 4, SettingStatus_loc: 'Not compliant', ErrorCode: 0, SettingValue: 'Off' },
  ],
  'default-1': [{ SettingName: 'DefaultDeviceCompliancePolicy.RequireRemainContact', SettingNm_loc: 'Is active', SettingStatus: 2, SettingStatus_loc: 'Compliant', ErrorCode: 0, SettingValue: '' }],
};
const filtered = (groupId: string, filterId: string, type = 'include') =>
  ({ target: { '@odata.type': T('groupAssignmentTarget'), groupId, deviceAndAppManagementAssignmentFilterId: filterId, deviceAndAppManagementAssignmentFilterType: type } });
const intent = (a: { target: unknown }, i: string) => ({ ...a, intent: i });
export const APPS = [
  { '@odata.type': T('winGetApp'), id: 'app-cp', displayName: 'Company Portal', lastModifiedDateTime: '2026-11-01T00:00:00Z', assignments: [intent(grp('g-dev'), 'required')] },
  { '@odata.type': T('win32LobApp'), id: 'app-7z', displayName: '7-Zip', lastModifiedDateTime: '2026-11-02T00:00:00Z', assignments: [intent(grp('g-usr'), 'required')] },
  { '@odata.type': T('win32LobApp'), id: 'app-np', displayName: 'Notepad++', assignments: [intent(grp('g-usr'), 'available')] },
  { '@odata.type': T('win32LobApp'), id: 'app-vpn', displayName: 'Old VPN client', assignments: [intent(grp('g-dev'), 'uninstall')] },
  { '@odata.type': T('win32LobApp'), id: 'app-cad', displayName: 'Contoso CAD', assignments: [intent(filtered('g-dev', 'f-laptops'), 'required')] },
  { '@odata.type': T('iosVppApp'), id: 'app-ios', displayName: 'Contoso iOS app', assignments: [intent(grp('g-dev'), 'required')] },
];
/** users('<id>')/mobileAppIntentAndStates('<deviceId>'): the call behind the device's Managed Apps page (checked). */
const APP_STATES = {
  id: 'mais-1', managedDeviceIdentifier: FX.deviceId, userId: DEVICE.userId, mobileAppList: [
    { applicationId: 'app-cp', displayName: 'Company Portal', mobileAppIntent: 'requiredInstall', displayVersion: '11.2', installState: 'installed', supportedDeviceTypes: [] },
    { applicationId: 'app-7z', displayName: '7-Zip', mobileAppIntent: 'requiredInstall', displayVersion: '24.08', installState: 'failed', supportedDeviceTypes: [] },
    { applicationId: 'app-np', displayName: 'Notepad++', mobileAppIntent: 'available', displayVersion: '8.6', installState: 'unknown', supportedDeviceTypes: [] },
    { applicationId: 'app-vpn', displayName: 'Old VPN client', mobileAppIntent: 'requiredUninstall', displayVersion: '3.1', installState: 'notInstalled', supportedDeviceTypes: [] },
  ],
};
const APP_RELATIONSHIPS: Record<string, unknown[]> = {
  'app-7z': [
    { '@odata.type': T('mobileAppDependency'), targetDisplayName: 'Contoso runtime', dependencyType: 'autoInstall', targetType: 'child' },
    { '@odata.type': T('mobileAppSupersedence'), targetDisplayName: '7-Zip 22', supersedenceType: 'update', targetType: 'child' },
    { '@odata.type': T('mobileAppSupersedence'), targetDisplayName: '7-Zip 25', supersedenceType: 'update', targetType: 'parent' },
  ],
};
const SCRIPTS: Record<string, unknown[]> = {
  deviceManagementScripts: [
    { id: 'ps-tz', displayName: 'Set time zone', assignments: [grp('g-dev')] },
    { id: 'ps-drives', displayName: 'Map drives', assignments: [grp('g-usr')] },
  ],
  deviceHealthScripts: [
    { id: 'rem-svc', displayName: 'Restart stale services', assignments: [grp('g-dev')] },
    // Microsoft's global scripts have no assignments (checked).
    { id: 'rem-global', displayName: 'Global restart check', isGlobalScript: true, lastModifiedDateTime: '0001-01-01T00:00:00Z', assignments: [] },
  ],
  deviceShellScripts: [{ id: 'sh-rosetta', displayName: 'Install Rosetta', assignments: [grp('g-dev')] }],
  deviceCustomAttributeShellScripts: [{ id: 'ca-battery', displayName: 'Battery health', assignments: [grp('g-dev')] }],
};
const RUN_STATES: Record<string, unknown[]> = {
  'ps-tz': [{ id: `ps-tz:${FX.deviceId}`, runState: 'success', errorCode: 0, lastStateUpdateDateTime: '2026-11-24T07:00:00Z' }],
  'sh-rosetta': [{ id: `sh-rosetta:${FX.deviceId}`, runState: 'fail', errorCode: 1, lastStateUpdateDateTime: '2026-11-24T07:10:00Z' }],
  'ca-battery': [{ id: `ca-battery:${FX.deviceId}`, runState: 'success', errorCode: 0, lastStateUpdateDateTime: '2026-11-24T07:20:00Z' }],
  // A remediation's run states cover every device; the id is <scriptId>:<managedDeviceId> (checked).
  'rem-svc': [
    { id: 'rem-svc:44444444-4444-4444-8444-444444444444', detectionState: 'success', remediationState: 'skipped', lastStateUpdateDateTime: '2026-11-24T05:00:00Z' },
    { id: `rem-svc:${FX.deviceId}`, detectionState: 'fail', remediationState: 'success', lastStateUpdateDateTime: '2026-11-24T06:00:00Z' },
  ],
};
const allUsers = { target: { '@odata.type': T('allLicensedUsersAssignmentTarget') } };
const ENROLLMENT = [
  { '@odata.type': T('deviceEnrollmentPlatformRestrictionConfiguration'), id: 'er-default', displayName: 'All users and all devices', priority: 0, platformType: 'windows', assignments: [allUsers] },
  { '@odata.type': T('deviceEnrollmentPlatformRestrictionConfiguration'), id: 'er-strict', displayName: 'Contoso Windows corporate only', priority: 1, platformType: 'windows', assignments: [grp('g-usr')] },
  { '@odata.type': T('deviceEnrollmentPlatformRestrictionConfiguration'), id: 'er-ios', displayName: 'Contoso iOS restriction', priority: 2, platformType: 'ios', assignments: [grp('g-usr')] },
  // Defaults have priority 0 and target all devices (checked).
  { '@odata.type': T('deviceEnrollmentLimitConfiguration'), id: 'acct_DefaultLimit', displayName: 'All users and all devices', priority: 0, limit: 15, assignments: [allDevices] },
  { '@odata.type': T('windows10EnrollmentCompletionPageConfiguration'), id: 'esp-1_Windows10EnrollmentCompletionPageConfiguration', displayName: 'Contoso ESP', priority: 1, assignments: [grp('g-dev')],
    deviceEnrollmentConfigurationType: 'windows10EnrollmentCompletionPageConfiguration', showInstallationProgress: true, installProgressTimeoutInMinutes: 60, selectedMobileAppIds: ['app-cp', 'app-gone'] },
  { '@odata.type': T('windowsRestoreDeviceEnrollmentConfiguration'), id: 'acct_WindowsRestore', displayName: 'Windows restore', priority: 0, assignments: [allDevices] },
];
/** Apple enrollment types (user-initiated enrollment): the default has priority 0 and no assignments (live check). */
const APPLE_ENROLLMENT_TYPES = [
  { id: 'aue-default', displayName: 'Contoso default enrollment', priority: 0, platform: 'iOS', defaultEnrollmentType: 'webDeviceEnrollment', assignments: [] },
  { id: 'aue-1', displayName: 'Contoso account driven enrollment', priority: 1, platform: 'iOS', defaultEnrollmentType: 'accountDrivenUserEnrollment', assignments: [grp('g-usr')] },
  { id: 'aue-mac', displayName: 'Contoso macOS enrollment', priority: 1, platform: 'macOS', defaultEnrollmentType: 'device', assignments: [grp('g-usr')] },
];
/** The list spells the status "assignedUnkownSyncState"; the record read by id has the current one (checked). */
const AUTOPILOT = [{ id: 'ap-1', serialNumber: DEVICE.serial, managedDeviceId: FX.deviceId, deploymentProfileAssignmentStatus: 'assignedUnkownSyncState' }];
const AUTOPILOT_RECORD = { id: 'ap-1', serialNumber: DEVICE.serial, deploymentProfileAssignmentStatus: 'assignedInSync', deploymentProfile: { '@odata.type': T('azureADWindowsAutopilotDeploymentProfile'), id: 'app-prof', displayName: 'Contoso Autopilot profile',
  deviceNameTemplate: 'CNT-%SERIAL%', outOfBoxExperienceSetting: { userType: 'standard', privacySettingsHidden: true }, outOfBoxExperienceSettings: { userType: 'standard', hidePrivacySettings: true } } };
/** App protection ids are T_<guid>, managed app configuration A_<guid>; registrations name them the same way (checked). */
const MAM: Record<string, unknown[]> = {
  iosManagedAppProtections: [{ id: 'T_mam-ios', displayName: 'Contoso iOS app protection', assignments: [grp('g-usr')] }],
  androidManagedAppProtections: [{ id: 'T_mam-and', displayName: 'Contoso Android app protection', assignments: [grp('g-usr')] }],
  windowsManagedAppProtections: [],
  targetedManagedAppConfigurations: [{ id: 'A_mac-1', displayName: 'Contoso Outlook settings', assignments: [grp('g-usr')] }],
};
/** Full app protection and app configuration policies by id, for their settings in the Settings tab. */
const MAM_BODIES: Record<string, unknown> = {
  'T_mam-ios': { '@odata.type': T('iosManagedAppProtection'), id: 'T_mam-ios', displayName: 'Contoso iOS app protection', pinRequired: true, minimumPinLength: 6, apps: [{ id: 'x' }], deployedAppCount: 2, isAssigned: true },
  'T_mam-and': { '@odata.type': T('androidManagedAppProtection'), id: 'T_mam-and', displayName: 'Contoso Android app protection', screenCaptureBlocked: true },
  'A_mac-1': { '@odata.type': T('targetedManagedAppConfiguration'), id: 'A_mac-1', displayName: 'Contoso Outlook settings', customSettings: [{ name: 'com.microsoft.outlook.Mail.FocusedInbox', value: 'false' }], apps: [] },
};
const REGISTRATIONS = [
  { '@odata.type': T('iosManagedAppRegistration'), id: 'reg-1', azureADDeviceId: DEVICE.aadId, deviceName: 'iPhone', appIdentifier: { '@odata.type': T('iosMobileAppIdentifier'), bundleId: 'com.microsoft.office.outlook' }, appliedPolicies: [{ id: 'T_mam-ios' }, { id: 'A_mac-1' }] },
  { '@odata.type': T('iosManagedAppRegistration'), id: 'reg-2', azureADDeviceId: '55555555-5555-4555-8555-555555555555', deviceName: 'iPhone', appIdentifier: { bundleId: 'com.microsoft.skype.teams' }, appliedPolicies: [{ id: 'T_mam-ios' }] },
];
const MDM_APP_CONFIGS = [{ '@odata.type': T('iosMobileAppConfiguration'), id: 'cfg-ios', displayName: 'Contoso iOS app config', assignments: [grp('g-dev')] }];
/** The row id ends with _<managedDeviceId>; device names repeat, so they are not matched (checked). */
const APP_CONFIG_STATUSES: Record<string, unknown[]> = {
  'cfg-ios': [
    { id: 'acct_cfg-ios_44444444-4444-4444-8444-444444444444', deviceDisplayName: 'CONTOSO-PC-001', status: 'error', lastReportedDateTime: '2026-11-24T04:00:00Z' },
    { id: `acct_cfg-ios_${FX.deviceId}`, deviceDisplayName: 'CONTOSO-PC-001', status: 'compliant', lastReportedDateTime: '2026-11-24T05:00:00Z' },
  ],
};
const policyOf = (b: unknown) => /PolicyId eq '([^']+)'/.exec((b as { filter?: string }).filter ?? '')?.[1] ?? '';

type Handler = (m: RegExpExecArray, body: unknown) => unknown;
/** One entry per call the sources make, matched against "<GET|GETALL|POST|REPORT> <path or report name>". */
const ROUTES: [RegExp, Handler][] = [
  [/^POST \/deviceManagement\/getAssignmentFiltersStatusDetails$/, (_m, b) => ({ evalutionSummaries: FILTER_EVALS[(b as { payloadId: string }).payloadId] ?? [] })],
  [/^GETALL \/deviceManagement\/deviceCompliancePolicies\?/, () => COMPLIANCE],
  [/^GETALL \/deviceManagement\/compliancePolicies\?/, () => CATALOG_COMPLIANCE],
  [/^GET \/deviceManagement\/deviceCompliancePolicies\/([^/?]+)$/, (m) => { if (!COMPLIANCE_BODIES[m[1]]) throw new GraphError('Not found (404).', 404, m[0]); return COMPLIANCE_BODIES[m[1]]; }],
  [/^GETALL \/deviceManagement\/compliancePolicies\/ccp-lin\/settings\?\$expand=settingDefinitions$/, () => CATALOG_COMPLIANCE_SETTINGS],
  [/^GETALL \/deviceManagement\/managedDevices\/[^/]+\/deviceCompliancePolicyStates$/, () => COMPLIANCE_STATES],
  [/^REPORT getDevicePolicySettingsComplianceReport$/, (_m, b) => COMPLIANCE_SETTINGS[policyOf(b)] ?? []],
  [/^GETALL \/deviceAppManagement\/mobileApps\?/, () => APPS],
  [/^GET \/users\/[^/]+\/mobileAppIntentAndStates\/[^/]+$/, () => APP_STATES],
  [/^GETALL \/deviceAppManagement\/mobileApps\/([^/]+)\/relationships$/, (m) => APP_RELATIONSHIPS[m[1]] ?? []],
  [/^GETALL \/deviceManagement\/(deviceManagementScripts|deviceHealthScripts|deviceShellScripts|deviceCustomAttributeShellScripts)\?/, (m) => SCRIPTS[m[1]]],
  [/^GETALL \/deviceManagement\/\w+\/([^/]+)\/deviceRunStates\?/, (m) => RUN_STATES[m[1]] ?? []],
  [/^GETALL \/deviceManagement\/deviceEnrollmentConfigurations\?/, () => ENROLLMENT],
  [/^GETALL \/deviceManagement\/appleUserInitiatedEnrollmentProfiles\?/, () => APPLE_ENROLLMENT_TYPES],
  [/^GETALL \/deviceManagement\/windowsAutopilotDeviceIdentities\?\$filter=contains\(serialNumber,'[^']+'\)$/, () => AUTOPILOT],
  [/^GET \/deviceManagement\/windowsAutopilotDeviceIdentities\/ap-1\?\$expand=deploymentProfile$/, () => AUTOPILOT_RECORD],
  [/^GETALL \/deviceManagement\/depOnboardingSettings\?/, () => [{ id: 'dep-1' }]],
  [/^GETALL \/deviceManagement\/depOnboardingSettings\/dep-1\/importedAppleDeviceIdentities\?\$filter=contains\(serialNumber,'[^']+'\)$/,
    () => [{ id: 'imp-1', serialNumber: DEVICE.serial, requestedEnrollmentProfileId: 'ade-1' }]],
  // The device names its profile by the profile part only; the token lists it under a composite id.
  [/^GETALL \/deviceManagement\/depOnboardingSettings\/dep-1\/enrollmentProfiles$/,
    () => [
      { '@odata.type': T('depMacOSEnrollmentProfile'), id: 'dep-1_ade-0', displayName: 'Contoso ADE profile (other)', supervisedModeEnabled: false },
      { '@odata.type': T('depIOSEnrollmentProfile'), id: 'dep-1_ade-1', displayName: 'Contoso ADE profile', supervisedModeEnabled: true, requiresUserAuthentication: true },
    ]],
  [/^GET \/deviceAppManagement\/mobileApps\/([^/?]+)\?\$select=id,displayName$/, (m) => {
    const app = APPS.find((a) => a.id === m[1]);
    if (!app) throw new GraphError('Not found (404).', 404, m[0]);
    return { id: app.id, displayName: app.displayName };
  }],
  [/^GETALL \/deviceAppManagement\/(iosManagedAppProtections|androidManagedAppProtections|windowsManagedAppProtections|targetedManagedAppConfigurations)\?/, (m) => MAM[m[1]]],
  [/^GETALL \/users\/[^/]+\/managedAppRegistrations\?/, () => REGISTRATIONS],
  [/^GET \/deviceAppManagement\/\w+\/([^/?]+)$/, (m) => { if (!MAM_BODIES[m[1]]) throw new GraphError('Not found (404).', 404, m[0]); return MAM_BODIES[m[1]]; }],
  [/^GETALL \/deviceAppManagement\/mobileAppConfigurations\?/, () => MDM_APP_CONFIGS],
  [/^GETALL \/deviceAppManagement\/mobileAppConfigurations\/([^/]+)\/deviceStatuses$/, (m) => APP_CONFIG_STATUSES[m[1]] ?? []],
];

/** A Graph stand-in over the fixtures. Calls without a route answer 404, like Graph for a missing object; `deny` answers 403. */
export function fixtureGraph(opts: { deny?: RegExp; consent?: RegExp } = {}): { graph: GraphLike; calls: string[] } {
  const calls: string[] = [];
  const answer = (call: string, body?: unknown): unknown => {
    calls.push(call);
    if (opts.consent?.test(call)) throw new NeedsConsent(['x']);
    if (opts.deny?.test(call)) throw new GraphError('Access denied (403).', 403, call);
    for (const [re, fn] of ROUTES) {
      const m = re.exec(call);
      if (m) return fn(m, body);
    }
    throw new GraphError(`Not found (404). No fixture for ${call}`, 404, call);
  };
  const graph: GraphLike = {
    get: async <T>(p: string) => answer(`GET ${p}`) as T,
    getAll: async <T>(p: string) => answer(`GETALL ${p}`) as T[],
    post: async <T>(p: string, b: unknown) => answer(`POST ${p}`, b) as T,
    reportAll: async (r: string, b: unknown) => answer(`REPORT ${r}`, b) as ReportRow[],
  };
  return { graph, calls };
}
