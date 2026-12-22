// @vitest-environment jsdom
// Apple settings the device combines from several profiles, and one app preference in two formats.
import { describe, expect, it } from 'vitest';
import { combinedNote, settingOutcome, winningValue } from '../src/core/aggregate';
import { MOBILECONFIG_ROOT } from '../src/core/constants';
import { compareDevices } from '../src/core/device';
import { mobileconfigRows } from '../src/core/mobileconfig';
import { buildModel } from '../src/core/model';
import type { CatalogPolicy, LegacyPolicy, Setting, SettingRow } from '../src/core/types';
import { fixtureRaw } from '../src/dev/fixture';
import { set, src } from './device-setting';

const T = '#microsoft.graph.deviceManagementConfiguration';
const SU = 'softwareupdate';
type Days = Record<string, number>;
/** A software update profile as Graph returns it: nested groups below softwareupdate_softwareupdate, options with plain values. */
const update = (id: string, days: Days, download: string, notifications: string): CatalogPolicy => {
  const choice = (def: string, value: string) => ({ '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: def, choiceSettingValue: { value: `${def}_${value}`, children: [] } });
  const group = (def: string, children: unknown[]) => ({ '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: def, groupSettingCollectionValue: [{ children }] });
  const options = (def: string, values: string[]) => ({ id: def, displayName: def, baseUri: '', offsetUri: 'x', options: values.map((v) => ({ itemId: `${def}_${v}`, displayName: v, optionValue: { value: v } })) });
  return {
    id, name: `Contoso ${id}`, platforms: 'macOS', technologies: 'mdm,appleRemoteManagement', lastModifiedDateTime: '2026-12-01T00:00:00Z',
    assignments: [{ target: { '@odata.type': '#microsoft.graph.allDevicesAssignmentTarget' } }],
    settings: [{
      settingInstance: group(`${SU}_${SU}`, [
        choice(`${SU}_notifications`, notifications),
        group(`${SU}_deferrals`, Object.entries(days).map(([k, v]) => ({ '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: `${SU}_deferrals_${k}`, simpleSettingValue: { value: v } }))),
        group(`${SU}_automaticactions`, [choice(`${SU}_automaticactions_download`, download)]),
      ]),
      settingDefinitions: [options(`${SU}_notifications`, ['false', 'true']), options(`${SU}_automaticactions_download`, ['Allowed', 'AlwaysOn', 'AlwaysOff'])],
    }],
  } as never;
};
async function model(...policies: CatalogPolicy[]): Promise<(id: string) => Setting> {
  const raw = await fixtureRaw();
  raw.catalogPolicies.push(...policies);
  for (const p of policies) raw.policyReport.push({ ...raw.policyReport[0], PolicyId: p.id, PolicyName: p.name });
  const { settings } = await buildModel(raw);
  return (id) => settings.find((s) => s.key === `def:${SU}_${id}`)!;
}

describe('software update settings from two profiles', () => {
  it('are one setting each, with the longest deferral, the last automatic action and "off" winning', async () => {
    const find = await model(update('all', { majorperiodindays: 9, minorperiodindays: 5 }, 'AlwaysOn', 'true'), update('pilot', { majorperiodindays: 10, minorperiodindays: 1 }, 'AlwaysOff', 'false'));
    expect(['deferrals_majorperiodindays', 'deferrals_minorperiodindays', 'automaticactions_download', 'notifications'].map((id) => [find(id).outcome, find(id).effectiveValue, find(id).sources.length])).toEqual([
      ['Merged', '10', 2], ['Merged', '5', 2], ['Merged', 'AlwaysOff', 2], ['Merged', 'false', 2],
    ]);
    expect(find('deferrals_majorperiodindays').unreportedConflict).toBeUndefined();
  });
  it('are a duplicate when the values are the same', async () => {
    const find = await model(update('all', { majorperiodindays: 30 }, 'AlwaysOn', 'true'), update('pilot', { majorperiodindays: 30 }, 'AlwaysOn', 'true'));
    expect([find('deferrals_majorperiodindays').outcome, find('automaticactions_download').outcome]).toEqual(['Duplicate', 'Duplicate']);
  });
  it('combine the same way when Graph gives the item id instead of the value', () => {
    const id = (setting: string, ...values: string[]) => winningValue(`def:${SU}_${setting}`, values.map((v) => `${SU}_${setting}_${v}`));
    expect([id('automaticactions_download', 'allowed', 'alwaysoff'), id('recommendedcadence', 'newest', 'all'), id('notifications', 'true', 'false')]).toEqual(['AlwaysOff', 'Newest', 'false']);
    const sources = ['allowed', 'alwaysoff'].map((v) => ({ rawValue: `${SU}_automaticactions_download_${v}`, resolution: 'Applies' as const }));
    expect(settingOutcome(sources, false, 'AlwaysOff')).toBe('Duplicate');
  });
  it('have no winner when a value is not one Apple lists, so it stays a conflict', () => {
    expect(winningValue(`def:${SU}_automaticactions_download`, ['Allowed', 'Sometimes'])).toBeUndefined();
    expect(winningValue(`def:${SU}_deferrals_majorperiodindays`, ['30', ''])).toBeUndefined();
    expect(winningValue(`def:${SU}_beta_programenrollment`, ['Allowed', 'AlwaysOn'])).toBeUndefined();
  });
  it('say how the device combines them', () => {
    expect(combinedNote(`def:${SU}_deferrals_minorperiodindays`)).toContain('longest');
    expect(combinedNote('./Device/Vendor/MSFT/Policy/Config/Defender/ExcludedPaths')).toBe('Intune merges the lists of these profiles into one.');
  });
});

const plist = (body: string) => btoa(`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0">${body}</plist>`);
const MCX = 'com.apple.ManagedClient.preferences';
const rowsOf = (id: string, ...payloads: [string, string][]) => mobileconfigRows({
  '@odata.type': '#microsoft.graph.macOSCustomConfiguration', id, displayName: id, payloadName: id,
  payload: plist(`<dict><key>PayloadContent</key><array>${payloads.map(([type, keys]) => `<dict><key>PayloadType</key><string>${type}</string><key>PayloadUUID</key><string>${id}</string>${keys}</dict>`).join('')}</array></dict>`),
} as LegacyPolicy, new Map(), []);
const key = (name: string, value: string) => `<key>${name}</key><string>${value}</string>`;
const settingsOf = (keys: string) => `<dict><key>mcx_preference_settings</key><dict>${keys}</dict></dict>`;
const managed = (domains: [string, string, string?][]): [string, string] =>
  [MCX, `<key>PayloadContent</key><dict>${domains.map(([d, items, how]) => `<key>${d}</key><dict><key>${how ?? 'Forced'}</key><array>${items}</array></dict>`).join('')}</dict>`];
const sources = (id: string, rows: SettingRow[]) => ({ settings: rows.map((r) => set(r.key, r.displayValue, { parentKey: r.parentKey, displayName: r.displayName }, [src(id, r.rawValue)])), incomplete: null });

describe('managed preferences (com.apple.ManagedClient.preferences)', () => {
  it('show each app domain like a payload of that type', () => {
    const rows = rowsOf('a', managed([['com.contoso.support', settingsOf(key('Title', 'Contoso'))], ['com.fabrikam.remote', settingsOf(key('Mode', 'host'))]]));
    expect(rows.map((r) => [r.key, r.displayName, r.displayValue, r.categoryPath, r.parentKey])).toEqual([
      ['mc:com.contoso.support:Title', 'Title', 'Contoso', [MOBILECONFIG_ROOT, 'com.contoso.support'], null],
      ['mc:com.fabrikam.remote:Mode', 'Mode', 'host', [MOBILECONFIG_ROOT, 'com.fabrikam.remote'], null],
    ]);
  });
  it('match the same domain set directly on another device', () => {
    const a = rowsOf('direct', ['com.contoso.support', key('Title', 'Contoso') + key('Limit', '21')]);
    const b = rowsOf('managed', managed([['com.contoso.support', settingsOf(key('Title', 'Contoso') + key('Limit', '30') + key('Footer', 'x'))]]));
    const c = compareDevices(sources('direct', a), sources('managed', b));
    expect([...c.settings, ...c.rows].map((s) => [s.displayName, s.device?.label])).toEqual([['Title', 'same'], ['Limit', 'different'], ['Footer', 'onlyB']]);
  });
  it('join the settings of several Forced entries', () => {
    const rows = rowsOf('a', managed([['com.contoso.support', settingsOf(key('Title', 'x')) + settingsOf(key('Footer', 'y'))]]));
    expect(rows.map((r) => r.key)).toEqual(['mc:com.contoso.support:Title', 'mc:com.contoso.support:Footer']);
  });
  it('leave settings that are only set once, or not understood, as they are in the file', () => {
    const once = rowsOf('a', managed([['com.contoso.support', settingsOf(key('Title', 'x')), 'Set-Once'], ['com.fabrikam.remote', settingsOf(key('Mode', 'host'))]]));
    expect(once.filter((r) => r.displayValue !== '').map((r) => r.key)).toEqual([
      'mc:com.fabrikam.remote:Mode', `mc:${MCX}:PayloadContent/com.contoso.support/Set-Once/Item 1/mcx_preference_settings/Title`,
    ]);
    const twice = rowsOf('a', managed([['com.contoso.support', settingsOf(key('Title', 'x')) + settingsOf(key('Title', 'y'))]]));
    expect(twice.filter((r) => r.displayValue !== '').map((r) => r.displayValue)).toEqual(['x', 'y']);
    expect(twice.every((r) => r.key.startsWith(`mc:${MCX}:`))).toBe(true);
    expect(rowsOf('a', [MCX, key('PayloadContent', 'odd')]).map((r) => r.displayValue)).toEqual(['odd']);
  });
  it('still hide secrets', () => {
    expect(rowsOf('a', managed([['com.contoso.support', settingsOf(key('AdminPassword', 'hunter2'))]]))[0].displayValue).toBe('***');
  });
});
