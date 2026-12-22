// @vitest-environment jsdom
// Onboarding packages and deployment keys show as ***, whatever kind of profile holds them.
import { describe, expect, it } from 'vitest';
import { admxRows } from '../src/core/admx';
import { catalogRows } from '../src/core/catalog';
import { compareSetting } from '../src/core/device';
import { propertyRows } from '../src/core/generic';
import { intentRows } from '../src/core/intent';
import { omaRows } from '../src/core/legacy';
import { appPreferenceRows, mobileconfigRows } from '../src/core/mobileconfig';
import { buildModel } from '../src/core/model';
import { isDeploymentKey, isSecret } from '../src/core/secret';
import type { LegacyPolicy } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { set, src } from './device-setting';

const T = '#microsoft.graph.deviceManagementConfiguration';
const KEY = 'not-a-real-key';
const plist = (body: string) => btoa(`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0">${body}</plist>`);
const custom = (id: string, type: string, keys: string): LegacyPolicy => ({
  '@odata.type': '#microsoft.graph.macOSCustomConfiguration', id, displayName: id, payloadName: id,
  payload: plist(`<dict><key>PayloadContent</key><array><dict><key>PayloadType</key><string>${type}</string>${keys}</dict></array></dict>`),
});
const text = (name: string, value = KEY) => `<key>${name}</key><string>${value}</string>`;

describe('isDeploymentKey', () => {
  it.each(['OnboardingInfo', 'OffboardingInfo', 'advancedThreatProtectionOnboardingBlob', 'key_info', 'ActivationId', 'activation-code', 'LicenseKey', 'licenceKey',
    'Registration Token', 'The enrollment token of cloud policy on desktop', 'productKey', 'apiKey', 'deployment_key', 'installKey', 'siteToken'])('%s holds a key', (name) => {
    expect(isDeploymentKey(name, KEY)).toBe(true);
  });
  it.each(['Key', 'KeyboardLayout', 'monkey_info_text', 'Block enrollment', 'Deployment mode', 'License accepted', 'OnboardingUrl', 'Product name', 'bundleIdentifier'])('%s does not', (name) => {
    expect(isDeploymentKey(name, KEY)).toBe(false);
  });
  it('leaves switches, numbers, empty values and Intune placeholders readable: they are no key', () => {
    for (const v of ['', 'true', 'False', '12', 'Enabled', 'notConfigured', '{{DEVICEREGISTRATION}}']) expect(isDeploymentKey('RegistrationToken', v), v).toBe(false);
  });
});

describe('isSecret', () => {
  it.each([
    ['passwordRequired', 'true'], ['passwordBlockSimple', 'false'], ['passwordMinimumLength', '8'], ['passwordMinutesOfInactivityBeforeLock', '15'], ['passwordExpirationDays', '365'],
    ['passwordPreviousPasswordBlockCount', '5'], ['passwordSignInFailureCountBeforeFactoryReset', '10'], ['adminAccountPasswordRotationPeriodInDays', '30'], ['PasswordExpiryLimit', '14'],
    ['passwordRequiredType', 'alphanumeric'], ['PasswordType', 'Apple'], ['requiredPasswordComplexity', 'high'], ['passwordRequireUnlock', 'daily'], ['RegistrationToken', '{{DEVICEREGISTRATION}}'],
  ])('%s = %s is a rule', (name, value) => expect(isSecret(name, value)).toBe(false));
  it.each([
    ['password', '123456'], ['Password', 'Contoso1'], ['adminAccountPassword', '987654'], ['preSharedKey', '12345678'], ['privateKey', KEY], ['clientSecret', KEY], ['accessToken', '42'], ['passwordHint', 'my dog'],
    ['passphrase', ''], ['PasswordType', 'Contoso-1!'], ['passwordMinimumLength', 'Contoso1'], ['passwordChangeUrl', 'https://contoso.test/?code=1'],
  ])('%s = %s may be a secret', (name, value) => expect(isSecret(name, value)).toBe(true));
  it('hides a long number under the name of a key, not a small one', () => {
    expect(isDeploymentKey('ActivationCode', '12345678')).toBe(true);
    expect(isDeploymentKey('ActivationCodeRetries', '3')).toBe(false);
  });
});

