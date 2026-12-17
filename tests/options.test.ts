// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_KEY } from '../src/auth/account';

type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void;

const fake = vi.hoisted(() => ({
  createBrowserAuth: undefined as unknown as (clientId: string, tenantId: string) => Promise<unknown>,
  tokenScopes: (() => []) as (token: string) => string[],
  reloadPage: (() => {}) as () => void,
}));
vi.mock('../src/auth/browser', () => ({
  createBrowserAuth: (clientId: string, tenantId: string) => fake.createBrowserAuth(clientId, tenantId),
  tokenScopes: (token: string) => fake.tokenScopes(token),
}));
vi.mock('../src/options/page', () => ({ reloadPage: () => fake.reloadPage() }));

const body = readFileSync('src/options/options.html', 'utf8').match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[^>]*><\/script>/g, '');

function setup(opts: { account?: unknown; sync?: Record<string, unknown>; managed?: Record<string, unknown>; granted?: string[]; origins?: string[]; answer?: boolean } = {}) {
  document.body.innerHTML = body;
  const local: Record<string, unknown> = opts.account === undefined ? {} : { [ACCOUNT_KEY]: opts.account };
  const listeners: Listener[] = [];
  const setLocal = async (items: Record<string, unknown>) => {
    const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
    for (const [k, v] of Object.entries(items)) { changes[k] = { oldValue: local[k], newValue: v }; local[k] = v; }
    for (const l of listeners) l(changes, 'local');
  };
  const pick = (data: Record<string, unknown>) => async (keys?: string[] | null) => (keys ? Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])) : { ...data });
  const site = fakeSites(opts.origins ?? [], opts.answer ?? true);
  const sync = { clientId: '00000000-0000-0000-0000-000000000001', tenantId: 'contoso.test', ...opts.sync };
  vi.stubGlobal('chrome', {
    storage: {
      local: { get: vi.fn(pick(local)), set: vi.fn(setLocal) },
      sync: { get: vi.fn(pick(sync)), set: vi.fn(async () => {}) },
      managed: { get: vi.fn(pick(opts.managed ?? {})) },
      onChanged: { addListener: (l: Listener) => { listeners.push(l); } },
    },
    identity: { getRedirectURL: () => 'https://abc.chromiumapp.org/' },
    permissions: site.permissions,
    scripting: site.scripting,
  });
  vi.stubGlobal('DEV_DEFAULTS', {});
  const auth = {
    signIn: vi.fn(async () => { await setLocal({ [ACCOUNT_KEY]: { username: 'admin@contoso.test', signedOut: false } }); return 'token'; }),
    signOut: vi.fn(async () => { await setLocal({ [ACCOUNT_KEY]: { username: null, signedOut: true } }); }),
    getToken: vi.fn(async () => 'token'),
    consent: vi.fn(async () => 'token'),
  };
  fake.createBrowserAuth = vi.fn(async () => auth);
  fake.tokenScopes = () => opts.granted ?? [];
  fake.reloadPage = vi.fn();
  return { auth, local, site };
}

/** chrome.permissions and chrome.scripting for the optional device page sites; `answer` is the user's reply to the prompt. */
function fakeSites(granted: string[], answer: boolean) {
  const origins = new Set(granted);
  const scripts = new Set<string>();
  const added: (() => void)[] = [];
  const removed: (() => void)[] = [];
  const permissions = {
    contains: vi.fn(async (p: { origins: string[] }) => p.origins.every((o) => origins.has(o))),
    request: vi.fn(async (p: { origins: string[] }) => { if (answer) p.origins.forEach((o) => origins.add(o)); return answer; }),
    remove: vi.fn(async (p: { origins: string[] }) => { p.origins.forEach((o) => origins.delete(o)); return true; }),
    onAdded: { addListener: (l: () => void) => { added.push(l); } },
    onRemoved: { addListener: (l: () => void) => { removed.push(l); } },
  };
  const scripting = {
    getRegisteredContentScripts: async () => [...scripts].map((id) => ({ id })),
    registerContentScripts: async (s: { id: string }[]) => { s.forEach((x) => scripts.add(x.id)); },
    unregisterContentScripts: async (f: { ids: string[] }) => { f.ids.forEach((id) => scripts.delete(id)); },
  };
  /** The user removed a site's access in the browser's extension page. */
  const revoke = (origin: string) => { origins.delete(origin); for (const l of removed) l(); };
  return { origins, scripts, permissions, scripting, revoke };
}

