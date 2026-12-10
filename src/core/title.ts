import { accountSid, optionIds, type BaselineItem } from './baseline';
import { categoryPath } from './categories';
import { normalizeUri } from './legacy';
import { ZERO_GUID } from './constants';
import type { BaselineLabel, Category, Setting, SettingOption, Source } from './types';

/**
 * An audit template has no setting ids and no values, only recommendations with a title: "Ensure 'X' is set to 'Y'".
 * The rules below read that form and nothing else. There is no table of titles, names or values here: what the rules do
 * not cover, or what could mean two things, is for the user to compare.
 */
export interface AuditRule { id: string; level: string; name: string }
/** What is needed of every Windows setting to find the one a title names. */
export interface IndexEntry { id: string; displayName: string | null; rootDefinitionId: string | null; categoryId: string | null; baseUri?: string | null; offsetUri?: string | null }
export interface TitleValue {
  /** Any of these is right. */
  texts: string[];
  /** "to include 'X'": more than X is right too. */
  include: boolean;
  /** "or higher", "(or less)" after the value. */
  limit: 'min' | 'max' | null;
}

const TITLE = /^(?:\([^)]*\)\s*)?Ensure '(.+?)' (is set to include|is set to|to include) '(.+)'(.*)$/;
const NAME_ONLY = /^(?:\([^)]*\)\s*)?(?:Ensure|Configure) '(.+?)'(?: is .*| to .*|\s*)$/;
const TAIL: Record<string, TitleValue['limit']> = {
  '': null, 'or higher': 'min', 'or greater': 'min', 'or more': 'min', 'or lower': 'max', 'or less': 'max', 'or fewer': 'max',
};

/** The setting's name and value in a title; null for what the form does not give. */
export function parseTitle(title: string): { name: string | null; value: TitleValue | null } {
  const t = title.trim();
  const m = TITLE.exec(t);
  if (!m) return { name: NAME_ONLY.exec(t)?.[1] ?? null, value: null };
  const tail = m[4].trim().toLowerCase().replace(/^\((.*)\)$/, '$1');
  const value = Object.hasOwn(TAIL, tail) ? { texts: m[3].split(/' or '/i), include: m[2].includes('include'), limit: TAIL[tail] } : null;
  return { name: m[1], value };
}
const valueText = (v: TitleValue | null) =>
  (v ? `${v.include ? 'include ' : ''}${v.texts.join(' or ')}${v.limit === 'min' ? ' or higher' : v.limit === 'max' ? ' or less' : ''}` : '');

const compact = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** A user setting carries "(User)" in its name; a title does not say which of the two it means. */
const nameOf = (d: IndexEntry) => compact((d.displayName ?? '').replace(/\s*\(user\)\s*$/i, ''));
const NO_SETTING = 'No matching Intune setting';
const SEVERAL = 'Several matching Intune settings';

/** The recommendations of an audit template as the same neutral list a Microsoft baseline gives. */
export function titleItems(rules: AuditRule[], index: IndexEntry[], categories: Record<string, Category>): BaselineItem[] {
  const byName = new Map<string, IndexEntry[]>();
  for (const d of index) if (nameOf(d)) byName.set(nameOf(d), [...(byName.get(nameOf(d)) ?? []), d]);
  const find = (name: string): IndexEntry[] => {
    const whole = byName.get(compact(name)) ?? [];
    if (whole.length > 0) return whole;
    // "Parent: Sub-setting": the sub-setting must belong to a setting with the parent's name.
    for (let i = name.indexOf(': '); i > 0; i = name.indexOf(': ', i + 1)) {
      const parents = new Set((byName.get(compact(name.slice(0, i))) ?? []).map((d) => d.id));
      const subs = (byName.get(compact(name.slice(i + 2))) ?? []).filter((d) => d.rootDefinitionId !== null && d.rootDefinitionId !== d.id && parents.has(d.rootDefinitionId));
      if (subs.length > 0) return subs;
    }
    return [];
  };
  return rules.map((r): BaselineItem => {
    const { name, value } = parseTitle(r.name);
    const hits = name ? find(name) : [];
    const rule = { id: r.id, level: r.level };
    const recommended = valueText(value);
    if (hits.length !== 1) return { id: '', candidates: hits.map((d) => d.id), parentId: null, name: name ?? r.name, category: [hits.length > 0 ? SEVERAL : NO_SETTING], recommended, expected: null, rule };
    const [d] = hits;
    return {
      id: d.id, parentId: d.rootDefinitionId && d.rootDefinitionId !== d.id ? d.rootDefinitionId : null, name: d.displayName ?? d.id, category: categoryPath(d.categoryId ?? ZERO_GUID, categories),
      ...(d.baseUri && d.offsetUri ? { uri: normalizeUri(d.baseUri + d.offsetUri) } : {}),
      recommended, expected: value ? { kind: 'title', value } : null, rule,
    };
  });
}

