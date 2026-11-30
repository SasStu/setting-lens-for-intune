import { mapLimit } from '../collect/limit';
import { APPS_SCOPE } from '../core/constants';
import { label } from '../core/generic';
import type { PlatformId } from '../core/platform';
import type { Assignment } from '../core/types';
import { GraphError } from '../graph/client';
import { byName, listed, makeItem, message, resolveFor, type AssignContext, type Resolved, note } from './context';
import { appRelationships, ASSIGNED_APPS, userAppStates } from './endpoints';
import type { SectionSource } from './sections';
import type { AssignmentItem, DetailRow, ItemState } from './types';

interface App { '@odata.type': string; id: string; displayName: string; lastModifiedDateTime?: string; assignments?: (Assignment & { intent?: string })[] }
/** One app of users('<id>')/mobileAppIntentAndStates('<deviceId>'). It carries no error code (graph notes). */
interface AppState { applicationId: string; installState?: string; mobileAppIntent?: string; displayVersion?: string }

/** App types per platform; web links show on every platform that has apps. */
const APP_TYPES: Record<PlatformId, RegExp | null> = {
  windows: /^#microsoft\.graph\.(win32LobApp|win32CatalogApp|winGetApp|windowsMobileMSI|windowsUniversalAppX|windowsAppX|windowsMicrosoftEdgeApp|officeSuiteApp|windowsWebApp|microsoftStoreForBusinessApp|windowsStoreApp|webApp)$/i,
  ios: /^#microsoft\.graph\.(ios\w*|managedIOS\w*|webApp)$/i,
  macos: /^#microsoft\.graph\.(macOS\w*|webApp)$/i,
  android: /^#microsoft\.graph\.(android\w*|managedAndroid\w*|webApp)$/i,
  linux: null,
};
const TYPE_LABEL: Record<string, string> = {
  win32LobApp: 'Win32 app', win32CatalogApp: 'Enterprise App Catalog app', winGetApp: 'Microsoft Store app', windowsMicrosoftEdgeApp: 'Microsoft Edge',
  officeSuiteApp: 'Microsoft 365 Apps', windowsMobileMSI: 'Line-of-business app (MSI)', webApp: 'Web link', iosVppApp: 'iOS volume purchase app', iosStoreApp: 'iOS store app',
};
const typeLabel = (odataType: string) => {
  const short = odataType.replace('#microsoft.graph.', '');
  return TYPE_LABEL[short] ?? label(short);
};
const INTENTS: Record<string, string> = { required: 'Required', available: 'Available', availableWithoutEnrollment: 'Available', uninstall: 'Uninstall' };
const ORDER = ['Required', 'Uninstall', 'Available'];

/** The device state of an app for the intent that reaches it; null when Intune has none to show. */
export function installState(state: string | undefined, intent: string): ItemState | null {
  const s = (state ?? '').toLowerCase();
  if (!s || s === 'unknown') return intent === 'Available' ? { label: 'Available', tone: 'na' } : null;
  if (s === 'installed') return { label: 'Installed', tone: intent === 'Uninstall' ? 'warn' : 'ok' };
  if (s === 'failed') return { label: 'Failed', tone: 'err' };
  if (s === 'uninstallfailed') return { label: 'Uninstall failed', tone: 'err' };
  if (s === 'notinstalled' || s === 'uninstalled') return { label: 'Not installed', tone: intent === 'Uninstall' ? 'ok' : intent === 'Available' ? 'na' : 'warn' };
  if (s.startsWith('pending')) return { label: label(state ?? ''), tone: 'na' };
  if (s === 'notapplicable') return { label: 'Not applicable', tone: 'na' };
  return { label: label(state ?? ''), tone: 'warn' };
}