const el = (id: string) => document.getElementById(id) as HTMLElement;
const settle = () => new Promise((r) => setTimeout(r, 0));
async function load(): Promise<void> {
  vi.resetModules();
  await import('../src/options/options');
  await settle();
}

describe('options page account', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });

  it('shows the signed-in account with a Sign out button', async () => {
    setup({ account: { username: 'admin@contoso.test', signedOut: false } });
    await load();
    expect(el('account').textContent).toBe('Signed in as admin@contoso.test.');
    expect(el('signOut').hidden).toBe(false);
    expect(el('signIn').hidden).toBe(true);
  });

  it('shows a Sign in button when nobody is signed in', async () => {
    setup();
    await load();
    expect(el('account').textContent).toBe('Not signed in.');
    expect(el('signIn').hidden).toBe(false);
    expect(el('signOut').hidden).toBe(true);
  });

  it('signs out through Auth and then offers Sign in', async () => {
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false } });
    await load();
    el('signOut').click();
    await settle();
    expect(auth.signOut).toHaveBeenCalled();
    expect(el('account').textContent).toBe('Signed out. The next sign-in asks which account to use.');
    expect(el('signIn').hidden).toBe(false);
    expect(el('signOut').hidden).toBe(true);
  });

  it('records the sign-out even when the settings are incomplete', async () => {
    const { local } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, sync: { clientId: '' } });
    await load();
    el('signOut').click();
    await settle();
    expect(fake.createBrowserAuth).not.toHaveBeenCalled();
    expect(local[ACCOUNT_KEY]).toEqual({ username: null, signedOut: true });
    expect(el('signIn').hidden).toBe(false);
  });

  it('signs in with the entered IDs and shows the account', async () => {
    const { auth } = setup({ account: { username: null, signedOut: true } });
    await load();
    el('signIn').click();
    await settle();
    expect(fake.createBrowserAuth).toHaveBeenCalledWith('00000000-0000-0000-0000-000000000001', 'contoso.test');
    expect(auth.signIn).toHaveBeenCalled();
    expect(el('account').textContent).toBe('Signed in as admin@contoso.test.');
    expect(el('signOut').hidden).toBe(false);
    expect(el('signIn').hidden).toBe(true);
  });

  it('follows a sign-in made in the panel', async () => {
    const { local } = setup();
    await load();
    await (chrome.storage.local.set as (i: Record<string, unknown>) => Promise<void>)({ [ACCOUNT_KEY]: { username: 'admin@contoso.test', signedOut: false } });
    await settle();
    expect(local[ACCOUNT_KEY]).toBeTruthy();
    expect(el('account').textContent).toBe('Signed in as admin@contoso.test.');
  });
});