const ON = new Set(['enabled', 'enable', 'yes', 'true', 'on']);
const OFF = new Set(['disabled', 'disable', 'no', 'false', 'off']);
const plainText = (s: string) => s.toLowerCase().replace(/['"‘’“”]/g, '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
/** The parts of "Success and Failure" or "Success+ Failure", sorted; null for any other text. */
const auditParts = (s: string): string[] | null => {
  const parts = plainText(s).split(/\s*\+\s*|\s+and\s+|\s*,\s*/);
  return parts.every((p) => p === 'success' || p === 'failure') ? [...new Set(parts)].sort() : null;
};
const only = (hits: SettingOption[]) => (hits.length === 1 ? hits[0] : null);

/** The one option a text names, or null. */
function optionFor(text: string, options: SettingOption[]): SettingOption | null {
  const t = plainText(text);
  const same = options.filter((o) => plainText(o.name) === t);
  if (same.length > 0) return only(same);
  const parts = auditParts(text);
  if (parts) return only(options.filter((o) => auditParts(o.name)?.join() === parts.join()));
  const words = ON.has(t) ? ON : OFF.has(t) ? OFF : null;
  const worded = words ? options.filter((o) => words.has(plainText(o.name))) : [];
  if (worded.length > 0) return only(worded);
  // "Audit. It only writes a log." or "(Audit) It only ...": the option's name, then its explanation.
  return only(options.filter((o) => {
    const n = plainText(o.name);
    return n.startsWith(`(${t})`) || (n.startsWith(t) && /^(\s*\(|[.;]\s)/.test(n.slice(t.length)));
  }));
}

/** Units that have more than one size: the number only means something when the setting counts in the same one. */
const SCALES: Record<string, RegExp> = {
  bytes: /\bbytes?\b/, kb: /\bkbs?\b|kilobyte/, mb: /\bmbs?\b|megabyte/, gb: /\bgbs?\b|gigabyte/, milliseconds: /\bms\b|millisecond/, seconds: /\bsec(ond)?s?\b/, minutes: /\bmin(ute)?s?\b/,
  hours: /\bhours?\b/, days: /\bdays?\b/, weeks: /\bweeks?\b/, months: /\bmonths?\b/, years: /\byears?\b/, percent: /%|\bpercent(age)?\b/,
};
const scalesIn = (s: string) => Object.keys(SCALES).filter((k) => SCALES[k].test(s.toLowerCase().replace(/\(s\)/g, 's')));
/** Things that are simply counted. */
const COUNTED = /^((invalid )?logon |logon )?(characters?|passwords?|attempts?|logons?)$/;
const AMOUNT = /^(\d{1,3}(?:,\d{3})+|\d+)\s*(%|[a-z][a-z() ]*?)??\s*(?:or (fewer|less|lower|more|greater|higher)(?:\s+([a-z][a-z() ]*?))?)?(,? but not (?:never )?\(?0\)?)?$/i;

/** A number, or a limit; null when it is not one, 'unclear' when its unit is not known to be the setting's. */
function amount(text: string, limit: TitleValue['limit'], settingName: string): ((v: number) => boolean) | 'unclear' | null {
  const m = AMOUNT.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  for (const unit of [m[2], m[4]].filter((x): x is string => !!x)) {
    const scale = scalesIn(unit);
    if (scale.length === 0 ? !COUNTED.test(unit.toLowerCase().replace(/\(s\)/g, 's').trim()) : scalesIn(settingName).join() !== scale.join()) return 'unclear';
  }
  const at = m[3] ? (/fewer|less|lower/i.test(m[3]) ? 'max' : 'min') : limit;
  return (v) => !(m[5] && v === 0) && (at === 'max' ? v <= n : at === 'min' ? v >= n : v === n);
}

const verdict = (same: boolean): BaselineLabel => (same ? 'same' : 'different');
export interface Child { source: Source; setting: Setting }

function judgeText(text: string, v: TitleValue, source: Source, setting: Setting, children: Child[]): BaselineLabel {
  if (source.values?.includes('***') || source.rawValue === '***') return 'manual';
  if (setting.options) {
    const ids = optionIds(source, setting);
    const chosen = ids?.length === 1 ? setting.options.find((o) => o.id === ids[0]) : undefined;
    if (!chosen) return 'manual';
    if (v.include) {
      const wanted = auditParts(text);
      // An option list with the wanted part: "Off" then is a known option without it.
      if (!wanted || !setting.options.some((o) => wanted.every((p) => auditParts(o.name)?.includes(p)))) return 'manual';
      return verdict(wanted.every((p) => auditParts(chosen.name)?.includes(p)));
    }
    const lead = /^(?:enabled|yes)\s*:\s*(.+)$/i.exec(text.trim());
    const named = optionFor(text, setting.options) ?? (lead ? optionFor(lead[1], setting.options) : null);
    if (named) return named.id === chosen.id ? 'same' : v.limit ? 'manual' : 'different';
    // "Enabled: detail": the setting is on and its only sub-setting has the detail as its value.
    const on = lead ? optionFor('Enabled', setting.options) : null;
    if (!on) return 'manual';
    if (on.id !== chosen.id) return 'different';
    return children.length === 1 ? judgeText(lead![1], v, children[0].source, children[0].setting, []) : 'manual';
  }
  // A value of a setting without options: a number, accounts or text.
  const values = (source.values ?? [source.rawValue]).map((x) => x.trim()).filter((x) => x !== '');
  if (values.some((x) => x.includes('<'))) return 'manual';
  const wanted = plainText(text) === 'no one' ? [] : text.split(',').map((x) => accountSid(x));
  if (!wanted.includes(null)) {
    // Intune can store an empty list as one entry of two quote characters.
    const accounts = values.filter((x) => x !== '""');
    const have = accounts.map(accountSid);
    const all = wanted.every((w) => have.includes(w));
    if (v.include ? all : wanted.length === 0 && accounts.length > 0) return v.include ? 'same' : 'different';
    return have.includes(null) ? 'manual' : verdict(all && (v.include || new Set(have).size === new Set(wanted).size));
  }
  if (v.include || values.length !== 1) return 'manual';
  const fits = amount(text, v.limit, setting.displayName);
  if (fits === 'unclear') return 'manual';
  if (fits) return /^\d+$/.test(values[0]) ? verdict(fits(Number(values[0]))) : 'manual';
  return plainText(values[0]) === plainText(text) && !v.limit ? 'same' : 'manual';
}

/** How a configured value compares with the value of a title. `children`: the sub-settings the same profile sets. */
export function judgeTitle(v: TitleValue, source: Source, setting: Setting, children: Child[]): BaselineLabel {
  const each = v.texts.map((t) => judgeText(t, v, source, setting, children));
  return each.includes('same') ? 'same' : each.every((x) => x === 'different') ? 'different' : 'manual';
}
