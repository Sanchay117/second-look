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
}

export interface Scan {
  ready: boolean;
  windowLabel?: string;
  windowStartUtc?: string;
  windowEndUtc?: string;
  blocks?: { start: number; end: number };
  transfersInWindow?: number;
  zeroValueInWindow?: number;
  attempts?: number;
  victims?: number;
  attackerSenders?: number;
  paired?: number;
  unpaired?: number;
  pairedRefused?: number;
  pairedAllowed?: number;
  controls?: { distinctPairs: number; flagged: number };
  /** Payments to planted addresses that imitated a payee the wallet had just paid, and that the rule refuses. */
  losses?: { count: number; victims: number; totalUsd: number; pairedRefusedByRule: number; ofWhichPaired: number };
  /** Every payment to a planted address, as pre-registered (includes contracts the wallet used anyway). */
  allLosses?: { count: number; victims: number; totalUsd: number };
  onchain?: { contract: string; chainId: number; agreed: number; checked: number } | null;
  cases?: ScanCase[];
  matchDistribution?: { leading: number; trailing: number; count: number }[];
  sensitivity?: { name: string; label: string; pairedRefused: number; controlsFlagged: number }[];
  crossCheckAgreed?: boolean;
  codeCommit?: string;
  ranAt?: string;
}

export const scan = data as Scan;

export const fmtInt = (n: number | undefined) => (n === undefined ? "…" : n.toLocaleString("en-US"));
export const pct = (part: number | undefined, whole: number | undefined) =>
  part === undefined || !whole ? "…" : `${((part / whole) * 100).toFixed(part === whole ? 0 : 1)}%`;
export const usdFmt = (n: number | undefined) =>
  n === undefined ? "…" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