describe('options page sections', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });
  const APPS = 'DeviceManagementApps.Read.All';
  const rows = () => [...document.querySelectorAll<HTMLTableRowElement>('#sections tbody tr')];
  const cells = (r: HTMLTableRowElement) => [...r.cells].map((c) => c.textContent?.trim());
  const box = (r: HTMLTableRowElement) => r.querySelector('input') as HTMLInputElement;
  const submit = async () => { el('form').dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  const saved = () => (chrome.storage.sync.set as unknown as { mock: { calls: Record<string, unknown>[][] } }).mock.calls.at(-1)?.[0];

  it('lists the four optional sections with their permission, all included by default', async () => {
    setup();
    await load();
    expect(rows().map((r) => cells(r)[0])).toEqual(['Apps', 'Scripts and remediations', 'Enrollment', 'App protection']);
    expect(cells(rows()[0])[2]).toBe(APPS);
    expect(rows().every((r) => box(r).checked && !box(r).disabled)).toBe(true);
  });
  it('says Sign in to see while nobody is signed in', async () => {
    setup();
    await load();
    expect(rows().map((r) => cells(r)[3])).toEqual(['Sign in to see', 'Sign in to see', 'Sign in to see', 'Sign in to see']);
  });
  it('shows Granted and Not granted from the token scopes when signed in', async () => {
    setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS] });
    await load();
    expect(rows().map((r) => cells(r)[3])).toEqual(['Granted', 'Not granted', 'Not granted', 'Granted']);
  });
  it('shows the saved choice and saves the included sections', async () => {
    setup({ sync: { sections: ['apps', 'scripts', 'enrollment'] } });
    await load();
    expect(rows().map((r) => box(r).checked)).toEqual([true, true, true, false]);
    box(rows()[1]).click();
    await submit();
    expect(saved()).toEqual(expect.objectContaining({ sections: ['apps', 'enrollment'] }));
  });
  it('locks the checkboxes when the organization sets the sections and does not save them', async () => {
    setup({ managed: { sections: ['apps'] } });
    await load();
    expect(rows().map((r) => box(r).checked)).toEqual([true, false, false, false]);
    expect(rows().every((r) => box(r).disabled)).toBe(true);
    expect(el('sections-managed').hidden).toBe(false);
    await submit();
    expect(saved()).not.toHaveProperty('sections');
  });
  it('grants the missing scopes in one consent window, then reloads with a one-shot status refresh', async () => {
    sessionStorage.clear();
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS] });
    await load();
    el('grantSections').click();
    await settle();
    await settle();
    expect(auth.consent).toHaveBeenCalledTimes(1);
    expect(auth.consent).toHaveBeenCalledWith(['https://graph.microsoft.com/DeviceManagementScripts.Read.All', 'https://graph.microsoft.com/DeviceManagementServiceConfig.Read.All']);
    expect(sessionStorage.getItem('statusRefresh')).not.toBeNull();
    expect(fake.reloadPage).toHaveBeenCalledTimes(1);
  });
  it('neither reloads nor sets the flag when consent fails, and shows the error', async () => {
    sessionStorage.clear();
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS] });
    auth.consent.mockRejectedValueOnce(new Error('access_denied'));
    await load();
    el('grantSections').click();
    await settle();
    await settle();
    expect(fake.reloadPage).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('statusRefresh')).toBeNull();
    expect(el('status').textContent).toBe('Access was not granted: access_denied');
  });
  it('reads the status from a forced token refresh once after such a reload, and clears the flag', async () => {
    sessionStorage.clear();
    sessionStorage.setItem('statusRefresh', '1');
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS] });
    await load();
    expect(auth.getToken).toHaveBeenCalledWith(true);
    expect(auth.getToken).not.toHaveBeenCalledWith(false);
    expect(sessionStorage.getItem('statusRefresh')).toBeNull();
    expect(rows().map((r) => cells(r)[3])).toEqual(['Granted', 'Not granted', 'Not granted', 'Granted']);
  });
  it('reads the status from the token cache on a normal load', async () => {
    sessionStorage.clear();
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS] });
    await load();
    expect(auth.getToken).toHaveBeenCalledWith(false);
    expect(auth.getToken).not.toHaveBeenCalledWith(true);
  });
  it('asks for nothing when the included sections have every permission', async () => {
    const { auth } = setup({ account: { username: 'admin@contoso.test', signedOut: false }, granted: [APPS], sync: { sections: ['apps', 'appProtection'] } });
    await load();
    el('grantSections').click();
    await settle();
    expect(auth.consent).not.toHaveBeenCalled();
    expect(el('status').textContent).toBe('The included sections have every permission they need.');
  });
});

