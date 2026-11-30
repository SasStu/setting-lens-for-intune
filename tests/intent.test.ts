import { describe, expect, it } from 'vitest';
import { intentRows } from '../src/core/intent';
import { INTENT_ROOT } from '../src/core/constants';

const EP = 'deviceConfiguration--windows10EndpointProtectionConfiguration';
const templates = {
  't-1': { id: 't-1', displayName: 'Application control', definitions: { [`${EP}_smartScreenEnableInShell`]: { displayName: 'SmartScreen in the shell', category: 'Microsoft Defender Application Control' } } },
};

describe('intentRows', () => {
  it('names settings from the template, keeps explicit false and skips unset values', () => {
    const rows = intentRows({ id: 'i-1', displayName: 'App control', templateId: 't-1', settings: [
      { definitionId: `${EP}_smartScreenEnableInShell`, valueJson: 'true' },
      { definitionId: `${EP}_appLockerApplicationControl`, valueJson: '"notConfigured"' },
      { definitionId: `${EP}_smartScreenBlockOverrideForFiles`, valueJson: 'false' },
      { definitionId: 'deviceConfiguration--x_wdacRules', valueJson: '[{"name":"r1"}]' },
      { definitionId: 'deviceConfiguration--x_enrollmentToken', valueJson: '"not-a-real-token"' },
      { definitionId: 'deviceConfiguration--x_empty', valueJson: null },
    ] }, templates);
    expect(rows.map((r) => [r.key, r.displayName, r.categoryPath, r.displayValue])).toEqual([
      [`intent:${EP}_smartScreenEnableInShell`, 'SmartScreen in the shell', [INTENT_ROOT, 'Application control', 'Microsoft Defender Application Control'], 'true'],
      [`intent:${EP}_smartScreenBlockOverrideForFiles`, 'Smart screen block override for files', [INTENT_ROOT, 'Application control'], 'false'],
      ['intent:deviceConfiguration--x_wdacRules', 'Wdac rules', [INTENT_ROOT, 'Application control'], '[{"name":"r1"}]'],
      ['intent:deviceConfiguration--x_enrollmentToken', 'Enrollment token', [INTENT_ROOT, 'Application control'], '***'],
    ]);
  });

  it('falls back to a generic branch without a template', () => {
    expect(intentRows({ id: 'i-2', displayName: 'X', settings: [{ definitionId: 'a_b', valueJson: '1' }] }, {})[0].categoryPath).toEqual([INTENT_ROOT, 'Unknown template']);
  });
});
