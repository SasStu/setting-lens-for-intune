import { ZERO_GUID } from '../core/constants';
import type { Assignment, SettingDefinition, SettingInstance } from '../core/types';

/** Helpers for the synthetic fixtures (contoso.test, made-up ids). */
export const T = '#microsoft.graph.deviceManagementConfiguration';
export const FX = {
  deviceId: '11111111-1111-4111-8111-111111111111',
  allowArchive: 'device_vendor_msft_policy_config_defender_allowarchivescanning',
  requireEncryption: 'device_vendor_msft_bitlocker_requiredeviceencryption',
  recoveryKey: 'device_vendor_msft_bitlocker_recoverykey',
  bitsStart: 'device_vendor_msft_policy_config_bits_bandwidththrottlingstarttime',
  edgeGroup: 'user_vendor_msft_policy_config_edge_startup',
  edgeUrl: 'user_vendor_msft_policy_config_edge_startup_url',
  admxHome: 'b6f3a1c2-0000-4000-8000-000000000001',
  epm: 'device_vendor_msft_policy_config_privilegemanagement_enableepm',
} as const;

export const choice = (d: SettingDefinition, value: string, children: SettingInstance[] = []): SettingInstance =>
  ({ '@odata.type': `${T}ChoiceSettingInstance`, settingDefinitionId: d.id, choiceSettingValue: { value, children } });
export const simple = (d: SettingDefinition, value: unknown, valueType = 'StringSettingValue'): SettingInstance =>
  ({ '@odata.type': `${T}SimpleSettingInstance`, settingDefinitionId: d.id, simpleSettingValue: { '@odata.type': `${T}${valueType}`, value } });
export const target = (type: string, extra: Record<string, string> = {}): Assignment => ({ target: { '@odata.type': `#microsoft.graph.${type}`, ...extra } });
export const group = (id: string) => target('groupAssignmentTarget', { groupId: id });
export const reportRow = (policyId: string, name: string, status: number, baseType = 'DeviceManagementConfigurationPolicy', upn = '', userId = ZERO_GUID) => ({
  IntuneDeviceId: FX.deviceId, PolicyBaseTypeName: baseType, PolicyId: policyId, PolicyName: name, PolicyStatus: status,
  UPN: upn, UserId: userId, PspdpuLastModifiedTimeUtc: '2026-11-24T07:55:00Z', UnifiedPolicyType: 'x',
});
