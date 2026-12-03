import "server-only";
import type { PrivateKeyAccount } from "viem";
import { payeeCardTypes, secondLookDomain, type PayeeCard } from "@aevum-kit/aevum";
import { BOOK, chain } from "@/lib/env";
import { kemi, ravi } from "./chain";

/** The demo's sample payees, by the slug a card link uses. */
export const SAMPLE_PAYEES = {
  kemi: { name: "Kemi", key: kemi },
  ravi: { name: "Ravi", key: ravi },
} as const satisfies Record<string, { name: string; key: () => PrivateKeyAccount | undefined }>;

export type SampleSlug = keyof typeof SAMPLE_PAYEES;
export const isSampleSlug = (v: unknown): v is SampleSlug => typeof v === "string" && v in SAMPLE_PAYEES;

/** How long a card lasts. A payee would pick this; 30 days keeps a lost card from living forever. */
const CARD_DAYS = 30;

/**
 * A sample payee's card, signed with their own key. The deadline is rounded to the day, so the same
 * card comes back all day and a link copied this morning still matches this afternoon.
 */
export async function sampleCard(slug: SampleSlug): Promise<PayeeCard | undefined> {
  const who = SAMPLE_PAYEES[slug];
  const key = who.key();
  if (!key || !BOOK) return undefined;
  const today = Math.floor(Date.now() / 86_400_000) * 86_400;
  const deadline = BigInt(today + (CARD_DAYS + 1) * 86_400);
  const signature = await key.signTypedData({
    domain: secondLookDomain(chain.id, BOOK),
    types: payeeCardTypes,
    primaryType: "PayeeCard",
    message: { account: key.address, name: who.name, deadline },
  });
  return { account: key.address, name: who.name, deadline, signature };
}
