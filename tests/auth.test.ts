import { describe, expect, it, vi } from 'vitest';
import type { AccountState } from '../src/auth/account';
import { Auth, NeedsConsent, NeedsSignIn, type AccountLike, type AccountStoreLike, type MsalLike } from '../src/auth/auth';

function setup(opts: { account?: boolean; silentFails?: boolean; flowResponse?: string } = {}) {
  let active: AccountLike | null = opts.account ? { homeAccountId: 'h1' } : null;
  const msal: MsalLike = {
    getActiveAccount: () => active,
    getAllAccounts: () => (active ? [active] : []),
    setActiveAccount: vi.fn((a: AccountLike | null) => { active = a; }),
    acquireTokenSilent: vi.fn(async (r: { scopes: string[]; forceRefresh?: boolean }) => {
      if (opts.silentFails) throw new Error('interaction_required');
      return { accessToken: r.forceRefresh ? 'refreshed' : 'cached', account: active };
    }),
    loginRedirect: vi.fn(async (r: { scopes: string[]; prompt?: string }) => { auth.onRedirectNavigate(`https://login.microsoftonline.com/t/oauth2/v2.0/authorize?prompt=${r.prompt}`); }),
    handleRedirectPromise: vi.fn(async () => ({ accessToken: 'from-code', account: { homeAccountId: 'h2' } })),
    clearCache: vi.fn(async () => {}),
  };
  const webAuthFlow = vi.fn(async (_url: string, _interactive: boolean) => opts.flowResponse ?? 'https://x.chromiumapp.org/#code=abc&state=s');
  const clearInteraction = vi.fn();
  const auth = new Auth(msal, webAuthFlow, ['scope'], clearInteraction);
  return { auth, msal, webAuthFlow, clearInteraction };
}

describe('Auth.getToken', () => {
  it('uses the MSAL cache first', async () => {
    const { auth, webAuthFlow } = setup({ account: true });
    expect(await auth.getToken()).toBe('cached');
    expect(webAuthFlow).not.toHaveBeenCalled();
  });
  it('passes forceRefresh through', async () => {
    const { auth } = setup({ account: true });
    expect(await auth.getToken(true)).toBe('refreshed');
  });
  it('falls back to prompt=none without a window', async () => {
    const { auth, webAuthFlow, msal } = setup({ account: true, silentFails: true });
    expect(await auth.getToken()).toBe('from-code');
    expect(webAuthFlow).toHaveBeenCalledWith(expect.stringContaining('prompt=none'), false);
    expect(msal.handleRedirectPromise).toHaveBeenCalledWith({ hash: '#code=abc&state=s', navigateToLoginRequestUrl: false });
    expect(msal.setActiveAccount).toHaveBeenCalledWith({ homeAccountId: 'h2' });
  });
  it('throws NeedsSignIn when prompt=none needs interaction', async () => {
    const { auth, clearInteraction } = setup({ flowResponse: 'https://x.chromiumapp.org/#error=login_required&error_description=x' });
    await expect(auth.getToken()).rejects.toBeInstanceOf(NeedsSignIn);
    expect(clearInteraction).toHaveBeenCalled();
  });
  it('shares one web auth flow between concurrent callers', async () => {
    const { auth, webAuthFlow } = setup();
    const tokens = await Promise.all([auth.getToken(), auth.getToken(), auth.getToken()]);
    expect(tokens).toEqual(['from-code', 'from-code', 'from-code']);
    expect(webAuthFlow).toHaveBeenCalledTimes(1);
  });
});

describe('Auth.signIn', () => {
  it('runs the interactive flow with account selection', async () => {
    const { auth, webAuthFlow } = setup();
    expect(await auth.signIn()).toBe('from-code');
    expect(webAuthFlow).toHaveBeenCalledWith(expect.stringContaining('prompt=select_account'), true);
  });
});

function withStore(initial: AccountState, opts: Parameters<typeof setup>[0] = {}) {
  const s = setup(opts);
  let state = initial;
  const store: AccountStoreLike = {
    get: vi.fn(async () => state),
    signedIn: vi.fn(async (username: string) => { state = { username, signedOut: false }; }),
    signedOut: vi.fn(async () => { state = { username: null, signedOut: true }; }),
  };
  const auth = new Auth(s.msal, s.webAuthFlow, ['scope'], s.clearInteraction, store);
  // The fake loginRedirect reports to the Auth made in setup; point it at this one.
  s.msal.loginRedirect = vi.fn(async (r: { prompt?: string; loginHint?: string }) => {
    auth.onRedirectNavigate(`https://login.microsoftonline.com/t/oauth2/v2.0/authorize?prompt=${r.prompt}${r.loginHint ? `&login_hint=${r.loginHint}` : ''}`);
  });
  s.msal.handleRedirectPromise = vi.fn(async () => ({ accessToken: 'from-code', account: { homeAccountId: 'h2', username: 'admin@contoso.test' } }));
  return { ...s, auth, store, state: () => state };
}

