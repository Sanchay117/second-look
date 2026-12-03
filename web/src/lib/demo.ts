import {
  createPublicClient,
  createWalletClient,
  getAbiItem,
  http,
  type Abi,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import { erc20Abi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { chain } from "./env";
import { isRevert } from "./errors";

/**
 * The browser side of /try: a test key that lives in this browser, a sender that can put a refusal
 * on chain, and the wallet's tUSD8 history read straight from Aevum.
 */
export const browserClient = createPublicClient({
  chain,
  transport: http(undefined, { timeout: 20_000, retryCount: 2 }),
});

const KEY = `second-look:${chain.id}:demo-key`;
const SINCE = `second-look:${chain.id}:since`;

export interface Burner {
  key: Hex;
  /** Block the key was made in: history reads start here. */
  since?: bigint;
}

/** This browser's test key, made on first visit. Works without storage too, for one visit. */
export function loadBurner(): Burner {
  try {
    const key = localStorage.getItem(KEY);
    if (key && /^0x[0-9a-fA-F]{64}$/.test(key)) {
      const s = localStorage.getItem(SINCE);
      return { key: key as Hex, since: s && /^\d+$/.test(s) ? BigInt(s) : undefined };
    }
  } catch {
    // Private window or blocked storage: a fresh key each visit is fine.
  }
  const key = generatePrivateKey();
  try {
    localStorage.setItem(KEY, key);
    localStorage.removeItem(SINCE);
  } catch {
    // As above.
  }
  return { key };
}

export function rememberSince(block: bigint) {
  try {
    localStorage.setItem(SINCE, block.toString());
  } catch {
    // Not needed for the demo to work.
  }
}

export function forgetBurner() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(SINCE);
    localStorage.removeItem(RUN);
  } catch {
    // Nothing to forget.
  }
}

const RUN = `second-look:${chain.id}:run`;

/**
 * What the page said at each step (messages, transaction links, the agent chat), so a reload keeps
 * the record. The chain is still the source of truth for the book, the key and the history.
 */
export function loadRun<T>(owner: Address): T | null {
  try {
    const raw = localStorage.getItem(RUN);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { owner?: string; run?: T };
    return saved.owner?.toLowerCase() === owner.toLowerCase() && saved.run ? saved.run : null;
  } catch {
    return null;
  }
}

export function saveRun(owner: Address, run: unknown) {
  try {
    localStorage.setItem(RUN, JSON.stringify({ owner, run }));
  } catch {
    // Not needed for the demo to work.
  }
}

export interface Call {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
}

export interface Sent {
  hash: Hex;
  status: "success" | "reverted";
  block: bigint;
  /** The decoded refusal, when the call was sent knowing the contract would refuse it. */
  refusal?: unknown;
}

const REVERT_GAS = 250_000n;

/**
 * Simulates, sends and waits for the receipt. With `allowRevert`, a call the contract refuses is sent
 * anyway with a fixed gas limit, so the refusal is a failed transaction anyone can look up on the explorer.
 */
export async function sendCall(account: PrivateKeyAccount, call: Call, opts: { allowRevert?: boolean } = {}): Promise<Sent> {
  let refusal: unknown;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await browserClient.simulateContract({ ...call, account } as any);
  } catch (e) {
    if (!opts.allowRevert || !isRevert(e)) throw e;
    refusal = e;
  }
  const wallet = createWalletClient({ account, chain, transport: http(undefined, { timeout: 20_000 }) });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hash = await wallet.writeContract({ ...call, account, chain, type: "legacy", ...(refusal ? { gas: REVERT_GAS } : {}) } as any);
  const receipt = await browserClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  return { hash, status: receipt.status, block: receipt.blockNumber, refusal };
}

export interface Line {
  hash: Hex;
  block: bigint;
  logIndex: number;
  from: Address;
  to: Address;
  value: bigint;
}

const transfer = getAbiItem({ abi: erc20Abi, name: "Transfer" });
const STEP = 1000n; // Aevum's getLogs limit
const MAX_LOOKBACK = 20_000n; // about five and a half hours of Aevum blocks

/**
 * tUSD8 transfers from and to `owner` in blocks (from, to], newest first. This is the same list a
 * wallet's history shows, including lines the owner never sent.
 */
export async function readHistory(owner: Address, from: bigint, to: bigint): Promise<Line[]> {
  const start = to - from > MAX_LOOKBACK ? to - MAX_LOOKBACK : from + 1n;
  const out: Line[] = [];
  for (let a = start; a <= to; a += STEP) {
    const b = a + STEP - 1n > to ? to : a + STEP - 1n;
    const [sent, received] = await Promise.all([
      browserClient.getLogs({ address: TUSD8_ADDRESS, event: transfer, args: { from: owner }, fromBlock: a, toBlock: b }),
      browserClient.getLogs({ address: TUSD8_ADDRESS, event: transfer, args: { to: owner }, fromBlock: a, toBlock: b }),
    ]);
    for (const log of [...sent, ...received]) {
      if (!log.transactionHash || log.blockNumber === null || log.logIndex === null) continue;
      out.push({
        hash: log.transactionHash,
        block: log.blockNumber,
        logIndex: log.logIndex,
        from: log.args.from as Address,
        to: log.args.to as Address,
        value: log.args.value as bigint,
      });
    }
  }
  const seen = new Set<string>();
  return out
    .filter((l) => {
      const id = `${l.hash}:${l.logIndex}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .sort((x, y) => (x.block === y.block ? y.logIndex - x.logIndex : Number(y.block - x.block)));
}

/** POST to one of our API routes. Throws the route's plain-words error. */
export async function api<T>(path: string, payload: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `The server answered ${res.status}. Try again.`);
  return data;
}
