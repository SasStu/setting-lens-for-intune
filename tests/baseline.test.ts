import { describe, expect, it } from 'vitest';
import { baselineItems, compareWithTemplate, type BaselineItem, type SettingTemplate } from '../src/core/baseline';
import { buildModel } from '../src/core/model';
import type { Category, Model, Setting, SettingDefinition, Source } from '../src/core/types';
import { choice, FX, group, simple, T } from '../src/dev/builders';
import { fixtureRaw } from '../src/dev/fixture';

const CATEGORIES: Record<string, Category> = { c1: { id: 'c1', displayName: 'Contoso', parentCategoryId: null }, c2: { id: 'c2', displayName: 'Logs', parentCategoryId: 'c1' } };
const def = (id: string, displayName: string, options?: string[], categoryId = 'c1'): SettingDefinition => ({
  id, displayName, categoryId, baseUri: './Device/Vendor/Contoso', offsetUri: `/${id}`,
  ...(options ? { options: options.map((o, i) => ({ itemId: `${id}_${i}`, displayName: o, optionValue: { value: i } })) } : {}),
});
const D = {
  mode: def('device_mode', 'Mode', ['Off', 'On', 'Audit']),
  size: def('device_mode_size', 'Log size', undefined, 'c2'),
  names: def('device_names', 'Names'),
  rules: def('device_rules', 'Rules'),
  ruleA: def('device_rules_a', 'Rule A', ['Off', 'Block']),
  ruleB: def('device_rules_b', 'Rule B', ['Off', 'Block']),
  user: def('user_mode', 'Mode (User)', ['Off', 'On']),
};
const tChoice = (d: SettingDefinition, option: number | null, children: object[] = []) => ({
  '@odata.type': `${T}ChoiceSettingInstanceTemplate`, settingDefinitionId: d.id,
  choiceSettingValueTemplate: { defaultValue: option === null ? null : { settingDefinitionOptionId: `${d.id}_${option}`, children } },
});
const tSimple = (d: SettingDefinition, value: unknown) => ({
  '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: d.id, simpleSettingValueTemplate: { defaultValue: { constantValue: value } },
});
const tList = (d: SettingDefinition, values: string[]) => ({
  '@odata.type': `${T}SimpleSettingCollectionInstanceTemplate`, settingDefinitionId: d.id, simpleSettingCollectionValueTemplate: values.map((v) => ({ defaultValue: { constantValue: v } })),
});
const tGroup = (d: SettingDefinition, ...items: object[][]) => ({
  '@odata.type': `${T}GroupSettingCollectionInstanceTemplate`, settingDefinitionId: d.id, groupSettingCollectionValueTemplate: items.map((children) => ({ children })),
});
const template = (instance: object, ...defs: SettingDefinition[]): SettingTemplate => ({ settingInstanceTemplate: instance as SettingTemplate['settingInstanceTemplate'], settingDefinitions: defs });
const items = (...t: SettingTemplate[]) => baselineItems(t, CATEGORIES);

