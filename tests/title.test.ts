import { describe, expect, it } from 'vitest';
import { judgeTitle, parseTitle, titleItems, type AuditRule, type IndexEntry, type TitleValue } from '../src/core/title';
import { compareWithTemplate } from '../src/core/baseline';
import type { Category, Setting, SettingOption, Source } from '../src/core/types';

// Invented names and values in the title form the audit templates use.
const rule = (id: string, name: string, level = 'L1'): AuditRule => ({ id, level, name });
const entry = (id: string, displayName: string, rootDefinitionId = id, categoryId = 'c1'): IndexEntry => ({ id, displayName, rootDefinitionId, categoryId, baseUri: './Device/Contoso', offsetUri: `/${id}` });
const CATS: Record<string, Category> = { c1: { id: 'c1', displayName: 'Contoso', parentCategoryId: null } };
const options = (...names: string[]): SettingOption[] => names.map((name, i) => ({ id: `o${i}`, name, value: String(i) }));

describe('parseTitle', () => {
  it('reads name and value of the usual form', () => {
    expect(parseTitle("Ensure 'Contoso Mode' is set to 'Enabled'")).toEqual({ name: 'Contoso Mode', value: { texts: ['Enabled'], include: false, limit: null } });
    expect(parseTitle("(L1) Ensure 'Contoso's Mode' is set to 'Audit'").name).toBe("Contoso's Mode");
  });
  it('reads alternatives, "include" and limits', () => {
    expect(parseTitle("Ensure 'M' is set to 'A' or 'B'").value?.texts).toEqual(['A', 'B']);
    expect(parseTitle("Ensure 'M' is set to 'A' OR 'B'").value?.texts).toEqual(['A', 'B']);
    expect(parseTitle("Ensure 'M' is set to include 'Success'").value).toEqual({ texts: ['Success'], include: true, limit: null });
    expect(parseTitle("Ensure 'M' to include 'Success'").value?.include).toBe(true);
    expect(parseTitle("Ensure 'M' is set to 'Level 2' or higher").value?.limit).toBe('min');
    expect(parseTitle("Ensure 'M' is set to '5' (or less)").value?.limit).toBe('max');
  });
  it('keeps the name but no value of a form without a rule, and no name of a broken one', () => {
    for (const t of ["Configure 'M'", "Ensure 'M' is configured", "Ensure 'M' is NOT set to 'A'", "Ensure 'M' is set to 'A' (checked)"]) expect(parseTitle(t), t).toEqual({ name: 'M', value: null });
    expect(parseTitle("Ensure Contoso M' is set to 'Disabled'")).toEqual({ name: null, value: null });
  });
});

