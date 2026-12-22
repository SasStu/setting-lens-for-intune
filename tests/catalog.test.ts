import { describe, expect, it } from 'vitest';
import { catalogRows } from '../src/core/catalog';
import { settingIdHash } from '../src/core/hash';
import { ZERO_GUID } from '../src/core/constants';
import type { CatalogSetting, SettingDefinition } from '../src/core/types';

const T = '#microsoft.graph.deviceManagementConfiguration';
const cats = { c1: { id: 'c1', displayName: 'Defender', parentCategoryId: ZERO_GUID } };
const def = (id: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  id, displayName: id.toUpperCase(), categoryId: 'c1', baseUri: './Device/Vendor/MSFT/Policy', offsetUri: `/Config/${id}`, ...extra,
});
const choiceDef = def('dev_choice', {
  options: [{ itemId: 'dev_choice_0', displayName: 'Off', optionValue: { value: 0 } }, { itemId: 'dev_choice_1', displayName: 'On', optionValue: { value: 1 } }],
});
const simple = (id: string, value: unknown, valueType = 'StringSettingValue') => ({
  '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: id, simpleSettingValue: { '@odata.type': `${T}${valueType}`, value },
});

describe('catalogRows', () => {
  it('maps a choice to display and raw values with key, scope, category and hash', async () => {
    const settings: CatalogSetting[] = [{
      settingInstance: { '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: 'dev_choice', choiceSettingValue: { value: 'dev_choice_1', children: [] } },
      settingDefinitions: [choiceDef],
    }];
    const [row] = await catalogRows(settings, cats);
    expect(row).toEqual({
      key: './Device/Vendor/MSFT/Policy/Config/dev_choice', parentKey: null, definitionId: 'dev_choice',
      settingIdHash: await settingIdHash('dev_choice'), scope: 'device', displayName: 'DEV_CHOICE',
      categoryPath: ['Defender'], displayValue: 'On', rawValue: '1',
      values: ['dev_choice_1'], options: [{ id: 'dev_choice_0', name: 'Off', value: '0' }, { id: 'dev_choice_1', name: 'On', value: '1' }],
    });
  });

  it('nests choice children and masks secrets', async () => {
    const settings: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: 'dev_choice',
        choiceSettingValue: { value: 'dev_choice_1', children: [simple('dev_secret', 'hunter2', 'SecretSettingValue')] },
      },
      settingDefinitions: [choiceDef, def('dev_secret')],
    }];
    const rows = await catalogRows(settings, cats);
    expect(rows[1]).toMatchObject({ definitionId: 'dev_secret', parentKey: rows[0].key, displayValue: '***', rawValue: '***' });
    expect(JSON.stringify(rows)).not.toContain('hunter2');
  });

  it('keeps a child apart from its parent when both share one OMA-URI (ADMX-backed settings)', async () => {
    const uri = { baseUri: './Device/Vendor/MSFT/Policy', offsetUri: '/Config/Chrome~Policy/Geo' };
    const settings: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: 'dev_geo',
        choiceSettingValue: { value: 'dev_geo_1', children: [{
          '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: 'dev_geo_mode', choiceSettingValue: { value: 'dev_geo_mode_2', children: [] },
        }] },
      },
      settingDefinitions: [def('dev_geo', uri), def('dev_geo_mode', uri)],
    }];
    const rows = await catalogRows(settings, cats);
    expect(rows).toHaveLength(2);
    expect(rows[0].key).toBe('./Device/Vendor/MSFT/Policy/Config/Chrome~Policy/Geo');
    expect(rows[1].key).not.toBe(rows[0].key);
    expect(rows[1].parentKey).toBe(rows[0].key);
  });

  it('keys group collection items by profile, so items of two profiles never merge by position', async () => {
    const settings: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: 'dev_rules',
        groupSettingCollectionValue: [{ children: [simple('dev_port', '53')] }],
      },
      settingDefinitions: [def('dev_rules'), def('dev_port')],
    }];
    const a = await catalogRows(settings, cats, [], 'p-a');
    const b = await catalogRows(settings, cats, [], 'p-b');
    expect(a[0].key).not.toBe(b[0].key);
  });

  it('keys the keys of a single Apple payload group as plain settings, so two profiles meet', async () => {
    const apple = (group: string, child: string): CatalogSetting[] => [{
      settingInstance: {
        '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: group,
        groupSettingCollectionValue: [{ children: [simple(child, 'x')] }],
      },
      settingDefinitions: [def(group, { baseUri: '', offsetUri: '' }), def(child, { baseUri: '', offsetUri: 'allowCamera' })],
    }];
    const restrictions = apple('com.apple.applicationaccess_com.apple.applicationaccess', 'com.apple.applicationaccess_allowcamera');
    const a = await catalogRows(restrictions, cats, [], 'p-a');
    const b = await catalogRows(restrictions, cats, [], 'p-b');
    expect(a[0].key).toBe('def:com.apple.applicationaccess_allowcamera');
    expect(b[0].key).toBe(a[0].key);
    expect(a[0].parentKey).toBeNull();
    const declarative = await catalogRows(apple('ddm-latestsoftwareupdate_ddm-latestsoftwareupdate', 'ddm-latestsoftwareupdate_delayindays'), cats, [], 'p-a');
    expect(declarative[0].key).toBe('def:ddm-latestsoftwareupdate_delayindays');
  });

  it('keeps repeatable Apple payloads (Wi-Fi) per profile', async () => {
    const wifi: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: 'com.apple.wifi.managed_com.apple.wifi.managed',
        groupSettingCollectionValue: [{ children: [simple('com.apple.wifi.managed_ssid_str', 'office')] }],
      },
      settingDefinitions: [def('com.apple.wifi.managed_com.apple.wifi.managed'), def('com.apple.wifi.managed_ssid_str', { baseUri: '', offsetUri: '' })],
    }];
    const a = await catalogRows(wifi, cats, [], 'p-a');
    const b = await catalogRows(wifi, cats, [], 'p-b');
    expect(a[0].key).not.toBe(b[0].key);
  });

  it('links nested rows to their top-level setting, which is what Intune reports', async () => {
    const settings: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: 'dev_asr',
        groupSettingCollectionValue: [{ children: [simple('dev_rule_a', 'block'), simple('dev_rule_b', 'audit')] }],
      },
      settingDefinitions: [def('dev_asr'), def('dev_rule_a'), def('dev_rule_b')],
    }];
    const rows = await catalogRows(settings, cats);
    const root = await settingIdHash('dev_asr');
    expect(rows.map((r) => r.rootSettingIdHash)).toEqual([root, root]);
  });

  it('joins collections and suffixes children of collection items', async () => {
    const settings: CatalogSetting[] = [
      {
        settingInstance: {
          '@odata.type': `${T}ChoiceSettingCollectionInstance`, settingDefinitionId: 'dev_choice',
          choiceSettingCollectionValue: [{ value: 'dev_choice_0', children: [simple('dev_child', 'a')] }, { value: 'dev_choice_1', children: [simple('dev_child', 'b')] }],
        },
        settingDefinitions: [choiceDef, def('dev_child')],
      },
      {
        settingInstance: { '@odata.type': `${T}SimpleSettingCollectionInstance`, settingDefinitionId: 'dev_list', simpleSettingCollectionValue: [{ value: 'x' }, { value: 'y' }] },
        settingDefinitions: [def('dev_list')],
      },
    ];
    const rows = await catalogRows(settings, cats);
    expect(rows.map((r) => [r.key.replace('./Device/Vendor/MSFT/Policy/Config/', ''), r.displayValue])).toEqual([
      ['dev_choice', 'Off; On'], ['dev_child[0]', 'a'], ['dev_child[1]', 'b'], ['dev_list', 'x; y'],
    ]);
    expect(rows[1].parentKey).toBe(rows[0].key);
  });

  it('expands group collections without a row of their own', async () => {
    const settings: CatalogSetting[] = [{
      settingInstance: {
        '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: 'user_group',
        groupSettingCollectionValue: [{ children: [simple('user_url', 'https://a.contoso.test')] }, { children: [simple('user_url', 'https://b.contoso.test')] }],
      },
      settingDefinitions: [def('user_group'), def('user_url', { baseUri: './User/Vendor/MSFT/Policy' })],
    }];
    const rows = await catalogRows(settings, cats);
    expect(rows.map((r) => r.key)).toEqual(['./User/Vendor/MSFT/Policy/Config/user_url[0]', './User/Vendor/MSFT/Policy/Config/user_url[1]']);
    expect(rows.every((r) => r.scope === 'user' && r.parentKey === null)).toBe(true);
  });

  it('falls back for missing definitions and unsupported types', async () => {
    const warnings: string[] = [];
    const rows = await catalogRows([
      { settingInstance: simple('dev_nodef', 'v') },
      { settingInstance: { '@odata.type': `${T}FancyNewSettingInstance`, settingDefinitionId: 'dev_fancy' }, settingDefinitions: [def('dev_fancy')] },
    ], cats, warnings);
    expect(rows[0]).toMatchObject({ key: 'def:dev_nodef', displayName: 'dev_nodef', categoryPath: ['Uncategorized'], displayValue: 'v' });
    expect(rows[1].displayValue).toBe('Unsupported (FancyNewSettingInstance)');
    expect(warnings).toEqual(['Unsupported setting type FancyNewSettingInstance for dev_fancy.']);
  });
});