describe('password rules', () => {
  it('are readable in templates and compliance policies, next to a password that is not', () => {
    const rows = propertyRows({ passwordRequired: true, passwordMinimumLength: 8, passwordRequiredType: 'alphanumeric', password: '123456', customSettings: [{ name: 'com.contoso.Pin.Password', value: '123456' }] });
    expect(rows.map((r) => r.value)).toEqual(['true', '8', 'alphanumeric', '***', 'com.contoso.Pin.Password', '***']);
  });
  it('are readable in custom Apple profiles', () => {
    const rows = mobileconfigRows(custom('p', 'com.contoso.agent', `${text('PasswordType', 'Apple')}<key>PasswordExpiryLimit</key><integer>14</integer><key>DisablePassword</key><true/>${text('Password', '123456')}`), new Map(), []);
    expect(rows.map((r) => r.displayValue)).toEqual(['Apple', '14', 'true', '***']);
  });
  it('are readable in endpoint security intents', () => {
    const rows = intentRows({ id: 'i', displayName: 'i', settings: [{ definitionId: 'deviceConfiguration--x_passwordMinimumLength', valueJson: '8' }, { definitionId: 'deviceConfiguration--x_password', valueJson: '"123456"' }] } as never, {});
    expect(rows.map((r) => r.displayValue)).toEqual(['8', '***']);
  });
});

