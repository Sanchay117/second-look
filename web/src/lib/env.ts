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

export const BOOK: Address | undefined =
  NETWORK === "fork" ? address(process.env.NEXT_PUBLIC_SECOND_LOOK_FORK) : address(process.env.NEXT_PUBLIC_SECOND_LOOK_AEVUM);
export const DEPLOY_BLOCK: bigint | undefined = NETWORK === "fork" ? undefined : block(process.env.NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM);

/** Kemi: the sample payee in the demo. A test address we hold the key for, labelled as a sample on screen. */
export const KEMI: Address | undefined = address(process.env.NEXT_PUBLIC_KEMI);

export const repoUrl = (process.env.NEXT_PUBLIC_REPO_URL?.trim() || "https://github.com/Sanchay117/second-look").replace(/\.git$|\/+$/g, "");

export function txUrl(hash: string): string | undefined {
  return isLocal ? undefined : `${links.explorer}/tx/${hash}`;
}

export function addressUrl(a: string): string | undefined {
  return isLocal ? undefined : `${links.explorer}/address/${a}`;
}

export const networkLabel = isLocal ? "Aevum fork (local)" : "Aevum testnet";
