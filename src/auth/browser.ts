import { PublicClientApplication } from '@azure/msal-browser';
import { SCOPES } from '../core/constants';
import { AccountStore } from './account';
import { Auth, type MsalLike } from './auth';

export function webAuthFlow(url: string, interactive: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive }, (responseUrl) => {
      if (chrome.runtime.lastError || !responseUrl) reject(new Error(chrome.runtime.lastError?.message ?? 'The sign-in window returned nothing.'));
      else resolve(responseUrl);
    });
  });
}

/** MSAL leaves an interaction flag behind when a web auth flow is cancelled; clear it so the next attempt can start. */
export function clearInteraction(): void {
  for (const k of Object.keys(sessionStorage)) if (k.includes('interaction.status')) sessionStorage.removeItem(k);
}

export async function createBrowserAuth(clientId: string, tenantId: string): Promise<Auth> {
  let auth: Auth | null = null;
  const msal = new PublicClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      redirectUri: chrome.identity.getRedirectURL(),
      onRedirectNavigate: (url: string) => auth?.onRedirectNavigate(url) ?? false,
    },
    // Tokens live only as long as the panel. Reopening uses prompt=none (docs/graph-notes.md#sign-in-from-a-side-panel).
    cache: { cacheLocation: 'sessionStorage' },
  });
  await msal.initialize();
  const store = new AccountStore(chrome.storage.local);
  // Signed out while this page was open (a reload keeps sessionStorage): drop what is left.
  if ((await store.get()).signedOut) await msal.clearCache();
  const first = msal.getAllAccounts()[0];
  if (first) msal.setActiveAccount(first);
  // PublicClientApplication's types are wider than MsalLike; the methods used match.
  auth = new Auth(msal as unknown as MsalLike, webAuthFlow, SCOPES, clearInteraction, store);
  return auth;
}

/** Scopes in an access token, for the options page connection test. Never logs the token. */
export function tokenScopes(accessToken: string): string[] {
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { scp?: string };
    return (payload.scp ?? '').split(' ').filter(Boolean);
  } catch {
    return [];
  }
}
