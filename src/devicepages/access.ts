/** Optional site access per portal (design "Permission and wiring"); a user click grants it, policies cannot. */
export type PortalId = 'defender' | 'entra' | 'azure';
export interface Portal { id: PortalId; title: string; origin: string; script?: string }
export const PORTALS: readonly Portal[] = [
  // The whole site: Defender is a single-page app, so a device page often opens without loading a new document.
  { id: 'defender', title: 'Microsoft Defender', origin: 'https://security.microsoft.com/*', script: 'defender.js' },
  { id: 'entra', title: 'Microsoft Entra admin center', origin: 'https://entra.microsoft.com/*' },
  { id: 'azure', title: 'Azure portal', origin: 'https://portal.azure.com/*' },
];

interface Perms { origins: string[] }
export interface PermissionsApi { contains(p: Perms): Promise<boolean>; request(p: Perms): Promise<boolean>; remove(p: Perms): Promise<boolean> }
export interface ScriptingApi {
  getRegisteredContentScripts(): Promise<{ id: string }[]>;
  registerContentScripts(s: { id: string; matches: string[]; js: string[]; runAt: 'document_idle'; persistAcrossSessions: boolean }[]): Promise<void>;
  unregisterContentScripts(f: { ids: string[] }): Promise<void>;
}

const portal = (id: PortalId) => PORTALS.find((p) => p.id === id) as Portal;
export const hasAccess = (id: PortalId, p: PermissionsApi): Promise<boolean> => p.contains({ origins: [portal(id).origin] });

/** Registers each portal's script exactly when its access is granted. Run on start and after any access change. */
export async function syncScripts(p: PermissionsApi, s: ScriptingApi): Promise<void> {
  const registered = new Set((await s.getRegisteredContentScripts()).map((x) => x.id));
  for (const x of PORTALS) {
    if (!x.script) continue;
    const on = await hasAccess(x.id, p);
    if (on && !registered.has(x.id)) await s.registerContentScripts([{ id: x.id, matches: [x.origin], js: [x.script], runAt: 'document_idle', persistAcrossSessions: true }]);
    if (!on && registered.has(x.id)) await s.unregisterContentScripts({ ids: [x.id] });
  }
}

/** Must be the first await of a click handler: the browser only shows its prompt during a user gesture. */
export async function enable(id: PortalId, p: PermissionsApi, s: ScriptingApi): Promise<boolean> {
  const ok = await p.request({ origins: [portal(id).origin] });
  if (ok) await syncScripts(p, s);
  return ok;
}

export async function disable(id: PortalId, p: PermissionsApi, s: ScriptingApi): Promise<void> {
  await p.remove({ origins: [portal(id).origin] });
  await syncScripts(p, s);
}
