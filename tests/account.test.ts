import { describe, expect, it, vi } from 'vitest';
import { ACCOUNT_KEY, AccountStore, accountChanged, describeAccount, parseAccount, watchAccount, type ChangeListener } from '../src/auth/account';

function area(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  return {
    data,
    get: vi.fn(async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))),
    set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(data, items); }),
  };
}

describe('parseAccount', () => {
  it('reads a stored account and falls back to nobody, not signed out', () => {
    expect(parseAccount({ username: 'admin@contoso.test', signedOut: false })).toEqual({ username: 'admin@contoso.test', signedOut: false });
    expect(parseAccount({ username: null, signedOut: true })).toEqual({ username: null, signedOut: true });
    expect(parseAccount(undefined)).toEqual({ username: null, signedOut: false });
    expect(parseAccount('junk')).toEqual({ username: null, signedOut: false });
    expect(parseAccount({ username: 7, signedOut: 'yes' })).toEqual({ username: null, signedOut: false });
  });
});

describe('AccountStore', () => {
  it('records a sign-in and clears the signed-out flag', async () => {
    const a = area({ [ACCOUNT_KEY]: { username: null, signedOut: true } });
    const store = new AccountStore(a);
    await store.signedIn('admin@contoso.test');
    expect(await store.get()).toEqual({ username: 'admin@contoso.test', signedOut: false });
  });

  it('records a sign-out and forgets the account', async () => {
    const a = area({ [ACCOUNT_KEY]: { username: 'admin@contoso.test', signedOut: false } });
    const store = new AccountStore(a);
    await store.signedOut();
    expect(a.data[ACCOUNT_KEY]).toEqual({ username: null, signedOut: true });
    expect(await store.get()).toEqual({ username: null, signedOut: true });
  });

  it('reads nothing stored as signed in to nobody', async () => {
    expect(await new AccountStore(area()).get()).toEqual({ username: null, signedOut: false });
  });
});

describe('accountChanged', () => {
  const signedIn = (username: string) => ({ username, signedOut: false });
  const out = { username: null, signedOut: true };

  it('is true when the account is signed out elsewhere', () => {
    expect(accountChanged({ oldValue: signedIn('admin@contoso.test'), newValue: out }, 'admin@contoso.test')).toBe(true);
  });

  it('is true when another account signs in', () => {
    expect(accountChanged({ oldValue: signedIn('admin@contoso.test'), newValue: signedIn('other@fabrikam.test') }, 'admin@contoso.test')).toBe(true);
    expect(accountChanged({ oldValue: out, newValue: signedIn('admin@contoso.test') }, null)).toBe(true);
  });

  it('ignores the sign-in this page made itself, whatever the case', () => {
    expect(accountChanged({ oldValue: out, newValue: signedIn('Admin@Contoso.test') }, 'admin@contoso.test')).toBe(false);
  });

  it('ignores a sign-out that was already recorded', () => {
    expect(accountChanged({ oldValue: out, newValue: out }, null)).toBe(false);
  });
});

describe('watchAccount', () => {
  function events() {
    let listener: Parameters<ChangeListener['addListener']>[0] = () => {};
    const onChanged: ChangeListener = { addListener: (l) => { listener = l; } };
    return { onChanged, fire: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => listener(changes, areaName) };
  }

  it('calls back once for a sign-out in local storage', () => {
    const { onChanged, fire } = events();
    const changed = vi.fn();
    watchAccount(onChanged, () => 'admin@contoso.test', changed);
    fire({ [ACCOUNT_KEY]: { oldValue: { username: 'admin@contoso.test', signedOut: false }, newValue: { username: null, signedOut: true } } }, 'local');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('ignores other keys, other areas and its own sign-in', () => {
    const { onChanged, fire } = events();
    const changed = vi.fn();
    watchAccount(onChanged, () => 'admin@contoso.test', changed);
    fire({ theme: { newValue: 'dark' } }, 'local');
    fire({ [ACCOUNT_KEY]: { newValue: { username: null, signedOut: true } } }, 'sync');
    fire({ [ACCOUNT_KEY]: { oldValue: { username: null, signedOut: true }, newValue: { username: 'admin@contoso.test', signedOut: false } } }, 'local');
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('describeAccount', () => {
  it('names the account, a sign-out, or nobody', () => {
    expect(describeAccount({ username: 'admin@contoso.test', signedOut: false })).toBe('Signed in as admin@contoso.test.');
    expect(describeAccount({ username: null, signedOut: true })).toBe('Signed out. The next sign-in asks which account to use.');
    expect(describeAccount({ username: null, signedOut: false })).toBe('Not signed in.');
  });
});
