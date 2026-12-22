import { CUSTOM_ROOT, LEGACY_ROOT } from './constants';
import { label, propertySettingRows } from './generic';
import { isDeploymentKey, secretId } from './secret';
import type { LegacyPolicy, OmaSetting, SettingRow } from './types';

const PREFIX = '#microsoft.graph.';
/** Portal names of the legacy Windows templates; any other type gets a label from its name. */
const TEMPLATE_NAMES: Record<string, string> = {
  windows10CustomConfiguration: 'Custom',
  windowsUpdateForBusinessConfiguration: 'Update rings',
  windows81TrustedRootCertificate: 'Trusted certificate',
  windows81SCEPCertificateProfile: 'SCEP certificate',
  windows10PkcsCertificateProfile: 'PKCS certificate',
  windows10ImportedPFXCertificateProfile: 'PKCS imported certificate',
  editionUpgradeConfiguration: 'Edition upgrade and mode switch',
  windowsKioskConfiguration: 'Kiosk',
  windowsHealthMonitoringConfiguration: 'Windows health monitoring',
  windowsDeliveryOptimizationConfiguration: 'Delivery optimization',
  windowsDomainJoinConfiguration: 'Domain join',
  windows10EndpointProtectionConfiguration: 'Endpoint protection',
  windowsIdentityProtectionConfiguration: 'Identity protection',
  windowsDefenderAdvancedThreatProtectionConfiguration: 'Microsoft Defender for Endpoint',
  windows10NetworkBoundaryConfiguration: 'Network boundary',
  windows10GeneralConfiguration: 'Device restrictions',
  windows10TeamGeneralConfiguration: 'Device restrictions (Windows 10 Team)',
  windowsWifiConfiguration: 'Wi-Fi',
  windowsWifiEnterpriseEAPConfiguration: 'Wi-Fi',
  windowsWiredNetworkConfiguration: 'Wired network',
  windows10VpnConfiguration: 'VPN',
  windows10EasEmailProfileConfiguration: 'Email',
  sharedPCConfiguration: 'Shared multi-user device',
  windows10SecureAssessmentConfiguration: 'Secure assessment (Education)',
  windows10DeviceFirmwareConfigurationInterface: 'Device Firmware Configuration Interface',
  iosGeneralDeviceConfiguration: 'Device restrictions',
  iosDeviceFeaturesConfiguration: 'Device features',
  iosUpdateConfiguration: 'Update policy',
  iosCustomConfiguration: 'Custom',
  iosEasEmailProfileConfiguration: 'Email',
  iosVpnConfiguration: 'VPN',
  iosWiFiConfiguration: 'Wi-Fi',
  iosEnterpriseWiFiConfiguration: 'Wi-Fi',
  iosTrustedRootCertificate: 'Trusted certificate',
  iosScepCertificateProfile: 'SCEP certificate',
  iosPkcsCertificateProfile: 'PKCS certificate',
  macOSGeneralDeviceConfiguration: 'Device restrictions',
  macOSDeviceFeaturesConfiguration: 'Device features',
  macOSEndpointProtectionConfiguration: 'Endpoint protection',
  macOSSoftwareUpdateConfiguration: 'Software updates',
  macOSExtensionsConfiguration: 'Extensions',
  macOSCustomConfiguration: 'Custom',
  macOSCustomAppConfiguration: 'Preference file',
  macOSWiFiConfiguration: 'Wi-Fi',
  macOSEnterpriseWiFiConfiguration: 'Wi-Fi',
  macOSVpnConfiguration: 'VPN',
  macOSTrustedRootCertificate: 'Trusted certificate',
  macOSScepCertificateProfile: 'SCEP certificate',
  macOSPkcsCertificateProfile: 'PKCS certificate',
  androidWorkProfileGeneralDeviceConfiguration: 'Device restrictions (personally owned work profile)',
  androidDeviceOwnerGeneralDeviceConfiguration: 'Device restrictions (fully managed, dedicated and corporate work profile)',
  androidGeneralDeviceConfiguration: 'Device restrictions (device administrator)',
  aospDeviceOwnerDeviceConfiguration: 'Device restrictions (AOSP)',
  androidCustomConfiguration: 'Custom',
  androidWorkProfileCustomConfiguration: 'Custom (work profile)',
  androidWorkProfileWiFiConfiguration: 'Wi-Fi (work profile)',
  androidDeviceOwnerWiFiConfiguration: 'Wi-Fi',
  androidWorkProfileTrustedRootCertificate: 'Trusted certificate (work profile)',
  androidDeviceOwnerTrustedRootCertificate: 'Trusted certificate',
  androidWorkProfileScepCertificateProfile: 'SCEP certificate (work profile)',
  androidDeviceOwnerScepCertificateProfile: 'SCEP certificate',
};