/** Resolves each intent on its own; the item names every intent that reaches the device. */
async function resolveIntents(ctx: AssignContext, app: App, incomplete: string[]): Promise<{ r: Resolved; intent: string }> {
  const byIntent = new Map<string, Assignment[]>();
  for (const a of app.assignments ?? []) {
    const i = INTENTS[a.intent ?? ''] ?? 'Required';
    byIntent.set(i, [...(byIntent.get(i) ?? []), a]);
  }
  const results = await Promise.all([...byIntent].map(async ([i, list]) => ({ i, r: await resolveFor(ctx, list, app.id, incomplete) })));
  results.sort((a, b) => ORDER.indexOf(a.i) - ORDER.indexOf(b.i));
  const reaching = results.filter((x) => x.r.resolution === 'Applies' || x.r.resolution === 'Uncertain');
  const main = reaching[0] ?? results[0] ?? { i: 'Required', r: { resolution: 'NotTargeted' as const, reason: 'No assignment targets this device or its user.', via: [] } };
  const intents = (reaching.length > 0 ? reaching : [main]).map((x) => x.i);
  const r = reaching.length > 1 ? { ...main.r, reason: `${main.r.reason} Also targeted as ${intents.slice(1).join(', ')}.`, via: reaching.flatMap((x) => x.r.via) } : main.r;
  return { r, intent: intents.join(', ') };
}

/**
 * Install states by app id, from the user's apps on this device (the device's Managed Apps page). The install status
 * report is per app only, so it is not used (graph notes). Intune keeps these per user, so a device without a primary user has none.
 */
async function appStates(ctx: AssignContext, incomplete: string[]): Promise<Map<string, AppState>> {
  if (!ctx.user) {
    incomplete.push('App install state needs a primary user: Intune reports it per user and device.');
    return new Map();
  }
  try {
    const entity = await ctx.graph.get<{ mobileAppList?: AppState[] }>(userAppStates(ctx.user.id, ctx.deviceId));
    return new Map((entity.mobileAppList ?? []).map((a) => [a.applicationId.toLowerCase(), a]));
  } catch (e) {
    // No apps of the user on this device.
    if (e instanceof GraphError && e.status === 404) return new Map();
    note(incomplete, `App install state could not be read`, e);
    return new Map();
  }
}

const DEPENDENCY: Record<string, string> = { autoInstall: 'installs automatically', detect: 'detected only' };

export const appsSource: SectionSource = {
  id: 'apps', title: 'Apps', scopes: [APPS_SCOPE], platforms: ['windows', 'ios', 'macos', 'android'],
  async load(ctx, progress) {
    const incomplete: string[] = [];
    const types = APP_TYPES[ctx.platform.id];
    progress('Reading assigned apps');
    const [apps, states] = await Promise.all([ctx.graph.getAll<App>(ASSIGNED_APPS), appStates(ctx, incomplete)]);
    const mine = apps.filter((a) => types?.test(a['@odata.type']));
    progress(`Resolving ${mine.length} apps`);
    const found = await mapLimit(mine, ctx.concurrency, async (app) => {
      const { r, intent } = await resolveIntents(ctx, app, incomplete);
      const st = states.get(app.id.toLowerCase());
      const state = installState(st?.installState, intent.split(', ')[0]);
      // Filtered out or excluded: only a state Intune reports counts, not the "Available" the panel works out.
      const reaches = r.resolution !== 'FilteredOut' && r.resolution !== 'Excluded';
      const shown = st || reaches ? state : null;
      if (!listed(r, shown !== null)) return null;
      return makeItem('apps', { id: app.id, name: app.displayName, typeLabel: typeLabel(app['@odata.type']), intent }, r, shown, {
        more: 'appRelationships', odataType: app['@odata.type'], lastModified: app.lastModifiedDateTime,
        detail: st?.displayVersion ? [{ name: 'Version', value: st.displayVersion }] : [],
      });
    });
    return { items: found.filter((x): x is AssignmentItem => x !== null).sort(byName), incomplete };
  },
  async more(ctx, item) {
    const rels = await ctx.cache.versioned(`apprel:${item.id}`, item.lastModified,
      () => ctx.graph.getAll<{ '@odata.type': string; targetDisplayName?: string; dependencyType?: string; supersedenceType?: string; targetType?: string }>(appRelationships(item.id)));
    return rels.filter((r) => r.targetType !== 'parent').map((r): DetailRow => (r['@odata.type'].endsWith('mobileAppDependency')
      ? { name: 'Depends on', value: `${r.targetDisplayName ?? 'unknown'} (${DEPENDENCY[r.dependencyType ?? ''] ?? r.dependencyType ?? ''})` }
      : { name: 'Supersedes', value: `${r.targetDisplayName ?? 'unknown'} (${r.supersedenceType ?? ''})` }));
  },
};