describe('every kind of profile', () => {
  it('custom Apple profiles, also inside dictionaries', () => {
    const rows = mobileconfigRows(custom('p', 'com.microsoft.wdav.atp', `${text('OnboardingInfo')}<key>nested</key><dict>${text('key_info')}</dict>${text('OrgName', 'Contoso')}`), new Map(), []);
    expect(rows.map((r) => [r.displayName, r.displayValue, r.rawValue])).toEqual([['OnboardingInfo', '***', '***'], ['nested', '', ''], ['key_info', '***', '***'], ['OrgName', 'Contoso', 'Contoso']]);
  });
  it('a list of secrets in a custom Apple profile', () => {
    const rows = mobileconfigRows(custom('p', 'com.contoso.agent', `<key>AccessTokens</key><array><string>${KEY}</string><string>b</string></array>`), new Map(), []);
    expect(rows.map((r) => r.displayValue)).toEqual(['***']);
  });
  it('macOS app preference files', () => {
    const rows = appPreferenceRows({ '@odata.type': 'x', id: 'p', displayName: 'p', bundleId: 'com.contoso.agent', configurationXml: plist(`<dict>${text('ActivationId')}</dict>`) } as never, []);
    expect(rows[0].displayValue).toBe('***');
  });
  it('templates and the name and value pairs of app settings', () => {
    const rows = propertyRows({
      advancedThreatProtectionOnboardingBlob: KEY, advancedThreatProtectionAutoPopulateOnboardingBlob: true,
      customSettings: [{ name: 'com.contoso.LicenseKey', value: KEY }, { name: 'com.contoso.ApiSecret', value: KEY }, { name: 'com.contoso.RequirePassword', value: 'true' }],
    });
    expect(rows.map((r) => r.value)).toEqual(['***', 'true', 'com.contoso.LicenseKey', '***', 'com.contoso.ApiSecret', '***', 'com.contoso.RequirePassword', 'true']);
  });
  it('endpoint security intents', () => {
    const rows = intentRows({ id: 'i', displayName: 'i', settings: [{ definitionId: 'deviceConfiguration--contoso_onboardingBlob', valueJson: JSON.stringify(KEY) }] } as never, {});
    expect(rows[0].displayValue).toBe('***');
  });
  it('custom OMA-URI settings that Graph returns readable', () => {
    const rows = omaRows({ '@odata.type': 'x', id: 'p', displayName: 'p', omaSettings: [{ omaUri: './Device/Vendor/MSFT/WindowsAdvancedThreatProtection/Onboarding', value: KEY }] } as never, new Map());
    expect(rows[0].displayValue).toBe('***');
  });
  it('administrative templates: only the value, not whether it is enabled', () => {
    const rows = admxRows([{ enabled: true, definition: { id: 'd', displayName: 'Cloud management enrollment token', classType: 'machine', categoryPath: '\\Contoso' }, presentationValues: [{ value: KEY, presentation: { label: 'Token' } }] }] as never);
    expect(rows[0].displayValue).toBe('Enabled; Token=***');
  });
  it('the Settings Catalog, but not the placeholder Intune fills in', async () => {
    const simple = (id: string, value: string) => ({ settingInstance: { '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: id, simpleSettingValue: { value } } });
    const rows = await catalogRows([simple('com.apple.extensiblesso_registrationtoken', KEY), simple('com.apple.other_registrationtoken', '{{DEVICEREGISTRATION}}')] as never, {});
    expect(rows.map((r) => [r.displayValue, r.values])).toEqual([['***', ['***']], ['{{DEVICEREGISTRATION}}', ['{{DEVICEREGISTRATION}}']]]);
  });
  it('gives no match key to an entry whose content holds a key', async () => {
    const X = 'com.contoso.agent_sites';
    const rows = await catalogRows([{ settingInstance: { '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: X,
      groupSettingCollectionValue: [{ children: [{ '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: `${X}_sitetoken`, simpleSettingValue: { value: KEY } }] }] } }] as never, {}, [], 'p');
    expect(rows[0].matchKey).toBeUndefined();
    const list = mobileconfigRows(custom('p', 'com.apple.servicemanagement', `<key>Rules</key><array><dict>${text('key_info')}</dict></array>`), new Map(), []);
    expect(list.at(-1)!.matchKey).toBeUndefined();
  });
});

describe('in the model', () => {
  const mac = async (...profiles: LegacyPolicy[]) => {
    const raw = await fixtureRaw({ platform: 'macos' });
    const base = raw.legacyPolicies.find((p) => p.id === 'mac-l3')!;
    for (const p of profiles) {
      raw.legacyPolicies.push({ ...base, ...p });
      raw.policyReport.push(...raw.policyReport.filter((r) => String(r.PolicyId).toLowerCase() === 'mac-l3').map((r) => ({ ...r, PolicyId: p.id })));
    }
    return buildModel(raw);
  };
  const atp = (id: string, value: string) => custom(id, 'com.microsoft.wdav.atp', text('OnboardingInfo', value));
  it('two profiles with different packages still conflict, without showing either', async () => {
    const m = await mac(atp('atp-a', 'not-a-real-key-1'), atp('atp-b', 'not-a-real-key-2'));
    expect(m.settings.find((s) => s.displayName === 'OnboardingInfo')).toMatchObject({ outcome: 'Conflict', sources: [{ displayValue: '***' }, { displayValue: '***' }] });
    expect(JSON.stringify(m)).not.toContain('not-a-real-key');
  });
  it('two profiles with the same package do not', async () => {
    const m = await mac(atp('atp-a', KEY), atp('atp-b', KEY));
    expect(m.settings.find((s) => s.displayName === 'OnboardingInfo')).toMatchObject({ outcome: 'Duplicate', effectiveValue: '***' });
  });
  it('a value that is only partly hidden is not compared between devices', () => {
    const s = set('k', 'Enabled; Token=***', {}, [src('p1', 'Enabled; Token=***', { secretId: 'x' })]);
    expect(compareSetting(s, s).label).toBe('notCompared');
  });
});
