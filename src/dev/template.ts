import { baselineItems, type BaselineItem, type SettingTemplate } from '../core/baseline';
import type { BaselineTemplate } from '../collect/baselines';
import { titleItems } from '../core/title';
import type { Category, SettingDefinition } from '../core/types';
import { FX, T } from './builders';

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
