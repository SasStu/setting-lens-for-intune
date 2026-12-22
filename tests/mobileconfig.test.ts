// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { APP_PREFS_ROOT, MOBILECONFIG_ROOT } from '../src/core/constants';
import { appPreferenceRows, catalogDefIndex, mobileconfigRows } from '../src/core/mobileconfig';
import type { LegacyPolicy, SettingRow } from '../src/core/types';

const plist = (body: string) => btoa(`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0">${body}</plist>`);
const payload = (type: string, name: string, keys: string) =>
  `<dict><key>PayloadType</key><string>${type}</string><key>PayloadUUID</key><string>u</string><key>PayloadDisplayName</key><string>${name}</string>${keys}</dict>`;
const profile = (payloads: string[], id = 'mc-1'): LegacyPolicy => ({
  '@odata.type': '#microsoft.graph.iosCustomConfiguration', id, displayName: 'Custom iOS', payloadName: 'Custom iOS',
  payload: plist(`<dict><key>PayloadType</key><string>Configuration</string><key>PayloadContent</key><array>${payloads.join('')}</array></dict>`),
});
/** A Catalog row as catalogRows builds it: the definition's options give the raw value "true" or "false" (graph notes). */
const camera: SettingRow = {
  key: 'def:com.apple.applicationaccess_allowcamera', parentKey: null, definitionId: 'com.apple.applicationaccess_allowcamera', settingIdHash: 'h',
  scope: 'device', displayName: 'Allow Camera', categoryPath: ['Restrictions'], displayValue: 'True', rawValue: 'true',
};

describe('mobileconfigRows', () => {
  it('turns a payload into a branch with its keys, nested dictionaries as children', () => {
    const rows = mobileconfigRows(profile([payload('com.apple.dock', 'Dock', '<key>orientation</key><string>left</string><key>tile</key><dict><key>size</key><integer>48</integer></dict>')]), new Map(), []);
    expect(rows.map((r) => [r.displayName, r.displayValue, r.categoryPath.join(' > '), r.parentKey === null])).toEqual([
      ['orientation', 'left', `${MOBILECONFIG_ROOT} > com.apple.dock`, true],
      ['tile', '', `${MOBILECONFIG_ROOT} > com.apple.dock`, true],
      ['size', '48', `${MOBILECONFIG_ROOT} > com.apple.dock`, false],
    ]);
  });
  it('gives each instance of a repeatable payload its own branch and key', () => {
    const rows = mobileconfigRows(profile([
      payload('com.apple.wifi.managed', 'Office', '<key>SSID_STR</key><string>office</string><key>Password</key><string>pw</string>'),
      payload('com.apple.wifi.managed', 'Lab', '<key>SSID_STR</key><string>lab</string>'),
    ]), new Map(), []);
    const ssid = rows.filter((r) => r.displayName === 'SSID_STR');
    expect(ssid.map((r) => r.categoryPath.at(-1))).toEqual(['Office', 'Lab']);
    expect(new Set(ssid.map((r) => r.key)).size).toBe(2);
    expect(rows.find((r) => r.displayName === 'Password')?.displayValue).toBe('***');
    expect(JSON.stringify(rows)).not.toContain('pw<');
  });
  it('keeps payloads that add up across profiles per profile and leaves out PayloadEnabled', () => {
    const types = ['com.apple.servicemanagement', 'com.apple.TCC.configuration-profile-policy', 'com.apple.notificationsettings'];
    for (const type of types) {
      const a = mobileconfigRows(profile([payload(type, 'Vendor A', '<key>PayloadEnabled</key><true/><key>Rules</key><string>a</string>')], 'mc-a'), new Map(), []);
      const b = mobileconfigRows(profile([payload(type, 'Vendor B', '<key>PayloadEnabled</key><true/><key>Rules</key><string>b</string>')], 'mc-b'), new Map(), []);
      expect(a.map((r) => r.displayName)).toEqual(['Rules']);
      expect(a[0].key).not.toBe(b[0].key);
      expect(a[0].categoryPath).toEqual([MOBILECONFIG_ROOT, type, 'Vendor A']);
    }
  });
  it('masks certificate content and shows data as its size', () => {
    const rows = mobileconfigRows(profile([
      payload('com.apple.security.root', 'Root', '<key>PayloadContent</key><data>AAECAw==</data>'),
      payload('com.apple.dock', 'Dock', '<key>blob</key><data>AAECAwQ=</data>'),
    ]), new Map(), []);
    expect(rows.find((r) => r.categoryPath.includes('com.apple.security.root'))?.displayValue).toBe('***');
    expect(rows.find((r) => r.displayName === 'blob')?.displayValue).toBe('binary data, 5 bytes');
  });
  it('joins a top-level key into the matching Catalog setting, with a comparable value', () => {
    const catalog = catalogDefIndex([camera]);
    const rows = mobileconfigRows(profile([payload('com.apple.applicationaccess', 'Restrictions', '<key>allowCamera</key><false/>')]), catalog, []);
    expect(rows[0]).toMatchObject({ key: camera.key, categoryPath: ['Restrictions'], alsoUnder: [MOBILECONFIG_ROOT, 'com.apple.applicationaccess'], rawValue: 'false', displayValue: 'false' });
  });
  it('takes the choice item form when the Catalog row has no option values', () => {
    const bare = { ...camera, rawValue: 'com.apple.applicationaccess_allowcamera_true' };
    const rows = mobileconfigRows(profile([payload('com.apple.applicationaccess', 'Restrictions', '<key>allowCamera</key><false/>')]), catalogDefIndex([bare]), []);
    expect(rows[0]).toMatchObject({ key: camera.key, rawValue: 'com.apple.applicationaccess_allowcamera_false' });
  });
  it('does not join a boolean into a Catalog choice whose values are not true or false', () => {
    const numeric = { ...camera, rawValue: '1' };
    const rows = mobileconfigRows(profile([payload('com.apple.applicationaccess', 'Restrictions', '<key>allowCamera</key><false/>')]), catalogDefIndex([numeric]), []);
    expect(rows[0].key).not.toBe(camera.key);
    expect(rows[0].categoryPath).toEqual([MOBILECONFIG_ROOT, 'com.apple.applicationaccess']);
  });
  it('lists an unreadable file as one row and says so', () => {
    const signed: LegacyPolicy = { '@odata.type': '#microsoft.graph.iosCustomConfiguration', id: 'mc-s', displayName: 'Signed', payload: btoa('0' + String.fromCharCode(0x82) + 'signed') };
    const incomplete: string[] = [];
    const rows = mobileconfigRows(signed, new Map(), incomplete);
    expect(rows).toHaveLength(1);
    expect(rows[0].displayName).toBe('Contents not readable');
    expect(rows[0].displayValue).toContain('signed');
    expect(incomplete[0]).toContain('Signed');
  });
});

