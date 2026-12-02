/**
 * A small JSON-RPC client for the scan. It spreads requests over several free nodes, spaces them out,
 * retries on another node when one is busy, and splits a getLogs range only when the range itself is
 * the problem.
 */

export interface RawLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Errors that mean "ask for fewer blocks", as opposed to "try again". */
const RANGE_ERROR = /range|results|too large|too many logs|response size|exceed|max.*block/i;

export class Rpc {
  private id = 0;
  private nextSlot = 0;
  private turnCount = 0;
  calls = 0;
  throttled = 0;
  readonly urls: string[];
  readonly callsByUrl: Record<string, number> = {};
  /** Minimum gap between request starts, across all nodes. */
  readonly gapMs: number;

  constructor(urls: string[], gapMs = 80) {
    this.urls = urls;
    this.gapMs = gapMs;
  }

  /** Waits for a free slot and returns the node to use, rotating through the list. */
  private async turn(): Promise<string> {
    const now = Date.now();
    const at = Math.max(now, this.nextSlot);
    this.nextSlot = at + this.gapMs;
    if (at > now) await sleep(at - now);
    return this.urls[this.turnCount++ % this.urls.length];
  }

  private async post(body: unknown, accept: (out: unknown) => boolean = () => true): Promise<unknown> {
    let wait = 1_000;
    for (let attempt = 0; ; attempt++) {
      const url = await this.turn();
      let retryAfter = 0;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60_000),
        });
        this.calls++;
        this.callsByUrl[url] = (this.callsByUrl[url] ?? 0) + 1;
        if (res.status === 429) this.throttled++;
        if (!res.ok) {
          retryAfter = Number(res.headers.get("retry-after") ?? 0) * 1_000;
          throw new Error(`HTTP ${res.status} from ${url}`);
        }
        const out = await res.json();
        if (!accept(out)) throw new Error(`unusable reply from ${url}: ${JSON.stringify(out).slice(0, 160)}`);
        return out;
      } catch (e) {
        if (attempt >= 3 * this.urls.length + 6) throw e;
        // Another node is tried right away; back off only after a full lap of failures.
        if ((attempt + 1) % this.urls.length === 0) {
          await sleep(Math.max(wait, retryAfter));
          wait = Math.min(wait * 2, 60_000);
        }
      }
    }
  }

  async call<T>(method: string, params: unknown[]): Promise<T> {
    const out = (await this.post({ jsonrpc: "2.0", id: ++this.id, method, params })) as {
      result?: T;
      error?: { code: number; message: string };
    };
    if (out.error) throw new RpcError(out.error.message, out.error.code);
    return out.result as T;
  }

  /** Many calls in one HTTP request. Calls that error come back as `undefined` plus their message. */
  async batch<T>(calls: { method: string; params: unknown[] }[]): Promise<{ result?: T; error?: string }[]> {
    if (calls.length === 0) return [];
    const base = this.id;
    const body = calls.map((c, i) => ({ jsonrpc: "2.0", id: base + i + 1, method: c.method, params: c.params }));
    this.id += calls.length;
    const out = (await this.post(body, Array.isArray)) as { id: number; result?: T; error?: { message: string } }[];
    const byId = new Map(out.map((o) => [o.id, o]));
    return body.map((b) => {
      const o = byId.get(b.id);
      if (!o) return { error: "missing from batch response" };
      return o.error ? { error: o.error.message } : { result: o.result };
    });
  }

  async blockNumber(): Promise<number> {
    return Number(await this.call<string>("eth_blockNumber", []));
  }

  async blockTimestamp(n: number): Promise<number> {
    const b = await this.call<{ timestamp: string }>("eth_getBlockByNumber", [hex(n), false]);
    return Number(b.timestamp);
  }

  /** First block with timestamp >= ts. Starts from a 12-second-slot estimate, since nodes prune old history. */
  async blockAtOrAfter(ts: number, latest: number): Promise<number> {
    const latestTs = await this.blockTimestamp(latest);
    const est = latest - Math.floor((latestTs - ts) / 12);
    let lo = Math.max(0, est - 2_000);
    let hi = Math.min(latest, est + 2_000);
    while (lo > 0 && (await this.blockTimestamp(lo)) >= ts) lo = Math.max(0, lo - 20_000);
    while (hi < latest && (await this.blockTimestamp(hi)) < ts) hi = Math.min(latest, hi + 20_000);
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if ((await this.blockTimestamp(mid)) < ts) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /**
   * eth_getLogs over [from, to]. A busy node gets retried (the retry lands on the next node);
   * a "range too big" answer, or repeated failures, splits the range in half.
   */
  async getLogs(filter: { address: string; topics: (string | null)[] }, from: number, to: number, tries = 0): Promise<RawLog[]> {
    try {
      return await this.call<RawLog[]>("eth_getLogs", [{ ...filter, fromBlock: hex(from), toBlock: hex(to) }]);
    } catch (e) {
      const msg = (e as Error).message;
      if (!RANGE_ERROR.test(msg) && tries < 2 * this.urls.length) return this.getLogs(filter, from, to, tries + 1);
      if (from === to) throw e;
      const mid = Math.floor((from + to) / 2);
      const left = await this.getLogs(filter, from, mid);
      const right = await this.getLogs(filter, mid + 1, to);
      return left.concat(right);
    }
  }

  /** getLogs on one named node, no rotation. Used to cross-check nodes against each other. */
  async getLogsFrom(url: string, filter: { address: string; topics: (string | null)[] }, from: number, to: number): Promise<number> {
    await this.turn();
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method: "eth_getLogs", params: [{ ...filter, fromBlock: hex(from), toBlock: hex(to) }] }),
      signal: AbortSignal.timeout(60_000),
    });
    this.calls++;
    const out = (await res.json()) as { result?: RawLog[]; error?: { message: string } };
    if (!out.result) throw new Error(out.error?.message ?? `HTTP ${res.status}`);
    return out.result.length;
  }
}

export class RpcError extends Error {
  readonly code: number;

  constructor(message: string, code: number) {
    super(message);
    this.code = code;
  }
}

export const hex = (n: number) => `0x${n.toString(16)}`;

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
