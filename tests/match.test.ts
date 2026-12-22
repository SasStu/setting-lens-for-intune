// @vitest-environment jsdom
// Comparing two devices that get the same Apple settings from different profiles.
import { describe, expect, it } from 'vitest';
import { catalogRows } from '../src/core/catalog';
import { compareDevices } from '../src/core/device';
import { legacyRows } from '../src/core/legacy';
import { mobileconfigRows } from '../src/core/mobileconfig';
import { buildModel } from '../src/core/model';
import type { CatalogSetting, LegacyPolicy, Setting, SettingRow } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { set, src } from './device-setting';

const T = '#microsoft.graph.deviceManagementConfiguration';
const simple = (id: string, value: string) => ({ '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: id, simpleSettingValue: { value } });
const secret = (id: string, value: string) => ({ '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: id, simpleSettingValue: { '@odata.type': `${T}SecretSettingValue`, value } });
const group = (id: string, ...items: unknown[][]) => ({ '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: id, groupSettingCollectionValue: items.map((children) => ({ children })) });
const catalog = (instance: unknown, structs: string[] = []): CatalogSetting[] => [{ settingInstance: instance as never, settingDefinitions: structs.map((id) => ({ id, maximumCount: 1 })) }];
const plist = (body: string) => btoa(`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0">${body}</plist>`);
const custom = (id: string, ...payloads: [string, string][]): LegacyPolicy => ({
  '@odata.type': '#microsoft.graph.macOSCustomConfiguration', id, displayName: id, payloadName: id,
  payload: plist(`<dict><key>PayloadContent</key><array>${payloads.map(([type, keys]) => `<dict><key>PayloadType</key><string>${type}</string><key>PayloadUUID</key><string>${id}</string>${keys}</dict>`).join('')}</array></dict>`),
});
const mc = (id: string, ...payloads: [string, string][]) => mobileconfigRows(custom(id, ...payloads), new Map(), []);
const settings = (id: string, rows: SettingRow[]): Setting[] =>
  rows.map((r) => set(r.key, r.displayValue, { parentKey: r.parentKey, displayName: r.displayName, ...(r.matchKey ? { matchKey: r.matchKey } : {}) }, [src(id, r.rawValue)]));
const compare = (a: SettingRow[], b: SettingRow[]) => compareDevices({ settings: settings('p-a', a), incomplete: null }, { settings: settings('p-b', b), incomplete: null });
const labels = (c: ReturnType<typeof compare>) => [...c.settings, ...c.rows].map((s) => [s.displayName, s.effectiveValue, s.device?.label]);

const SSO = 'com.apple.extensiblesso';
const sso = (ext: string, frequency: string, ...data: [string, string][]) => catalog(
  group(`${SSO}_${SSO}`, [
    simple(`${SSO}_extensionidentifier`, ext),
    group(`${SSO}_platformsso`, [simple(`${SSO}_platformsso_loginfrequency`, frequency)]),
    group(`${SSO}_extensiondata`, ...data.map(([k, v]) => [simple(`${SSO}_extensiondata_key`, k), simple(`${SSO}_extensiondata_value`, v)])),
  ]), [`${SSO}_${SSO}`, `${SSO}_platformsso`]);

describe('the same Settings Catalog payload from two profiles', () => {
  it('pairs single sign-on for the same extension, and its data entries by content, not by place', async () => {
    const a = await catalogRows(sso('com.contoso.sso', '3600', ['one', '1'], ['two', '2']), {}, [], 'p-a');
    const b = await catalogRows(sso('com.contoso.sso', '7200', ['two', '2'], ['three', '3']), {}, [], 'p-b');
    expect(labels(compare(a, b))).toEqual([
      [`${SSO}_extensionidentifier`, 'com.contoso.sso', 'same'],
      [`${SSO}_platformsso_loginfrequency`, '7200', 'different'],
      [`${SSO}_extensiondata_key`, 'two', 'same'], [`${SSO}_extensiondata_value`, '2', 'same'],
      [`${SSO}_extensiondata_key`, 'three', 'onlyB'], [`${SSO}_extensiondata_value`, '3', 'onlyB'],
      [`${SSO}_extensiondata_key`, 'one', 'onlyA'], [`${SSO}_extensiondata_value`, '1', 'onlyA'],
    ]);
  });
  it("names the type and value of a data entry by the entry's key", async () => {
    const D = `${SSO}_extensiondata`;
    const entry = (key: string, value: string) => [
      { '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: `${SSO}_ignored_$typepicker`, choiceSettingValue: { value: 'string', children: [simple(`${D}_generickey_string`, value)] } },
      simple(`${D}_generickey_keytobereplaced`, key)];
    const [setting] = catalog(group(`${SSO}_${SSO}`, [group(D, entry('contoso_one', '1'), entry('contoso_two', '2'))]));
    const rows = await catalogRows([{ ...setting, settingDefinitions: [
      { id: `${SSO}_ignored_$typepicker`, displayName: 'Type' }, { id: `${D}_generickey_string`, displayName: 'Value' }, { id: `${D}_generickey_keytobereplaced`, displayName: 'Key' }] }], {}, [], 'p-a');
    expect(rows.map((r) => [r.displayName, r.displayValue])).toEqual([
      ['Type (contoso_one)', 'string'], ['Value', '1'], ['Key', 'contoso_one'], ['Type (contoso_two)', 'string'], ['Value', '2'], ['Key', 'contoso_two']]);
  });
  it('does not pair single sign-on for different extensions', async () => {
    const a = await catalogRows(sso('com.contoso.sso', '3600'), {}, [], 'p-a');
    const b = await catalogRows(sso('com.fabrikam.sso', '3600'), {}, [], 'p-b');
    expect(compare(a, b).counts).toMatchObject({ same: 0, different: 0, onlyA: 2, onlyB: 2 });
  });
  it('pairs notification entries by bundle id, so another value is Different', async () => {
    const N = 'com.apple.notificationsettings';
    const of = (badges: string, ...ids: string[]) => catalog(group(`${N}_${N}`, [group(`${N}_notificationsettings`,
      ...ids.map((i) => [simple(`${N}_notificationsettings_bundleidentifier`, i), simple(`${N}_notificationsettings_badgesenabled`, badges)]))]), [`${N}_${N}`]);
    const a = await catalogRows(of('true', 'com.contoso.a', 'com.contoso.b'), {}, [], 'p-a');
    const b = await catalogRows(of('false', 'com.contoso.b'), {}, [], 'p-b');
    expect(compare(a, b).counts).toMatchObject({ same: 1, different: 1, onlyA: 2, onlyB: 0 });
  });
  it('pairs list entries such as antivirus exclusions only when they are the same', async () => {
    const X = 'com.apple.managedclient.preferences_exclusions';
    const of = (...paths: string[]) => catalog(group(X, ...paths.map((p) => [simple(`${X}_type`, 'Path'), simple(`${X}_path`, p)])));
    const a = await catalogRows(of('/contoso', '/shared'), {}, [], 'p-a');
    const b = await catalogRows(of('/shared', '/fabrikam'), {}, [], 'p-b');
    expect(compare(a, b).counts).toMatchObject({ same: 2, different: 0, onlyA: 2, onlyB: 2 });
  });
  it('never pairs an entry by a secret', async () => {
    const X = 'com.apple.example_list';
    const of = (v: string) => catalog(group(X, [simple(`${X}_name`, 'x'), secret(`${X}_password`, v)]));
    const a = await catalogRows(of('one'), {}, [], 'p-a');
    const b = await catalogRows(of('two'), {}, [], 'p-b');
    expect(a.every((r) => r.matchKey === undefined)).toBe(true);
    expect(compare(a, b).counts).toMatchObject({ same: 0, notCompared: 0, onlyA: 2, onlyB: 2 });
  });
  it('leaves settings that are keyed alike in every profile without a match key', async () => {
    const rows = await catalogRows(catalog(simple('com.apple.applicationaccess_allowcamera', 'true')), {}, [], 'p-a');
    expect(rows[0].matchKey).toBeUndefined();
  });
});

const TCC = 'com.apple.TCC.configuration-profile-policy';
const app = (id: string, allowed: string) => `<dict><key>Identifier</key><string>${id}</string><key>Allowed</key>${allowed}</dict>`;
const access = (service: string, ...apps: string[]): [string, string] => [TCC, `<key>Services</key><dict><key>${service}</key><array>${apps.join('')}</array></dict>`];

describe('the same mobileconfig payload from two profiles', () => {
  it('pairs privacy access by service and app, with 1 and true as the same value', () => {
    const c = compare(mc('p-a', access('SystemPolicyAllFiles', app('com.contoso.agent', '<true/>'), app('com.contoso.old', '<true/>'))),
      mc('p-b', access('SystemPolicyAllFiles', app('com.contoso.agent', '<integer>1</integer>'))));
    expect(c.counts).toMatchObject({ same: 5, different: 0, onlyA: 3, onlyB: 0 });
  });
  it('does not pair the same app in another service, nor the empty rows above it', () => {
    const c = compare(mc('p-a', access('Accessibility', app('com.contoso.agent', '<true/>'))), mc('p-b', access('SystemPolicyAllFiles', app('com.contoso.agent', '<true/>'))));
    expect(c.counts).toMatchObject({ same: 0, different: 0, onlyA: 5, onlyB: 5 });
  });
  it('pairs login item rules by content', () => {
    const rules = (...v: string[]): [string, string] => ['com.apple.servicemanagement', `<key>Rules</key><array>${v.map((x) => `<dict><key>RuleType</key><string>LabelPrefix</string><key>RuleValue</key><string>${x}</string></dict>`).join('')}</array>`];
    const c = compare(mc('p-a', rules('com.contoso.a', 'com.contoso.b')), mc('p-b', rules('com.contoso.b')));
    expect(c.counts).toMatchObject({ same: 4, different: 0, onlyA: 3, onlyB: 0 });
  });
  it('pairs notification entries by bundle id even when another app is listed twice, and ignores stray white space', () => {
    const n = (...ids: string[]): [string, string] => ['com.apple.notificationsettings', `<key>NotificationSettings</key><array>${ids.map((i) => `<dict><key>BundleIdentifier</key><string>${i}</string></dict>`).join('')}</array>`];
    const c = compare(mc('p-a', n('com.contoso.mail')), mc('p-b', n('com.contoso.drive', 'com.contoso.mail\t', 'com.contoso.drive')));
    expect(c.settings.filter((s) => s.device?.label !== 'onlyB').map((s) => s.effectiveValue)).toEqual(['', '', 'com.contoso.mail\t']);
  });
  it('pairs a content filter by its plug-in only', () => {
    const f = (plugin: string, grade: string): [string, string] => ['com.apple.webcontent-filter', `<key>PluginBundleID</key><string>${plugin}</string><key>FilterGrade</key><string>${grade}</string>`];
    expect(compare(mc('p-a', f('com.contoso.filter', 'firewall')), mc('p-b', f('com.contoso.filter', 'inspector'))).counts).toMatchObject({ same: 1, different: 1, onlyA: 0, onlyB: 0 });
    expect(compare(mc('p-a', f('com.contoso.filter', 'firewall')), mc('p-b', f('com.fabrikam.filter', 'firewall'))).counts).toMatchObject({ same: 0, different: 0, onlyA: 2, onlyB: 2 });
  });
  it('never pairs certificates: their content is masked', () => {
    const cert: [string, string] = ['com.apple.security.root', '<key>PayloadContent</key><data>AAAA</data>'];
    expect(compare(mc('p-a', cert), mc('p-b', cert)).counts).toMatchObject({ same: 0, notCompared: 0, onlyA: 1, onlyB: 1 });
  });
});

describe('the macOS Extensions template from two profiles', () => {
  it('pairs allowed extensions by bundle id', () => {
    const ext = (id: string, ...bundles: string[]) => legacyRows({
      '@odata.type': '#microsoft.graph.macOSExtensionsConfiguration', id, displayName: id, systemExtensionsAllowed: bundles.map((bundleId) => ({ bundleId, teamIdentifier: 'TEAM' })),
    } as never);
    expect(compare(ext('p-a', 'com.contoso.a', 'com.contoso.b'), ext('p-b', 'com.contoso.b')).counts).toMatchObject({ same: 2, onlyA: 2, onlyB: 0 });
  });
});

describe('compareDevices with match keys', () => {
  const row = (key: string, matchKey: string, value: string, profile: string, parentKey: string | null = null) => set(key, value, { matchKey, parentKey }, [src(profile, value)]);
  const of = (a: Setting[], b: Setting[], incomplete: string | null = null) => compareDevices({ settings: a, incomplete }, { settings: b, incomplete });

  it('says Same, set by another profile', () => {
    expect(of([row('a:x', 'x', 'On', 'p-a')], [row('b:x', 'x', 'On', 'p-b')]).settings[0].device).toMatchObject({ label: 'same', otherProfile: true, reference: { profiles: ['Contoso p-a'] } });
  });
  it('prefers the profile with more in common when several fit, and pairs each setting once', () => {
    const c = of(
      [row('a:id', 'id', 'agent', 'p-a'), row('a:lock', 'lock', 'false', 'p-a')],
      [row('b:id', 'id', 'agent', 'p-b'), row('b:lock', 'lock', 'true', 'p-b'), row('c:id', 'id', 'agent', 'p-c'), row('c:lock', 'lock', 'false', 'p-c')],
    );
    expect(c.settings.map((s) => [s.key, s.device?.label])).toEqual([['b:id', 'onlyB'], ['b:lock', 'onlyB'], ['c:id', 'same'], ['c:lock', 'same']]);
    expect(c.rows).toEqual([]);
  });
  it('an exact key goes first', () => {
    const c = of([row('p:x', 'x', 'On', 'p')], [row('b:x', 'x', 'On', 'p-b'), row('p:x', 'x', 'On', 'p')]);
    expect(c.settings.map((s) => s.device?.label)).toEqual(['onlyB', 'same']);
  });
  it('hangs a reference row under the open device row its parent was paired with', () => {
    const c = of([row('a:s', 's', '', 'p-a'), row('a:id', 'id', 'agent', 'p-a', 'a:s'), row('a:y', 'y', 'On', 'p-a', 'a:s')], [row('b:s', 's', '', 'p-b'), row('b:id', 'id', 'agent', 'p-b', 'b:s')]);
    expect(c.rows.map((s) => [s.key, s.parentKey])).toEqual([['a:y', 'b:s']]);
  });
  it('pairs what it can on an incomplete device', () => {
    const c = of([row('a:x', 'x', 'On', 'p-a')], [row('b:x', 'x', 'On', 'p-b'), row('b:y', 'y', 'On', 'p-b')], 'Contoso p9 could not be read');
    expect(c.settings.map((s) => s.device?.label)).toEqual(['same', 'notCompared']);
  });
});

describe('two Macs', () => {
  it('compares the same custom profile content from two profiles as Same', async () => {
    const mac = async (id: string) => {
      const raw = await fixtureRaw({ platform: 'macos' });
      const base = raw.legacyPolicies.find((p) => p.id === 'mac-l3')!;
      raw.legacyPolicies.push({ ...base, ...custom(id, access('SystemPolicyAllFiles', app('com.contoso.agent', '<true/>'))) });
      raw.policyReport.push(...raw.policyReport.filter((r) => String(r.PolicyId).toLowerCase() === 'mac-l3').map((r) => ({ ...r, PolicyId: id })));
      return (await buildModel(raw)).settings;
    };
    const c = compareDevices({ settings: await mac('tcc-a'), incomplete: null }, { settings: await mac('tcc-b'), incomplete: null });
    expect(c.counts).toMatchObject({ onlyA: 0, onlyB: 0, different: 0 });
    expect(c.settings.filter((s) => s.device?.otherProfile).length).toBe(5);
  });
});
