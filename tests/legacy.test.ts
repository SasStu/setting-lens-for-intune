import { describe, expect, it } from 'vitest';
import { catalogUriIndex, customKind, isWindowsLegacy, legacyRows, normalizeUri, omaRows, templateName } from '../src/core/legacy';
import { CUSTOM_ROOT, LEGACY_ROOT } from '../src/core/constants';
import type { SettingRow } from '../src/core/types';

describe('legacy templates', () => {
  it('names known and unknown template types', () => {
    expect(templateName('#microsoft.graph.windowsUpdateForBusinessConfiguration')).toBe('Update rings');
    expect(templateName('#microsoft.graph.windows81TrustedRootCertificate')).toBe('Trusted certificate');
    expect(templateName('#microsoft.graph.windows11FutureThingConfiguration')).toBe('Windows11 future thing configuration');
  });

  it('keeps Windows types only', () => {
    expect(isWindowsLegacy('#microsoft.graph.windows10CustomConfiguration')).toBe(true);
    expect(isWindowsLegacy('#microsoft.graph.editionUpgradeConfiguration')).toBe(true);
    expect(isWindowsLegacy('#microsoft.graph.sharedPCConfiguration')).toBe(true);
    expect(isWindowsLegacy('#microsoft.graph.iosGeneralDeviceConfiguration')).toBe(false);
    expect(isWindowsLegacy('#microsoft.graph.macOSCustomConfiguration')).toBe(false);
  });

  it('turns a template profile into rows under its template branch', () => {
    const rows = legacyRows({ '@odata.type': '#microsoft.graph.windowsUpdateForBusinessConfiguration', id: 'l-r', displayName: 'Ring', qualityUpdatesDeferralPeriodInDays: 7 });
    expect(rows).toEqual([{
      key: 'legacy:windowsUpdateForBusinessConfiguration:qualityUpdatesDeferralPeriodInDays', parentKey: null, definitionId: 'qualityUpdatesDeferralPeriodInDays',
      settingIdHash: 'qualityupdatesdeferralperiodindays', scope: 'device', displayName: 'Quality updates deferral period in days',
      categoryPath: [LEGACY_ROOT, 'Update rings'], displayValue: '7', rawValue: '7',
    }]);
  });

  it('keeps profiles that each add their own item apart, so they never conflict', () => {
    const cert = (id: string, name: string) => legacyRows({ '@odata.type': '#microsoft.graph.windows81TrustedRootCertificate', id, displayName: name, certFileName: `${id}.cer` });
    const a = cert('c-1', 'Root A');
    const b = cert('c-2', 'Root B');
    expect(a[0].key).not.toBe(b[0].key);
    expect(a[0].key).toBe('legacy:windows81TrustedRootCertificate:c-1:certFileName');
    expect(a[0].categoryPath).toEqual([LEGACY_ROOT, 'Trusted certificate', 'Root A']);
    expect(a[0].settingIdHash).toBe('certfilename');
    for (const t of ['windows81SCEPCertificateProfile', 'windows10PkcsCertificateProfile', 'windows10ImportedPFXCertificateProfile',
      'windowsWifiConfiguration', 'windowsWifiEnterpriseEAPConfiguration', 'windows10VpnConfiguration', 'windows10EasEmailProfileConfiguration']) {
      const [r] = legacyRows({ '@odata.type': `#microsoft.graph.${t}`, id: 'x-1', displayName: 'X', certFileName: 'x' });
      expect(r.key).toBe(`legacy:${t}:x-1:certFileName`);
    }
  });
});

describe('Custom OMA-URI', () => {
  it('normalizes prefix and case', () => {
    expect(normalizeUri('./Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning')).toBe('device/vendor/msft/policy/config/defender/allowarchivescanning');
    expect(normalizeUri('./Device/Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning')).toBe('device/vendor/msft/policy/config/defender/allowarchivescanning');
    expect(normalizeUri('./User/Vendor/MSFT/Policy/Config/Edge/StartupUrl')).toBe('user/vendor/msft/policy/config/edge/startupurl');
  });

  it('joins a matching Settings Catalog setting and groups the rest by CSP path', () => {
    const catalogRow: SettingRow = {
      key: './Device/Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning', parentKey: null, definitionId: 'd', settingIdHash: 'h', scope: 'device',
      displayName: 'Allow Archive Scanning', categoryPath: ['Defender'], displayValue: 'Allowed', rawValue: '1',
    };
    const index = catalogUriIndex([catalogRow, { ...catalogRow, key: './Device/Vendor/MSFT/Firewall/Rules[p:0]' }]);
    expect([...index.keys()]).toEqual(['device/vendor/msft/policy/config/defender/allowarchivescanning']);
    const rows = omaRows({
      '@odata.type': '#microsoft.graph.windows10CustomConfiguration', id: 'l-c', displayName: 'Custom', omaSettings: [
        { '@odata.type': '#microsoft.graph.omaSettingInteger', displayName: 'Archive', omaUri: './Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning', value: 1 },
        { '@odata.type': '#microsoft.graph.omaSettingBoolean', displayName: 'EnablePointInTimeRestore', omaUri: './Vendor/MSFT/Recovery/PointInTimeRestore/EnablePointInTimeRestore', value: true },
        { '@odata.type': '#microsoft.graph.omaSettingString', displayName: 'Token', omaUri: './Vendor/MSFT/Policy/Config/Contoso/Token', value: 'not-a-real-secret', isEncrypted: true },
        { '@odata.type': '#microsoft.graph.omaSettingString', omaUri: './User/Vendor/MSFT/Policy/Config/Contoso/Greeting', value: 'hello' },
      ],
    }, index);
    expect(rows.map((r) => [r.key, r.categoryPath, r.displayName, r.displayValue, r.scope, r.settingIdHash])).toEqual([
      ['./Device/Vendor/MSFT/Policy/Config/Defender/AllowArchiveScanning', ['Defender'], 'Allow Archive Scanning', '1', 'device', 'device/vendor/msft/policy/config/defender/allowarchivescanning'],
      ['oma:device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore', [CUSTOM_ROOT, 'Recovery', 'PointInTimeRestore'], 'EnablePointInTimeRestore', 'true', 'device', 'device/vendor/msft/recovery/pointintimerestore/enablepointintimerestore'],
      ['oma:device/vendor/msft/policy/config/contoso/token', [CUSTOM_ROOT, 'Contoso'], 'Token', '***', 'device', 'device/vendor/msft/policy/config/contoso/token'],
      ['oma:user/vendor/msft/policy/config/contoso/greeting', [CUSTOM_ROOT, 'Contoso'], 'Greeting', 'hello', 'user', 'user/vendor/msft/policy/config/contoso/greeting'],
    ]);
    // A joined OMA-URI is also listed under the Custom root, where people look for their Custom profiles.
    expect(rows.map((r) => r.alsoUnder)).toEqual([[CUSTOM_ROOT, 'Defender'], undefined, undefined, undefined]);
  });
});

