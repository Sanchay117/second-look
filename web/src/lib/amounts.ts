import { parseUnits } from "viem";
import { isLocal } from "./env";

/**
 * The demo's amounts, in tUSD8. QDay's faucet gives out 1 tUSD8 a day, so the demo pays in tenths,
 * and the relayer takes back what demo books pay Kemi (see ensureFloat in lib/server/chain.ts).
 */
export const AMOUNTS = {
  /** What each new demo book is funded with: a payroll of two, then up to the agent's daily cap. */
  drip: "0.30",
  /** A book holding less than this gets topped up. */
  dripBelow: "0.20",
  /** Each line of the payroll (Kemi and Ravi), and each invoice the agent pays. */
  pay: "0.05",
  /** The agent key's caps. You approve exactly the daily cap for it. */
  agentPerPayment: "0.10",
  agentPerDay: "0.20",
  /** What the "new wallet" email asks for, and what the fooled agent tries: over its cap. */
  overCap: "0.50",
} as const;

/**
 * tQDAY for gas, paid out by the relayer. A full run of the demo uses under 0.001 tQDAY at Aevum's
 * 1 gwei, and tQDAY is scarce (the web faucet ran dry on 2 Dec), so the live site hands out little.
 * A local fork prices gas at about 38 gwei, so there a book gets more.
 */
export const GAS = isLocal
  ? { drip: "0.02", dripBelow: "0.01", actorTopUp: "0.02", actorBelow: "0.005" }
  : { drip: "0.003", dripBelow: "0.0015", actorTopUp: "0.005", actorBelow: "0.002" };

export const tusd8Units = (v: string) => parseUnits(v, 6);
