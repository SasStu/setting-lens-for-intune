import { describe, expect, it } from 'vitest';
import { defenderUrl, deviceUrl, entraUrl, itemUrl, newTab, profileUrl } from '../src/panel/links';

describe('profileUrl', () => {
  it('builds catalog and template links', () => {
    expect(profileUrl('SettingsCatalog', 'p-1', 'x')).toBe('https://intune.microsoft.com/#view/Microsoft_Intune_Workflows/PolicySummaryBlade/policyId/p-1/isAssigned~/true/technology/mdm/templateId//platformName/windows10');
    expect(profileUrl('AdministrativeTemplates', 'a-1', 'Edge ADMX')).toBe('https://intune.microsoft.com/#view/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/a-1/policyName/Edge%20ADMX/policyJourneyState~/0/policyType~/10/isAssigned~/true');
  });
  it('uses the imported ADMX form for imported template profiles (verified in the portal)', () => {
    expect(profileUrl('AdministrativeTemplates', 'a-2', 'Dock [x]', true)).toBe('https://intune.microsoft.com/#view/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/a-2/showReporting~/true/policyType~/71/isAssigned~/true/policyJourneyState~/7/policyName/Dock%20%5Bx%5D');
  });
  it('has no link for other types', () => expect(profileUrl('Unknown', 'l-1', 'x')).toBeNull());
  it('builds links for the kinds verified in the portal', () => {
    const P = 'https://intune.microsoft.com/#view';
    const g = (t: string) => ({ odataType: `#microsoft.graph.${t}` });
    expect(profileUrl('CustomOmaUri', 'l-2', 'Custom [x]', false, g('windows10CustomConfiguration'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/l-2/policyName/Custom%20%5Bx%5D/policyJourneyState~/0/policyType~/74/isAssigned~/true`);
    expect(profileUrl('LegacyTemplate', 'l-1', 'Health', false, g('windowsHealthMonitoringConfiguration'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/l-1/policyName/Health/policyJourneyState~/0/policyType~/109/isAssigned~/true`);
    expect(profileUrl('LegacyTemplate', 'l-3', 'Kiosk', false, g('windowsKioskConfiguration'))).toContain('/policyType~/80/');
    expect(profileUrl('LegacyTemplate', 'l-4', 'SCEP', false, g('windows81SCEPCertificateProfile'))).toContain('/policyType~/93/');
    expect(profileUrl('LegacyTemplate', 'l-5', 'Root', false, g('windows81TrustedRootCertificate'))).toContain('/policyType~/94/');
    expect(profileUrl('LegacyTemplate', 'l-r', 'Ring 1', false, g('windowsUpdateForBusinessConfiguration'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/SoftwareUpdatesConfigurationSummaryReportBlade/id/l-r/softwareUpdatesType/windows/configurationName/Ring%201/policyId/l-r/policyType/Windows10DesktopSoftwareUpdate/policyJourneyState/WindowsUpdates/policyName/Ring%201`);
    expect(profileUrl('EndpointSecurityIntent', 'i-1', 'App control', false, { templateId: 't-1', templateName: 'Application control' })).toBe(`${P}/Microsoft_Intune_Workflows/IntentReportPerIntentMenu/~/overview/intentId/i-1/intentName/App%20control/templateId/t-1/profileType/0/isDeprecated~/false/templateFamilyName/Application%20control`);
    expect(profileUrl('WindowsUpdate', 'u-1', 'Feature 25H2', false, { updateKind: 'Feature updates' })).toBe(`${P}/Microsoft_Intune_DeviceSettings/WindowsFeatureUpdateProfileMenu/~/0/profileId/u-1/profileName/Feature%2025H2/hasWufbEnabledLicense~/false`);
  });
  it('has no link for kinds the portal check could not verify', () => {
    expect(profileUrl('LegacyTemplate', 'l-6', 'Wi-Fi', false, { odataType: '#microsoft.graph.windowsWifiConfiguration' })).toBeNull();
    expect(profileUrl('LegacyTemplate', 'l-7', 'No type')).toBeNull();
    expect(profileUrl('EndpointSecurityIntent', 'i-2', 'No template')).toBeNull();
    expect(profileUrl('WindowsUpdate', 'u-2', 'Quality', false, { updateKind: 'Quality updates' })).toBeNull();
    expect(profileUrl('WindowsUpdate', 'u-3', 'Driver', false, { updateKind: 'Driver updates' })).toBeNull();
  });
});

describe('deviceUrl', () => {
  it('opens the device overview in the current portal form', () => {
    expect(deviceUrl('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee')).toBe('https://intune.microsoft.com/#view/Microsoft_Intune_ManagedDevices/ManagedDeviceMenu.MenuView/~/overview/managedDeviceId/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  });
});

describe('newTab', () => {
  it('opens in the background when background tabs are on', () => {
    expect(newTab('https://intune.microsoft.com/', true)).toEqual({ url: 'https://intune.microsoft.com/', active: false });
  });
  it('opens in the foreground when background tabs are off', () => {
    expect(newTab('https://intune.microsoft.com/', false)).toEqual({ url: 'https://intune.microsoft.com/', active: true });
  });
});

describe('other platforms', () => {
  const portal = 'https://intune.microsoft.com/#view/Microsoft_Intune_Workflows/PolicySummaryBlade/policyId/p-1/isAssigned~/true';
  it('builds Catalog links with the policy technologies and the platform name (graph notes)', () => {
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, { platform: 'ios', technologies: 'mdm,appleRemoteManagement' }))
      .toBe(`${portal}/technology/mdm,appleRemoteManagement/templateId//platformName/iOS`);
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, { platform: 'macos', technologies: 'mdm,appleRemoteManagement' })).toContain('/platformName/macOS');
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, { platform: 'linux', technologies: 'linuxMdm' }))
      .toBe(`${portal}/technology/linuxMdm/templateId//platformName/linux`);
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, {})).toBe(`${portal}/technology/mdm/templateId//platformName/windows10`);
  });
  it('links a Linux script like a Catalog profile (graph notes)', () => {
    expect(profileUrl('Script', 'p-1', 'n', false, { platform: 'linux', technologies: 'linuxMdm' }))
      .toBe(`${portal}/technology/linuxMdm/templateId//platformName/linux`);
  });
  it('links Android Enterprise Catalog profiles (live check) and no other Android Catalog platform', () => {
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, { platform: 'android', platforms: 'androidEnterprise', technologies: 'android' }))
      .toBe(`${portal}/technology/android/templateId//platformName/androidEnterprise`);
    expect(profileUrl('SettingsCatalog', 'p-1', 'n', false, { platform: 'android', platforms: 'aosp', technologies: 'android' })).toBeNull();
  });
  it('builds legacy links for recorded Apple types only', () => {
    const legacy = (odata: string, type: Parameters<typeof profileUrl>[0] = 'LegacyTemplate') =>
      profileUrl(type, 'p-2', 'Custom iOS', false, { odataType: `#microsoft.graph.${odata}`, platform: 'ios' });
    expect(legacy('iosCustomConfiguration', 'CustomMobileconfig')).toBe('https://intune.microsoft.com/#view/Microsoft_Intune_DeviceSettings/PolicySummaryReportBlade/policyId/p-2/policyName/Custom%20iOS/policyJourneyState~/0/policyType~/41/isAssigned~/true');
    expect(legacy('iosDeviceFeaturesConfiguration')).toContain('policyType~/42/');
    expect(legacy('iosEasEmailProfileConfiguration')).toContain('policyType~/45/');
    expect(legacy('iosGeneralDeviceConfiguration')).toContain('policyType~/46/');
    expect(legacy('iosScepCertificateProfile')).toContain('policyType~/50/');
    expect(legacy('iosTrustedRootCertificate')).toContain('policyType~/51/');
    expect(legacy('macOSCustomConfiguration', 'CustomMobileconfig')).toContain('policyType~/56/');
    expect(legacy('macOSDeviceFeaturesConfiguration')).toContain('policyType~/58/');
    expect(legacy('macOSEndpointProtectionConfiguration')).toContain('policyType~/59/');
    expect(legacy('macOSGeneralDeviceConfiguration')).toContain('policyType~/61/');
    expect(legacy('macOSCustomAppConfiguration', 'AppPreferences')).toBeNull();
    expect(legacy('iosSomethingNew')).toBeNull();
    // Live check, read from the admin center's own links.
    expect(legacy('androidWorkProfileGeneralDeviceConfiguration')).toContain('policyType~/13/');
    expect(legacy('androidWorkProfileWiFiConfiguration')).toContain('policyType~/19/');
    expect(legacy('androidDeviceOwnerGeneralDeviceConfiguration')).toBeNull();
  });
});

