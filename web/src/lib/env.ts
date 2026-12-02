import { isAddress, type Address, type Chain } from "viem";
import { aevumFork, aevumTestnet, links } from "@aevum-kit/aevum";

/**
 * One network per deployment: the live site runs on Aevum testnet, local development on `make fork`.
 * NEXT_PUBLIC_* values must be written out in full so Next.js can inline them into the browser bundle.
 */
export type NetworkKey = "aevum" | "fork";

const address = (v: string | undefined): Address | undefined => (v && isAddress(v.trim()) ? (v.trim() as Address) : undefined);
const block = (v: string | undefined): bigint | undefined => (v && /^\d+$/.test(v.trim()) ? BigInt(v.trim()) : undefined);

export const NETWORK: NetworkKey = process.env.NEXT_PUBLIC_NETWORK === "fork" ? "fork" : "aevum";
export const chain: Chain = NETWORK === "fork" ? aevumFork : aevumTestnet;
export const isLocal = NETWORK === "fork";

/**
 * The live deployment on Aevum testnet (commit 3c451d1, tx 0xbc8e9884…0b06da). Public facts, so they are
 * the defaults; the env vars only override them, for example after a redeploy.
 */
const AEVUM = {
  book: "0x07c82FE25595f6793Af5e4145f060b7AeAa06b38",
  deployBlock: "4707264",
  kemi: "0xE4bdd5349cc07b8d464b99C141ffA1A9f992B722",
} as const;

export const BOOK: Address | undefined =
  NETWORK === "fork"
    ? address(process.env.NEXT_PUBLIC_SECOND_LOOK_FORK)
    : address(process.env.NEXT_PUBLIC_SECOND_LOOK_AEVUM || AEVUM.book);
export const DEPLOY_BLOCK: bigint | undefined =
  NETWORK === "fork" ? undefined : block(process.env.NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM || AEVUM.deployBlock);

/** Kemi: the sample payee in the demo. A test address we hold the key for, labelled as a sample on screen. */
export const KEMI: Address | undefined = address(process.env.NEXT_PUBLIC_KEMI || (NETWORK === "fork" ? undefined : AEVUM.kemi));

export const repoUrl = (process.env.NEXT_PUBLIC_REPO_URL?.trim() || "https://github.com/Sanchay117/second-look").replace(/\.git$|\/+$/g, "");

export function txUrl(hash: string): string | undefined {
  return isLocal ? undefined : `${links.explorer}/tx/${hash}`;
}

export function addressUrl(a: string): string | undefined {
  return isLocal ? undefined : `${links.explorer}/address/${a}`;
}

export const networkLabel = isLocal ? "Aevum fork (local)" : "Aevum testnet";