describe('judgeTitle', () => {
  const judge = (title: string, configured: string | string[], opts?: SettingOption[], more: { name?: string; children?: { name: string; value: string; options?: SettingOption[] }[] } = {}) => {
    const make = (name: string, values: string[], o?: SettingOption[]) => {
      const ids = values.map((v) => o?.find((x) => x.name === v)?.id ?? v);
      return { setting: { displayName: name, ...(o ? { options: o } : {}) } as Setting, source: { values: ids, rawValue: ids.join('; ') } as Source };
    };
    const value = parseTitle(`Ensure 'M' is set to ${title}`).value as TitleValue;
    const { setting, source } = make(more.name ?? 'M', [configured].flat(), opts);
    return judgeTitle(value, source, setting, (more.children ?? []).map((c) => make(c.name, [c.value], c.options)));
  };
  const ONOFF = options('Disabled', 'Enabled');

  it('the same text, whatever the case and quotes', () => {
    expect([judge("'enabled'", 'Enabled', ONOFF), judge("'Enabled'", 'Disabled', ONOFF)]).toEqual(['same', 'different']);
    expect(judge("'Contoso \"deep\" scan'", 'Contoso deep scan', options('Contoso deep scan', 'Off'))).toBe('same');
  });
  it('words for on and off, when only one option is meant', () => {
    expect([judge("'Enabled'", 'Yes', options('No', 'Yes')), judge("'Off'", 'Disable', options('Disable', 'Enable')), judge("'True'", 'No', options('No', 'Yes'))]).toEqual(['same', 'same', 'different']);
    expect(judge("'Enabled'", 'On', options('Yes', 'On'))).toBe('manual');
    expect(judge("'Enabled'", 'Block', options('Allow', 'Block'))).toBe('manual');
  });
  it('a leading "Enabled:" or "Yes:" when the rest is an option', () => {
    const o = options('Not allowed', 'Deep scan');
    expect([judge("'Enabled: Deep scan'", 'Deep scan', o), judge("'Yes: Deep scan'", 'Not allowed', o)]).toEqual(['same', 'different']);
  });
  it('an option that starts with the value and then explains it', () => {
    expect(judge("'Audit'", 'Audit. Contoso only writes a log.', options('Off', 'Audit. Contoso only writes a log.'))).toBe('same');
    expect(judge("'Enabled with lock'", '(Enabled with lock) Contoso keeps it on.', options('(Disabled) Contoso.', '(Enabled with lock) Contoso keeps it on.'))).toBe('same');
    expect(judge("'Contoso is off'", 'Contoso is off.', options('Contoso is on.', 'Contoso is off.'))).toBe('same');
    expect(judge("'On with lock...'", 'On with lock. Contoso.', options('Off', 'On with lock. Contoso.'))).toBe('same');
    // Not an explanation but another value, and one start for two options.
    expect(judge("'Block'", 'Block all but Contoso', options('Off', 'Block all but Contoso'))).toBe('manual');
    expect(judge("'Audit'", 'Audit (a)', options('Audit (a)', 'Audit (b)'))).toBe('manual');
  });
  it('either of two values; one that names no option leaves the rest to the user', () => {
    const o = options('A', 'B', 'C');
    expect([judge("'A' or 'B'", 'B', o), judge("'A' or 'B'", 'C', o), judge("'A' or 'Z'", 'A', o), judge("'A' or 'Z'", 'C', o)]).toEqual(['same', 'different', 'same', 'manual']);
  });
  it('success and failure', () => {
    const o = options('Off', 'Success', 'Failure', 'Success+ Failure');
    expect([judge("'Success and Failure'", 'Success+ Failure', o), judge("'Success and Failure'", 'Success', o), judge("'Success'", 'Success+ Failure', o)]).toEqual(['same', 'different', 'different']);
    const include = (configured: string) => judgeTitle({ texts: ['Success'], include: true, limit: null }, { values: [o.find((x) => x.name === configured)!.id] } as Source, { displayName: 'M', options: o } as Setting, []);
    expect([include('Success'), include('Success+ Failure'), include('Failure'), include('Off')]).toEqual(['same', 'same', 'different', 'different']);
  });
  it('"or higher" on an option: the named one is the same, any other is for the user', () => {
    const o = options('Level 1', 'Level 2', 'Level 3');
    expect([judge("'Level 2' or higher", 'Level 2', o), judge("'Level 2' or higher", 'Level 3', o), judge("'Level 2' or higher", 'Level 1', o)]).toEqual(['same', 'manual', 'manual']);
  });
  it('"Enabled: detail" looks at the only sub-setting', () => {
    const size = (value: string) => ({ children: [{ name: 'Size (KB)', value }] });
    expect(judge("'Enabled: 1,024 or greater'", 'Enabled', ONOFF, size('2048'))).toBe('same');
    expect(judge("'Enabled: 1,024 or greater'", 'Enabled', ONOFF, size('512'))).toBe('different');
    expect(judge("'Enabled: 1,024 or greater'", 'Disabled', ONOFF)).toBe('different');
    expect(judge("'Enabled: 1,024 or greater'", 'Enabled', ONOFF)).toBe('manual');
    expect(judge("'Enabled: 5'", 'Enabled', ONOFF, { children: [{ name: 'A', value: '5' }, { name: 'B', value: '5' }] })).toBe('manual');
    expect(judge("'Enabled: Contoso only'", 'Enabled', ONOFF, { children: [{ name: 'Who', value: 'Contoso only', options: options('All', 'Contoso only') }] })).toBe('same');
  });
  it('numbers, as a value or as a limit', () => {
    expect([judge("'24'", '24'), judge("'24'", '23'), judge("'24'", 'abc')]).toEqual(['same', 'different', 'manual']);
    expect([judge("'24 or more'", '30'), judge("'24 or more'", '2'), judge("'5 or fewer'", '5'), judge("'5 or fewer'", '6'), judge("'5' (or less)", '4')]).toEqual(['same', 'different', 'same', 'different', 'same']);
    expect([judge("'5 or fewer, but not 0'", '0'), judge("'5 or fewer, but not 0'", '1')]).toEqual(['different', 'same']);
  });
  it('a unit only when the setting has the same one', () => {
    const name = (n: string) => ({ name: n });
    expect(judge("'16,384 KB or greater'", '32768', undefined, name('Contoso log size (KB)'))).toBe('same');
    expect(judge("'16,384 KB or greater'", '32768', undefined, name('Contoso log size (MB)'))).toBe('manual');
    expect(judge("'16,384 KB or greater'", '32768', undefined, name('Contoso log size'))).toBe('manual');
    expect(judge("'900 or fewer second(s), but not 0'", '600', undefined, name('Contoso wait in seconds'))).toBe('same');
    expect(judge("'15 minutes or less, but not Never (0)'", '0', undefined, name('Contoso wait (minutes)'))).toBe('different');
    expect(judge("'90% or less'", '95', undefined, name('Contoso load (percent)'))).toBe('different');
    expect(judge("'3 weeks or less'", '1', undefined, name('Contoso days'))).toBe('manual');
    expect(judge("'14 or more character(s)'", '8', undefined, name('Contoso length'))).toBe('different');
    expect(judge("'14 or more contosos'", '8', undefined, name('Contoso length'))).toBe('manual');
    expect(judge("'1 more character(s)'", '8', undefined, name('Contoso length'))).toBe('manual');
  });
  it('accounts by name or SID; "No One" is an empty list', () => {
    expect(judge("'Administrators, LOCAL SERVICE'", ['*S-1-5-19', '*S-1-5-32-544'])).toBe('same');
    expect(judge("'Administrators'", ['Users'])).toBe('different');
    expect(judge("'Administrators'", ['Contoso Admins'])).toBe('manual');
    expect(judge("'Administrators, CONTOSO\\Helpers'", ['*S-1-5-32-544'])).toBe('manual');
    expect([judge("'No One'", ['']), judge("'No One'", []), judge("'No One'", ['Guests']), judge("'No One'", ['<x/>'])]).toEqual(['same', 'same', 'different', 'manual']);
    const include = (configured: string[]) => judgeTitle({ texts: ['Guests'], include: true, limit: null }, { values: configured } as Source, { displayName: 'M' } as Setting, []);
    expect([include(['Guests', 'Users']), include(['Users']), include(['Contoso'])]).toEqual(['same', 'different', 'manual']);
  });
  it('an account list stored as two quote characters is empty', () => {
    expect([judge("'No One'", ['""']), judge("'No One'", [' "" ']), judge("'No One'", '""')]).toEqual(['same', 'same', 'same']);
    expect([judge("'No One'", ['""', 'Guests']), judge("'No One'", ['""', 'Contoso Admins'])]).toEqual(['different', 'different']);
    expect([judge("'Administrators'", ['""']), judge("'Administrators, LOCAL SERVICE'", ['""'])]).toEqual(['different', 'different']);
    // Quotes around or in anything else may mean something.
    expect([judge("'No One'", ['"Guests"']), judge("'No One'", ['"'])]).toEqual(['different', 'different']);
    expect(judge("'Administrators'", ['"Administrators"'])).toBe('manual');
  });
  it('quotes in another text keep their label', () => {
    expect([judge("'O:SYG:SYD:(A;;GA;;;SY)'", '"O:SYG:SYD:(A;;GA;;;SY)"'), judge("'Contoso text'", '""'), judge("'5'", '""')]).toEqual(['same', 'manual', 'manual']);
  });
  it('other text: the same, or for the user', () => {
    expect([judge("'Contoso text'", 'contoso text'), judge("'Contoso text'", 'something else'), judge("'Enabled'", '1')]).toEqual(['same', 'manual', 'manual']);
  });
});

