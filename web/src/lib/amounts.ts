import { parseUnits } from "viem";

/**
 * The demo's amounts, in tUSD8. QDay's faucet gives out 1 tUSD8 a day, so the demo pays in tenths,
 * and the relayer takes back what demo books pay Kemi (see ensureFloat in lib/server/chain.ts).
 */
export const AMOUNTS = {
  /** What each new demo book is funded with: one payment by you, two by the agent. */
  drip: "0.30",
  /** A book holding less than this gets topped up. */
  dripBelow: "0.20",
  /** What you pay Kemi yourself. */
  pay: "0.10",
  /** The agent key's caps. You approve exactly the daily cap for it. */
  agentPerPayment: "0.10",
  agentPerDay: "0.20",
  /** What the "new wallet" email asks for, and what the fooled agent tries: over its cap. */
  overCap: "0.50",
} as const;

export const tusd8Units = (v: string) => parseUnits(v, 6);
