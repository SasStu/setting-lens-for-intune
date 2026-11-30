import { describe, expect, it } from 'vitest';
import { label, propertyRows, propertySettingRows } from '../src/core/generic';

describe('label', () => {
  it('turns property names into labels', () => {
    expect(label('passwordMinimumLength')).toBe('Password minimum length');
    expect(label('requireVPNConnection')).toBe('Require VPN connection');
    expect(label('windows11FutureThingConfiguration')).toBe('Windows11 future thing configuration');
  });
});

describe('propertyRows', () => {
  it('skips metadata and unset values, flattens nesting and masks secrets', () => {
    const rows = propertyRows({
      '@odata.type': '#microsoft.graph.windowsWifiConfiguration', id: 'x', displayName: 'Wi-Fi', version: 3, roleScopeTagIds: ['0'], supportsScopeTags: true,
      deviceManagementApplicabilityRuleOsEdition: null, ssid: 'CONTOSO-TEST', connectAutomatically: false, proxySetting: 'notConfigured',
      meteredConnectionLimit: 'unrestricted', preSharedKey: 'not-a-real-psk', retries: 0, dnsSuffixes: ['contoso.test', 'corp.contoso.test'], emptyList: [],
      installationSchedule: { '@odata.type': '#microsoft.graph.windowsUpdateActiveHoursInstall', activeHoursStart: '08:00:00', activeHoursEnd: null },
      rules: [{ name: 'a' }, { name: 'b' }],
    });
    expect(rows).toEqual([
      { path: 'ssid', labels: ['Ssid'], value: 'CONTOSO-TEST' },
      { path: 'meteredConnectionLimit', labels: ['Metered connection limit'], value: 'unrestricted' },
      { path: 'preSharedKey', labels: ['Pre shared key'], value: '***' },
      { path: 'retries', labels: ['Retries'], value: '0' },
      { path: 'dnsSuffixes', labels: ['Dns suffixes'], value: 'contoso.test; corp.contoso.test' },
      { path: 'installationSchedule.activeHoursStart', labels: ['Installation schedule', 'Active hours start'], value: '08:00:00' },
      { path: 'rules[0].name', labels: ['Rules 1', 'Name'], value: 'a' },
      { path: 'rules[1].name', labels: ['Rules 2', 'Name'], value: 'b' },
    ]);
  });

  it('builds setting rows under a key prefix and category path', () => {
    expect(propertySettingRows({ futureSetting: 'on', kind: 'Feature updates', collection: '/x' }, 'legacy:t', ['Root', 'Branch'])).toEqual([{
      key: 'legacy:t:futureSetting', parentKey: null, definitionId: 'futureSetting', settingIdHash: 'futuresetting', scope: 'device',
      displayName: 'Future setting', categoryPath: ['Root', 'Branch'], displayValue: 'on', rawValue: 'on',
    }]);
  });
});
