import { describe, expect, it } from 'vitest';
import { disable, enable, hasAccess, PORTALS, syncScripts } from '../src/devicepages/access';

function fakes(granted: string[] = [], answer = true) {
  const origins = new Set(granted);
  const scripts = new Map<string, unknown>();
  const permissions = {
    contains: async (p: { origins: string[] }) => p.origins.every((o) => origins.has(o)),
    request: async (p: { origins: string[] }) => { if (answer) p.origins.forEach((o) => origins.add(o)); return answer; },
    remove: async (p: { origins: string[] }) => { p.origins.forEach((o) => origins.delete(o)); return true; },
  };
  const scripting = {
    getRegisteredContentScripts: async () => [...scripts.keys()].map((id) => ({ id })),
    registerContentScripts: async (s: { id: string }[]) => { s.forEach((x) => scripts.set(x.id, x)); },
    unregisterContentScripts: async (f: { ids: string[] }) => { f.ids.forEach((id) => scripts.delete(id)); },
  };
  return { origins, scripts, permissions, scripting };
}

describe('device page access', () => {
  it('lists Defender with a script and the Entra portals without', () => {
    expect(PORTALS.map((p) => [p.id, !!p.script])).toEqual([['defender', true], ['entra', false], ['azure', false]]);
  });
  it('grants Defender and registers its script', async () => {
    const f = fakes();
    expect(await enable('defender', f.permissions, f.scripting)).toBe(true);
    expect(await hasAccess('defender', f.permissions)).toBe(true);
    expect([...f.scripts.keys()]).toEqual(['defender']);
  });
  it('leaves everything off when the user declines', async () => {
    const f = fakes([], false);
    expect(await enable('defender', f.permissions, f.scripting)).toBe(false);
    expect(f.scripts.size).toBe(0);
  });
  it('removes the access and the script', async () => {
    const f = fakes();
    await enable('defender', f.permissions, f.scripting);
    await disable('defender', f.permissions, f.scripting);
    expect(await hasAccess('defender', f.permissions)).toBe(false);
    expect(f.scripts.size).toBe(0);
  });
  it('syncs the script to access changed elsewhere', async () => {
    const f = fakes(['https://security.microsoft.com/*']);
    await syncScripts(f.permissions, f.scripting);
    expect([...f.scripts.keys()]).toEqual(['defender']);
    f.origins.clear();
    await syncScripts(f.permissions, f.scripting);
    expect(f.scripts.size).toBe(0);
  });
  it('grants an Entra portal without a script', async () => {
    const f = fakes();
    expect(await enable('entra', f.permissions, f.scripting)).toBe(true);
    expect(f.origins.has('https://entra.microsoft.com/*')).toBe(true);
    expect(f.scripts.size).toBe(0);
  });
});
