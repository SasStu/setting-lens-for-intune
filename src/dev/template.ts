import { baselineItems, type BaselineItem, type SettingTemplate } from '../core/baseline';
import type { BaselineTemplate } from '../collect/baselines';
import { titleItems } from '../core/title';
import { ZERO_GUID } from '../core/constants';
import { settingIdHash } from '../core/hash';
import type { CatalogSetting, Category, Raw, SettingDefinition } from '../core/types';
import { choice as set, FX, group, reportRow, simple, T, target } from './builders';

/** An invented baseline for the fixture device: every label shows once or more. Its settings are the fixture's own plus made-up ones. */
export const fixtureTemplate: BaselineTemplate = { id: 't-contoso', name: 'Contoso template for Windows', version: 'Version 2', settings: 6 };

const def = (id: string, displayName: string, categoryId: string, options: string[] = []): SettingDefinition => ({
  id, displayName, categoryId, ...(options.length > 0 ? { options: options.map((name, i) => ({ itemId: `${id}_${i}`, displayName: name, optionValue: { value: i } })) } : {}),
});
const choice = (d: SettingDefinition, option: number | null, children: object[] = []) => ({
  '@odata.type': `${T}ChoiceSettingInstanceTemplate`, settingDefinitionId: d.id,
  choiceSettingValueTemplate: { defaultValue: option === null ? null : { settingDefinitionOptionId: `${d.id}_${option}`, children } },
});
const number = (d: SettingDefinition, constantValue: number) => ({
  '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: d.id, simpleSettingValueTemplate: { defaultValue: { constantValue } },
});
const D = {
  archive: def(FX.allowArchive, 'Allow Archive Scanning', 'c-def', ['Not allowed', 'Allowed']),
  encryption: def(FX.requireEncryption, 'Require Device Encryption', 'c-bit', ['Disabled', 'Enabled']),
  bits: def(FX.bitsStart, 'Bandwidth Throttling Start Time', 'c-bits'),
  url: def(FX.edgeUrl, 'Startup page URL', 'c-edge-start'),
  epm: def(FX.epm, 'Endpoint Privilege Management', 'c-epm', ['Disabled', 'Enabled']),
  cloud: def('device_contoso_cloudcheck', 'Contoso Cloud Check', 'c-def', ['Off', 'On']),
  wait: def('device_contoso_cloudcheck_wait', 'Wait in seconds', 'c-def'),
  notice: def('device_contoso_notice', 'Contoso Sign-in Notice', 'c-contoso', ['Off', 'On']),
};
const item = (settingInstanceTemplate: object, ...settingDefinitions: SettingDefinition[]) => ({ settingInstanceTemplate, settingDefinitions }) as SettingTemplate;