describe('other platforms', () => {
  it('names Apple and Android templates like the portal', () => {
    expect(templateName('#microsoft.graph.iosGeneralDeviceConfiguration')).toBe('Device restrictions');
    expect(templateName('#microsoft.graph.iosDeviceFeaturesConfiguration')).toBe('Device features');
    expect(templateName('#microsoft.graph.iosScepCertificateProfile')).toBe('SCEP certificate');
    expect(templateName('#microsoft.graph.macOSEndpointProtectionConfiguration')).toBe('Endpoint protection');
    expect(templateName('#microsoft.graph.macOSSoftwareUpdateConfiguration')).toBe('Software updates');
    expect(templateName('#microsoft.graph.androidWorkProfileGeneralDeviceConfiguration')).toBe('Device restrictions (personally owned work profile)');
  });
  it('tells the custom profile kinds apart', () => {
    const p = (t: string) => ({ '@odata.type': `#microsoft.graph.${t}`, id: 'x', displayName: 'x' });
    expect(customKind(p('windows10CustomConfiguration'))).toBe('oma');
    expect(customKind(p('androidWorkProfileCustomConfiguration'))).toBe('oma');
    expect(customKind(p('androidCustomConfiguration'))).toBe('oma');
    expect(customKind(p('iosCustomConfiguration'))).toBe('mobileconfig');
    expect(customKind(p('macOSCustomConfiguration'))).toBe('mobileconfig');
    expect(customKind(p('macOSCustomAppConfiguration'))).toBe('appPrefs');
    expect(customKind(p('iosGeneralDeviceConfiguration'))).toBeNull();
  });
  it('never compares two Wi-Fi, VPN, mail or certificate profiles on Apple and Android', () => {
    const wifi = (id: string) => ({ '@odata.type': '#microsoft.graph.iosWiFiConfiguration', id, displayName: id, ssid: 'net' });
    expect(legacyRows(wifi('a'))[0].key).not.toBe(legacyRows(wifi('b'))[0].key);
    const cert = (id: string) => ({ '@odata.type': '#microsoft.graph.androidWorkProfileTrustedRootCertificate', id, displayName: id, certFileName: 'root.cer' });
    expect(legacyRows(cert('a'))[0].key).not.toBe(legacyRows(cert('b'))[0].key);
  });
  it('leaves out Android template values the portal shows as its default (live check)', () => {
    const rows = legacyRows({
      '@odata.type': '#microsoft.graph.androidWorkProfileGeneralDeviceConfiguration', id: 'wp', displayName: 'wp',
      passwordRequiredType: 'deviceDefault', workProfileDataSharingType: 'deviceDefault', workProfileDefaultAppPermissionPolicy: 'deviceDefault',
      requiredPasswordComplexity: 'none', workProfileRequiredPasswordComplexity: 'none', workProfileAccountUse: 'allowAllExceptGoogleAccounts',
      workProfileBlockScreenCapture: true, workProfilePasswordRequiredType: 'numeric',
    });
    expect(rows.map((r) => r.definitionId).sort()).toEqual(['workProfileBlockScreenCapture', 'workProfilePasswordRequiredType']);
    const wifi = legacyRows({ '@odata.type': '#microsoft.graph.androidWorkProfileWiFiConfiguration', id: 'w', displayName: 'w', ssid: 'CONTOSO-TEST', wiFiSecurityType: 'open', proxySettings: 'none' });
    expect(wifi.map((r) => r.definitionId).sort()).toEqual(['ssid', 'wiFiSecurityType']);
  });
  it('keeps a value that is only a default on Android', () => {
    const rows = legacyRows({ '@odata.type': '#microsoft.graph.windows10GeneralConfiguration', id: 'w', displayName: 'w', proxySettings: 'none' });
    expect(rows.map((r) => r.definitionId)).toEqual(['proxySettings']);
  });
});

describe('legacy Apple templates that add up', () => {
  it('keeps a macOS Extensions profile per profile, because Apple adds up allowed extensions', () => {
    const ext = (id: string, team: string) => legacyRows({ '@odata.type': '#microsoft.graph.macOSExtensionsConfiguration', id, displayName: id, systemExtensionsAllowedTeamIdentifiers: [team] } as never);
    const a = ext('p-a', 'TEAMA'); const b = ext('p-b', 'TEAMB');
    expect(a[0].key).not.toBe(b[0].key);
    expect(a[0].categoryPath.at(-1)).toBe('p-a');
  });
});
