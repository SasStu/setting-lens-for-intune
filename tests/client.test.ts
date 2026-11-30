import { describe, expect, it, vi } from 'vitest';
import { createLimiter, GraphClient, GraphError, guard, Superseded } from '../src/graph/client';

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
function fakeFetch(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = replies.shift();
    if (!r) throw new Error('no more replies');
    const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {});
    return new Response(text, { status: r.status, headers: r.headers });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}
const noSleep = vi.fn(async () => {});
function client(replies: Reply[], getToken: (force: boolean) => Promise<string> = vi.fn(async () => 'tok')) {
  const f = fakeFetch(replies);
  return { c: new GraphClient({ getToken, fetch: f.fn, sleep: noSleep }), calls: f.calls, getToken };
}

describe('GraphClient', () => {
  it('sends the bearer token and parses JSON', async () => {
    const { c, calls } = client([{ status: 200, body: { id: 'x' } }]);
    expect(await c.get('/deviceManagement/managedDevices/x')).toEqual({ id: 'x' });
    expect(calls[0].url).toBe('https://graph.microsoft.com/beta/deviceManagement/managedDevices/x');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('follows nextLink', async () => {
    const { c, calls } = client([
      { status: 200, body: { value: [1, 2], '@odata.nextLink': 'https://graph.microsoft.com/beta/next?page=2' } },
      { status: 200, body: { value: [3] } },
    ]);
    expect(await c.getAll('/things')).toEqual([1, 2, 3]);
    expect(calls[1].url).toBe('https://graph.microsoft.com/beta/next?page=2');
  });

  it('refuses a nextLink to another host before fetching a token for it', async () => {
    const { c, calls, getToken } = client([
      { status: 200, body: { value: [1], '@odata.nextLink': 'https://evil.example/x' } },
      { status: 200, body: { value: [2] } },
    ]);
    const err = await c.getAll('/things').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GraphError);
    expect((err as GraphError).status).toBe(0);
    expect((err as GraphError).message).toContain('evil.example');
    expect(calls.map((x) => x.url)).not.toContain('https://evil.example/x');
    expect(calls).toHaveLength(1);
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it('keeps a Graph error note short: the inner Message, without ids, proxy URL or headers', async () => {
    const inner = JSON.stringify({
      _version: 3,
      Message: 'Found invalid token id or profile identifier in the request - Operation ID (for customer support): 00000000-0000-0000-0000-000000000001 - Activity ID: 00000000-0000-0000-0000-000000000002 - Url: https://proxy.example/StatelessDeviceManagementFEService/x - CustomApiErrorPhrase: ',
      CustomApiErrorPhrase: '', RetryAfter: null, ErrorSourceService: '', HttpHeaders: '{"x-ms-ests-server":"proxy.example"}',
    });
    const { c } = client([{ status: 400, body: { error: { code: 'BadRequest', message: inner } } }]);
    const err = await c.get('/x').catch((e: unknown) => e) as GraphError;
    expect(err.message).toBe('Graph returned 400. Found invalid token id or profile identifier in the request');
  });

  it('caps a long plain error message', async () => {
    const { c } = client([{ status: 400, body: { error: { code: 'BadRequest', message: `Bad request ${'x'.repeat(400)}` } } }]);
    const err = await c.get('/x').catch((e: unknown) => e) as GraphError;
    expect(err.message.length).toBeLessThanOrEqual(230);
    expect(err.message.startsWith('Graph returned 400. Bad request x')).toBe(true);
    expect(err.message.endsWith('...')).toBe(true);
  });

  it('retries 429 with Retry-After', async () => {
    noSleep.mockClear();
    const { c } = client([{ status: 429, headers: { 'Retry-After': '2' } }, { status: 200, body: { ok: true } }]);
    expect(await c.get('/x')).toEqual({ ok: true });
    expect(noSleep).toHaveBeenCalledWith(2000);
  });

  it('gives up after 5 tries', async () => {
    const { c, calls } = client(Array.from({ length: 5 }, () => ({ status: 503 })));
    await expect(c.get('/x')).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(5);
  });

  it('refreshes the token once on 401', async () => {
    const getToken = vi.fn(async (force: boolean) => (force ? 'fresh' : 'old'));
    const { c, calls } = client([{ status: 401 }, { status: 200, body: { ok: 1 } }], getToken);
    expect(await c.get('/x')).toEqual({ ok: 1 });
    expect(getToken).toHaveBeenLastCalledWith(true);
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer fresh');
  });

  it('names the scopes on 403 and does not retry', async () => {
    const { c, calls } = client([{ status: 403, body: { error: { message: 'Forbidden' } } }]);
    const err = await c.get<never>('/x').catch((e: GraphError) => e);
    expect(err).toBeInstanceOf(GraphError);
    expect(err.message).toContain('DeviceManagementConfiguration.Read.All');
    expect(calls).toHaveLength(1);
  });

  it('pages a report and reads text bodies', async () => {
    const page = (n: number, total: number) => ({ TotalRowCount: total, Schema: [{ Column: 'N' }], Values: Array.from({ length: n }, (_, i) => [i]) });
    const { c, calls } = client([{ status: 200, body: page(2, 3) }, { status: 200, body: page(1, 3) }]);
    const rows = await c.reportAll('getX', { select: ['N'], filter: 'f' }, 2);
    expect(rows).toHaveLength(3);
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ select: ['N'], filter: 'f', skip: 0, top: 2 });
    expect(JSON.parse(calls[1].init.body as string)).toMatchObject({ skip: 2, top: 2 });
    expect(calls[0].url).toBe('https://graph.microsoft.com/beta/deviceManagement/reports/getX');
  });
});

describe('throttling', () => {
  it('waits longer for 429: up to 8 tries, backoff capped at 30 s', async () => {
    noSleep.mockClear();
    const { c, calls } = client([...Array.from({ length: 7 }, () => ({ status: 429 })), { status: 200, body: { ok: true } }]);
    expect(await c.get('/x')).toEqual({ ok: true });
    expect(calls).toHaveLength(8);
    expect(noSleep.mock.calls.map((x) => (x as unknown as [number])[0])).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  });
  it('shares one limit of requests in flight across clients', async () => {
    const limiter = createLimiter(2);
    let inFlight = 0;
    let most = 0;
    const slowFetch = (async () => {
      inFlight++; most = Math.max(most, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const a = new GraphClient({ getToken: async () => 't', fetch: slowFetch, limiter });
    const b = new GraphClient({ getToken: async () => 't', fetch: slowFetch, limiter });
    await Promise.all([a.get('/1'), a.get('/2'), b.get('/3'), b.get('/4'), b.get('/5')]);
    expect(most).toBe(2);
  });
});

describe('guard', () => {
  it('stops a superseded run before its next call', async () => {
    const get = vi.fn(async () => ({}));
    let alive = true;
    const g = guard({ get, getAll: vi.fn(), post: vi.fn(), reportAll: vi.fn() } as unknown as Parameters<typeof guard>[0], () => alive);
    await g.get('/a');
    alive = false;
    await expect(g.get('/b')).rejects.toBeInstanceOf(Superseded);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
