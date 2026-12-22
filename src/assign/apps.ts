import { mapLimit } from '../collect/limit';
import { APPS_SCOPE } from '../core/constants';
import { label } from '../core/generic';
import type { PlatformId } from '../core/platform';
import type { Assignment, FilterResult } from '../core/types';
import { GraphError } from '../graph/client';
import { byName, filtersFor, listed, makeItem, message, resolveFor, resolveWith, type AssignContext, type Resolved, note } from './context';
import { appRelationships, ASSIGNED_APPS, userAppStates } from './endpoints';
import { INTENT_LABEL, intentOf, winningIntents, type Intent } from './intents';
import { reachingKinds } from '../core/assignment';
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
const ORDER: Intent[] = ['Required', 'Uninstall', 'Available', 'AvailableWithoutEnrollment'];

/** The device state of an app for the intent that reaches it; null when Intune has none to show. */
export function installState(state: string | undefined, intent: string): ItemState | null {
  const s = (state ?? '').toLowerCase();
  const available = intent.startsWith('Available');
  if (!s || s === 'unknown') return available ? { label: 'Available', tone: 'na' } : null;
  if (s === 'installed') return { label: 'Installed', tone: intent === 'Uninstall' ? 'warn' : 'ok' };
  if (s === 'failed') return { label: 'Failed', tone: 'err' };
  if (s === 'uninstallfailed') return { label: 'Uninstall failed', tone: 'err' };
  if (s === 'notinstalled' || s === 'uninstalled') return { label: 'Not installed', tone: intent === 'Uninstall' ? 'ok' : available ? 'na' : 'warn' };
  if (s.startsWith('pending')) return { label: label(state ?? ''), tone: 'na' };
  if (s === 'notapplicable') return { label: 'Not applicable', tone: 'na' };
  return { label: label(state ?? ''), tone: 'warn' };
}

/**
 * Intune decides the intent first, from the groups that reach the device (user or device groups, after exclusions), and
 * then evaluates only the filters of the winning intent. (learn.microsoft.com/intune/fundamentals/filters/troubleshoot,
 * "App intent") Required and Available can both win; see combineIntents.
 */
export async function resolveIntents(ctx: AssignContext, app: App, incomplete: string[]): Promise<{ r: Resolved; intent: string }> {
  const byIntent = new Map<Intent, Assignment[]>();
  for (const a of app.assignments ?? []) {
    const i = intentOf(a.intent);
    byIntent.set(i, [...(byIntent.get(i) ?? []), a]);
  }
  const user = new Set<Intent>();
  const device = new Set<Intent>();
  for (const [i, list] of byIntent) {
    const kinds = reachingKinds(list, ctx.deviceGroupIds, ctx.userGroupIds, ctx.user !== null);
    if (kinds.has('user')) user.add(i);
    if (kinds.has('device')) device.add(i);
  }
  const winners = winningIntents(user, device);
  if (winners.length === 0) {
    // Not targeted, or excluded: say so for the first intent that has assignments.
    const first = ORDER.find((i) => byIntent.has(i));
    if (!first) return { r: { resolution: 'NotTargeted', reason: 'No assignment targets this device or its user.', via: [] }, intent: INTENT_LABEL.Required };
    return { r: await resolveFor(ctx, byIntent.get(first)!, app.id, incomplete), intent: INTENT_LABEL[first] };
  }
  const won = winners.flatMap((i) => byIntent.get(i) ?? []);
  const filters = await filtersFor(ctx, won, app.id, incomplete);
  const through = user.has('Required') && user.has('Available') ? 'its user' : device.has('Required') && device.has('Available') ? 'device groups' : null;
  const each = winners.length > 1 ? combineIntents(ctx, winners, byIntent, filters, through) : { r: resolveWith(ctx, won, filters), intents: winners };
  const r = each.r;
  const losers = ORDER.filter((i) => (user.has(i) || device.has(i)) && !winners.includes(i));
  const label = winners.map((i) => INTENT_LABEL[i]).join(', ');
  const reason = losers.length === 0 ? r.reason
    : `${r.reason} Also targeted as ${losers.map((i) => INTENT_LABEL[i]).join(', ')}; Intune gives ${label} precedence and evaluates only its filters.`;
  return { r: { ...r, reason }, intent: each.intents.map((i) => INTENT_LABEL[i]).join(', ') };
}

/** Intents that share their filters: one intent, or Required and Available merged. */
interface Unit { intents: Intent[]; label: string; own: Resolved }

