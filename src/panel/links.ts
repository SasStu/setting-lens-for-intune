import { platformById } from '../core/platform';
import type { SectionId } from '../assign/types';
import type { LinkInfo, ProfileType } from '../core/types';

const PORTAL = 'https://intune.microsoft.com/#view';

export type { LinkInfo };

/**
 * policyType of the PolicySummaryReportBlade per legacy @odata.type, verified in the portal (docs/graph-notes.md#admin-center-link-forms).
 * A wrong policyType opens the wrong blade, so other types get no link.
 */
const LEGACY_POLICY_TYPES: Record<string, number> = {
  windows10CustomConfiguration: 74,
  windowsHealthMonitoringConfiguration: 109,
  windowsKioskConfiguration: 80,
  windows81SCEPCertificateProfile: 93,
  windows81TrustedRootCertificate: 94,
  // Apple types (each checked against the opened page's title).
  iosCustomConfiguration: 41,
  iosDeviceFeaturesConfiguration: 42,
  iosEasEmailProfileConfiguration: 45,
  iosGeneralDeviceConfiguration: 46,
  iosScepCertificateProfile: 50,
  iosTrustedRootCertificate: 51,
  macOSCustomConfiguration: 56,
  macOSDeviceFeaturesConfiguration: 58,
  macOSEndpointProtectionConfiguration: 59,
  macOSGeneralDeviceConfiguration: 61,
  // Cross-platform live check (each read from the admin center's own link).
  androidWorkProfileGeneralDeviceConfiguration: 13,
  androidWorkProfileWiFiConfiguration: 19,
};
const LEGACY_KINDS: ProfileType[] = ['LegacyTemplate', 'CustomOmaUri', 'CustomMobileconfig', 'AppPreferences'];

/** Catalog link: Windows keeps its verified form; other platforms use the policy's technologies (graph notes). */
function catalogUrl(pid: string, info: LinkInfo): string | null {
  if (!info.platform || info.platform === 'windows') return `${PORTAL}/Microsoft_Intune_Workflows/PolicySummaryBlade/policyId/${pid}/isAssigned~/true/technology/mdm/templateId//platformName/windows10`;
  const name = platformById(info.platform).catalogPlatformName;
  if (!name || !info.technologies) return null;
  // The form names one Catalog platform; a policy of another (an AOSP profile on Android) would open the wrong page.
  if (info.platforms && !info.platforms.split(',').some((x) => x.trim().toLowerCase() === name.toLowerCase())) return null;
  return `${PORTAL}/Microsoft_Intune_Workflows/PolicySummaryBlade/policyId/${pid}/isAssigned~/true/technology/${info.technologies}/templateId//platformName/${name}`;
}

/**
 * Links open in a new background tab; navigating or switching away from the portal tab would make the panel lose its device.
 * Settings Catalog, imported ADMX, legacy, intent and feature update forms were verified in the portal
 * (docs/graph-notes.md#admin-center-link-forms).
 * The built-in Administrative Templates form is not verified yet.
 */