describe('Auth with an account store', () => {
  it('does not sign in silently after a sign-out', async () => {
    const { auth, webAuthFlow } = withStore({ username: null, signedOut: true });
    await expect(auth.getToken()).rejects.toBeInstanceOf(NeedsSignIn);
    expect(webAuthFlow).not.toHaveBeenCalled();
  });

  it('hints the remembered account to prompt=none', async () => {
    const { auth, webAuthFlow } = withStore({ username: 'admin@contoso.test', signedOut: false });
    expect(await auth.getToken()).toBe('from-code');
    expect(webAuthFlow).toHaveBeenCalledWith(expect.stringContaining('prompt=none&login_hint=admin@contoso.test'), false);
  });

  it('records the account an interactive sign-in picked and clears the sign-out', async () => {
    const { auth, store, state } = withStore({ username: null, signedOut: true });
    await auth.signIn();
    expect(store.signedIn).toHaveBeenCalledWith('admin@contoso.test');
    expect(state()).toEqual({ username: 'admin@contoso.test', signedOut: false });
    expect(auth.username()).toBe('admin@contoso.test');
  });

  it('does not rewrite the store when prompt=none returns the remembered account', async () => {
    const { auth, store } = withStore({ username: 'admin@contoso.test', signedOut: false });
    await auth.getToken();
    expect(store.signedIn).not.toHaveBeenCalled();
  });

  it('signs out: drops the MSAL cache and the active account, then records the sign-out', async () => {
    const { auth, msal, store, state } = withStore({ username: 'admin@contoso.test', signedOut: false }, { account: true });
    await auth.signOut();
    expect(msal.clearCache).toHaveBeenCalled();
    expect(msal.setActiveAccount).toHaveBeenCalledWith(null);
    expect(auth.username()).toBeNull();
    expect(store.signedOut).toHaveBeenCalled();
    expect(state()).toEqual({ username: null, signedOut: true });
    await expect(auth.getToken()).rejects.toBeInstanceOf(NeedsSignIn);
  });

  it('clearCache drops tokens on this page only and leaves the store alone', async () => {
    const { auth, msal, store } = withStore({ username: 'admin@contoso.test', signedOut: false }, { account: true });
    await auth.clearCache();
    expect(msal.clearCache).toHaveBeenCalled();
    expect(store.signedOut).not.toHaveBeenCalled();
  });
});

describe('added scopes', () => {
  it('asks the MSAL cache for the base and the added scopes', async () => {
    const { auth, msal } = setup({ account: true });
    await auth.getToken(false, ['extra']);
    expect(msal.acquireTokenSilent).toHaveBeenCalledWith(expect.objectContaining({ scopes: ['scope', 'extra'] }));
  });
  it('throws NeedsConsent when the added scopes are not granted', async () => {
    const { auth } = setup({ account: true, silentFails: true, flowResponse: 'https://x.chromiumapp.org/#error=consent_required&error_description=x' });
    const e = await auth.getToken(false, ['extra']).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NeedsConsent);
    expect((e as NeedsConsent).scopes).toEqual(['extra']);
  });
  it('keeps NeedsSignIn for the base scopes', async () => {
    const { auth } = setup({ silentFails: true, flowResponse: 'https://x.chromiumapp.org/#error=login_required&error_description=x' });
    await expect(auth.getToken()).rejects.toBeInstanceOf(NeedsSignIn);
  });
  it('consent opens an interactive window for the added scopes without a forced prompt', async () => {
    const { auth, msal, webAuthFlow } = setup({ account: true });
    await auth.consent(['extra']);
    expect(webAuthFlow).toHaveBeenCalledWith(expect.any(String), true);
    const req = (msal.loginRedirect as ReturnType<typeof vi.fn>).mock.calls[0][0] as { scopes: string[]; prompt?: string };
    expect(req.scopes).toEqual(['scope', 'extra']);
    expect(req.prompt).toBeUndefined();
  });
});
