import { LEGACY_BASE_TYPE, ZERO_GUID } from '../core/constants';
import type { PlatformId } from '../core/platform';
import type { CatalogPolicy, Category, LegacyPolicy, Raw, SettingDefinition, SettingInstance } from '../core/types';
import { choice, group, reportRow, simple, T } from './builders';

/**
 * One synthetic device per platform (design "Testing"), built on the Windows fixture's user, groups and filters.
 * Setting ids and shapes follow docs/graph-notes.md#platforms; names, values and ids are made up.
 */
type Other = Exclude<PlatformId, 'windows'>;

const NL = String.fromCharCode(10);
const plist = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0">${body}</plist>`;
const payload = (type: string, name: string, keys: string) =>
  `<dict><key>PayloadType</key><string>${type}</string><key>PayloadUUID</key><string>${name}-uuid</string><key>PayloadDisplayName</key><string>${name}</string>${keys}</dict>`;
const mobileconfig = (payloads: string[]) =>
  btoa(plist(`<dict><key>PayloadType</key><string>Configuration</string><key>PayloadContent</key><array>${payloads.join('')}</array></dict>`));

const boolDef = (id: string, displayName: string, categoryId: string, key: string): SettingDefinition => ({
  id, displayName, categoryId, baseUri: '', offsetUri: key,
  options: [{ itemId: `${id}_false`, displayName: 'False', optionValue: { value: 'false' } }, { itemId: `${id}_true`, displayName: 'True', optionValue: { value: 'true' } }],
});
/** An Apple payload group (`<type>_<type>`) holding the given children, as the Catalog stores Apple payload keys. */
const payloadGroup = (type: string, children: SettingInstance[]): SettingInstance =>
  ({ '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: `${type}_${type}`, groupSettingCollectionValue: [{ children }] });
const cat = (id: string, displayName: string, parent = ZERO_GUID): Category => ({ id, displayName, parentCategoryId: parent });

interface Content {
  os: string; osVersion: string; deviceName: string;
  catalog: CatalogPolicy[]; legacy: LegacyPolicy[]; categories: Record<string, Category>;
}

function ios(): Content {
  const camera = boolDef('com.apple.applicationaccess_allowcamera', 'Allow Camera', 'c-ios-restrictions', 'allowCamera');
  const delay: SettingDefinition = { id: 'ddm-latestsoftwareupdate_delayindays', displayName: 'Delay In Days', categoryId: 'c-ios-ddm', baseUri: '', offsetUri: 'DelayInDays' };
  const restrictions = { id: 'com.apple.applicationaccess_com.apple.applicationaccess', displayName: 'Restrictions', categoryId: 'c-ios-restrictions' };
  const update = { id: 'ddm-latestsoftwareupdate_ddm-latestsoftwareupdate', displayName: 'Software Update', categoryId: 'c-ios-ddm' };
  return {
    os: 'iOS', osVersion: '18.1', deviceName: 'CONTOSO-IPHONE-001',
    catalog: [
      { id: 'ios-c1', name: 'Contoso iOS restrictions', platforms: 'iOS', technologies: 'mdm,appleRemoteManagement', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        settings: [{ settingInstance: payloadGroup('com.apple.applicationaccess', [choice(camera, `${camera.id}_true`)]), settingDefinitions: [restrictions, camera] }] },
      { id: 'ios-c2', name: 'Contoso iOS software update (declarative)', platforms: 'iOS', technologies: 'mdm,appleRemoteManagement', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        settings: [{ settingInstance: payloadGroup('ddm-latestsoftwareupdate', [simple(delay, 5, 'IntegerSettingValue')]), settingDefinitions: [update, delay] }] },
    ],
    legacy: [
      { '@odata.type': '#microsoft.graph.iosDeviceFeaturesConfiguration', id: 'ios-l1', displayName: 'Contoso iOS device features', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        lockScreenFootnote: 'contoso.test', homeScreenGridWidth: 4 },
      { '@odata.type': '#microsoft.graph.iosCustomConfiguration', id: 'ios-l2', displayName: 'Contoso iOS custom', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        payloadName: 'Contoso iOS custom', payloadFileName: 'contoso.mobileconfig', payload: mobileconfig([
          payload('com.apple.wifi.managed', 'Office', '<key>SSID_STR</key><string>CONTOSO-OFFICE</string><key>Password</key><string>not-a-real-psk</string>'),
          payload('com.apple.wifi.managed', 'Lab', '<key>SSID_STR</key><string>CONTOSO-LAB</string>'),
          payload('com.apple.applicationaccess', 'Restrictions', '<key>allowCamera</key><false/><key>ratingRegion</key><string>us</string>'),
        ]) },
      { '@odata.type': '#microsoft.graph.iosCustomConfiguration', id: 'ios-l3', displayName: 'Contoso iOS signed', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        payloadName: 'Signed', payloadFileName: 'signed.mobileconfig', payload: btoa('0' + String.fromCharCode(0x82) + 'signed') },
    ],
    categories: { 'c-ios-restrictions': cat('c-ios-restrictions', 'Restrictions'), 'c-ios-ddm': cat('c-ios-ddm', 'Software Update (declarative)') },
  };
}

function macos(): Content {
  const airdrop = boolDef('com.apple.applicationaccess_allowairdrop', 'Allow AirDrop', 'c-mac-restrictions', 'allowAirDrop');
  const restrictions = { id: 'com.apple.applicationaccess_com.apple.applicationaccess', displayName: 'Restrictions', categoryId: 'c-mac-restrictions' };
  return {
    os: 'macOS', osVersion: '15.1', deviceName: 'CONTOSO-MAC-001',
    catalog: [
      { id: 'mac-c1', name: 'Contoso macOS restrictions', platforms: 'macOS', technologies: 'mdm,appleRemoteManagement', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        settings: [{ settingInstance: payloadGroup('com.apple.applicationaccess', [choice(airdrop, `${airdrop.id}_false`)]), settingDefinitions: [restrictions, airdrop] }] },
    ],
    legacy: [
      { '@odata.type': '#microsoft.graph.macOSCustomAppConfiguration', id: 'mac-l1', displayName: 'Contoso Edge preferences', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        bundleId: 'com.microsoft.Edge', fileName: 'com.microsoft.Edge.plist',
        configurationXml: btoa(plist('<dict><key>HomepageLocation</key><string>https://contoso.test</string><key>ShowHomeButton</key><true/></dict>')) },
      { '@odata.type': '#microsoft.graph.macOSEndpointProtectionConfiguration', id: 'mac-l2', displayName: 'Contoso macOS endpoint protection', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        gatekeeperAllowedAppSource: 'macAppStoreAndIdentifiedDevelopers', firewallEnabled: true },
      // Managed login items: Rules is an array of dictionaries, each with its own keys.
      { '@odata.type': '#microsoft.graph.macOSCustomConfiguration', id: 'mac-l3', displayName: 'Contoso login items', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        payloadName: 'Contoso login items', payloadFileName: 'loginitems.mobileconfig', deploymentChannel: 'deviceChannel', payload: mobileconfig([
          payload('com.apple.servicemanagement', 'Background Service Management for Contoso Agent', '<key>Rules</key><array>'
            + '<dict><key>RuleType</key><string>TeamIdentifier</string><key>RuleValue</key><string>CONTOSO01</string><key>Comment</key><string>Contoso agent</string></dict>'
            + '<dict><key>RuleType</key><string>BundleIdentifier</string><key>RuleValue</key><string>test.contoso.agent</string><key>TeamIdentifier</key><string>CONTOSO01</string></dict>'
            + '</array>'),
        ]) },
    ],
    categories: { 'c-mac-restrictions': cat('c-mac-restrictions', 'Restrictions') },
  };
}

function android(): Content {
  const minLength: SettingDefinition = { id: 'android_workprofilepassword_minimumlength', displayName: 'Minimum password length', categoryId: 'c-and-pass', baseUri: '', offsetUri: '' };
  return {
    os: 'AndroidEnterprise', osVersion: '15', deviceName: 'CONTOSO-ANDROID-001',
    catalog: [
      { id: 'and-c1', name: 'Contoso Android work profile password', platforms: 'androidEnterprise', technologies: 'android', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        settings: [{ settingInstance: simple(minLength, 6, 'IntegerSettingValue'), settingDefinitions: [minLength] }] },
    ],
    legacy: [
      { '@odata.type': '#microsoft.graph.androidWorkProfileGeneralDeviceConfiguration', id: 'and-l1', displayName: 'Contoso Android work profile restrictions', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        workProfileBlockCamera: true, passwordMinimumLength: 6 },
      { '@odata.type': '#microsoft.graph.androidWorkProfileCustomConfiguration', id: 'and-l2', displayName: 'Contoso Android custom', lastModifiedDateTime: '2026-11-20T00:00:00Z',
        omaSettings: [
          { '@odata.type': '#microsoft.graph.omaSettingString', displayName: 'Lab Wi-Fi', omaUri: './Vendor/MSFT/WiFi/Profile/Lab/Settings', value: 'CONTOSO-LAB' },
          { '@odata.type': '#microsoft.graph.omaSettingInteger', displayName: 'Allow camera', omaUri: './Vendor/MSFT/Policy/Config/Camera/AllowCamera', value: 0 },
        ] },
    ],
    categories: { 'c-and-pass': cat('c-and-pass', 'Work profile password') },
  };
}

function linux(): Content {
  const c = 'c-lin';
  const context: SettingDefinition = { id: 'linux_customconfig_executioncontext', displayName: 'Execution context', categoryId: c,
    options: [{ itemId: 'linux_customconfig_executioncontext_root', displayName: 'Root' }, { itemId: 'linux_customconfig_executioncontext_user', displayName: 'User' }] };
  const frequency: SettingDefinition = { id: 'linux_customconfig_executionfrequency', displayName: 'Execution frequency', categoryId: c,
    options: [{ itemId: 'linux_customconfig_executionfrequency_15minutes', displayName: 'Every 15 minutes' }, { itemId: 'linux_customconfig_executionfrequency_1440minutes', displayName: 'Every 1 day' }] };
  const retries: SettingDefinition = { id: 'linux_customconfig_executionretries', displayName: 'Execution retries', categoryId: c,
    options: [{ itemId: 'linux_customconfig_executionretries_0', displayName: 'No retries' }, { itemId: 'linux_customconfig_executionretries_3', displayName: '3 times' }] };
  const script: SettingDefinition = { id: 'linux_customconfig_script', displayName: 'Bash Script', categoryId: c };
  const scriptProfile = (id: string, name: string, body: string, when: string): CatalogPolicy => ({
    id, name, platforms: 'linux', technologies: 'linuxMdm', lastModifiedDateTime: '2026-11-20T00:00:00Z',
    templateReference: { templateId: '92439f26-2b30-4503-8429-6d40f7e172dd_1', templateFamily: 'deviceConfigurationScripts' },
    settings: [
      { settingInstance: choice(context, 'linux_customconfig_executioncontext_root'), settingDefinitions: [context] },
      { settingInstance: choice(frequency, `linux_customconfig_executionfrequency_${when}`), settingDefinitions: [frequency] },
      { settingInstance: choice(retries, 'linux_customconfig_executionretries_0'), settingDefinitions: [retries] },
      { settingInstance: simple(script, btoa(['#!/bin/bash', body].join(NL))), settingDefinitions: [script] },
    ],
  });
  return {
    os: 'Linux', osVersion: 'Ubuntu 24.04', deviceName: 'CONTOSO-LINUX-001',
    catalog: [
      scriptProfile('lin-c1', 'Contoso Linux banner', 'echo contoso.test > /etc/motd', '1440minutes'),
      scriptProfile('lin-c2', 'Contoso Linux cleanup', 'rm -rf /tmp/contoso-cache', '15minutes'),
    ],
    legacy: [],
    categories: { [c]: cat(c, 'Linux Custom Configuration') },
  };
}

const CONTENT: Record<Other, () => Content> = { ios, macos, android, linux };

export function platformFixture(platform: Other, base: Raw): Raw {
  const x = CONTENT[platform]();
  const assign = [group(base.deviceGroups[0].id)];
  const catalogPolicies = x.catalog.map((p) => ({ ...p, assignments: assign }));
  const legacyPolicies = x.legacy.map((p) => ({ ...p, assignments: assign }));
  return {
    ...base,
    platform,
    device: { ...base.device, deviceName: x.deviceName, operatingSystem: x.os, osVersion: x.osVersion },
    catalogPolicies, legacyPolicies, admxPolicies: [], intentPolicies: [], intentTemplates: {}, updatePolicies: [],
    categories: x.categories,
    policyReport: [
      ...catalogPolicies.map((p) => reportRow(p.id, p.name, 2)),
      ...legacyPolicies.map((p) => reportRow(p.id, p.displayName, 2, LEGACY_BASE_TYPE)),
    ],
    settingReports: {}, settingReportErrors: {}, pendingSettingReports: [], filterEvaluations: {}, incomplete: [],
  };
}