export function profileUrl(type: ProfileType, id: string, name: string, importedAdmx = false, info: LinkInfo = {}): string | null {
  const pid = encodeURIComponent(id);
  const pname = encodeURIComponent(name);
  // A Linux script opens with the short Catalog form (graph notes).
  if (type === 'SettingsCatalog' || type === 'Script') return catalogUrl(pid, info);
  if (type === 'AdministrativeTemplates' && importedAdmx) return `${PORTAL}/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/${pid}/showReporting~/true/policyType~/71/isAssigned~/true/policyJourneyState~/7/policyName/${encodeURIComponent(name)}`;
  if (type === 'AdministrativeTemplates') return `${PORTAL}/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/${pid}/policyName/${encodeURIComponent(name)}/policyJourneyState~/0/policyType~/10/isAssigned~/true`;
  const odata = (info.odataType ?? '').replace('#microsoft.graph.', '');
  if ((type === 'LegacyTemplate' || type === 'CustomOmaUri') && odata === 'windowsUpdateForBusinessConfiguration') {
    return `${PORTAL}/Microsoft_Intune_DeviceSettings/SoftwareUpdatesConfigurationSummaryReportBlade/id/${pid}/softwareUpdatesType/windows/configurationName/${pname}/policyId/${pid}/policyType/Windows10DesktopSoftwareUpdate/policyJourneyState/WindowsUpdates/policyName/${pname}`;
  }
  if (LEGACY_KINDS.includes(type) && LEGACY_POLICY_TYPES[odata]) {
    return `${PORTAL}/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/${pid}/policyName/${pname}/policyJourneyState~/0/policyType~/${LEGACY_POLICY_TYPES[odata]}/isAssigned~/true`;
  }
  if (type === 'EndpointSecurityIntent' && info.templateId && info.templateName) {
    return `${PORTAL}/Microsoft_Intune_Workflows/IntentReportPerIntentMenu/~/overview/intentId/${pid}/intentName/${pname}/templateId/${encodeURIComponent(info.templateId)}/profileType/0/isDeprecated~/false/templateFamilyName/${encodeURIComponent(info.templateName)}`;
  }
  if (type === 'WindowsUpdate' && info.updateKind === 'Feature updates') {
    return `${PORTAL}/Microsoft_Intune_DeviceSettings/WindowsFeatureUpdateProfileMenu/~/0/profileId/${pid}/profileName/${pname}/hasWufbEnabledLicense~/false`;
  }
  return null;
}

/** What itemUrl needs of an assignment item. */
export interface ItemLink { section: SectionId; id: string; name: string; typeLabel: string; odataType?: string; platform?: string }

/** platform~ and policyType~ of the compliance overview per @odata.type (graph notes). */
const COMPLIANCE_FORMS: Record<string, [number, number]> = {
  windows10CompliancePolicy: [8, 35],
  iosCompliancePolicy: [3, 33],
  macOSCompliancePolicy: [4, 34],
  androidWorkProfileCompliancePolicy: [2, 30],
  androidDeviceOwnerCompliancePolicy: [2, 31],
};
/** The same for Settings Catalog compliance, per platform (live check). */
const CATALOG_COMPLIANCE_FORMS: Record<string, [number, number]> = { linux: [10, 118] };
/** An ADE profile id is <tokenId>_<profileId>; the link names the token too. */
const ADE_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Admin center links of assignment items, the forms recorded in docs/graph-notes.md#admin-center-link-forms.
 * Kinds without a recorded form get no link.
 */
