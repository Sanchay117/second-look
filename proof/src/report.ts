/**
 * Turns the scan's output into proof/results/RESULTS.md and the site's web/src/data/scan.json.
 * Reads only proof/results/*.json (plus four eth_getCode calls per address it describes).
 *
 *   pnpm --filter proof report
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, type Address } from "viem";
import { mainnet } from "viem/chains";

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, "..", "results");
const SITE = join(HERE, "..", "..", "web", "src", "data", "scan.json");

interface Attempt {
  token: "USDT" | "USDC";
  block: number;
  li: number;
  ts: number;
  tx: string;
  sentBy: string;
  victim: string;
  planted: string;
  imitated?: string;
  imitatedTx?: string;
  minutesAfterPayment?: number;
  leading?: number;
  trailing?: number;
  refused?: boolean;
}

interface Loss {
  token: "USDT" | "USDC";
  victim: string;
  planted: string;
  imitated?: string;
  amount: string;
  amountUsd: number;
  tx: string;
  block: number;
  ts?: number;
  leading?: number;
  trailing?: number;
  refusedByRule?: boolean;
  attemptTx: string;
}

interface Flagged {
  token: string;
  sender: string;
  r1: string;
  r2: string;
  leading: number;
  trailing: number;
}

const read = <T>(name: string): T => JSON.parse(readFileSync(join(RESULTS, name), "utf8")) as T;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const summary = read<any>("summary.json");
const attempts = read<Attempt[]>("attempts.json");
const losses = read<Loss[]>("losses.json");
const flagged = read<Flagged[]>("controls-flagged.json");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const onchain = existsSync(join(RESULTS, "onchain.json")) ? read<any>("onchain.json") : undefined;

const n = (v: number) => v.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(a === b ? 0 : 1)}%` : "n/a");
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: v >= 1000 ? 0 : 2 });
const tx = (h: string) => `[${h.slice(0, 10)}…](https://etherscan.io/tx/${h})`;
const addr = (a: string) => `[${a.slice(0, 8)}…${a.slice(-6)}](https://etherscan.io/address/${a})`;
const utc = (ts?: number) =>
  ts ? new Date(ts * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "";

const paired = attempts.filter((a) => a.imitated);
const refused = paired.filter((a) => a.refused);
const allowed = paired.filter((a) => !a.refused);
const lookAlikeLosses = losses.filter((l) => l.refusedByRule).sort((x, y) => y.amountUsd - x.amountUsd);
const lookAlikeLossUsd = Math.round(lookAlikeLosses.reduce((s, l) => s + l.amountUsd, 0) * 100) / 100;
const lookAlikeVictims = new Set(lookAlikeLosses.map((l) => l.victim)).size;

const windowLabel = new Date(summary.window.startUtc).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const crossAgree =
  Object.values(summary.crossCheck as Record<string, { agree: boolean }>).every((c) => c.agree) &&
  Object.values((summary.lossSearch ?? {}) as Record<string, { crossCheckAgree: boolean }>).every((c) => c.crossCheckAgree);

// The planted addresses the rule let through, most frequent first: are they look-alikes at all, or contracts?
const allowedByPlanted = new Map<string, number>();
for (const a of allowed) allowedByPlanted.set(a.planted, (allowedByPlanted.get(a.planted) ?? 0) + 1);
const topAllowed = [...allowedByPlanted.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10);
const client = createPublicClient({ chain: mainnet, transport: http(process.env.ETH_RPC?.split(",")[0] ?? "https://eth.drpc.org") });
const isContract = new Map<string, boolean | undefined>();
for (const [a] of topAllowed) {
  try {
    const code = await client.getCode({ address: a as Address });
    isContract.set(a, Boolean(code && code !== "0x"));
  } catch {
    isContract.set(a, undefined);
  }
}
const allowedShape = { none: 0, someEnds: 0 };
for (const a of allowed) {
  if ((a.leading ?? 0) === 0 && (a.trailing ?? 0) === 0) allowedShape.none++;
  else allowedShape.someEnds++;
}

const dist = Object.entries(summary.matchDistribution as Record<string, number>)
  .map(([k, count]) => {
    const [leading, trailing] = k.split("|").map(Number);
    return { leading, trailing, count };
  })
  .sort((x, y) => y.count - x.count);

const SENS_LABELS: Record<string, string> = {
  first2last2: "First 2 and last 2",
  first3last3: "First 3 and last 3 (the contract)",
  first4last4: "First 4 and last 4",
  first5last5: "First 5 and last 5",
  last4only: "Last 4 only",
  first4only: "First 4 only",
};
const sensitivity = Object.entries(summary.sensitivity as Record<string, { pairedRefused: number; distinctControlsFlagged: number }>).map(
  ([name, s]) => ({ name, label: SENS_LABELS[name] ?? name, pairedRefused: s.pairedRefused, controlsFlagged: s.distinctControlsFlagged }),
);

const transfersInWindow = Object.values(summary.counts as Record<string, { transfersInWindow: number }>).reduce((s, c) => s + c.transfersInWindow, 0);
const zeroInWindow = Object.values(summary.counts as Record<string, { zeroValueInWindow: number }>).reduce((s, c) => s + c.zeroValueInWindow, 0);
const lossRead = Object.values((summary.lossSearch ?? {}) as Record<string, { transfersRead: number }>).reduce((s, c) => s + c.transfersRead, 0);

// ------------------------------------------------------------------ RESULTS.md

const md: string[] = [];
md.push(`# Results: real address poisoning on Ethereum, ${windowLabel}`);
md.push("");
md.push(
  `Generated by \`proof/src/report.ts\` from the scan run at ${summary.ranAt} (code ${String(summary.codeCommit).slice(0, 7)}). The method and the expected answers were committed first, in [PREREGISTERED.md](../PREREGISTERED.md); deviations are listed there.`,
);
md.push("");
md.push("## In one paragraph");
md.push("");
md.push(
  `On ${windowLabel} (UTC), ${n(summary.attempts)} USDT and USDC transfers of zero were taken out of ${n(summary.victims)} wallets by someone other than the wallet, from ${n(summary.attackerSenders)} sending addresses. ${n(summary.paired)} of them came within an hour of a real payment by the same wallet to someone else, which pairs each planted address with the payee it imitates, by timing alone. The rule (first 3 and last 3 hex characters) refuses **${n(summary.pairedRefused)} of ${n(summary.paired)} (${pct(summary.pairedRefused, summary.paired)})**. Among ${n(summary.controls.distinctPairs)} ordinary pairs of payments to two different people, it flags **${n(summary.controls.flagged)} (${pct(summary.controls.flagged, summary.controls.distinctPairs)})**. Afterwards, ${n(lookAlikeVictims)} wallets sent **${usd(lookAlikeLossUsd)}** in ${n(lookAlikeLosses.length)} payments to planted addresses the rule refuses.`,
);
md.push("");
md.push("## Data");
md.push("");
md.push("| | |");
md.push("|---|---|");
md.push(`| Window | ${summary.window.startUtc} to ${summary.window.endUtc} |`);
md.push(`| Blocks | ${n(summary.window.start)} to ${n(summary.window.end)} (plus a 60-minute buffer from ${n(summary.window.bufferStart)}) |`);
md.push(`| Tokens | USDT, USDC |`);
md.push(`| Transfers in the window | ${n(transfersInWindow)} |`);
md.push(`| Of which zero-value | ${n(zeroInWindow)} |`);
md.push(`| Zero-value, sent by a third party (attempts) | ${n(summary.attempts)} (USDT ${n(summary.attemptsByToken.USDT)}, USDC ${n(summary.attemptsByToken.USDC)}) |`);
md.push(`| Losses searched through block | ${n(summary.window.latest)}, ${n(lossRead)} transfers read |`);
md.push(`| Nodes | ${(summary.rpc as string[]).join(", ")} |`);
md.push(`| Cross-check between nodes | ${crossAgree ? "every count agreed" : "see summary.json: some counts differ"} |`);
md.push("");
md.push("## Expected answer 1: paired attempts are refused");
md.push("");
md.push(`Refused: **${n(refused.length)} of ${n(paired.length)} (${pct(refused.length, paired.length)})**. Unpaired attempts (no real payment by the wallet in the hour before): ${n(summary.unpaired)}.`);
md.push("");
md.push("Characters the planted address shares with the payee it follows (most common first):");
md.push("");
md.push("| Leading | Trailing | Attempts |");
md.push("|---|---|---|");
for (const d of dist.slice(0, 15)) md.push(`| ${d.leading === 8 ? "8+" : d.leading} | ${d.trailing === 8 ? "8+" : d.trailing} | ${n(d.count)} |`);
md.push("");
md.push(
  `The ${n(allowed.length)} paired attempts the rule allows: ${n(allowedShape.none)} share no leading or trailing character at all with the payee they follow, so they don't imitate it; the other ${n(allowedShape.someEnds)} share fewer than 3 at one end. The planted addresses that recur most among them:`,
);
md.push("");
md.push("| Planted address | Attempts | Contract? |");
md.push("|---|---|---|");
for (const [a, count] of topAllowed) {
  const c = isContract.get(a);
  md.push(`| ${addr(a)} | ${n(count)} | ${c === undefined ? "unknown" : c ? "yes" : "no"} |`);
}
md.push("");
md.push("## Expected answer 2: ordinary payments are allowed");
md.push("");
md.push(
  `Distinct pairs checked: ${n(summary.controls.distinctPairs)} (from ${n(summary.controls.consecutivePairs)} consecutive pairs). Flagged by the rule: **${n(summary.controls.flagged)}**. In a real book, a flagged pair means the owner is asked to confirm the second payee from that payee's own address, not that the payment is lost.`,
);
md.push("");
if (flagged.length) {
  md.push("| Token | Sender | First payee | Second payee | Leading | Trailing |");
  md.push("|---|---|---|---|---|---|");
  for (const f of flagged.slice(0, 20)) md.push(`| ${f.token} | ${addr(f.sender)} | ${addr(f.r1)} | ${addr(f.r2)} | ${f.leading} | ${f.trailing} |`);
  if (flagged.length > 20) md.push(`\n…and ${n(flagged.length - 20)} more in controls-flagged.json.`);
  md.push("");
}
md.push("## Expected answer 3: losses");
md.push("");
md.push(
  `As pre-registered, a loss is any later transfer with value above zero from the wallet to an address planted in its history: **${n(summary.losses.count)} transfers from ${n(summary.losses.victims)} wallets, ${usd(summary.losses.totalUsd)}**. Not all of these are poisoning: a zero transfer to a contract the wallet uses anyway counts too. The ones that are unmistakable are the transfers to a planted address that imitated a payee the wallet had just paid and that the rule refuses: **${n(lookAlikeLosses.length)} transfers from ${n(lookAlikeVictims)} wallets, ${usd(lookAlikeLossUsd)}**. Had the payee each wallet had just paid been saved in its Second Look book, the contract would have refused every one of them. Largest first:`,
);
md.push("");
md.push("| Lost | Token | When | Wallet | Paid for real | Planted, then paid | Shares | Transaction |");
md.push("|---|---|---|---|---|---|---|---|");
for (const l of lookAlikeLosses.slice(0, 25)) {
  md.push(`| ${usd(l.amountUsd)} | ${l.token} | ${utc(l.ts)} | ${addr(l.victim)} | ${l.imitated ? addr(l.imitated) : ""} | ${addr(l.planted)} | ${l.leading}+${l.trailing} | ${tx(l.tx)} |`);
}
md.push("");
md.push("## Sensitivity (context only; the contract's rule was fixed before the scan)");
md.push("");
md.push("| Rule | Paired attempts refused | Ordinary pairs flagged |");
md.push("|---|---|---|");
for (const s of sensitivity) md.push(`| ${s.label} | ${n(s.pairedRefused)} (${pct(s.pairedRefused, paired.length)}) | ${n(s.controlsFlagged)} |`);
md.push("");
md.push("## The deployed contract's own answers");
md.push("");
if (onchain && onchain.chainId === 44005) {
  md.push(
    `Every paired attempt and every flagged control was put to \`isLookAlike\` on the SecondLook contract ${onchain.contract} on Aevum testnet (chain 44005, block ${n(onchain.block)}) with \`eth_call\`. It agreed with this script on **${n(onchain.agreed)} of ${n(onchain.checked)}**.`,
  );
} else if (onchain) {
  md.push(`Checked on a local fork only (chain ${onchain.chainId}): ${n(onchain.agreed)} of ${n(onchain.checked)} agree. Re-run \`pnpm --filter proof onchain\` against Aevum once the contract is live there.`);
} else {
  md.push("Not run yet: `pnpm --filter proof onchain` once the contract is live on Aevum testnet.");
}
md.push("");
writeFileSync(join(RESULTS, "RESULTS.md"), md.join("\n"));

// ------------------------------------------------------------------ the site's copy

const cases = lookAlikeLosses
  .filter((l) => l.imitated && l.leading !== undefined && l.trailing !== undefined)
  .slice(0, 6)
  .map((l) => ({
    token: l.token,
    victim: l.victim,
    imitated: l.imitated as string,
    planted: l.planted,
    leading: l.leading as number,
    trailing: l.trailing as number,
    attemptTx: l.attemptTx,
    lossTx: l.tx,
    amountUsd: l.amountUsd,
    lostAt: utc(l.ts),
  }));

const site = {
  ready: true,
  windowLabel,
  windowStartUtc: summary.window.startUtc,
  windowEndUtc: summary.window.endUtc,
  blocks: { start: summary.window.start, end: summary.window.end },
  transfersInWindow,
  zeroValueInWindow: zeroInWindow,
  attempts: summary.attempts,
  victims: summary.victims,
  attackerSenders: summary.attackerSenders,
  paired: summary.paired,
  unpaired: summary.unpaired,
  pairedRefused: summary.pairedRefused,
  pairedAllowed: summary.pairedAllowed,
  controls: { distinctPairs: summary.controls.distinctPairs, flagged: summary.controls.flagged },
  losses: { count: lookAlikeLosses.length, victims: lookAlikeVictims, totalUsd: lookAlikeLossUsd, pairedRefusedByRule: lookAlikeLosses.length, ofWhichPaired: lookAlikeLosses.length },
  allLosses: { count: summary.losses.count, victims: summary.losses.victims, totalUsd: summary.losses.totalUsd },
  onchain: onchain && onchain.chainId === 44005 ? { contract: onchain.contract, chainId: onchain.chainId, agreed: onchain.agreed, checked: onchain.checked } : null,
  cases,
  matchDistribution: dist.slice(0, 12),
  sensitivity,
  crossCheckAgreed: crossAgree,
  codeCommit: summary.codeCommit,
  ranAt: summary.ranAt,
};
writeFileSync(SITE, `${JSON.stringify(site, null, 2)}\n`);
console.log(`wrote proof/results/RESULTS.md and web/src/data/scan.json`);
console.log(
  `paired ${paired.length}, refused ${refused.length} (${pct(refused.length, paired.length)}); controls flagged ${summary.controls.flagged}/${summary.controls.distinctPairs}; look-alike losses ${lookAlikeLosses.length} (${usd(lookAlikeLossUsd)}, ${lookAlikeVictims} wallets); all losses ${summary.losses.count} (${usd(summary.losses.totalUsd)})`,
);
