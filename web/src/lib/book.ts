import { erc20Abi, secondLookAbi, TUSD8_ADDRESS } from "@aevum-kit/aevum";
import type { Address, PublicClient } from "viem";

/** One live entry in a payee book. */
export interface Entry {
  id: bigint;
  name: string;
  account: Address;
  addedAt: number;
  /** First moment (unix seconds) a payment may go to this payee. */
  activeAt: number;
  /** The payee's own address confirmed the entry. */
  confirmed: boolean;
}

export interface Book {
  entries: Entry[];
  paused: boolean;
  coolOff: number;
}

export interface AgentTerms {
  address: Address;
  perPayment: bigint;
  perDay: bigint;
  spentInWindow: bigint;
  windowStart: number;
  expiresAt: number;
  nonce: bigint;
  granted: boolean;
  revoked: boolean;
  leftToday: bigint;
}

export interface Wallet {
  native: bigint;
  tusd8: bigint;
  allowance: bigint;
}

/** Everything the UI needs about `owner`'s book, in two round trips. */
export async function readBook(client: PublicClient, book: Address, owner: Address): Promise<Book> {
  const [ids, paused, coolOff] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: book, abi: secondLookAbi, functionName: "liveIds", args: [owner] },
      { address: book, abi: secondLookAbi, functionName: "isPaused", args: [owner] },
      { address: book, abi: secondLookAbi, functionName: "coolOffOf", args: [owner] },
    ],
  });
  const payees = ids.length
    ? await client.multicall({
        allowFailure: false,
        contracts: ids.map((id) => ({ address: book, abi: secondLookAbi, functionName: "payee" as const, args: [owner, id] as const })),
      })
    : [];
  const entries = payees
    .map((p, i) => ({
      id: ids[i],
      name: p.name,
      account: p.account,
      addedAt: Number(p.addedAt),
      activeAt: Number(p.activeAt),
      confirmed: p.confirmed,
    }))
    .sort((a, b) => Number(a.id - b.id));
  return { entries, paused, coolOff: Number(coolOff) };
}

export async function readAgent(client: PublicClient, book: Address, owner: Address, agent: Address): Promise<AgentTerms> {
  const [a, leftToday] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: book, abi: secondLookAbi, functionName: "agentOf", args: [owner, agent] },
      { address: book, abi: secondLookAbi, functionName: "agentLeftToday", args: [owner, agent] },
    ],
  });
  return {
    address: agent,
    perPayment: a.perPayment,
    perDay: a.perDay,
    spentInWindow: a.spentInWindow,
    windowStart: Number(a.windowStart),
    expiresAt: Number(a.expiresAt),
    nonce: a.nonce,
    granted: a.granted,
    revoked: a.revoked,
    leftToday,
  };
}

export async function readWallet(client: PublicClient, book: Address, owner: Address): Promise<Wallet> {
  const [native, [tusd8, allowance]] = await Promise.all([
    client.getBalance({ address: owner }),
    client.multicall({
      allowFailure: false,
      contracts: [
        { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [owner] },
        { address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "allowance", args: [owner, book] },
      ],
    }),
  ]);
  return { native, tusd8, allowance };
}

export function payableNow(e: Entry, nowSec = Math.floor(Date.now() / 1000)): boolean {
  return nowSec >= e.activeAt;
}
