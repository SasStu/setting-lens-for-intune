import { describe, expect, it } from 'vitest';
import { filterItems } from '../../src/assign/filter';
import { makeItem } from '../../src/assign/context';

const item = (name: string, reported: boolean, tone: 'ok' | 'err' = 'ok') =>
  makeItem('apps', { id: name, name, typeLabel: 'Win32 app' }, { resolution: 'Applies', reason: 'Assigned.', via: ["Group 'Contoso users' (user)"] }, reported ? { label: tone === 'err' ? 'Failed' : 'Installed', tone } : null);

describe('filterItems', () => {
  const items = [item('7-Zip', true, 'err'), item('Company Portal', true), item('Contoso CAD', false)];
  it('hides unreported items unless asked', () => {
    expect(filterItems(items, { query: '', errors: false, showNotReported: false }).map((i) => i.name)).toEqual(['7-Zip', 'Company Portal']);
    expect(filterItems(items, { query: '', errors: false, showNotReported: true })).toHaveLength(3);
  });
  it('keeps errors only and searches name, type, via and state', () => {
    expect(filterItems(items, { query: '', errors: true, showNotReported: false }).map((i) => i.name)).toEqual(['7-Zip']);
    expect(filterItems(items, { query: 'failed', errors: false, showNotReported: false }).map((i) => i.name)).toEqual(['7-Zip']);
    expect(filterItems(items, { query: 'contoso users', errors: false, showNotReported: false })).toHaveLength(2);
  });
  it('keeps an item with a failed child row under Errors', () => {
    const it1 = item('Contoso compliance', true);
    it1.detail = [{ name: 'Require BitLocker', value: 'Off', state: { label: 'Not compliant', tone: 'err' } }];
    expect(filterItems([it1], { query: '', errors: true, showNotReported: false })).toHaveLength(1);
  });
});
