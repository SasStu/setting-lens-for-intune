export class NeedsSignIn extends Error {
  constructor(message = 'Sign-in required.') {
    super(message);
    this.name = 'NeedsSignIn';
  }
}

/** The added scopes of a section are not granted (no consent, or the app registration lacks them). */
export class NeedsConsent extends Error {
  constructor(readonly scopes: string[]) {
    super(`Consent required for ${scopes.join(', ')}.`);
    this.name = 'NeedsConsent';
  }
}

export interface AccountLike { homeAccountId: string; username?: string }
export interface TokenResultLike { accessToken: string; account: AccountLike | null }
/** The part of @azure/msal-browser's PublicClientApplication we use. */
export interface MsalLike {
  getActiveAccount(): AccountLike | null;
  getAllAccounts(): AccountLike[];
  setActiveAccount(account: AccountLike | null): void;
  acquireTokenSilent(request: { scopes: string[]; account: AccountLike; forceRefresh?: boolean }): Promise<TokenResultLike>;
  loginRedirect(request: { scopes: string[]; prompt?: string; loginHint?: string }): Promise<void>;
  handleRedirectPromise(options: { hash: string; navigateToLoginRequestUrl: boolean }): Promise<TokenResultLike | null>;
  /** Removes tokens and accounts from this page's MSAL cache without navigating anywhere. */
  clearCache(): Promise<void>;
}
export type WebAuthFlow = (url: string, interactive: boolean) => Promise<string>;
/** The part of AccountStore (account.ts) Auth uses. */
export interface AccountStoreLike {
  get(): Promise<{ username: string | null; signedOut: boolean }>;
  signedIn(username: string): Promise<void>;
  signedOut(): Promise<void>;
}

export class Auth {
  private pendingUrl: ((url: string) => void) | null = null;
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(
    private readonly msal: MsalLike,
    private readonly webAuthFlow: WebAuthFlow,
    private readonly scopes: string[],
    private readonly clearInteraction: () => void,
    private readonly store?: AccountStoreLike,
  ) {}

  /** Pass this as MSAL's auth.onRedirectNavigate. Captures the URL and stops MSAL from navigating the page. */
  readonly onRedirectNavigate = (url: string): boolean => {
    this.pendingUrl?.(url);
    this.pendingUrl = null;
    return false;
  };

  private authorizeUrl(prompt: string | null, loginHint?: string, scopes = this.scopes): Promise<string> {
    return new Promise((resolve, reject) => {
      this.pendingUrl = resolve;
      this.msal.loginRedirect({ scopes, ...(prompt ? { prompt } : {}), ...(loginHint ? { loginHint } : {}) }).catch(reject);
    });
  }

  private async viaWebAuth(prompt: 'none' | 'select_account' | null, interactive: boolean, scopes = this.scopes, loginHint?: string): Promise<string> {
    const stored = await this.store?.get();
    // After a sign-out only an interactive sign-in may run: prompt=none would quietly reuse the old account.
    if (!interactive && stored?.signedOut) throw new NeedsSignIn('Signed out.');
    // With sessions for two accounts in the sign-in window, prompt=none needs to know which one to use.
    const url = await this.authorizeUrl(prompt, loginHint ?? (interactive ? undefined : stored?.username ?? undefined), scopes);
    let responseUrl: string;
    try {
      responseUrl = await this.webAuthFlow(url, interactive);
    } catch (e) {
      this.clearInteraction();
      throw new NeedsSignIn(e instanceof Error ? e.message : String(e));
    }
    const cut = responseUrl.search(/[#?]/);
    const response = cut >= 0 ? responseUrl.slice(cut) : '';
    const error = new URLSearchParams(response.slice(1)).get('error');
    if (error) {
      this.clearInteraction();
      throw new NeedsSignIn(error);
    }
    const result = await this.msal.handleRedirectPromise({ hash: response, navigateToLoginRequestUrl: false });
    if (!result) throw new NeedsSignIn('No sign-in result.');
    this.msal.setActiveAccount(result.account);
    const username = result.account?.username;
    if (this.store && username && (stored?.signedOut || stored?.username !== username)) await this.store.signedIn(username);
    return result.accessToken;
  }

  /** The account this page holds tokens for, if any. */
  username(): string | null {
    return this.msal.getActiveAccount()?.username ?? null;
  }

  /** Drops this page's tokens only; other pages keep theirs. */
  async clearCache(): Promise<void> {
    this.msal.setActiveAccount(null);
    await this.msal.clearCache();
  }

  /**
   * Drops this page's tokens and records the sign-out, so open panels drop theirs and no page signs in silently.
   * The IndexedDB profile and category cache stays: it is kept per tenant and holds no tokens.
   */
  async signOut(): Promise<void> {
    await this.clearCache();
    await this.store?.signedOut();
  }

  async getToken(forceRefresh = false, extra: string[] = []): Promise<string> {
    const scopes = [...this.scopes, ...extra];
    const account = this.msal.getActiveAccount() ?? this.msal.getAllAccounts()[0];
    if (account) {
      try {
        return (await this.msal.acquireTokenSilent({ scopes, account, forceRefresh })).accessToken;
      } catch {
        // fall through to prompt=none
      }
    }
    const key = scopes.join(' ');
    let flight = this.inflight.get(key);
    if (!flight) {
      flight = this.viaWebAuth('none', false, scopes).finally(() => { this.inflight.delete(key); });
      this.inflight.set(key, flight);
    }
    try {
      return await flight;
    } catch (e) {
      // Added scopes that Entra will not grant without a window: the section asks for consent.
      if (extra.length > 0) throw new NeedsConsent(extra);
      throw e instanceof NeedsSignIn ? e : new NeedsSignIn(e instanceof Error ? e.message : String(e));
    }
  }

  /** Interactive sign-in for added scopes. Entra shows its consent page only where consent is missing. */
  consent(extra: string[]): Promise<string> {
    return this.viaWebAuth(null, true, [...this.scopes, ...extra], this.username() ?? undefined);
  }


  signIn(): Promise<string> {
    return this.viaWebAuth('select_account', true);
  }
}
