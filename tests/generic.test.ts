import { describe, expect, it } from 'vitest';
import { label, propertyRows, propertySettingRows } from '../src/core/generic';

describe('label', () => {
  it('turns property names into labels', () => {
    expect(label('passwordMinimumLength')).toBe('Password minimum length');
    expect(label('requireVPNConnection')).toBe('Require VPN connection');
    expect(label('windows11FutureThingConfiguration')).toBe('Windows11 future thing configuration');
  });
});

describe('propertyRows', () => {
  it('skips metadata and unset values, flattens nesting and masks secrets', () => {
    const rows = propertyRows({
      '@odata.type': '#microsoft.graph.windowsWifiConfiguration', id: 'x', displayName: 'Wi-Fi', version: 3, roleScopeTagIds: ['0'], supportsScopeTags: true,
      deviceManagementApplicabilityRuleOsEdition: null, ssid: 'CONTOSO-TEST', connectAutomatically: false, proxySetting: 'notConfigured',
      meteredConnectionLimit: 'unrestricted', preSharedKey: 'not-a-real-psk', retries: 0, dnsSuffixes: ['contoso.test', 'corp.contoso.test'], emptyList: [],
      installationSchedule: { '@odata.type': '#microsoft.graph.windowsUpdateActiveHoursInstall', activeHoursStart: '08:00:00', activeHoursEnd: null },
      rules: [{ name: 'a' }, { name: 'b' }],
    });
    expect(rows).toEqual([
      { path: 'ssid', labels: ['Ssid'], value: 'CONTOSO-TEST' },
      { path: 'meteredConnectionLimit', labels: ['Metered connection limit'], value: 'unrestricted' },
      { path: 'preSharedKey', labels: ['Pre shared key'], value: '***' },
      { path: 'retries', labels: ['Retries'], value: '0' },
      { path: 'dnsSuffixes', labels: ['Dns suffixes'], value: 'contoso.test; corp.contoso.test' },
      { path: 'installationSchedule.activeHoursStart', labels: ['Installation schedule', 'Active hours start'], value: '08:00:00' },
      { path: 'rules[0].name', labels: ['Rules 1', 'Name'], value: 'a' },
      { path: 'rules[1].name', labels: ['Rules 2', 'Name'], value: 'b' },
    ]);
  });

  it('builds setting rows under a key prefix and category path', () => {
    expect(propertySettingRows({ futureSetting: 'on', kind: 'Feature updates', collection: '/x' }, 'legacy:t', ['Root', 'Branch'])).toEqual([{
      key: 'legacy:t:futureSetting', parentKey: null, definitionId: 'futureSetting', settingIdHash: 'futuresetting', scope: 'device',
      displayName: 'Future setting', categoryPath: ['Root', 'Branch'], displayValue: 'on', rawValue: 'on',
    }]);
  });
});