describe('titleItems', () => {
  const index = [
    entry('device_mode', 'Contoso Mode'), entry('device_mode_size', 'Size (KB)', 'device_mode'), entry('device_other', 'Contoso Other'), entry('device_other_size', 'Size (KB)', 'device_other'),
    entry('device_both', 'Contoso Both'), entry('user_both', 'Contoso Both (User)'), entry('device_user', 'Contoso: With Colon'), entry('user_only', 'Contoso Mine (User)'),
  ];
  const one = (name: string) => titleItems([rule('0.2', name)], index, CATS)[0];

  it('matches a name without case, spaces and punctuation, and keeps rule id and level', () => {
    expect(one("Ensure 'contoso-mode' is set to 'Enabled'")).toEqual({
      id: 'device_mode', parentId: null, name: 'Contoso Mode', category: ['Contoso'], uri: 'device/contoso/device_mode', recommended: 'Enabled',
      expected: { kind: 'title', value: { texts: ['Enabled'], include: false, limit: null } }, rule: { id: '0.2', level: 'L1' },
    });
    expect(one("Ensure 'Contoso: With Colon' is set to 'Enabled'").id).toBe('device_user');
  });
  it('"Parent: Sub-setting" must match both', () => {
    expect(one("Ensure 'Contoso Mode: Size (KB)' is set to '5'")).toMatchObject({ id: 'device_mode_size', parentId: 'device_mode' });
    expect(one("Ensure 'Contoso Both: Size (KB)' is set to '5'")).toMatchObject({ id: '', expected: null });
  });
  it('a name of several settings, also of a device and a user setting, is for the user', () => {
    expect(one("Ensure 'Size (KB)' is set to '5'")).toMatchObject({ id: '', candidates: ['device_mode_size', 'device_other_size'], expected: null, name: 'Size (KB)', category: ['Several matching Intune settings'] });
    expect(one("Ensure 'Contoso Both' is set to 'Enabled'").candidates).toEqual(['device_both', 'user_both']);
    expect(one("Ensure 'Contoso Mine' is set to 'Enabled'").id).toBe('user_only');
  });
  it('a name that matches nothing, like a Windows service, or a broken title', () => {
    expect(one("Ensure 'Contoso Service' is set to 'Disabled'")).toMatchObject({ id: '', candidates: [], category: ['No matching Intune setting'], name: 'Contoso Service', recommended: 'Disabled' });
    expect(one("Ensure Contoso' is set to 'Disabled'")).toMatchObject({ id: '', name: "Ensure Contoso' is set to 'Disabled'" });
  });
  it('words a recommended value', () => {
    const text = (t: string) => one(`Ensure 'Contoso Mode' ${t}`).recommended;
    expect([text("is set to 'A' or 'B'"), text("is set to include 'A'"), text("is set to 'A' or higher"), text("is set to '5' (or less)"), text('is configured')]).toEqual(['A or B', 'include A', 'A or higher', '5 or less', '']);
  });

  const setting = (definitionId: string, value: string, patch: Partial<Setting> = {}): Setting => ({
    key: `./${definitionId}`, parentKey: null, scope: 'device', displayName: definitionId, categoryPath: ['Contoso'], outcome: 'Single', reported: 'Succeeded', effectiveValue: value, definitionId, options: options('Disabled', 'Enabled'),
    sources: [{ profileId: 'p', profileName: 'P', profileType: 'SettingsCatalog', resolution: 'Applies', resolutionGap: false, via: [], displayValue: value, rawValue: value, values: [value], reported: [], reportedSummary: 'Succeeded' }], ...patch,
  });
  it('a recommendation without a single matching setting has no scope; one with a setting keeps it', () => {
    const items = titleItems([
      rule('0.1', "Ensure 'Contoso Mode' is set to 'Enabled'"), rule('0.2', "Ensure 'Contoso Mine' is set to 'Enabled'"),
      rule('0.3', "Ensure 'Size (KB)' is set to '5'"), rule('0.4', "Ensure 'Contoso Both' is set to 'Enabled'"), rule('0.5', "Ensure 'Contoso Service' is set to 'Disabled'"),
    ], index, CATS);
    expect(compareWithTemplate([], items, true).rows.map((r) => [r.baseline?.rules?.[0].id, r.scope])).toEqual([['0.1', 'device'], ['0.2', 'user'], ['0.3', ''], ['0.4', ''], ['0.5', '']]);
    // A profile sets one of several: that is a setting of the device, with its own scope.
    expect(compareWithTemplate([setting('user_both', 'o1', { scope: 'user' })], items, true).settings[0].scope).toBe('user');
  });
  it('compares: matched, not set, several and none', () => {
    const items = titleItems([
      rule('0.1', "Ensure 'Contoso Mode' is set to 'Enabled'"), rule('0.2', "Ensure 'Contoso Other' is set to 'Enabled'", 'L2'),
      rule('0.3', "Ensure 'Contoso Both' is set to 'Enabled'"), rule('1.4', "Ensure 'Contoso Service' is set to 'Disabled'", 'BL'),
    ], index, CATS);
    const c = compareWithTemplate([setting('device_mode', 'o1')], items, true);
    expect(c.settings[0].baseline).toEqual({ label: 'same', recommended: 'Enabled', sources: ['same'], rules: [{ id: '0.1', level: 'L1' }] });
    expect(c.rows.map((r) => [r.displayName, r.baseline?.label, r.baseline?.rules, r.definitionId])).toEqual([
      ['Contoso Other', 'notSet', [{ id: '0.2', level: 'L2' }], 'device_other'], ['Contoso Both', 'manual', [{ id: '0.3', level: 'L1' }], undefined], ['Contoso Service', 'manual', [{ id: '1.4', level: 'BL' }], undefined],
    ]);
    expect(c.counts).toEqual({ same: 1, different: 0, notSet: 1, manual: 2 });
    // The setting the name may mean is marked instead of a row of its own.
    const both = compareWithTemplate([setting('device_both', 'o1')], items, true);
    expect([both.settings[0].baseline?.label, both.rows.map((r) => r.displayName)]).toEqual(['manual', ['Contoso Mode', 'Contoso Other', 'Contoso Service']]);
  });
  it('several recommendations for one setting are one row; one that differs decides', () => {
    const items = titleItems([rule('0.1', "Ensure 'Contoso Mode' is set to 'Enabled'"), rule('0.2', "Ensure 'Contoso Mode' is set to 'Disabled'", 'L2')], index, CATS);
    expect(compareWithTemplate([setting('device_mode', 'o1')], items, true).settings[0].baseline).toEqual({ label: 'different', recommended: 'Enabled; Disabled', sources: ['different'], rules: [{ id: '0.1', level: 'L1' }, { id: '0.2', level: 'L2' }] });
    expect(compareWithTemplate([], items, true)).toMatchObject({ rows: [{ displayName: 'Contoso Mode', baseline: { label: 'notSet', recommended: 'Enabled; Disabled' } }], counts: { notSet: 1 } });
  });
  it('"Enabled: detail" reads the sub-setting of the same profile', () => {
    const items = titleItems([rule('0.1', "Ensure 'Contoso Mode' is set to 'Enabled: 10 or more'")], index, CATS);
    const parent = setting('device_mode', 'o1');
    const child = (value: string) => setting('device_mode_size', value, { parentKey: parent.key, options: undefined });
    const label = (value: string) => compareWithTemplate([parent, child(value)], items, true).settings[0].baseline?.label;
    expect([label('20'), label('5'), label('***')]).toEqual(['same', 'different', 'manual']);
  });
});