describe('baselineItems', () => {
  it('reads a choice and its sub-settings with names, category and recommended value', () => {
    expect(items(template(tChoice(D.mode, 1, [tSimple(D.size, 32768)]), D.mode, D.size))).toEqual([
      { id: 'device_mode', parentId: null, name: 'Mode', category: ['Contoso'], uri: 'device/vendor/contoso/device_mode', recommended: 'On', expected: { kind: 'options', ids: ['device_mode_1'] } },
      { id: 'device_mode_size', parentId: 'device_mode', name: 'Log size', category: ['Contoso', 'Logs'], uri: 'device/vendor/contoso/device_mode_size', recommended: '32768', expected: { kind: 'value', value: '32768' } },
    ]);
  });
  it('reads lists, and each setting of a group on its own', () => {
    const list = items(template(tList(D.names, ['b', 'a']), D.names), template(tGroup(D.rules, [tChoice(D.ruleA, 1), tChoice(D.ruleB, 0)]), D.rules, D.ruleA, D.ruleB));
    expect(list.map((i) => [i.id, i.recommended, i.expected])).toEqual([
      ['device_names', 'b; a', { kind: 'list', values: ['b', 'a'] }],
      ['device_rules_a', 'Block', { kind: 'options', ids: ['device_rules_a_1'] }],
      ['device_rules_b', 'Off', { kind: 'options', ids: ['device_rules_b_0'] }],
    ]);
  });
  it('has no rule for a setting the template holds more than once, but keeps its values', () => {
    const [a, ...rest] = items(template(tGroup(D.rules, [tSimple(D.names, 'x')], [tSimple(D.names, 'y')]), D.rules, D.names));
    expect([a.recommended, a.expected, rest.length]).toEqual(['x; y', null, 0]);
  });
  it('has no rule without a value or for an unknown type', () => {
    const [a, b] = items(template(tChoice(D.mode, null), D.mode), template({ '@odata.type': `${T}OddInstanceTemplate`, settingDefinitionId: 'device_odd' }));
    expect([a.expected, a.recommended, b.expected, b.name, b.category]).toEqual([null, '', null, 'device_odd', ['Uncategorized']]);
  });
  it('never keeps a secret', () => {
    const t = { '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: 'device_names', simpleSettingValueTemplate: { '@odata.type': `${T}SecretSettingValueTemplate`, defaultValue: { constantValue: 'hidden-text' } } };
    expect(items(template(t, D.names))[0]).toMatchObject({ recommended: '', expected: null });
  });
});

/** The fixture device with one more Catalog profile per entry, all assigned to the device. */
async function device(...profiles: object[][]): Promise<Model> {
  const raw = await fixtureRaw();
  raw.categories = { ...raw.categories, ...CATEGORIES };
  raw.catalogPolicies.push(...profiles.map((settings, i) => ({
    id: `p-x${i}`, name: `Contoso extra ${i}`, platforms: 'windows10', technologies: 'mdm', assignments: [group('g-dev')],
    settings: settings.map((settingInstance) => ({ settingInstance, settingDefinitions: Object.values(D) })) as never,
  })));
  for (const i of profiles.keys()) raw.policyReport.push({ ...raw.policyReport[0], PolicyId: `p-x${i}`, PolicyName: `Contoso extra ${i}` });
  return buildModel(raw);
}
const compare = (m: Model, list: BaselineItem[]) => compareWithTemplate(m.settings, list, m.profiles.some((p) => p.reported.length > 0));
const label = (settings: Setting[], id: string) => settings.filter((s) => s.definitionId === id).map((s) => s.baseline?.label);

describe('compareWithTemplate', () => {
  it('choice: same option, different option, and the sub-settings one by one', async () => {
    const list = items(template(tChoice(D.mode, 1, [tSimple(D.size, 100)]), D.mode, D.size));
    const same = compare(await device([choice(D.mode, 'device_mode_1', [simple(D.size, 100, 'IntegerSettingValue')])]), list);
    expect([label(same.settings, 'device_mode'), label(same.settings, 'device_mode_size'), same.rows, same.counts]).toEqual([['same'], ['same'], [], { same: 2, different: 0, notSet: 0, manual: 0 }]);
    const other = compare(await device([choice(D.mode, 'device_mode_2', [simple(D.size, 200, 'IntegerSettingValue')])]), list);
    expect([label(other.settings, 'device_mode'), label(other.settings, 'device_mode_size')]).toEqual([['different'], ['different']]);
    expect(other.settings.find((s) => s.definitionId === 'device_mode')?.baseline).toEqual({ label: 'different', recommended: 'On', sources: ['different'] });
  });
  it('lists: the same entries in any order', async () => {
    const list = items(template(tList(D.names, ['a', 'b']), D.names));
    const names = (v: string[]) => ({ '@odata.type': `${T}SimpleSettingCollectionInstance`, settingDefinitionId: 'device_names', simpleSettingCollectionValue: v.map((value) => ({ value })) });
    expect(label(compare(await device([names(['b', 'a'])]), list).settings, 'device_names')).toEqual(['same']);
    expect(label(compare(await device([names(['a'])]), list).settings, 'device_names')).toEqual(['different']);
  });
  it('accounts: a name of a well-known SID is that SID; an unknown name is for the user to compare', async () => {
    const list = items(template(tList(D.names, ['*S-1-5-32-544', '*S-1-5-19']), D.names));
    const names = (v: string[]) => ({ '@odata.type': `${T}SimpleSettingCollectionInstance`, settingDefinitionId: 'device_names', simpleSettingCollectionValue: v.map((value) => ({ value })) });
    expect(label(compare(await device([names(['LOCAL SERVICE', 'BUILTIN\\Administrators'])]), list).settings, 'device_names')).toEqual(['same']);
    expect(label(compare(await device([names(['*S-1-5-32-544'])]), list).settings, 'device_names')).toEqual(['different']);
    expect(label(compare(await device([names(['Contoso Admins', '*S-1-5-19'])]), list).settings, 'device_names')).toEqual(['manual']);
  });
  it('groups: each rule on its own, per profile; several entries in one profile are for the user to compare', async () => {
    const list = items(template(tGroup(D.rules, [tChoice(D.ruleA, 1), tChoice(D.ruleB, 1)]), D.rules, D.ruleA, D.ruleB));
    const rules = (...entries: object[][]) => ({ '@odata.type': `${T}GroupSettingCollectionInstance`, settingDefinitionId: 'device_rules', groupSettingCollectionValue: entries.map((children) => ({ children })) });
    const two = compare(await device([rules([choice(D.ruleA, 'device_rules_a_1')])], [rules([choice(D.ruleA, 'device_rules_a_0')])]), list);
    expect(label(two.settings, 'device_rules_a').sort()).toEqual(['different', 'same']);
    expect(two.rows.map((r) => [r.displayName, r.baseline?.label])).toEqual([['Rule B', 'notSet']]);
    const twice = compare(await device([rules([choice(D.ruleA, 'device_rules_a_1')], [choice(D.ruleA, 'device_rules_a_1')])]), list);
    expect(label(twice.settings, 'device_rules_a')).toEqual(['manual', 'manual']);
  });
  it('a conflict: each source gets its label, and one that differs decides', async () => {
    const list = items(template(tChoice(D.mode, 1), D.mode));
    const c = compare(await device([choice(D.mode, 'device_mode_1')], [choice(D.mode, 'device_mode_0')]), list);
    expect(c.settings.find((s) => s.definitionId === 'device_mode')).toMatchObject({ outcome: 'Conflict', baseline: { label: 'different', sources: ['same', 'different'] } });
  });
  it('compares only the profiles that count for the shown value', async () => {
    const m = await device([choice(D.mode, 'device_mode_1')], [choice(D.mode, 'device_mode_0')]);
    const s = m.settings.find((x) => x.definitionId === 'device_mode')!;
    const of = (patch: Partial<Source>, reports = true) =>
      compareWithTemplate([{ ...s, sources: [s.sources[0], { ...s.sources[1], ...patch }] }], items(template(tChoice(D.mode, 1), D.mode)), reports).settings[0].baseline;
    expect(of({ reportedSummary: 'NotApplicable' })).toMatchObject({ label: 'same', sources: ['same', null] });
    expect(of({ reportedSummary: 'NotReported' })).toMatchObject({ label: 'same', sources: ['same', null] });
    expect(of({ reportedSummary: 'NotReported' }, false)).toMatchObject({ label: 'different' });
    expect(of({ resolution: 'Uncertain' })).toMatchObject({ label: 'same', sources: ['same', null] });
  });
  it('a conflict with an unreported profile counts it, as the shown value does', async () => {
    const m = await device([choice(D.mode, 'device_mode_1')], [choice(D.mode, 'device_mode_0')]);
    const s = m.settings.find((x) => x.definitionId === 'device_mode')!;
    const sources = [s.sources[0], { ...s.sources[1], reportedSummary: 'NotReported' as const }];
    const of = (patch: Partial<Setting>) => compareWithTemplate([{ ...s, sources, unreportedConflict: true, ...patch }], items(template(tChoice(D.mode, 1), D.mode)), true).settings[0].baseline?.label;
    expect([of({ outcome: 'Single' }), of({ outcome: 'Conflict' })]).toEqual(['same', 'different']);
  });
  it('a setting no profile reports is still compared', async () => {
    const m = await device([choice(D.mode, 'device_mode_0')]);
    const s = m.settings.find((x) => x.definitionId === 'device_mode')!;
    const unreported = { ...s, sources: [{ ...s.sources[0], reportedSummary: 'NotReported' as const }] };
    expect(compareWithTemplate([unreported], items(template(tChoice(D.mode, 1), D.mode)), true).settings[0].baseline?.label).toBe('different');
  });
  it('keeps device and user settings apart', async () => {
    const c = compare(await device([choice(D.mode, 'device_mode_1')]), items(template(tChoice(D.user, 1), D.user)));
    expect(label(c.settings, 'device_mode')).toEqual([undefined]);
    expect(c.rows).toMatchObject([{ displayName: 'Mode (User)', scope: 'user', templateRow: true, sources: [], baseline: { label: 'notSet', recommended: 'On', sources: [] } }]);
  });
  it('settings no profile sets: below their parent when it is set, in their category otherwise', async () => {
    const list = items(template(tChoice(D.mode, 1, [tSimple(D.size, 100)]), D.mode, D.size));
    const m = await device([choice(D.mode, 'device_mode_1')]);
    const parent = m.settings.find((s) => s.definitionId === 'device_mode')!;
    expect(compare(m, list).rows).toMatchObject([{ parentKey: parent.key, displayName: 'Log size', categoryPath: ['Contoso', 'Logs'] }]);
    const none = compare(await device(), list).rows;
    expect(none.map((r) => [r.displayName, r.parentKey])).toEqual([['Mode', null], ['Log size', none[0].key]]);
  });
  it('an OMA-URI source that joined: compared by the value of the option, otherwise left to the user', async () => {
    const list = items(template(tChoice(D.mode, 1), D.mode));
    const oma = async (value: unknown) => {
      const m = await device([choice(D.mode, 'device_mode_1')]);
      const s = m.settings.find((x) => x.definitionId === 'device_mode')!;
      const { values: _, ...custom } = { ...s.sources[0], profileType: 'CustomOmaUri' as const, displayValue: String(value), rawValue: String(value) };
      return compareWithTemplate([{ ...s, sources: [custom] }], list, true).settings[0].baseline?.label;
    };
    expect([await oma(1), await oma('true'), await oma(0), await oma('<enabled/>'), await oma('***')]).toEqual(['same', 'same', 'different', 'manual', 'manual']);
  });
  it('never says "not set" when a Custom, Template or legacy profile may set it', async () => {
    const list = items(template(tChoice(D.mode, 1), D.mode));
    const m = await device();
    const like = m.settings[0];
    const extra = (patch: Partial<Setting>, profileType: Source['profileType']): Setting => {
      const { definitionId: _, options: __, ...base } = like;
      const { values: ___, ...source } = like.sources[0];
      return { ...base, sources: [{ ...source, profileType }], ...patch };
    };
    for (const s of [extra({ key: 'oma:device/vendor/contoso/device_mode' }, 'CustomOmaUri'), extra({ key: 'admx', displayName: 'mode', scope: 'device' }, 'AdministrativeTemplates')]) {
      const c = compareWithTemplate([s], list, true);
      expect([c.settings[0].baseline?.label, c.rows.length, c.counts.notSet]).toEqual(['manual', 0, 0]);
    }
    const userOne = compareWithTemplate([extra({ key: 'admx', displayName: 'Mode', scope: 'user' }, 'AdministrativeTemplates')], list, true);
    expect([userOne.settings[0].baseline, userOne.rows.length]).toEqual([undefined, 1]);
  });
  it('an OMA-URI that a setting shares with its sub-settings means the setting', async () => {
    const child = { ...D.size, offsetUri: D.mode.offsetUri };
    const m = await device();
    const { definitionId: _, options: __, ...base } = m.settings[0];
    const { values: ___, ...source } = base.sources[0];
    const custom: Setting = { ...base, key: 'oma:device/vendor/contoso/device_mode', sources: [{ ...source, profileType: 'CustomOmaUri' }] };
    const c = compareWithTemplate([custom], items(template(tChoice(D.mode, 1, [tSimple(child, 1)]), D.mode, child)), true);
    // Its XML can set the sub-settings too, so they are not "not set" either.
    expect([c.settings[0].baseline?.recommended, c.rows.map((r) => [r.displayName, r.baseline?.label, r.parentKey])]).toEqual(['On', [['Log size', 'manual', custom.key]]]);
    expect(c.counts).toEqual({ same: 0, different: 0, notSet: 0, manual: 2 });
  });
  it('never compares a secret', async () => {
    const m = await device();
    const id = FX.recoveryKey;
    const list: BaselineItem[] = [{ id, parentId: null, name: 'Recovery Key', category: [], recommended: 'x', expected: { kind: 'value', value: '***' } }];
    expect(label(compare(m, list).settings, id)).toEqual(['manual']);
  });
  it('leaves settings the template does not have, and the model, alone', async () => {
    const m = await device([choice(D.mode, 'device_mode_1')]);
    const before = JSON.stringify(m);
    const c = compare(m, items(template(tChoice(D.mode, 1), D.mode)));
    expect(c.settings.filter((s) => s.baseline).length).toBe(1);
    expect(c.settings.length).toBe(m.settings.length);
    expect(JSON.stringify(m)).toBe(before);
  });
});
