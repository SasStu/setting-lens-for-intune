import { describe, expect, it } from 'vitest';
import { applyFilter, collapseAll, deviceSeen, expandAll, initialState, revealEntry, toggleNode } from '../src/panel/state';
import { categoryId } from '../src/core/tree';

const cat = categoryId(['Defender']);

describe('panel state', () => {
  it('starts with Configuration open and every section idle', () => {
    expect([...initialState().openSections]).toEqual(['configuration']);
    expect(initialState().sections.apps.phase).toBe('idle');
  });
  it('shows an Assignments entry whatever was open, searched or filtered before', () => {
    const s = initialState();
    s.openSections.clear();
    s.profileFilter = { query: 'something else', errors: true };
    for (let i = 0; i < 2; i++) {
      revealEntry(s, 'updates', 'prof:p');
      expect([s.tab, [...s.openSections], [...s.expanded], s.profileFilter]).toEqual(['assignments', ['updates'], ['prof:p'], { query: '', errors: false }]);
    }
  });
  it('toggles categories through expanded without a filter', () => {
    const s = initialState();
    toggleNode(s, cat);
    expect(s.expanded.has(cat)).toBe(true);
    toggleNode(s, cat);
    expect(s.expanded.has(cat)).toBe(false);
  });
  it('collapses and reopens categories while filtering (they start open)', () => {
    const s = initialState();
    applyFilter(s, { query: 'x' });
    toggleNode(s, cat);
    expect(s.collapsed.has(cat)).toBe(true);
    toggleNode(s, cat);
    expect(s.collapsed.has(cat)).toBe(false);
  });
  it('toggles settings through expanded even while filtering', () => {
    const s = initialState();
    applyFilter(s, { conflicts: true });
    toggleNode(s, 'set:k');
    expect(s.expanded.has('set:k')).toBe(true);
  });
  it('reopens everything when the filter changes', () => {
    const s = initialState();
    applyFilter(s, { query: 'x' });
    toggleNode(s, cat);
    applyFilter(s, { query: 'xy' });
    expect(s.collapsed.size).toBe(0);
    expect(s.filter.query).toBe('xy');
  });
  it('expands and collapses all categories, keeping open settings and profiles', () => {
    const s = initialState();
    s.expanded.add('prof:p');
    expandAll(s, [cat, categoryId(['BITS'])]);
    expect(s.expanded.has(cat) && s.expanded.has(categoryId(['BITS']))).toBe(true);
    collapseAll(s, [cat, categoryId(['BITS'])]);
    expect([...s.expanded]).toEqual(['prof:p']);
  });
  it('collapse all also closes the branches a filter opened', () => {
    const s = initialState();
    applyFilter(s, { query: 'x' });
    collapseAll(s, [cat]);
    expect(s.collapsed.has(cat)).toBe(true);
    expandAll(s, [cat]);
    expect(s.collapsed.size).toBe(0);
  });
});

describe('deviceSeen', () => {
  const A = 'aaaaaaaa-0000-0000-0000-000000000001';
  const B = 'bbbbbbbb-0000-0000-0000-000000000002';
  it('remembers where the offered device was opened', () => {
    const s = initialState();
    expect(deviceSeen(s, B, A, 'defender')).toBe('offer');
    expect(s.pendingSource).toBe('defender');
    expect(deviceSeen(s, B, A)).toBe('offer');
    expect(s.pendingSource).toBe('intune');
  });
  it('checks the platform of a newly offered device, and keeps what it found for the same one', () => {
    const s = initialState();
    expect(s.pendingPlatform).toBe('unknown');
    deviceSeen(s, B, A);
    expect(s.pendingPlatform).toBe('checking');
    s.pendingPlatform = 'ios';
    deviceSeen(s, B, A);
    expect(s.pendingPlatform).toBe('ios');
  });
  it('drops a queued compare when another device is offered, and keeps it for the same one', () => {
    const s = initialState();
    deviceSeen(s, B, A);
    s.compareQueued = true;
    deviceSeen(s, B, A);
    expect(s.compareQueued).toBe(true);
    deviceSeen(s, 'cccccccc-0000-0000-0000-000000000003', A);
    expect(s.compareQueued).toBe(false);
  });
  it('loads the first device when nothing is shown yet', () => {
    const s = initialState();
    expect(deviceSeen(s, A, null)).toBe('load');
    expect(s.pendingDevice).toBeNull();
  });
  it('keeps the shown device when the tab leaves the device pages', () => {
    const s = initialState();
    expect(deviceSeen(s, null, A)).toBe('none');
    expect(s.pendingDevice).toBeNull();
  });
  it('offers another device instead of loading it', () => {
    const s = initialState();
    expect(deviceSeen(s, B, A)).toBe('offer');
    expect(s.pendingDevice).toBe(B);
  });
  it('drops the offer when the tab goes back to the shown device, and keeps it on other pages', () => {
    const s = initialState();
    deviceSeen(s, B, A);
    expect(deviceSeen(s, null, A)).toBe('none');
    expect(s.pendingDevice).toBe(B);
    expect(deviceSeen(s, A, A)).toBe('none');
    expect(s.pendingDevice).toBeNull();
  });
  it('does nothing when no device was ever open', () => {
    const s = initialState();
    expect(deviceSeen(s, null, null)).toBe('none');
  });
});

describe('opening a node with a single child', () => {
  it('opens the chain below it, and closing leaves the chain alone', () => {
    const s = initialState();
    toggleNode(s, cat, ['set:a', 'set:b']);
    expect([...s.expanded].sort()).toEqual([cat, 'set:a', 'set:b'].sort());
    toggleNode(s, cat, ['set:a', 'set:b']);
    expect(s.expanded.has(cat)).toBe(false);
  });
  it('reopens closed categories in the chain while filtering', () => {
    const s = initialState();
    const sub = categoryId(['Defender', 'Sub']);
    applyFilter(s, { query: 'x' });
    s.collapsed.add(cat);
    s.collapsed.add(sub);
    toggleNode(s, cat, [sub, 'set:a']);
    expect(s.collapsed.size).toBe(0);
    expect(s.expanded.has('set:a')).toBe(true);
  });
});