describe('appPreferenceRows', () => {
  it('lists the keys of a preference file under its bundle id', () => {
    const p: LegacyPolicy = { '@odata.type': '#microsoft.graph.macOSCustomAppConfiguration', id: 'ap-1', displayName: 'Edge prefs', bundleId: 'com.microsoft.Edge',
      configurationXml: plist('<dict><key>HomepageLocation</key><string>https://contoso.test</string></dict>') };
    const rows = appPreferenceRows(p, []);
    expect(rows.map((r) => [r.displayName, r.displayValue, r.categoryPath.join(' > ')])).toEqual([['HomepageLocation', 'https://contoso.test', `${APP_PREFS_ROOT} > com.microsoft.Edge`]]);
  });
});

describe('mobileconfigRows Apple payloads that combine', () => {
  it.each([
    'com.apple.system-extension-policy', 'com.apple.syspolicy.kernel-extension-policy', 'com.apple.extensiblesso', 'com.apple.associated-domains',
    'com.apple.airprint', 'com.apple.webcontent-filter', 'com.apple.relay.managed', 'com.apple.ldap.account', 'com.apple.loginitems.managed',
  ])('keeps %s per profile', (type) => {
    const a = mobileconfigRows(profile([payload(type, 'Vendor A', '<key>Rules</key><string>a</string>')], 'mc-a'), new Map(), []);
    const b = mobileconfigRows(profile([payload(type, 'Vendor B', '<key>Rules</key><string>b</string>')], 'mc-b'), new Map(), []);
    expect(a[0].key).not.toBe(b[0].key);
  });
  const firewall = (apps: string, id: string) => mobileconfigRows(profile([payload('com.apple.security.firewall', 'Firewall',
    `<key>EnableFirewall</key><true/><key>Applications</key><array>${apps}</array>`)], id), new Map(), []);
  const app = (bundle: string, allowed: boolean) => `<dict><key>BundleID</key><string>${bundle}</string><key>Allowed</key><${allowed}/></dict>`;
  it('compares firewall keys across profiles and keys its apps by bundle id', () => {
    const a = firewall(app('com.contoso.agent', true), 'mc-a');
    const b = firewall(app('com.fabrikam.scanner', false), 'mc-b');
    expect(a.find((r) => r.displayName === 'EnableFirewall')?.key).toBe(b.find((r) => r.displayName === 'EnableFirewall')?.key);
    expect(a.find((r) => r.displayName === 'EnableFirewall')?.displayValue).toBe('true');
    const allowed = (rows: SettingRow[]) => rows.filter((r) => r.displayName === 'Allowed').map((r) => r.key);
    expect(allowed(a)).toHaveLength(1);
    expect(allowed(a)[0]).toContain('com.contoso.agent');
    expect(allowed(b)[0]).toContain('com.fabrikam.scanner');
    expect(a.some((r) => r.displayName === 'com.contoso.agent')).toBe(true);
  });
  it('keeps the place as key when an app has no bundle id or repeats', () => {
    const rows = firewall(app('com.contoso.agent', true) + app('com.contoso.agent', false), 'mc-a');
    expect(rows.filter((r) => r.displayName.startsWith('Item ')).map((r) => r.displayName)).toEqual(['Item 1', 'Item 2']);
  });
  it('compares a Home Screen layout by place: Apple allows one per device', () => {
    const dock = (bundle: string, id: string) => mobileconfigRows(profile([payload('com.apple.homescreenlayout', 'Layout', `<key>Dock</key><array><dict><key>BundleID</key><string>${bundle}</string></dict></array>`)], id), new Map(), []);
    const row = (rows: SettingRow[]) => rows.find((r) => r.displayName === 'BundleID')!;
    const [a, b] = [row(dock('com.contoso.mail', 'mc-a')), row(dock('com.contoso.chat', 'mc-b'))];
    expect([a.key, a.rawValue, b.rawValue]).toEqual([b.key, 'com.contoso.mail', 'com.contoso.chat']);
  });
});
