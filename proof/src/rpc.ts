/**
 * A small JSON-RPC client for the scan: batching, retries with backoff, and getLogs that splits
 * its block range whenever the node says the range or the result is too big.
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

export class Rpc {
  private id = 0;
  calls = 0;
  readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  private async post(body: unknown): Promise<unknown> {
    let wait = 500;
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(this.url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(60_000),
        });
        this.calls++;
        if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (e) {
        if (attempt >= 7) throw e;
        await sleep(wait);
        wait = Math.min(wait * 2, 15_000);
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
    const out = (await this.post(body)) as { id: number; result?: T; error?: { message: string } }[];
    if (!Array.isArray(out)) throw new Error(`batch not supported: ${JSON.stringify(out).slice(0, 200)}`);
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

  /** First block with timestamp >= ts. */
  async blockAtOrAfter(ts: number, latest: number): Promise<number> {
    let lo = 0;
    let hi = latest;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if ((await this.blockTimestamp(mid)) < ts) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** eth_getLogs over [from, to], halving the range on "too many results" style errors. */
  async getLogs(filter: { address: string; topics: (string | null)[] }, from: number, to: number): Promise<RawLog[]> {
    try {
      return await this.call<RawLog[]>("eth_getLogs", [{ ...filter, fromBlock: hex(from), toBlock: hex(to) }]);
    } catch (e) {
      if (from === to) throw e;
      const mid = Math.floor((from + to) / 2);
      const left = await this.getLogs(filter, from, mid);
      const right = await this.getLogs(filter, mid + 1, to);
      return left.concat(right);
    }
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