/** A list of apps or bundles (macOS privacy access controls, for example) adds up across profiles: each item is keyed by what it names, not by its place. */
describe('propertyRows list items', () => {
  const pppc = (identifier: string, codeRequirement: string) => ({ identifier, identifierType: 'bundleID', codeRequirement, accessibility: 'enabled' });

  it('keys an item by its identifier and names it in the label', () => {
    const rows = propertyRows({ privacyAccessControls: [pppc('com.contoso.agent', 'identifier "com.contoso.agent"')] });
    expect(rows[0]).toEqual({ path: 'privacyAccessControls[com.contoso.agent].identifier', labels: ['Privacy access controls (com.contoso.agent)', 'Identifier'], value: 'com.contoso.agent' });
  });
  it('two profiles with an entry for different apps share no key, the same app in both shares its keys', () => {
    const keys = (o: Record<string, unknown>) => propertySettingRows(o, 'legacy:macOSGeneralDeviceConfiguration', []).map((r) => r.key);
    const a = keys({ privacyAccessControls: [pppc('com.contoso.agent', 'a')] });
    const b = keys({ privacyAccessControls: [pppc('com.fabrikam.scanner', 'b')] });
    expect(a.filter((k) => b.includes(k))).toEqual([]);
    expect(keys({ privacyAccessControls: [pppc('com.fabrikam.scanner', 'c'), pppc('com.contoso.agent', 'd')] })).toEqual(expect.arrayContaining(a));
  });
  it('keys nested lists the same way', () => {
    const rows = propertyRows({ privacyAccessControls: [{ ...pppc('com.contoso.agent', 'a'), appleEventsAllowedReceivers: [{ identifier: 'com.apple.finder', allowed: true }] }] });
    expect(rows.map((r) => r.path)).toContain('privacyAccessControls[com.contoso.agent].appleEventsAllowedReceivers[com.apple.finder].allowed');
  });
  it('keeps the place as key when an identifier is missing or repeats', () => {
    const paths = (...items: object[]) => propertyRows({ firewallApplications: items }).map((r) => r.path.replace('firewallApplications', 'fw'));
    expect(paths({ bundleId: 'x', v: '1' }, { v: '2' })).toEqual(['fw[0].bundleId', 'fw[0].v', 'fw[1].v']);
    expect(paths({ bundleId: 'x', v: '1' }, { bundleId: 'X', v: '2' })).toEqual(['fw[0].bundleId', 'fw[0].v', 'fw[1].bundleId', 'fw[1].v']);
  });
  it.each([
    ['privacyAccessControls', 'identifier'], ['airPrintDestinations', 'ipAddress'], ['notificationSettings', 'bundleID'], ['autoLaunchItems', 'path'], ['appAssociatedDomains', 'applicationIdentifier'],
    ['firewallApplications', 'bundleId'], ['kernelExtensionsAllowed', 'bundleId'], ['systemExtensionsAllowed', 'bundleId'],
  ])('keys %s by %s', (list, field) => {
    expect(propertyRows({ [list]: [{ [field]: 'com.contoso.agent' }] })[0].path).toBe(`${list}[com.contoso.agent].${field}`);
  });
  // A device has one Home Screen layout, and an allowed or blocked app list counts as a whole: nothing adds up there.
  it('keeps the place as key in lists that do not add up', () => {
    const icon = { displayName: 'Mail', bundleID: 'com.contoso.mail' };
    expect(propertyRows({ homeScreenDockIcons: [icon] }).map((r) => r.path)).toEqual(['homeScreenDockIcons[0].displayName', 'homeScreenDockIcons[0].bundleID']);
    expect(propertyRows({ homeScreenPages: [{ icons: [icon] }] }).map((r) => r.path)).toContain('homeScreenPages[0].icons[0].bundleID');
    expect(propertyRows({ appsVisibilityList: [{ appId: 'com.contoso.mail' }] }).map((r) => r.path)).toEqual(['appsVisibilityList[0].appId']);
  });
});

describe('propertyRows Apple items that add up', () => {
  it('keys AirPrint printers by address', () => {
    expect(propertyRows({ airPrintDestinations: [{ ipAddress: '10.0.0.5', port: 631 }] }).map((r) => r.path)).toEqual(['airPrintDestinations[10.0.0.5].ipAddress', 'airPrintDestinations[10.0.0.5].port']);
  });
  it('keys a single sign-on extension by its extension id', () => {
    const rows = propertyRows({ macOSSingleSignOnExtension: { extensionIdentifier: 'com.contoso.sso', teamIdentifier: 'ABC' } });
    expect(rows.map((r) => r.path)).toEqual(['macOSSingleSignOnExtension[com.contoso.sso].extensionIdentifier', 'macOSSingleSignOnExtension[com.contoso.sso].teamIdentifier']);
    expect(rows[0].labels[0]).toBe('Mac OS single sign on extension (com.contoso.sso)');
  });
});