export function itemUrl(it: ItemLink): string | null {
  const id = encodeURIComponent(it.id);
  const name = encodeURIComponent(it.name);
  const odata = (it.odataType ?? '').replace('#microsoft.graph.', '');
  switch (it.section) {
    case 'compliance': {
      const form = it.typeLabel === 'Compliance (settings catalog)' ? CATALOG_COMPLIANCE_FORMS[it.platform ?? ''] : COMPLIANCE_FORMS[odata];
      return form
        ? `${PORTAL}/Microsoft_Intune_DeviceSettings/CompliancePolicyOverview.ReactView/policyId/${id}/policyName/${name}/platform~/${form[0]}/policyType~/${form[1]}/policyJourneyState~/1`
        : null;
    }
    case 'apps':
      return `${PORTAL}/Microsoft_Intune_Apps/SettingsMenu/~/0/appId/${id}`;
    case 'scripts':
      if (it.typeLabel === 'Remediation') return `${PORTAL}/Microsoft_Intune_Enrollment/UXAnalyticsScriptMenu/~/overview/id/${id}/scriptName/${name}/isFirstParty~/false`;
      if (it.typeLabel === 'Shell script') return `${PORTAL}/Microsoft_Intune_DeviceSettings/ConfigureWMPolicyMenuBlade/~/overview/policyId/${id}/policyType~/1`;
      if (it.typeLabel === 'Platform script') return `${PORTAL}/Microsoft_Intune_DeviceSettings/ConfigureWMPolicyMenuBlade/~/overview/policyId/${id}/policyType~/0`;
      if (it.typeLabel === 'Custom attribute') return `${PORTAL}/Microsoft_Intune_DeviceSettings/ConfigureCustomAttributesPolicyMenuBladeViewModel/~/overview/id/${id}/displayName/${name}`;
      return null;
    case 'enrollment':
      if (it.typeLabel === 'Device limit restriction') return `${PORTAL}/Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/${id}`;
      if (it.typeLabel === 'Enrollment status page') return `${PORTAL}/Microsoft_Intune_Enrollment/EnrollmentStatusPageMenuBlade/~/overview/profileId/${id}`;
      // The default device type restriction opens with the same form as a single platform one.
      if (it.typeLabel === 'Device platform restriction' || it.typeLabel === 'Device type restriction') return `${PORTAL}/Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/${id}/afwId//isSinglePlatform~/true`;
      if (it.typeLabel === 'Automated device enrollment') {
        const token = ADE_ID.exec(it.id)?.[1];
        return token ? `${PORTAL}/Microsoft_Intune_Enrollment/DepProfileMenuBlade/~/overview/depProfileId/${id}/tokenId/${encodeURIComponent(token)}` : null;
      }
      if (it.typeLabel === 'Apple enrollment type') return `${PORTAL}/Microsoft_Intune_Enrollment/UserInitiatedEnrollmentProfileMenuBlade/~/overview/profileId/${id}`;
      // Windows Hello for Business opens in a pane without an address of its own, so it has no link.
      if (it.typeLabel === 'Autopilot profile') return `${PORTAL}/Microsoft_Intune_Enrollment/AutopilotMenuBlade/~/overview/apProfileId/${id}`;
      return null;
    case 'appProtection':
      // This one is a #blade form, as the admin center itself opens it.
      if (it.typeLabel === 'App configuration (managed devices)') return `https://intune.microsoft.com/#blade/Microsoft_Intune_Apps/AppConfigPolicySettingsMenu/appConfigPolicyId/${id}`;
      // The recorded form names the default scope tag; the page opened with it.
      if (it.typeLabel === 'App configuration (managed apps)') return `${PORTAL}/Microsoft_Intune/TargetedAppConfigInstanceBlade/~/fullscreensummary/id/${id}/odataType/0/scopeTags/${encodeURIComponent(JSON.stringify(['0']))}`;
      return it.typeLabel === 'App protection' && it.odataType
        ? `${PORTAL}/Microsoft_Intune_AppProtection/AppProtectionPolicy.MenuView/~/overview/policyId/${id}/policyOdataType/${encodeURIComponent(it.odataType)}/policyName/${name}`
        : null;
    default:
      return null;
  }
}

/** The device page in the current portal form (docs/graph-notes.md#device-page-addresses); the `overview` section is checked live. */
export const deviceUrl = (id: string): string =>
  `${PORTAL}/Microsoft_Intune_ManagedDevices/ManagedDeviceMenu.MenuView/~/overview/managedDeviceId/${encodeURIComponent(id)}`;

/** Defender device page (page check 2026-12-04). */
export const defenderUrl = (machineId: string): string => `https://security.microsoft.com/machines/v2/${encodeURIComponent(machineId)}/overview`;
/** Entra device blade, as Entra admin center > Devices opens it (page check 2026-12-04). */
export const entraUrl = (objectId: string, deviceId: string): string =>
  `https://entra.microsoft.com/#view/Microsoft_AAD_Devices/DeviceDetailsMenuBlade/~/Properties/objectId/${encodeURIComponent(objectId)}/deviceId/${encodeURIComponent(deviceId)}`;

/**
 * Tab properties for an admin center link. A foreground tab is safe for the panel: a profile page has no device id,
 * so the panel keeps the device it shows (deviceSeen), and the device link opens the device already shown.
 */
export const newTab = (url: string, background: boolean): { url: string; active: boolean } => ({ url, active: !background });
