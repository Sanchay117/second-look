import { getAddress, hexToString, isHex, keccak256, stringToHex, type Address, type Hex, type PublicClient } from "viem";
import { secondLookAbi } from "./secondLookAbi";

export { secondLookAbi };

/** The rule, as the contract states it: differ, but share the first 3 and the last 3 hex characters. */
export const MATCH_LEADING = 3;
export const MATCH_TRAILING = 3;

/** EIP-712 domain of a SecondLook deployment. */
export function secondLookDomain(chainId: number, verifyingContract: Address) {
  return { name: "Second Look", version: "1", chainId, verifyingContract } as const;
}

/** What an agent key signs for `agentPayBySig`. `nonce` is `agentOf(owner, agent).nonce`. */
export const agentPaymentTypes = {
  AgentPayment: [
    { name: "owner", type: "address" },
    { name: "agent", type: "address" },
    { name: "id", type: "uint256" },
    { name: "amount", type: "uint256" },
    { name: "memo", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/** What an agent key signs for `agentPayToBySig`: pay an address (an invoice's payTo), checked against the book. */
export const agentPaymentToTypes = {
  AgentPaymentTo: [
    { name: "owner", type: "address" },
    { name: "agent", type: "address" },
    { name: "payTo", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "memo", type: "bytes32" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/**
 * A payee card: the payee signs it once with the address it names, and hands it to everyone who pays
 * them. `addPayeeWithCard` saves it confirmed, with no cool-off. Not tied to one book.
 */
export const payeeCardTypes = {
  PayeeCard: [
    { name: "account", type: "address" },
    { name: "name", type: "string" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export interface PayeeCard {
  account: Address;
  name: string;
  deadline: bigint;
  signature: Hex;
}

/** A card as URL query parameters (a, n, d, s), for a link the payee can send. */
export function cardParams(card: PayeeCard): URLSearchParams {
  return new URLSearchParams({ a: card.account, n: card.name, d: card.deadline.toString(), s: card.signature });
}

/** The card in a link's query, or undefined if a part is missing or malformed. Check the signature separately. */
export function parseCardParams(q: URLSearchParams): PayeeCard | undefined {
  const a = q.get("a") ?? "";
  const n = q.get("n") ?? "";
  const d = q.get("d") ?? "";
  const s = q.get("s") ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(a) || !n || n.length > 48 || !/^\d{1,12}$/.test(d) || !/^0x[0-9a-fA-F]{130,}$/.test(s)) return undefined;
  return { account: getAddress(a), name: n, deadline: BigInt(d), signature: s as Hex };
}

/** `lookUp`'s verdicts, in the contract's order. */
export const VERDICTS = ["unknown", "saved", "lookAlike"] as const;
export type Verdict = (typeof VERDICTS)[number];

/**
 * What a wallet should say before it sends `account` money from `owner`'s wallet: the one call a wallet
 * needs to put Second Look on its send screen, without changing how it pays.
 */
export async function lookUpPayee(
  client: Pick<PublicClient, "readContract">,
  book: Address,
  owner: Address,
  account: Address,
): Promise<{ verdict: Verdict; id: bigint; saved: Address }> {
  const [v, id, saved] = await client.readContract({ address: book, abi: secondLookAbi, functionName: "lookUp", args: [owner, account] });
  return { verdict: VERDICTS[v] ?? "unknown", id, saved };
}

/** What a payee signs for `confirmBySig`: "this entry in owner's book is really me". */
export const confirmTypes = {
  Confirm: [
    { name: "owner", type: "address" },
    { name: "id", type: "uint256" },
    { name: "account", type: "address" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

const hexBody = (a: string) => a.toLowerCase().replace(/^0x/, "");

/** How many leading and trailing hex characters two addresses share (40 and 40 if equal). Same as the contract. */
export function matchLengths(a: string, b: string): { leading: number; trailing: number } {
  const x = hexBody(a);
  const y = hexBody(b);
  if (x === y) return { leading: 40, trailing: 40 };
  let leading = 0;
  while (leading < 40 && x[leading] === y[leading]) leading++;
  let trailing = 0;
  while (trailing < 40 && x[39 - trailing] === y[39 - trailing]) trailing++;
  return { leading, trailing };
}

/** The contract's `isLookAlike`, in TypeScript. */
export function isLookAlike(a: string, b: string): boolean {
  const { leading, trailing } = matchLengths(a, b);
  return leading < 40 && leading >= MATCH_LEADING && trailing >= MATCH_TRAILING;
}

/**
 * A look-alike of `address` that keeps its first `keep` and last `keep` hex characters and changes
 * every character in between, the way a poisoner's vanity address does. Deterministic per (address, salt).
 * Nobody holds a key for it: it only ever receives planted zero transfers.
 */
export function makeLookAlike(address: Address, keep = 4, salt = "second-look"): Address {
  const target = getAddress(address);
  let first: Address | undefined;
  for (let i = 0; i < 1024; i++) {
    const candidate = lookAlikeOnce(address, keep, i === 0 ? salt : `${salt}:${i}`);
    first ??= candidate;
    // A careful poisoner also grinds for the checksum's capitals at the ends, so even a case-sensitive
    // glance at "0xE4bd…B722" can't tell the two apart. That costs one extra bit per letter shown.
    if (candidate.slice(0, 2 + keep) === target.slice(0, 2 + keep) && candidate.slice(-keep) === target.slice(-keep)) return candidate;
  }
  return first as Address;
}

function lookAlikeOnce(address: Address, keep: number, salt: string): Address {
  const body = hexBody(address);
  const noise = hexBody(keccak256(stringToHex(`${salt}:${body}`)));
  let middle = "";
  for (let i = keep; i < 40 - keep; i++) {
    const original = parseInt(body[i], 16);
    // Any digit but the original one, so no middle character matches by accident.
    const shift = (parseInt(noise[i % noise.length], 16) % 15) + 1;
    middle += ((original + shift) % 16).toString(16);
  }
  return getAddress(`0x${body.slice(0, keep)}${middle}${body.slice(40 - keep)}`);
}

/** A short note stored with a payment (up to 31 bytes of UTF-8). */
export function toMemo(text: string): Hex {
  const clean = new TextEncoder().encode(text.trim());
  const cut = new TextDecoder().decode(clean.slice(0, 31)).replace(/�+$/, "");
  return stringToHex(cut, { size: 32 });
}

export function fromMemo(memo: string): string {
  if (!isHex(memo)) return "";
  try {
    return hexToString(memo as Hex, { size: 32 }).replace(/\0+$/, "");
  } catch {
    return "";
  }
}

/** 0xE4bd…B722: how most wallets show an address, and exactly the part a poisoner copies. */
export function shortAddress(address: string, keep = 4): string {
  const a = getAddress(address);
  return `${a.slice(0, 2 + keep)}…${a.slice(-keep)}`;
}