describe('catalogRows Apple payloads that combine', () => {
  const group = (type: string, child: string): CatalogSetting[] => [{
    settingInstance: {
      '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: `${type}_${type}`,
      groupSettingCollectionValue: [{ children: [simple(`${type}_${child}`, 'x')] }],
    },
    settingDefinitions: [def(`${type}_${type}`, { baseUri: '', offsetUri: '' }), def(`${type}_${child}`, { baseUri: '', offsetUri: '' })],
  }];
  it.each([
    'com.apple.system-extension-policy', 'com.apple.syspolicy.kernel-extension-policy', 'com.apple.extensiblesso', 'com.apple.associated-domains',
    'com.apple.airprint', 'com.apple.webcontent-filter', 'com.apple.relay.managed', 'com.apple.ldap.account', 'com.apple.caldav.account',
    'com.apple.carddav.account', 'com.apple.subscribedcalendar.account', 'com.apple.google-oauth', 'com.apple.loginitems.managed',
  ])('keeps %s per profile, because Apple adds up several payloads', async (type) => {
    const a = await catalogRows(group(type, 'key'), cats, [], 'p-a');
    const b = await catalogRows(group(type, 'key'), cats, [], 'p-b');
    expect(a[0].key).not.toBe(b[0].key);
  });
  it('compares the firewall across profiles, because Apple merges it into one setting', async () => {
    const a = await catalogRows(group('com.apple.security.firewall', 'enablefirewall'), cats, [], 'p-a');
    const b = await catalogRows(group('com.apple.security.firewall', 'enablefirewall'), cats, [], 'p-b');
    expect(a[0].key).toBe('def:com.apple.security.firewall_enablefirewall');
    expect(b[0].key).toBe(a[0].key);
  });
});
