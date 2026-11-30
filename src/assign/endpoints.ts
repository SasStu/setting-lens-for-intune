// Graph calls of the assignment sections. Values marked (checked) were verified against a tenant; the reasons for the
// less obvious ones are in docs/graph-notes.md#assignment-sections.
const q = (v: string) => v.replace(/'/g, "''");

export const COMPLIANCE_POLICIES = '/deviceManagement/deviceCompliancePolicies?$select=id,displayName,lastModifiedDateTime&$expand=assignments';
/** Settings Catalog compliance (Linux, newer Windows). (checked) */
export const CATALOG_COMPLIANCE = '/deviceManagement/compliancePolicies?$select=id,name,platforms,technologies,lastModifiedDateTime&$expand=assignments';
/** The whole policy, for its settings in the Settings tab (assignment settings design). */
export const complianceBody = (id: string) => `/deviceManagement/deviceCompliancePolicies/${id}`;
export const catalogComplianceSettings = (id: string) => `/deviceManagement/compliancePolicies/${id}/settings?$expand=settingDefinitions`;
/** One state per policy; settingStates is always empty (checked), so settings come from the report below. */
export const complianceStates = (deviceId: string) => `/deviceManagement/managedDevices/${deviceId}/deviceCompliancePolicyStates`;
/** Per-setting compliance of one policy on the device. Base column names only: the _loc columns come with them. (checked) */
export const COMPLIANCE_SETTINGS_REPORT = 'getDevicePolicySettingsComplianceReport';
export const COMPLIANCE_SETTINGS_COLUMNS = ['SettingName', 'SettingNm', 'SettingStatus', 'ErrorCode', 'SettingValue'];
export const complianceSettingsFilter = (deviceId: string, policyId: string) => `(DeviceId eq '${q(deviceId)}') and (PolicyId eq '${q(policyId)}')`;

export const ASSIGNED_APPS = '/deviceAppManagement/mobileApps?$filter=isAssigned eq true&$select=id,displayName,lastModifiedDateTime&$expand=assignments';
/** The call behind the device's Managed Apps page: the user's apps on this device. (checked) */
export const userAppStates = (userId: string, deviceId: string) => `/users/${userId}/mobileAppIntentAndStates/${deviceId}`;
export const appRelationships = (appId: string) => `/deviceAppManagement/mobileApps/${appId}/relationships`;

/** Never selects scriptContent. */
export const scriptList = (collection: string) => `/deviceManagement/${collection}?$select=id,displayName,lastModifiedDateTime&$expand=assignments`;
/** Never selects resultMessage (script output). (checked) */
export const runStates = (collection: string, scriptId: string, deviceId: string) =>
  `/deviceManagement/${collection}/${scriptId}/deviceRunStates?$filter=managedDevice/id eq '${q(deviceId)}'&$select=id,runState,errorCode,lastStateUpdateDateTime`;
/**
 * Every device's state of one remediation: $select is honored here and leaves out the script output. The per-device call
 * (managedDevices/<id>/deviceHealthScriptStates) ignores $select and always returns the output, so it is never used. (checked)
 */
export const remediationRunStates = (scriptId: string) =>
  `/deviceManagement/deviceHealthScripts/${scriptId}/deviceRunStates?$select=id,detectionState,remediationState,lastStateUpdateDateTime`;

export const ENROLLMENT_CONFIGURATIONS = '/deviceManagement/deviceEnrollmentConfigurations?$expand=assignments';
/** No $select: it answers 500. (checked) */
export const autopilotBySerial = (serial: string) => `/deviceManagement/windowsAutopilotDeviceIdentities?$filter=contains(serialNumber,'${q(serial)}')`;
/** The navigation GET has no route; the record expands its profile. (checked) */
export const autopilotProfile = (id: string) => `/deviceManagement/windowsAutopilotDeviceIdentities/${id}?$expand=deploymentProfile`;
/** Apple enrollment types (user-initiated enrollment): platform iOS or macOS, priority 0 is the default (live check). */
export const APPLE_ENROLLMENT_TYPES = '/deviceManagement/appleUserInitiatedEnrollmentProfiles?$expand=assignments';
export const DEP_SETTINGS = '/deviceManagement/depOnboardingSettings?$select=id';
/** No $select (500), and only contains() filters. (checked) */
export const depDevice = (settingId: string, serial: string) =>
  `/deviceManagement/depOnboardingSettings/${settingId}/importedAppleDeviceIdentities?$filter=contains(serialNumber,'${q(serial)}')`;
/**
 * The token's enrollment profiles with their settings. A GET by the device's requestedEnrollmentProfileId can answer
 * 400 ("invalid token id or profile identifier"), so the profile is picked from this list (checked).
 */
export const depProfiles = (settingId: string) => `/deviceManagement/depOnboardingSettings/${settingId}/enrollmentProfiles`;
/** An app's name, for the apps an enrollment status page waits for. */
export const appName = (id: string) => `/deviceAppManagement/mobileApps/${id}?$select=id,displayName`;

export const mamPolicies = (collection: string) => `/deviceAppManagement/${collection}?$select=id,displayName,lastModifiedDateTime&$expand=assignments`;
/** The whole policy, for its settings in the Settings tab (assignment settings design). */
export const mamBody = (collection: string, id: string) => `/deviceAppManagement/${collection}/${id}`;
export const appRegistrations = (userId: string) =>
  `/users/${userId}/managedAppRegistrations?$select=id,azureADDeviceId,deviceName,appIdentifier,lastSyncDateTime&$expand=appliedPolicies($select=id)`;
export const MDM_APP_CONFIGS = '/deviceAppManagement/mobileAppConfigurations?$select=id,displayName,lastModifiedDateTime&$expand=assignments';
/** Only $top, $filter and $skipToken are accepted; the row id ends with _<managedDeviceId>. (checked) */
export const appConfigStatuses = (configId: string) => `/deviceAppManagement/mobileAppConfigurations/${configId}/deviceStatuses`;