export const typeName = (odataType: string) => odataType.replace(PREFIX, '');
export const isWindowsLegacy = (odataType: string) => /^#microsoft\.graph\.(windows|editionUpgrade|sharedPC)/i.test(odataType);
export type CustomKind = 'oma' | 'mobileconfig' | 'appPrefs';
const CUSTOM_KINDS: Record<string, CustomKind> = {
  windows10CustomConfiguration: 'oma',
  androidCustomConfiguration: 'oma',
  androidWorkProfileCustomConfiguration: 'oma',
  androidForWorkCustomConfiguration: 'oma',
  iosCustomConfiguration: 'mobileconfig',
  macOSCustomConfiguration: 'mobileconfig',
  macOSCustomAppConfiguration: 'appPrefs',
};
export const customKind = (p: LegacyPolicy): CustomKind | null => CUSTOM_KINDS[typeName(p['@odata.type'])] ?? null;
/** Windows and Android custom profiles: rows of OMA-URIs. */
export const isCustom = (p: LegacyPolicy) => customKind(p) === 'oma';
export function templateName(odataType: string): string {
  const t = typeName(odataType);
  return TEMPLATE_NAMES[t] ?? label(t);
}

/**
 * Templates where each profile adds its own item to the device (a certificate, a network, a VPN or mail profile, allowed macOS extensions),
 * so two profiles of the type never set the same setting and must not be compared.
 */
const PER_PROFILE_TEMPLATES = new Set([
  'windows81TrustedRootCertificate', 'windows81SCEPCertificateProfile', 'windows10PkcsCertificateProfile', 'windows10ImportedPFXCertificateProfile',
  'windowsWifiConfiguration', 'windowsWifiEnterpriseEAPConfiguration', 'windows10VpnConfiguration', 'windows10EasEmailProfileConfiguration',
  'iosWiFiConfiguration', 'iosEnterpriseWiFiConfiguration', 'iosVpnConfiguration', 'iosEasEmailProfileConfiguration',
  'iosTrustedRootCertificate', 'iosScepCertificateProfile', 'iosPkcsCertificateProfile', 'iosImportedPFXCertificateProfile',
  'macOSWiFiConfiguration', 'macOSEnterpriseWiFiConfiguration', 'macOSVpnConfiguration', 'macOSExtensionsConfiguration',
  'macOSTrustedRootCertificate', 'macOSScepCertificateProfile', 'macOSPkcsCertificateProfile', 'macOSImportedPFXCertificateProfile',
  'androidWorkProfileWiFiConfiguration', 'androidWorkProfileEnterpriseWiFiConfiguration', 'androidDeviceOwnerWiFiConfiguration', 'androidDeviceOwnerEnterpriseWiFiConfiguration',
  'androidWorkProfileVpnConfiguration', 'androidDeviceOwnerVpnConfiguration', 'androidWorkProfileEasEmailProfileConfiguration',
  'androidWorkProfileTrustedRootCertificate', 'androidDeviceOwnerTrustedRootCertificate', 'androidWorkProfileScepCertificateProfile', 'androidDeviceOwnerScepCertificateProfile',
  'androidWorkProfilePkcsCertificateProfile', 'androidDeviceOwnerPkcsCertificateProfile',
]);

/**
 * Android template values that are the portal's default, not a choice: a new profile stores them for settings left alone
 * (live check). Android only, because other templates may use the same name and value as a real choice.
 */
const ANDROID_DEFAULTS: Record<string, string> = {
  requiredPasswordComplexity: 'none',
  workProfileRequiredPasswordComplexity: 'none',
  workProfileAccountUse: 'allowAllExceptGoogleAccounts',
  proxySettings: 'none',
};
const isAndroid = (t: string) => /^(android|aosp)/i.test(t);

