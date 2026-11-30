import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { MemoryStore, openIdbStore, TenantCache } from '../src/collect/cache';

describe('openIdbStore', () => {
  it('round-trips, lists and deletes', async () => {
    const kv = openIdbStore('test-db-1');
    await kv.set('a', { x: 1 });
    expect(await kv.get('a')).toEqual({ x: 1 });
    expect(await kv.keys()).toEqual(['a']);
    await kv.delete('a');
    expect(await kv.get('a')).toBeUndefined();
  });
});

describe('TenantCache', () => {
  it('expires time-limited entries', async () => {
    let now = 1000;
    const c = new TenantCache(new MemoryStore(), 't1', () => now);
    await c.put('categories', { a: 1 });
    expect(await c.getFresh('categories', 500)).toEqual({ a: 1 });
    now = 1600;
    expect(await c.getFresh('categories', 500)).toBeUndefined();
  });
  it('checks versions', async () => {
    const c = new TenantCache(new MemoryStore(), 't1');
    await c.put('settings:p', [1], 'v1');
    expect(await c.getVersioned('settings:p', 'v1')).toEqual([1]);
    expect(await c.getVersioned('settings:p', 'v2')).toBeUndefined();
  });
  it('isolates tenants and clears only its own entries', async () => {
    const kv = new MemoryStore();
    const a = new TenantCache(kv, 'ta');
    const b = new TenantCache(kv, 'tb');
    await a.put('x', 1);
    await b.put('x', 2);
    expect(await a.getFresh('x', 1e9)).toBe(1);
    await a.clear();
    expect(await a.getFresh('x', 1e9)).toBeUndefined();
    expect(await b.getFresh('x', 1e9)).toBe(2);
  });
});
