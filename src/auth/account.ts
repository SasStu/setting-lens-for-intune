/**
 * Who is signed in, shared by every extension page through chrome.storage.local.
 * Tokens stay in each page's own sessionStorage, which other pages cannot reach, so a sign-out on the
 * options page is recorded here and each open panel drops its own tokens when it sees the change.
 * The flag lives in storage.local, not storage.session, so a sign-out also holds after a browser restart:
 * until the next interactive sign-in, no page signs in silently with prompt=none.
 */
export const ACCOUNT_KEY = 'account';

export interface AccountState { username: string | null; signedOut: boolean }

export interface StorageAreaLike {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export interface ChangeListener {
  addListener(l: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void): void;
}

export function parseAccount(value: unknown): AccountState {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    username: typeof v.username === 'string' && v.username ? v.username : null,
    signedOut: v.signedOut === true,
  };
}

export class AccountStore {
  constructor(private readonly area: StorageAreaLike) {}

  async get(): Promise<AccountState> {
    return parseAccount((await this.area.get([ACCOUNT_KEY]))[ACCOUNT_KEY]);
  }

  signedIn(username: string): Promise<void> {
    return this.area.set({ [ACCOUNT_KEY]: { username, signedOut: false } satisfies AccountState });
  }

  signedOut(): Promise<void> {
    return this.area.set({ [ACCOUNT_KEY]: { username: null, signedOut: true } satisfies AccountState });
  }
}

const same = (a: string | null, b: string | null) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

/** True when a page signed in as `mine` must drop its tokens: a sign-out elsewhere, or another account signed in. */
export function accountChanged(change: { oldValue?: unknown; newValue?: unknown }, mine: string | null): boolean {
  const before = parseAccount(change.oldValue);
  const after = parseAccount(change.newValue);
  if (after.signedOut) return !before.signedOut;
  return after.username !== null && !same(after.username, mine);
}

export function watchAccount(onChanged: ChangeListener, mine: () => string | null, changed: () => void): void {
  onChanged.addListener((changes, area) => {
    if (area === 'local' && ACCOUNT_KEY in changes && accountChanged(changes[ACCOUNT_KEY], mine())) changed();
  });
}

export function describeAccount(state: AccountState): string {
  if (state.username) return `Signed in as ${state.username}.`;
  if (state.signedOut) return 'Signed out. The next sign-in asks which account to use.';
  return 'Not signed in.';
}
