import "server-only";
import {
  concat,
  createPublicClient,
  createWalletClient,
  http,
  isHex,
  keccak256,
  parseEther,
  stringToHex,
  type Abi,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from "viem";
import { nonceManager, privateKeyToAccount } from "viem/accounts";
import { erc20Abi, isAnvilAccount, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import { GAS } from "@/lib/amounts";
import { chain, isLocal } from "@/lib/env";
import { isRevert } from "@/lib/errors";

/**
 * The server's side of the demo: the relayer that pays gas and funds demo books, Kemi (the sample payee),
 * the poisoner (we play the scammer), and one derived agent key per demo book. All TEST keys.
 */
export const publicClient = createPublicClient({ chain, transport: http(undefined, { timeout: 20_000, retryCount: 2 }) });

const wallets = new Map<string, ReturnType<typeof createWalletClient>>();
function walletOf(account: PrivateKeyAccount) {
  let w = wallets.get(account.address);
  if (!w) wallets.set(account.address, (w = createWalletClient({ account, chain, transport: http(undefined, { timeout: 20_000 }) })));
  return w;
}

function readKey(name: string): Hex | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined;
  const key = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  return isHex(key) && key.length === 66 ? key : undefined;
}

const accounts = new Map<string, PrivateKeyAccount | null>();
function load(name: string): PrivateKeyAccount | undefined {
  if (!accounts.has(name)) {
    const key = readKey(name);
    let account = key ? privateKeyToAccount(key, { nonceManager }) : null;
    // anvil's default keys are public. On a real network, bots would empty them in seconds.
    if (account && isAnvilAccount(account.address) && !isLocal) account = null;
    accounts.set(name, account);
  }
  return accounts.get(name) ?? undefined;
}

export const relayer = () => load("RELAYER_PRIVATE_KEY");
export const kemi = () => load("KEMI_PRIVATE_KEY");
export const poisoner = () => load("POISONER_PRIVATE_KEY");

let raviAccount: PrivateKeyAccount | null | undefined;
/**
 * Ravi, the second sample payee (for the payroll). His test key is derived from AGENT_SEED, so the demo
 * needs no extra secret. He only ever signs his card and hands his receipts back to the relayer.
 */
export function ravi(): PrivateKeyAccount | undefined {
  if (raviAccount === undefined) {
    const seed = readKey("AGENT_SEED");
    raviAccount = seed ? privateKeyToAccount(keccak256(concat([seed, stringToHex("sample payee: Ravi")])), { nonceManager }) : null;
  }
  return raviAccount ?? undefined;
}

/** The demo agent key for one book: keccak256(AGENT_SEED, owner). It only signs; the relayer submits. */
export function agentFor(owner: Address): PrivateKeyAccount | undefined {
  const seed = readKey("AGENT_SEED");
  if (!seed) return undefined;
  return privateKeyToAccount(keccak256(concat([seed, owner.toLowerCase() as Hex])));
}

export interface ContractCall {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
}

export interface Sent {
  hash: Hex;
  status: "success" | "reverted";
  /** The decoded refusal, when the call was sent knowing it would revert. */
  refusal?: unknown;
}

/** Gas for a call we send knowing it reverts (so the refusal is on chain), since estimation would fail. */
const REVERT_GAS = 250_000n;

const NONCE_TROUBLE = /nonce too low|nonce too high|already known|replacement transaction underpriced|invalid nonce/i;

async function withNonceRetry<T>(account: PrivateKeyAccount, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt < 3 && NONCE_TROUBLE.test(String((e as Error)?.message))) {
        nonceManager.reset({ address: account.address, chainId: chain.id });
        continue;
      }
      throw e;
    }
  }
}

/**
 * Simulates, then sends and waits for the receipt (Aevum makes a block a second).
 * With `allowRevert`, a call the contract refuses is still sent, with a fixed gas limit, so the refusal
 * is a real failed transaction anyone can look up, not just a message on this page.
 */
export async function send(account: PrivateKeyAccount, call: ContractCall, opts: { allowRevert?: boolean } = {}): Promise<Sent> {
  let refusal: unknown;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await publicClient.simulateContract({ ...call, account } as any);
  } catch (e) {
    // Only a real refusal is worth sending anyway. A network error is just an error.
    if (!opts.allowRevert || !isRevert(e)) throw e;
    refusal = e;
  }
  const hash = await withNonceRetry(account, () =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    walletOf(account).writeContract({ ...call, account, chain, type: "legacy", ...(refusal ? { gas: REVERT_GAS } : {}) } as any),
  );
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 45_000 });
  return { hash, status: receipt.status, refusal };
}

export async function sendValue(account: PrivateKeyAccount, to: Address, value: bigint): Promise<Hex> {
  const hash = await withNonceRetry(account, () => walletOf(account).sendTransaction({ account, chain, to, value, type: "legacy" }));
  await publicClient.waitForTransactionReceipt({ hash, timeout: 45_000 });
  return hash;
}

export const tusd8Of = (a: Address) => publicClient.readContract({ address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [a] });

const MIN_ACTOR_GAS = parseEther(GAS.actorBelow);
const ACTOR_TOP_UP = parseEther(GAS.actorTopUp);

/** Kemi and the poisoner send their own transactions; the relayer keeps them in gas. */
export async function ensureGas(actor: PrivateKeyAccount): Promise<void> {
  const balance = await publicClient.getBalance({ address: actor.address });
  if (balance >= MIN_ACTOR_GAS) return;
  const r = relayer();
  if (!r) throw new Error("The demo relayer isn't configured.");
  await sendValue(r, actor.address, ACTOR_TOP_UP);
}

/**
 * The relayer hands out tUSD8 to demo books, and most of it ends up with Kemi and Ravi. When the relayer
 * runs low, they send their balances back, so a small float serves many visitors.
 */
export async function ensureFloat(need: bigint): Promise<void> {
  const r = relayer();
  if (!r) throw new Error("The demo relayer isn't configured.");
  if ((await tusd8Of(r.address)) >= need) return;
  for (const payee of [kemi(), ravi()]) {
    if (!payee) continue;
    const balance = await tusd8Of(payee.address);
    if (balance === 0n) continue;
    await ensureGas(payee);
    await send(payee, { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "transfer", args: [r.address, balance] });
    if ((await tusd8Of(r.address)) >= need) return;
  }
  if ((await tusd8Of(r.address)) < need) throw new Error("The demo's tUSD8 float is empty right now. We top it up by hand; try again later.");
}
