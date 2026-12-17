import { scopesToGrant, sectionRows } from '../assign/choice';
import type { SectionId } from '../assign/types';
import { ACCOUNT_KEY, AccountStore, describeAccount } from '../auth/account';
import type { Auth } from '../auth/auth';
import { createBrowserAuth, tokenScopes } from '../auth/browser';
import { graphScope, SCOPE_NAMES } from '../core/constants';
import { disable, enable, hasAccess, PORTALS } from '../devicepages/access';
import { GraphClient } from '../graph/client';
import { reloadPage } from './page';
import { followStoredTheme } from '../panel/theme';
import { loadSettings, validateSettings, type ExtSettings } from '../settings/settings';

declare const DEV_DEFAULTS: Record<string, unknown>;
type Key = 'clientId' | 'tenantId' | 'cacheHours';
const KEYS: Key[] = ['clientId', 'tenantId', 'cacheHours'];
const input = (k: Key) => document.getElementById(k) as HTMLInputElement;
const status = document.getElementById('status') as HTMLElement;

const backgroundTabs = document.getElementById('backgroundTabs') as HTMLInputElement;
const account = document.getElementById('account') as HTMLElement;
const signInButton = document.getElementById('signIn') as HTMLButtonElement;
const signOutButton = document.getElementById('signOut') as HTMLButtonElement;
const sectionsBody = document.querySelector('#sections tbody') as HTMLElement;
const STATUS_TEXT = { granted: 'Granted', missing: 'Not granted', unknown: 'Sign in to see' } as const;
/** sessionStorage key: set before the reload that follows Grant access, read and removed on the next load. */
const STATUS_REFRESH = 'statusRefresh';

/** The optional sections whose box is ticked. */
const included = (): SectionId[] =>
  [...sectionsBody.querySelectorAll<HTMLInputElement>('input[data-section]')].filter((x) => x.checked).map((x) => x.dataset.section as SectionId);

/** One row per optional section: title, include box, permission, status (`granted` is null while signed out). */
function drawSections(chosen: readonly SectionId[], granted: readonly string[] | null, locked: boolean): void {
  const td = (...content: (string | Node)[]) => { const cell = document.createElement('td'); cell.append(...content); return cell; };
  sectionsBody.replaceChildren(...sectionRows(chosen, granted).map((r) => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = r.included;
    box.disabled = locked;
    box.dataset.section = r.id;
    box.setAttribute('aria-label', `Include ${r.title}`);
    const scopes = document.createElement('code');
    scopes.textContent = r.scopes.join(', ');
    const row = document.createElement('tr');
    row.append(td(r.title), td(box), td(scopes), td(STATUS_TEXT[r.status]));
    return row;
  }));
}

function read(base: ExtSettings): ExtSettings {
  return {
    ...base,
    clientId: input('clientId').value.trim(),
    tenantId: input('tenantId').value.trim(),
    cacheHours: Number(input('cacheHours').value) || base.cacheHours,
    backgroundTabs: backgroundTabs.checked,
  };
}