export const fixtureTemplateItems = (categories: Record<string, Category>): BaselineItem[] => baselineItems([
  item(choice(D.archive, 1), D.archive),
  item(choice(D.encryption, 1), D.encryption),
  item(number(D.bits, 9), D.bits),
  item({ '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: D.url.id, simpleSettingValueTemplate: { defaultValue: null } }, D.url),
  item(choice(D.cloud, 1, [number(D.wait, 50)]), D.cloud, D.wait),
  item(choice(D.notice, 1), D.notice),
], { ...categories, 'c-contoso': { id: 'c-contoso', displayName: 'Contoso', parentCategoryId: null } });

/** An invented audit template with titles in the form the audit templates use. No title here may be a real one. */
export const auditTemplate: BaselineTemplate = { id: 't-audit', name: 'Contoso audit template', version: 'Version 1', settings: 6, audit: true };
const entry = (d: SettingDefinition) => ({ id: d.id, displayName: d.displayName ?? null, rootDefinitionId: d.id, categoryId: d.categoryId ?? null });
export const auditTemplateItems = (categories: Record<string, Category>): BaselineItem[] => titleItems([
  { id: '0.1', level: 'L1', name: "Ensure 'Allow Archive Scanning' is set to 'Allowed'" },
  { id: '0.2', level: 'BL', name: "Ensure 'Endpoint Privilege Management' is set to 'Enabled'" },
  { id: '2.1', level: 'L1', name: "Ensure 'Bandwidth Throttling Start Time' is set to '7 or fewer'" },
  { id: '2.2', level: 'L1', name: "Ensure 'Contoso Cloud Check' is set to 'On'" },
  { id: '3.1', level: 'L2', name: "Ensure 'Startup page URL' is configured" },
  { id: '5.1', level: 'L2', name: "Ensure 'Contoso Spooler Service' is set to 'Disabled'" },
], [D.archive, D.epm, D.bits, D.cloud, D.url].map(entry), categories);

/**
 * The template comparison in docs/examples (scripts/examples.mjs): a larger invented template and the profiles that go with
 * it. Names, values and recommendations are made up and are nobody's advice. The preview page and the other tests do not use it.
 */
interface Example { d: SettingDefinition; /** What the template recommends: an option, a number, or null for no value. */ wants: number | null; /** What the profile sets; left out when none does. */ has?: number | string; child?: Example }
const onOff = (id: string, name: string, category: string, wants: number, has?: number, child?: Example): Example =>
  ({ d: def(`device_contoso_${id}`, name, category, ['Off', 'On']), wants, has, child });
const allowed = (id: string, name: string, category: string, wants: number, has?: number): Example =>
  ({ d: def(`device_contoso_${id}`, name, category, ['Not allowed', 'Allowed']), wants, has });
const value = (id: string, name: string, category: string, wants: number | null, has?: number | string): Example =>
  ({ d: def(`device_contoso_${id}`, name, category), wants, has });
const usbWrite = onOff('usb_write', 'Block copying to USB drives', 'x-usb', 1, 1);
const lockNotices = allowed('lock_notices', 'Allow notifications on the lock screen', 'x-lock', 0, 0);
const EXAMPLES: Example[] = [
  onOff('signin_notice', 'Show a notice before sign-in', 'x-signin', 1, 1),
  value('signin_text', 'Text of the sign-in notice', 'x-signin', null, 'This device belongs to Contoso.'),
  onOff('signin_hide', 'Hide the name of the last user', 'x-signin', 1, 1),
  value('signin_tries', 'Wrong passwords before a pause', 'x-signin', 7, 12),
  onOff('lock_idle', 'Lock the screen when idle', 'x-lock', 1, 1, value('lock_idle_minutes', 'Idle time in minutes', 'x-lock', 12, 20)),
  lockNotices,
  onOff('net_inbound', 'Block unknown inbound connections', 'x-net', 1, 1),
  onOff('net_log', 'Write a connection log', 'x-net', 1, undefined, value('net_log_size', 'Size of the connection log in MB', 'x-net', 24)),
  onOff('net_office', 'Connect to the office network at sign-in', 'x-net', 1, 1),
  onOff('net_old', 'Share files with older devices', 'x-net', 0, 0),
  usbWrite,
  onOff('usb_scan', 'Scan USB drives when they are connected', 'x-usb', 1),
  allowed('web_passwords', 'Allow saving passwords in the browser', 'x-web', 0, 0),
  onOff('web_downloads', 'Warn before unusual downloads', 'x-web', 1, 1),
  allowed('print_home', 'Allow printers outside the office', 'x-print', 0, 0),
  onOff('log_signin', 'Record sign-ins', 'x-log', 1, 1),
  onOff('log_changes', 'Record changes to settings', 'x-log', 1, 1),
  value('log_size', 'Size of the event log in MB', 'x-log', 96, 48),
  onOff('log_keep', 'Keep old events when the log is full', 'x-log', 1),
  allowed('help_remote', 'Allow unsolicited remote help', 'x-help', 0, 0),
];
const EXAMPLE_CATEGORIES: Record<string, string> = {
  'x-signin': 'Sign-in', 'x-lock': 'Lock screen', 'x-net': 'Network', 'x-usb': 'USB drives', 'x-web': 'Browser', 'x-print': 'Printing', 'x-log': 'Event log', 'x-help': 'Remote help',
};
const wanted = ({ d, wants, child }: Example): object => {
  if (d.options) return choice(d, wants, child ? [wanted(child)] : []);
  return wants === null ? { '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: d.id, simpleSettingValueTemplate: { defaultValue: null } } : number(d, wants);
};
const definitions = (e: Example): SettingDefinition[] => [e.d, ...(e.child ? definitions(e.child) : [])];
const instance = ({ d, has, child }: Example): CatalogSetting['settingInstance'] =>
  (d.options ? set(d, `${d.id}_${has}`, child ? [instance(child)] : []) : simple(d, has, typeof has === 'number' ? 'IntegerSettingValue' : 'StringSettingValue'));
const configured = (list: Example[]): CatalogSetting[] => list.map((e) => ({ settingInstance: instance(e), settingDefinitions: definitions(e) }));

const exampleSettings: SettingTemplate[] = [
  item(choice(D.archive, 1), D.archive),
  item({ '@odata.type': `${T}SimpleSettingInstanceTemplate`, settingDefinitionId: D.url.id, simpleSettingValueTemplate: { defaultValue: null } }, D.url),
  ...EXAMPLES.map((e) => item(wanted(e), ...definitions(e))),
];
export const exampleTemplate: BaselineTemplate = { id: 't-example', name: 'Contoso example template for Windows', version: 'Version 1', settings: exampleSettings.length };
export const exampleTemplateItems = (categories: Record<string, Category>): BaselineItem[] => baselineItems(exampleSettings, categories);

/** The fixture device with two more profiles, which set most of the example template's settings. */
export async function exampleRaw(raw: Raw): Promise<Raw> {
  const main = EXAMPLES.filter((e) => e.has !== undefined);
  const status = async (e: Example) => ({ SettingId: await settingIdHash(e.d.id), SettingStatus: 2, ErrorCode: 0, UserId: ZERO_GUID });
  const profile = { platforms: 'windows10', technologies: 'mdm', lastModifiedDateTime: '2026-11-14T00:00:00Z' };
  return {
    ...raw,
    catalogPolicies: [
      ...raw.catalogPolicies,
      { ...profile, id: 'p-ex', name: 'Contoso Windows settings', assignments: [group('g-dev')], settings: configured(main) },
      { ...profile, id: 'p-ex2', name: 'Contoso lock screen', assignments: [target('allDevicesAssignmentTarget')], settings: configured([lockNotices]) },
    ],
    categories: { ...raw.categories, ...Object.fromEntries(Object.entries(EXAMPLE_CATEGORIES).map(([id, displayName]) => [id, { id, displayName, parentCategoryId: ZERO_GUID }])) },
    policyReport: [...raw.policyReport, reportRow('p-ex', 'Contoso Windows settings', 2), reportRow('p-ex2', 'Contoso lock screen', 2)],
    // One setting has no status of its own: "Not reported".
    settingReports: { ...raw.settingReports, 'p-ex': await Promise.all(main.filter((e) => e !== usbWrite).map(status)), 'p-ex2': [await status(lockNotices)] },
  };
}
