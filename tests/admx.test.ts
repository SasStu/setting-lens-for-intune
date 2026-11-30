import { describe, expect, it } from 'vitest';
import { admxRows } from '../src/core/admx';
import { ADMX_ROOT } from '../src/core/constants';

describe('admxRows', () => {
  it('builds key, scope, category and value text', () => {
    const [row] = admxRows([{
      enabled: true,
      definition: { id: 'd-1', displayName: 'Configure the home page URL', classType: 'machine', categoryPath: '\\Microsoft Edge\\Startup' },
      presentationValues: [{ value: 'https://intranet.contoso.test', presentation: { label: 'Home page URL' } }],
    }]);
    expect(row).toEqual({
      key: 'admx:device:d-1', parentKey: null, definitionId: 'd-1', settingIdHash: 'd-1', scope: 'device',
      displayName: 'Configure the home page URL', categoryPath: [ADMX_ROOT, 'Microsoft Edge', 'Startup'],
      displayValue: 'Enabled; Home page URL=https://intranet.contoso.test', rawValue: 'Enabled; Home page URL=https://intranet.contoso.test',
    });
  });
  it('handles user class, disabled, lists and missing labels', () => {
    const [row] = admxRows([{
      enabled: false,
      definition: { id: 'd-2', displayName: 'Blocked sites', classType: 'user', categoryPath: '\\Contoso' },
      presentationValues: [{ values: [{ name: '1', value: 'a.contoso.test' }, { name: '2', value: 'b.contoso.test' }] }, { value: 3 }],
    }]);
    expect(row.key).toBe('admx:user:d-2');
    expect(row.scope).toBe('user');
    expect(row.displayValue).toBe('Disabled; Value=1=a.contoso.test,2=b.contoso.test; Value=3');
  });
  it('skips values without a definition', () => expect(admxRows([{ enabled: true, definition: null }])).toEqual([]));
});