async function main(): Promise<void> {
  void followStoredTheme(document.documentElement, chrome.storage);
  (document.getElementById('redirect') as HTMLElement).textContent = chrome.identity.getRedirectURL();
  const settings = await loadSettings(chrome.storage.sync, chrome.storage.managed, DEV_DEFAULTS);
  for (const k of KEYS) {
    input(k).value = String(settings[k] ?? '');
    input(k).disabled = settings.managed[k];
    (document.getElementById(`${k}-managed`) as HTMLElement).hidden = !settings.managed[k];
  }
  backgroundTabs.checked = settings.backgroundTabs;
  backgroundTabs.disabled = settings.managed.backgroundTabs;
  (document.getElementById('backgroundTabs-managed') as HTMLElement).hidden = !settings.managed.backgroundTabs;
  drawSections(settings.sections, null, settings.managed.sections);
  (document.getElementById('sections-managed') as HTMLElement).hidden = !settings.managed.sections;

  // Save is marked while the form differs from what was loaded or last saved; undoing a change clears the mark.
  const form = document.getElementById('form') as HTMLFormElement;
  const saveButton = document.getElementById('save') as HTMLButtonElement;
  const unsavedNote = document.getElementById('unsaved') as HTMLElement;
  const formState = () => JSON.stringify([...KEYS.map((k) => input(k).value.trim()), backgroundTabs.checked, included()]);
  let saved = formState();
  const showUnsaved = () => {
    const dirty = formState() !== saved;
    saveButton.classList.toggle('unsaved', dirty);
    unsavedNote.hidden = !dirty;
  };
  form.addEventListener('input', showUnsaved);
  form.addEventListener('change', showUnsaved);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = read(settings);
    const problems = validateSettings(next);
    if (problems.length > 0) { status.textContent = problems.join('\n'); return; }
    const values: Record<string, unknown> = {};
    for (const k of KEYS) if (!settings.managed[k]) values[k] = next[k];
    if (!settings.managed.backgroundTabs) values.backgroundTabs = next.backgroundTabs;
    if (!settings.managed.sections) values.sections = included();
    await chrome.storage.sync.set(values);
    saved = formState();
    showUnsaved();
    status.textContent = 'Saved. Open panels reload with the new settings.';
  });

  // One MSAL client per app registration and tenant, so Sign out drops the tokens Sign in or the test left here.
  let client: { key: string; auth: Promise<Auth> } | null = null;
  const authFor = (s: ExtSettings): Promise<Auth> => {
    const key = `${s.clientId}|${s.tenantId}`.toLowerCase();
    if (client?.key !== key) {
      client = { key, auth: createBrowserAuth(s.clientId, s.tenantId).catch((e: unknown) => { if (client?.key === key) client = null; throw e; }) };
    }
    return client.auth;
  };

  const store = new AccountStore(chrome.storage.local);
  const showAccount = async () => {
    const state = await store.get();
    account.textContent = describeAccount(state);
    signInButton.hidden = state.username !== null;
    signOutButton.hidden = state.username === null;
  };
  // Section status: the scopes in a token fetched without a window, as the connection test reads them. Signed out: unknown.
  let granted: string[] | null = null;
  const refreshGranted = async (force: boolean) => {
    const s = read(settings);
    let scopes: string[] | null = null;
    if ((await store.get()).username !== null && validateSettings(s).length === 0) {
      try { scopes = tokenScopes(await (await authFor(s)).getToken(force)); } catch { scopes = null; }
    }
    granted = scopes;
    drawSections(included(), granted, settings.managed.sections);
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && ACCOUNT_KEY in changes) { void showAccount(); void refreshGranted(false); }
  });
  await showAccount();
  // After Grant access the page reloads with this one-shot flag: the first status read then asks Entra for a fresh
  // token rather than taking one from MSAL's cache, which survives the reload in sessionStorage.
  const forceStatus = sessionStorage.getItem(STATUS_REFRESH) !== null;
  sessionStorage.removeItem(STATUS_REFRESH);
  await refreshGranted(forceStatus);

  (document.getElementById('grantSections') as HTMLButtonElement).addEventListener('click', async () => {
    const s = read(settings);
    const problems = validateSettings(s);
    if (problems.length > 0) { status.textContent = problems.join('\n'); return; }
    // Signed out the status is unknown: ask for every scope of the included sections; Entra skips what is consented.
    const wanted = scopesToGrant(included(), granted ?? []);
    if (wanted.length === 0) {
      status.textContent = included().length === 0 ? 'No optional section is included.' : 'The included sections have every permission they need.';
      return;
    }
    status.textContent = 'Asking for access...';
    try {
      await (await authFor(s)).consent(wanted.map(graphScope));
    } catch (err) {
      status.textContent = `Access was not granted: ${err instanceof Error ? err.message : String(err)}`;
      await showAccount();
      await refreshGranted(true);
      return;
    }
    sessionStorage.setItem(STATUS_REFRESH, '1');
    reloadPage();
  });

  signInButton.addEventListener('click', async () => {
    const next = read(settings);
    const problems = validateSettings(next);
    if (problems.length > 0) { status.textContent = problems.join('\n'); return; }
    status.textContent = 'Signing in...';
    try {
      // Auth.signIn always asks for the account (prompt=select_account) and records the one picked.
      await (await authFor(next)).signIn();
      status.textContent = 'Signed in. Open panels use this account.';
    } catch (err) {
      status.textContent = `Sign-in did not complete: ${err instanceof Error ? err.message : String(err)}`;
    }
    await showAccount();
  });

  signOutButton.addEventListener('click', async () => {
    try {
      // Open panels see the recorded sign-out and drop their own tokens. Without valid settings there is no
      // MSAL client to clear here, and a later one clears what is left (see createBrowserAuth).
      const next = read(settings);
      if (validateSettings(next).length === 0) await (await authFor(next)).signOut();
      else await store.signedOut();
      status.textContent = 'Signed out. Open panels return to the sign-in screen.';
    } catch (err) {
      status.textContent = `Sign-out failed: ${err instanceof Error ? err.message : String(err)}`;
    }
    await showAccount();
  });

  (document.getElementById('test') as HTMLButtonElement).addEventListener('click', async () => {
    const next = read(settings);
    const problems = validateSettings(next);
    if (problems.length > 0) { status.textContent = problems.join('\n'); return; }
    status.textContent = 'Signing in...';
    try {
      const auth = await authFor(next);
      const token = await auth.signIn();
      const granted = tokenScopes(token);
      const missing = SCOPE_NAMES.filter((s) => !granted.includes(s));
      const graph = new GraphClient({ getToken: (force) => auth.getToken(force) });
      await graph.get('/deviceManagement/managedDevices?$top=1&$select=id');
      status.textContent = missing.length === 0
        ? 'Connection works. All required permissions are granted.'
        : `Signed in, but these permissions are missing: ${missing.join(', ')}. Add them and grant admin consent.`;
    } catch (err) {
      status.textContent = `Test failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  });
}

/** "Device pages": one switch per portal, showing the real site access, also when it changes in the browser. */
async function devicePages(): Promise<void> {
  const portalsBox = document.getElementById('portals') as HTMLElement;
  const boxes = PORTALS.map((x) => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `portal-${x.id}`;
    const label = document.createElement('label');
    label.className = 'check';
    label.htmlFor = box.id;
    label.append(box, ` Allow Setting Lens on ${x.title} (${new URL(x.origin.replace('/*', '/')).hostname})`);
    portalsBox.append(label);
    box.addEventListener('change', async () => {
      // enable() asks first, inside this click: the browser shows its prompt only during a user gesture.
      if (box.checked) box.checked = await enable(x.id, chrome.permissions, chrome.scripting);
      else await disable(x.id, chrome.permissions, chrome.scripting);
      status.textContent = `${x.title} device pages are ${box.checked ? 'on' : 'off'}.`;
    });
    return { x, box };
  });
  const showAccess = async () => { for (const { x, box } of boxes) box.checked = await hasAccess(x.id, chrome.permissions); };
  chrome.permissions.onAdded.addListener(() => void showAccess());
  chrome.permissions.onRemoved.addListener(() => void showAccess());
  await showAccess();
}

main().catch((e: unknown) => { status.textContent = `Options failed to load: ${e instanceof Error ? e.message : String(e)}`; });
devicePages().catch((e: unknown) => { status.textContent = `Device pages failed to load: ${e instanceof Error ? e.message : String(e)}`; });