describe('itemUrl', () => {
  const P = 'https://intune.microsoft.com/#view';
  const it_ = (section: Parameters<typeof itemUrl>[0]['section'], typeLabel: string, extra: { odataType?: string; platform?: string; id?: string } = {}) => ({ section, id: 'x-1', name: 'Contoso A&B', typeLabel, ...extra });
  it('has no admin center link for an item kind without a verified form', () => {
    expect(itemUrl(it_('enrollment', 'Windows Hello for Business'))).toBeNull();
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.androidCompliancePolicy' }))).toBeNull();
    expect(itemUrl(it_('compliance', 'Compliance (settings catalog)', { platform: 'windows' }))).toBeNull();
    // An ADE profile id is <tokenId>_<profileId>; other forms (ECV2_...) have no recorded link.
    expect(itemUrl(it_('enrollment', 'Automated device enrollment', { id: 'ECV2_aaaaaaaa-0000-0000-0000-000000000001_bbbbbbbb-0000-0000-0000-000000000002' }))).toBeNull();
  });
  it('uses the forms the live check recorded', () => {
    const cp = (platform: number, type: number) => `${P}/Microsoft_Intune_DeviceSettings/CompliancePolicyOverview.ReactView/policyId/x-1/policyName/Contoso%20A%26B/platform~/${platform}/policyType~/${type}/policyJourneyState~/1`;
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.iosCompliancePolicy' }))).toBe(cp(3, 33));
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.macOSCompliancePolicy' }))).toBe(cp(4, 34));
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.androidWorkProfileCompliancePolicy' }))).toBe(cp(2, 30));
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.androidDeviceOwnerCompliancePolicy' }))).toBe(cp(2, 31));
    expect(itemUrl(it_('compliance', 'Compliance (settings catalog)', { platform: 'linux' }))).toBe(cp(10, 118));
    expect(itemUrl(it_('scripts', 'Platform script'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/ConfigureWMPolicyMenuBlade/~/overview/policyId/x-1/policyType~/0`);
    expect(itemUrl(it_('scripts', 'Custom attribute'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/ConfigureCustomAttributesPolicyMenuBladeViewModel/~/overview/id/x-1/displayName/Contoso%20A%26B`);
    const ade = 'aaaaaaaa-0000-0000-0000-000000000001_bbbbbbbb-0000-0000-0000-000000000002';
    expect(itemUrl(it_('enrollment', 'Automated device enrollment', { id: ade })))
      .toBe(`${P}/Microsoft_Intune_Enrollment/DepProfileMenuBlade/~/overview/depProfileId/${ade}/tokenId/aaaaaaaa-0000-0000-0000-000000000001`);
    expect(itemUrl(it_('enrollment', 'Device platform restriction'))).toBe(`${P}/Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/x-1/afwId//isSinglePlatform~/true`);
    expect(itemUrl(it_('enrollment', 'Device type restriction'))).toBe(`${P}/Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/x-1/afwId//isSinglePlatform~/true`);
    expect(itemUrl(it_('enrollment', 'Apple enrollment type'))).toBe(`${P}/Microsoft_Intune_Enrollment/UserInitiatedEnrollmentProfileMenuBlade/~/overview/profileId/x-1`);
    expect(itemUrl(it_('appProtection', 'App configuration (managed devices)'))).toBe('https://intune.microsoft.com/#blade/Microsoft_Intune_Apps/AppConfigPolicySettingsMenu/appConfigPolicyId/x-1');
    expect(itemUrl(it_('appProtection', 'App configuration (managed apps)', { odataType: '#microsoft.graph.targetedManagedAppConfiguration' })))
      .toBe(`${P}/Microsoft_Intune/TargetedAppConfigInstanceBlade/~/fullscreensummary/id/x-1/odataType/0/scopeTags/%5B%220%22%5D`);
  });
  it('uses the recorded forms of the assignment items', () => {
    expect(itemUrl(it_('compliance', 'Compliance policy', { odataType: '#microsoft.graph.windows10CompliancePolicy' })))
      .toBe(`${P}/Microsoft_Intune_DeviceSettings/CompliancePolicyOverview.ReactView/policyId/x-1/policyName/Contoso%20A%26B/platform~/8/policyType~/35/policyJourneyState~/1`);
    expect(itemUrl(it_('apps', 'Win32 app'))).toBe(`${P}/Microsoft_Intune_Apps/SettingsMenu/~/0/appId/x-1`);
    expect(itemUrl(it_('scripts', 'Remediation'))).toBe(`${P}/Microsoft_Intune_Enrollment/UXAnalyticsScriptMenu/~/overview/id/x-1/scriptName/Contoso%20A%26B/isFirstParty~/false`);
    expect(itemUrl(it_('scripts', 'Shell script'))).toBe(`${P}/Microsoft_Intune_DeviceSettings/ConfigureWMPolicyMenuBlade/~/overview/policyId/x-1/policyType~/1`);
    expect(itemUrl(it_('enrollment', 'Device limit restriction'))).toBe(`${P}/Microsoft_Intune_Enrollment/RestrictionMenuBlade/~/overview/restrictionId/x-1`);
    expect(itemUrl(it_('enrollment', 'Enrollment status page'))).toBe(`${P}/Microsoft_Intune_Enrollment/EnrollmentStatusPageMenuBlade/~/overview/profileId/x-1`);
    expect(itemUrl(it_('enrollment', 'Autopilot profile'))).toBe(`${P}/Microsoft_Intune_Enrollment/AutopilotMenuBlade/~/overview/apProfileId/x-1`);
    expect(itemUrl(it_('appProtection', 'App protection', { odataType: '#microsoft.graph.iosManagedAppProtection' })))
      .toBe(`${P}/Microsoft_Intune_AppProtection/AppProtectionPolicy.MenuView/~/overview/policyId/x-1/policyOdataType/%23microsoft.graph.iosManagedAppProtection/policyName/Contoso%20A%26B`);
  });
});

describe('Defender and Entra device links', () => {
  it('builds the Defender and Entra device links', () => {
    expect(defenderUrl('0123456789abcdef0123456789abcdef01234567')).toBe('https://security.microsoft.com/machines/v2/0123456789abcdef0123456789abcdef01234567/overview');
    expect(entraUrl('cccccccc-dddd-4eee-8fff-000000000001', '22222222-2222-4222-8222-222222222222')).toBe(
      'https://entra.microsoft.com/#view/Microsoft_AAD_Devices/DeviceDetailsMenuBlade/~/Properties/objectId/cccccccc-dddd-4eee-8fff-000000000001/deviceId/22222222-2222-4222-8222-222222222222');
  });
});