describe('options page device pages', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });
  const box = (id: string) => el(`portal-${id}`) as HTMLInputElement;
  const toggle = async (id: string) => { box(id).click(); await settle(); await settle(); };

  it('shows one switch per portal with the real site access', async () => {
    setup({ origins: ['https://security.microsoft.com/*'] });
    await load();
    expect([...document.querySelectorAll('#portals input')].map((b) => b.id)).toEqual(['portal-defender', 'portal-entra', 'portal-azure']);
    expect([box('defender').checked, box('entra').checked, box('azure').checked]).toEqual([true, false, false]);
    expect(el('portals').textContent).toContain('Allow Setting Lens on Microsoft Defender (security.microsoft.com)');
  });

  it('asks the browser when switched on and registers the Defender script', async () => {
    const { site } = setup();
    await load();
    await toggle('defender');
    expect(site.permissions.request).toHaveBeenCalledWith({ origins: ['https://security.microsoft.com/*'] });
    expect(box('defender').checked).toBe(true);
    expect([...site.scripts]).toEqual(['defender']);
    expect(el('status').textContent).toBe('Microsoft Defender device pages are on.');
  });

  it('stays off when the user declines the prompt', async () => {
    const { site } = setup({ answer: false });
    await load();
    await toggle('entra');
    expect(box('entra').checked).toBe(false);
    expect(site.origins.size).toBe(0);
    expect(el('status').textContent).toBe('Microsoft Entra admin center device pages are off.');
  });

  it('removes the site access and the script when switched off', async () => {
    const { site } = setup({ origins: ['https://security.microsoft.com/*'] });
    await load();
    await toggle('defender');
    expect(site.permissions.remove).toHaveBeenCalledWith({ origins: ['https://security.microsoft.com/*'] });
    expect(box('defender').checked).toBe(false);
    expect(site.scripts.size).toBe(0);
  });

  it('unticks a switch when the access is removed in the browser', async () => {
    const { site } = setup({ origins: ['https://portal.azure.com/*'] });
    await load();
    expect(box('azure').checked).toBe(true);
    site.revoke('https://portal.azure.com/*');
    await settle();
    expect(box('azure').checked).toBe(false);
  });
});

describe('options page setup', () => {
  it('lists every Graph permission on its own line, the optional ones in their own list', async () => {
    const { APPS_SCOPE, SCRIPTS_SCOPE, SERVICE_CONFIG_SCOPE, SCOPE_NAMES } = await import('../src/core/constants');
    document.body.innerHTML = body;
    const lists = [...document.querySelectorAll('ol > li ul')].map((ul) => [...ul.querySelectorAll('li code')].map((c) => c.textContent));
    expect(lists).toEqual([[...SCOPE_NAMES], [APPS_SCOPE, SCRIPTS_SCOPE, SERVICE_CONFIG_SCOPE]]);
    const step = [...document.querySelectorAll('ol > li')].find((li) => li.querySelector('ul'))?.textContent ?? '';
    expect(step).toMatch(/Optional, per section/);
  });
});

describe('options page save', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });
  const submit = async () => { el('form').dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  const edit = (id: string, value: string) => { const i = el(id) as HTMLInputElement; i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const unsaved = () => el('save').classList.contains('unsaved') && !el('unsaved').hidden;

  it('marks Save while a change is not saved, and clears it when the change is undone', async () => {
    setup();
    await load();
    expect(unsaved()).toBe(false);
    expect(el('unsaved').hidden).toBe(true);
    edit('tenantId', 'fabrikam.test');
    expect(unsaved()).toBe(true);
    edit('tenantId', 'contoso.test');
    expect(unsaved()).toBe(false);
  });

  it('marks Save for a ticked box and clears it once saved', async () => {
    setup();
    await load();
    const box = el('backgroundTabs') as HTMLInputElement;
    box.checked = !box.checked;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(unsaved()).toBe(true);
    await submit();
    expect(unsaved()).toBe(false);
  });

  it('keeps the mark when the settings are not valid and nothing is saved', async () => {
    setup();
    await load();
    edit('clientId', 'not-a-guid');
    await submit();
    expect(unsaved()).toBe(true);
  });
});