export function legacyRows(policy: LegacyPolicy): SettingRow[] {
  const t = typeName(policy['@odata.type']);
  const p = isAndroid(t) ? withoutDefaults(policy, ANDROID_DEFAULTS) : policy;
  const path = [LEGACY_ROOT, templateName(p['@odata.type'])];
  if (!PER_PROFILE_TEMPLATES.has(t)) return propertySettingRows(p, `legacy:${t}`, path);
  const rows = propertySettingRows(p, `legacy:${t}:${p.id}`, [...path, p.displayName]);
  // Allowed extensions add up, so between devices they match by their bundle id; an entry known by its place only does not.
  return t === 'macOSExtensionsConfiguration' ? rows.map((r) => (/\[\d+\]/.test(r.definitionId) ? r : { ...r, matchKey: `legacy:${t}:${r.definitionId.toLowerCase()}` })) : rows;
}

function withoutDefaults(p: LegacyPolicy, defaults: Record<string, string>): LegacyPolicy {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (defaults[k] !== v) out[k] = v;
  return out as LegacyPolicy;
}

/** OMA-URI in a form that compares "./Vendor/MSFT" with "./Device/Vendor/MSFT" and ignores case. */
export function normalizeUri(uri: string): string {
  let u = uri.trim().toLowerCase().replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\.\//, '').replace(/^\//, '');
  if (u.startsWith('vendor/')) u = `device/${u}`;
  return u;
}

/** Settings Catalog rows by normalized OMA-URI. Rows with a disambiguation or collection item suffix are left out. */
export function catalogUriIndex(rows: SettingRow[], into = new Map<string, SettingRow>()): Map<string, SettingRow> {
  for (const r of rows) {
    if (!r.key.startsWith('./') || /[#[]/.test(r.key)) continue;
    const n = normalizeUri(r.key);
    if (!into.has(n)) into.set(n, r);
  }
  return into;
}

const omaText = (s: OmaSetting) => (s.isEncrypted || s.secretReferenceValueId ? '***' : s.value === null || s.value === undefined ? '' : String(s.value));

/** The value to show; a key that Graph returns readable is hidden by the last part of its OMA-URI. */
function omaValue(s: OmaSetting): { displayValue: string; rawValue: string; secretId?: string } {
  const value = omaText(s);
  const hide = value !== '***' && isDeploymentKey(s.omaUri.split('/').filter(Boolean).pop() ?? '', value);
  return hide ? { displayValue: '***', rawValue: '***', ...secretId(value) } : { displayValue: value, rawValue: value };
}

/** CSP path below Vendor/MSFT without the setting itself; Policy/Config is left out, like the Settings Catalog does. */
function cspPath(uri: string): string[] {
  const parts = uri.replace(/^\.\//, '').split('/').filter(Boolean);
  const i = parts.findIndex((x) => x.toLowerCase() === 'msft');
  let rest = (i >= 0 ? parts.slice(i + 1) : parts).slice(0, -1);
  if (rest.length >= 2 && rest[0].toLowerCase() === 'policy' && rest[1].toLowerCase() === 'config') rest = rest.slice(2);
  return rest;
}

/** A matching Catalog setting takes the OMA-URI as one more source; others go under the Custom (OMA-URI) root. */
export function omaRows(p: LegacyPolicy, catalog: Map<string, SettingRow>): SettingRow[] {
  return (p.omaSettings ?? []).filter((s) => s?.omaUri).map((s) => {
    const norm = normalizeUri(s.omaUri);
    const value = omaValue(s);
    const hit = catalog.get(norm);
    if (hit) {
      return { key: hit.key, parentKey: hit.parentKey, definitionId: norm, settingIdHash: norm, scope: hit.scope, displayName: hit.displayName, categoryPath: hit.categoryPath,
        alsoUnder: [CUSTOM_ROOT, ...cspPath(s.omaUri)], ...value };
    }
    return {
      key: `oma:${norm}`, parentKey: null, definitionId: norm, settingIdHash: norm, scope: norm.startsWith('user/') ? 'user' : 'device',
      displayName: s.displayName || s.omaUri.split('/').filter(Boolean).pop() || s.omaUri, categoryPath: [CUSTOM_ROOT, ...cspPath(s.omaUri)], ...value,
    };
  });
}