/**
 * Required and Available on one app. Intune merges the two, and evaluates their filters together, when both reach the
 * device the same way (`through`): with both on user groups, an app installs although its Required filter does not match.
 * With Required on all devices and Available on users, each has only its own filters. Both seen on Windows (docs/graph-notes.md).
 */
function combineIntents(ctx: AssignContext, winners: Intent[], byIntent: Map<Intent, Assignment[]>, filters: Map<string, FilterResult>, through: string | null): { r: Resolved; intents: Intent[] } {
  const single = (intent: Intent): Unit => {
    const own = resolveWith(ctx, byIntent.get(intent) ?? [], filters);
    const label = INTENT_LABEL[intent];
    return { intents: [intent], label, own: { ...own, via: own.via.map((v) => `${label}: ${v}`), ...(own.filterWarning ? { filterWarning: `${label}: ${own.filterWarning}` } : {}) } };
  };
  const pair: Intent[] = ['Required', 'Available'];
  const merged = through !== null && pair.every((i) => winners.includes(i));
  const all: Unit[] = merged
    ? [{ intents: pair, label: pair.map((i) => INTENT_LABEL[i]).join(' and '), own: mergePair(ctx, pair.map(single), byIntent, filters, through) }, ...winners.filter((i) => !pair.includes(i)).map(single)]
    : winners.map(single);

  const having = (state: Resolved['resolution']) => all.filter((x) => x.own.resolution === state);
  const applies = having('Applies');
  const open = having('Uncertain');
  const removed = having('FilteredOut');
  const kept = [applies, open, removed].find((x) => x.length > 0) ?? all;
  const plain = (x: Unit) => x.own.via.map((v) => (x.intents.length === 1 ? v.slice(x.label.length + 2) : v)).join('; ');
  const others: string[] = [];
  if (kept !== removed) for (const x of removed) others.push(`Not ${x.label} here, because its filter leaves this device out: ${plain(x)}.`);
  if (kept === applies) for (const x of open) others.push(`Whether it is ${x.label} here is not known: ${plain(x)}.`);
  const warnings = all.flatMap((x) => (x.own.filterWarning ? [x.own.filterWarning] : []));
  return {
    r: { resolution: kept[0].own.resolution, reason: [kept[0].own.reason, ...others].join(' '), via: kept.flatMap((x) => x.own.via), ...(warnings.length > 0 ? { filterWarning: warnings.join(' ') } : {}) },
    intents: kept.flatMap((x) => x.intents),
  };
}

/** Merged Required and Available: one can reach a device its own filter leaves out, or be blocked by the other's exclude filter. Seldom meant, so it is marked. */
function mergePair(ctx: AssignContext, alone: Unit[], byIntent: Map<Intent, Assignment[]>, filters: Map<string, FilterResult>, through: string): Resolved {
  const { filterWarning: overruled, ...r } = resolveWith(ctx, alone.flatMap((x) => byIntent.get(x.intents[0]) ?? []), filters);
  const via = (x: Unit[]) => x.flatMap((u) => u.own.via);
  const together = `${alone.map((x) => x.label).join(' and ')} both reach this device through ${through}, so Intune evaluates their filters together:`;
  // Intune often does not evaluate an overruled filter, so an intent that is open on its own counts here too.
  const removed = alone.filter((x) => x.own.resolution === 'FilteredOut' || (overruled && x.own.resolution === 'Uncertain'));
  if (r.resolution === 'Applies' && removed.length > 0) {
    // Nothing is overruled when only include filters are left: they add up.
    const why = overruled ? 'this filter is ignored, and' : 'one matching include filter is enough for both, and';
    return { ...r, via: via(alone.filter((x) => !removed.includes(x))), filterWarning: `${via(removed).join('; ')}. ${together} ${why} the app counts as ${removed.map((x) => x.label).join(' and ')} here too.` };
  }
  const blocked = alone.filter((x) => x.own.resolution === 'Applies' || x.own.resolution === 'Uncertain');
  if (r.resolution === 'FilteredOut' && blocked.length > 0) {
    return { ...r, via: via(alone.filter((x) => !blocked.includes(x))), filterWarning: `${via(blocked).join('; ')}. ${together} the exclude filter of the other assignment blocks this one too.` };
  }
  const own = alone.flatMap((x) => (x.own.filterWarning ? [x.own.filterWarning] : []));
  return { ...r, via: via(alone), ...(own.length > 0 ? { filterWarning: own.join(' ') } : {}) };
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
