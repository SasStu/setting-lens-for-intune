import { GRAPH_BASE, SCOPE_NAMES } from '../core/constants';
import type { ReportRow } from '../core/types';
import { parseReport } from './reports';

export class GraphError extends Error {
  constructor(message: string, readonly status: number, readonly url: string) {
    super(message);
    this.name = 'GraphError';
  }
}

/** A run the panel no longer shows (another device, or the same one opened again): its remaining calls stop. */
export class Superseded extends Error {
  constructor() { super('Superseded by a newer load.'); this.name = 'Superseded'; }
}

/** Caps the requests in flight across every client that shares it, so opened sections do not pile onto the device load. */
export interface Limiter { run<T>(fn: () => Promise<T>): Promise<T> }
export function createLimiter(max: number): Limiter {
  let active = 0;
  const waiting: (() => void)[] = [];
  return {
    async run<T>(fn: () => Promise<T>): Promise<T> {
      if (active >= max) await new Promise<void>((r) => waiting.push(r));
      active++;
      try {
        return await fn();
      } finally {
        active--;
        waiting.shift()?.();
      }
    },
  };
}

export interface GraphMethods {
  get<T>(path: string): Promise<T>;
  getAll<T>(path: string): Promise<T[]>;
  post<T>(path: string, body: unknown): Promise<T>;
  reportAll(report: string, body: { select: string[]; filter: string; orderBy?: string[] }, pageSize?: number): Promise<ReportRow[]>;
}
/** The same Graph calls, refused with Superseded once `alive` is false. */
export function guard<G extends GraphMethods>(g: G, alive: () => boolean): G {
  const check = () => { if (!alive()) throw new Superseded(); };
  return {
    ...g,
    get: async <T>(p: string) => { check(); return g.get<T>(p); },
    getAll: async <T>(p: string) => { check(); return g.getAll<T>(p); },
    post: async <T>(p: string, b: unknown) => { check(); return g.post<T>(p, b); },
    reportAll: async (r: string, b: { select: string[]; filter: string; orderBy?: string[] }, n?: number) => { check(); return g.reportAll(r, b, n); },
  };
}

export type TokenProvider = (forceRefresh: boolean) => Promise<string>;
export interface GraphClientOptions {
  getToken: TokenProvider;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxTries?: number;
  base?: string;
  limiter?: Limiter;
}

const RETRY = new Set([429, 503, 504]);
/** Intune throttles per tenant for a while: a 429 gets more and longer waits than other retried errors (live check). */
const THROTTLED_TRIES = 8;
const MAX_WAIT_MS = 30_000;

const MAX_NOTE = 200;
const parse = (s: string): unknown => { try { return JSON.parse(s); } catch { return undefined; } };
const field = (v: unknown, ...keys: string[]): string | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  for (const k of keys) { const x = (v as Record<string, unknown>)[k]; if (typeof x === 'string') return x; }
  return undefined;
};

/**
 * The readable part of a Graph error body. Intune services nest their own JSON in error.message
 * ({ "_version", "Message": "<text> - Operation ID ... - Url: ...", "HttpHeaders", ... }); only the text is kept.
 */
function errorText(body: string): string {
  const outer = parse(body);
  const error = outer && typeof outer === 'object' ? (outer as { error?: unknown }).error : undefined;
  let msg = field(error, 'message') ?? field(outer, 'Message', 'message') ?? body;
  msg = field(parse(msg), 'Message', 'message') ?? msg;
  msg = msg.split(/\s+-\s+Operation ID\b/i)[0].replace(/\s+/g, ' ').trim();
  return msg.length > MAX_NOTE ? `${msg.slice(0, MAX_NOTE).trimEnd()}...` : msg;
}

function describe(status: number, text: string): string {
  const msg = errorText(text);
  if (status === 403) return `Access denied (403). The app registration or your account is missing a permission. Required delegated scopes: ${SCOPE_NAMES.join(', ')}. ${msg}`;
  if (status === 401) return `Sign-in expired (401). Sign in again. ${msg}`;
  if (status === 404) return `Not found (404). ${msg}`;
  return `Graph returned ${status}. ${msg}`;
}

function sameOrigin(url: string, base: string): boolean {
  try { return new URL(url).origin === new URL(base).origin; } catch { return false; }
}
function hostOf(url: string): string {
  try { return new URL(url).host || url; } catch { return url; }
}

export class GraphClient {
  constructor(private readonly o: GraphClientOptions) {}

  async request(method: 'GET' | 'POST', pathOrUrl: string, body?: unknown): Promise<string> {
    const base = this.o.base ?? GRAPH_BASE;
    const absolute = /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl);
    // Absolute URLs come from Graph itself (@odata.nextLink); the token goes only to the Graph origin, never elsewhere.
    if (absolute && !sameOrigin(pathOrUrl, base)) {
      throw new GraphError(`Refused to send the Graph token to ${hostOf(pathOrUrl)}: only ${new URL(base).host} is allowed.`, 0, pathOrUrl);
    }
    const url = absolute ? pathOrUrl : base + pathOrUrl;
    const doFetch = this.o.fetch ?? globalThis.fetch.bind(globalThis);
    const sleep = this.o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const maxTries = this.o.maxTries ?? 5;
    let forceRefresh = false;
    let refreshed = false;
    for (let attempt = 1; ; attempt++) {
      const token = await this.o.getToken(forceRefresh);
      const send = async () => {
        const r = await doFetch(url, {
          method,
          headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { res: r, text: await r.text().catch(() => '') };
      };
      const { res, text } = this.o.limiter ? await this.o.limiter.run(send) : await send();
      if (res.ok) return text;
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        forceRefresh = true;
        continue;
      }
      if (RETRY.has(res.status) && attempt < (res.status === 429 ? Math.max(maxTries, THROTTLED_TRIES) : maxTries)) {
        const retryAfter = Number(res.headers.get('Retry-After'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : Math.min(500 * 2 ** attempt, MAX_WAIT_MS));
        continue;
      }
      throw new GraphError(describe(res.status, text), res.status, url);
    }
  }

  async get<T>(path: string): Promise<T> {
    return JSON.parse(await this.request('GET', path)) as T;
  }

  async getAll<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = path;
    while (next) {
      const page: { value: T[]; '@odata.nextLink'?: string } = await this.get(next);
      out.push(...page.value);
      next = page['@odata.nextLink'];
    }
    return out;
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    return JSON.parse(await this.request('POST', path, body)) as T;
  }

  async reportAll(report: string, body: { select: string[]; filter: string; orderBy?: string[] }, pageSize = 50): Promise<ReportRow[]> {
    const rows: ReportRow[] = [];
    for (let skip = 0; ; skip += pageSize) {
      const page = parseReport(await this.request('POST', `/deviceManagement/reports/${report}`, { ...body, skip, top: pageSize }));
      rows.push(...page.rows);
      if (page.rows.length < pageSize || skip + pageSize >= page.total) return rows;
    }
  }
}
