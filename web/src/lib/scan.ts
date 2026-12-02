import data from "@/data/scan.json";

/**
 * The Ethereum mainnet scan, as proof/src/report.ts publishes it for the site.
 * Until the scan has run, `ready` is false and the pages say so instead of showing numbers.
 */
export interface ScanCase {
  token: "USDT" | "USDC";
  victim: string;
  imitated: string;
  planted: string;
  leading: number;
  trailing: number;
  attemptTx: string;
  lossTx: string;
  amountUsd: number;
  lostAt?: string;
  lostOn?: string;
}

/** A fixed random sample of the attempts timing can't explain, checked against the wallet's other counterparties. */
export interface Explored {
  sampled: number;
  copiesPayer: number;
  copiesPayee: number;
  unexplained: number;
}

export interface Scan {
  ready: boolean;
  windowLabel?: string;
  windowStartUtc?: string;
  windowEndUtc?: string;
  blocks?: { start: number; end: number };
  transfersInWindow?: number;
  zeroValueInWindow?: number;
  /** Zero transfers out of a wallet, sent by someone else. */
  attempts?: number;
  victims?: number;
  attackerSenders?: number;
  /** Attempts that followed a real payment by the same wallet within the hour. */
  paired?: number;
  unpaired?: number;
  /** Paired attempts that copy at least the first 3 and last 3 characters of that payment's payee. */
  pairedRefused?: number;
  pairedAllowed?: number;
  /** Transaction senders of the refused look-alikes. */
  planters?: number;
  /** Attempts of any kind sent by those planters. */
  fromPlanters?: number;
  topPlanter?: number;
  refusedVictims?: number;
  medianMinutes?: number;
  withinMinute?: number;
  exact44?: number;
  atThreshold?: number;
  allowedNothing?: number;
  nothingByChancePct?: number;
  allowedChance?: number;
  allowedFromTopFour?: number;
  nearMisses?: number;
  /** Paired attempts by the characters copied at the weaker end. */
  weakerEnd?: { copied: number; label: string; count: number }[];
  explored?: { seed: number; allowed: Explored; unpaired: Explored } | null;
  controls?: {
    distinctPairs: number;
    flagged: number;
    /** Flagged pairs from wallets paying runs of same-shaped addresses. */
    runs: number;
    runSenders: number;
    runExample: { shape: string; count: number } | null;
    others: number;
  };
  /** Payments to a planted look-alike of a payee the wallet had just paid: the rule refuses these. */
  losses?: { count: number; victims: number; totalUsd: number; searchedTo: string; latestBlock: number };
  /** Every later payment to a planted address, as pre-registered (mostly paid by contracts, almost none after a planter's attempt). */
  allLosses?: { count: number; victims: number; totalUsd: number; contractVictims: number; contractUsd: number; fromPlanters: number };
  onchain?: { contract: string; chainId: number; agreed: number; checked: number } | null;
  cases?: ScanCase[];
  matchDistribution?: { leading: number; trailing: number; count: number; refused: boolean }[];
  sensitivity?: { name: string; label: string; pairedRefused: number; controlsFlagged: number }[];
  crossCheckAgreed?: boolean;
  codeCommit?: string;
  ranAt?: string;
}

export const scan = data as Scan;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export const fmtInt = (n: number | undefined) => (n === undefined ? "…" : n.toLocaleString("en-US"));
/** Small counts in words, as prose wants them. */
export const fmtWord = (n: number | undefined) => (n === undefined ? "…" : n < WORDS.length ? WORDS[n] : fmtInt(n));
export const pct = (part: number | undefined, whole: number | undefined) => {
  if (part === undefined || !whole) return "…";
  if (part === whole) return "100%";
  const v = (part / whole) * 100;
  return `${v > 0 && v < 0.1 ? v.toPrecision(2) : v.toFixed(1)}%`;
};
export const usdFmt = (n: number | undefined) =>
  n === undefined ? "…" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
/** $35.3M style, for big round figures. */
export const usdShort = (n: number | undefined) =>
  n === undefined ? "…" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : usdFmt(n);
