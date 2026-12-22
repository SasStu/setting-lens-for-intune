export const ZERO_GUID = '00000000-0000-0000-0000-000000000000';
export const GRAPH_BASE = 'https://graph.microsoft.com/beta';

/** Delegated Graph scopes. All read-only. */
export const SCOPE_NAMES = [
  'DeviceManagementConfiguration.Read.All',
  'DeviceManagementManagedDevices.Read.All',
  'Device.Read.All',
  'GroupMember.Read.All',
  'User.Read.All',
] as const;
export const SCOPES = SCOPE_NAMES.map((s) => `https://graph.microsoft.com/${s}`);
/** Delegated scopes a section asks for when it is opened (design, "Approach"). All read-only. (docs/graph-notes.md#assignment-sections) */
export const APPS_SCOPE = 'DeviceManagementApps.Read.All';
export const SCRIPTS_SCOPE = 'DeviceManagementScripts.Read.All';
export const SERVICE_CONFIG_SCOPE = 'DeviceManagementServiceConfig.Read.All';
export const graphScope = (name: string) => `https://graph.microsoft.com/${name}`;

/** Root for template-based policies. Must differ from the Catalog's own "Administrative Templates" root. */
export const ADMX_ROOT = 'Administrative Templates (template profiles)';

export const CUSTOM_ROOT = 'Custom (OMA-URI)';
export const MOBILECONFIG_ROOT = 'Custom (mobileconfig)';
export const APP_PREFS_ROOT = 'App preferences';
export const LEGACY_ROOT = 'Templates (legacy profiles)';
export const INTENT_ROOT = 'Endpoint security (legacy templates)';
export const UPDATES_ROOT = 'Windows updates';
/** Roots of the assignment sections' settings; they appear when the section is loaded. */
export const COMPLIANCE_ROOT = 'Compliance policies';
export const APP_PROTECTION_ROOT = 'App protection';
export const ENROLLMENT_ROOT = 'Enrollment';
/** The assignment settings roots, under their own ASSIGNMENT SETTINGS divider after the template profiles. */
export const ASSIGNMENT_ROOTS: readonly string[] = [COMPLIANCE_ROOT, APP_PROTECTION_ROOT, ENROLLMENT_ROOT];
/**
 * Roots after the Settings Catalog roots, in this order: the template profiles (under the TEMPLATE PROFILES divider),
 * then the assignment settings.
 */
export const TEMPLATE_ROOTS: readonly string[] = [ADMX_ROOT, CUSTOM_ROOT, MOBILECONFIG_ROOT, APP_PREFS_ROOT, LEGACY_ROOT, INTENT_ROOT, UPDATES_ROOT, ...ASSIGNMENT_ROOTS];
/**
 * Apple payload types a device may hold several of, each adding its own network, account, certificate, login item,
 * privacy (TCC) rule, app notification setting, allowed extension, SSO extension, printer, associated domain, relay or
 * content filter (live check, macOS; Apple's device management reference allows several of each); never compared.
 * The firewall is not one of them: Apple merges several firewall payloads into the most restrictive settings (winningValue in aggregate.ts).
 */
export const REPEATABLE_PAYLOAD = new RegExp('^com\\.apple\\.(' + [
  'wifi\\.managed', 'vpn\\.managed', 'eas\\.account', 'mail\\.managed', 'webClip\\.managed', 'security\\.(?!firewall)', 'dnsSettings\\.managed', 'font',
  'servicemanagement', 'TCC\\.configuration-profile-policy', 'notificationsettings', 'system-extension-policy', 'syspolicy\\.kernel-extension-policy',
  'extensiblesso', 'associated-domains', 'airprint', 'webcontent-filter', 'relay\\.managed', 'loginitems\\.managed', 'ADCertificate\\.managed',
  '(ldap|caldav|carddav|subscribedcalendar|ews|osxserver|jabber)\\.account', 'google-oauth',
].join('|') + ')', 'i');
/**
 * Graph collection behind Devices > Manage devices > Maintenance windows: configuration policies of the template family
 * `maintenanceWindows`; no tenant checked so far had one to confirm their shape, so they are not collected yet.
 */
export const MAINTENANCE_COLLECTION: string | null = null;

export const CATALOG_BASE_TYPE = 'DeviceManagementConfigurationPolicy';
export const ADMX_BASE_TYPE = 'DeviceConfigurationAdmxPolicy';
export const LEGACY_BASE_TYPE = 'Microsoft.Management.Services.Api.DeviceConfiguration';
export const INTENT_BASE_TYPE = 'Microsoft.Management.Services.Api.DeviceManagementIntent';
/** The device policy report returns 400 without a PolicyBaseTypeName clause. The portal sends the same four (docs/graph-notes.md#reports-and-per-setting-status). */
export const POLICY_BASE_TYPES = [LEGACY_BASE_TYPE, CATALOG_BASE_TYPE, ADMX_BASE_TYPE, INTENT_BASE_TYPE];
export const POLICY_REPORT_COLUMNS = ['IntuneDeviceId', 'PolicyBaseTypeName', 'PolicyId', 'PolicyStatus', 'UPN', 'UserId', 'PspdpuLastModifiedTimeUtc', 'PolicyName', 'UnifiedPolicyType'];
/** Unknown columns cause 400. */
export const CATALOG_SETTING_COLUMNS = ['SettingName', 'SettingStatus', 'ErrorCode', 'SettingId', 'SettingInstanceId'];
/** The ADMX report returns 500 without a select. */
export const ADMX_SETTING_COLUMNS = ['SettingName', 'SettingStatus', 'ErrorCode', 'SettingId'];
/** Per-setting report of Custom and legacy template profiles (the portal's "Profile Settings" blade, graph notes). */
export const LEGACY_SETTING_REPORT = 'getConfigurationSettingNoncomplianceReport';
export const LEGACY_SETTING_COLUMNS = ['SettingName', 'SettingStatus', 'ErrorCode', 'SettingInstanceId', 'SettingInstancePath'];
/** Per-setting report of endpoint security intents (the portal's "Policy Settings" blade, graph notes). */
export const INTENT_SETTING_REPORT = 'getDeviceManagementIntentSettingsReport';
export const INTENT_SETTING_COLUMNS = ['SettingName', 'SettingStatus', 'ErrorCode', 'SettingInstanceId', 'LocalizedSettingName'];

export const PORTAL_HOST = 'intune.microsoft.com';
export const DEFENDER_HOST = 'security.microsoft.com';
/**
 * Hosts whose Entra device blade the panel reads (design "Entra device pages"). Checked live on entra.microsoft.com
 * (2026-12-04); the same blade on portal.azure.com and opened from intune.microsoft.com is expected, not yet checked.
 */
export const ENTRA_HOSTS = ['entra.microsoft.com', 'portal.azure.com', PORTAL_HOST];
export const REPORT_CONCURRENCY = 4;
export const DEFAULT_CACHE_HOURS = 24;
