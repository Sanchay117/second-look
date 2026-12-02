/**
 * Turns the scan's output into proof/results/RESULTS.md, proof/results/paired-attempts.csv.gz and the
 * site's web/src/data/scan.json. Reads proof/results/*.json (attempts.json is the scan's full list,
 * too big for git), plus one eth_getCode per wallet it describes.
 *
 *   pnpm --filter proof report
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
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
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** Small counts in words, as prose wants them. */
const nw = (v: number) => (v < WORDS.length ? WORDS[v] : n(v));
const of = (v: number, one: string, many = `${one}s`) => `${nw(v)} ${v === 1 ? one : many}`;
const pct = (a: number, b: number) => {
  if (!b) return "n/a";
  if (a === b) return "100%";
  const v = (a / b) * 100;
  return `${v > 0 && v < 0.1 ? v.toPrecision(2) : v.toFixed(1)}%`;
};
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: v >= 1000 ? 0 : 2 });
const tx = (h: string) => `[${h.slice(0, 10)}…](https://etherscan.io/tx/${h})`;
const addr = (a: string) => `[${a.slice(0, 8)}…${a.slice(-6)}](https://etherscan.io/address/${a})`;
const shape = (a: string) => `0x${a.slice(2, 5)}…${a.slice(-6)}`;
const day = (ts?: number) =>
  ts ? new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
const utc = (ts?: number) =>
  ts ? new Date(ts * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC" : "";
const tally = <T>(xs: T[]): [T, number][] => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const lt = (a: { leading?: number; trailing?: number }) => ({ l: a.leading ?? 0, t: a.trailing ?? 0 });

// ------------------------------------------------------------------ attempts

const paired = attempts.filter((a) => a.imitated);
const refused = paired.filter((a) => a.refused);
const allowed = paired.filter((a) => !a.refused);

/** Sending addresses (transaction senders) of the look-alikes the rule refuses: the planters. */
const planters = tally(refused.map((a) => a.sentBy));
const planterSet = new Set(planters.map(([s]) => s));
const fromPlanters = attempts.filter((a) => planterSet.has(a.sentBy)).length;
const topFour = new Set(planters.slice(0, 4).map(([s]) => s));
const allowedFromTopFour = allowed.filter((a) => topFour.has(a.sentBy)).length;
const bySender = (s: string) => ({
  refused: refused.filter((a) => a.sentBy === s).length,
  allowed: allowed.filter((a) => a.sentBy === s).length,
  unpaired: attempts.filter((a) => !a.imitated && a.sentBy === s).length,
});

const refusedVictims = new Set(refused.map((a) => a.victim)).size;
const minutes = refused
  .map((a) => a.minutesAfterPayment)
  .filter((m): m is number => typeof m === "number" && Number.isFinite(m))
  .sort((x, y) => x - y);
const quantile = (p: number) => minutes[Math.min(minutes.length - 1, Math.floor(p * minutes.length))];
const medianMinutes = Math.round(quantile(0.5) * 10) / 10;
const withinMinute = minutes.filter((m) => m <= 1).length;
const exact44 = refused.filter((a) => a.leading === 4 && a.trailing === 4).length;

/** Allowed attempts that copy one end (3+ characters) but not the other. */
const nearMiss = allowed.filter((a) => lt(a).l >= 3 || lt(a).t >= 3);
const nearMissFirst = nearMiss.filter((a) => lt(a).l >= 4).length;
const chanceLevel = allowed.length - nearMiss.length;
const nothing = allowed.filter((a) => lt(a).l === 0 && lt(a).t === 0).length;
/** Two unrelated addresses share no first and no last character 15/16 × 15/16 of the time. */
const nothingByChance = (15 / 16) ** 2;
const atThreshold = refused.filter((a) => a.leading === 3 || a.trailing === 3).length;

const dist = Object.entries(summary.matchDistribution as Record<string, number>)
  .map(([k, count]) => {
    const [leading, trailing] = k.split("|").map(Number);
    return { leading, trailing, count, refused: leading >= 3 && trailing >= 3 };
  })
  .sort((x, y) => y.count - x.count);

/** Paired attempts by how many characters they copy at their weaker end. */
const weakerEnd = [0, 1, 2, 3, 4, 5].map((k) => ({
  copied: k,
  label: k === 5 ? "5+" : String(k),
  count: paired.filter((a) => {
    const w = Math.min(lt(a).l, lt(a).t);
    return k === 5 ? w >= 5 : w === k;
  }).length,
}));

/** counterparties.ts: an exploratory look at the attempts timing can't explain. */
interface Explored {
  sampled: number;
  copiesPayer: number;
  copiesPayee: number;
  unexplained: number;
}
interface ExploredRows extends Explored {
  rows: { copies: string | null; leading?: number; trailing?: number }[];
}
const exploredRaw = existsSync(join(RESULTS, "counterparties.json"))
  ? read<{ seed: number; allowed: ExploredRows; unpaired: ExploredRows }>("counterparties.json")
  : undefined;
const matchedRows = exploredRaw ? [...exploredRaw.allowed.rows, ...exploredRaw.unpaired.rows].filter((r) => r.copies) : [];
const matched44 = matchedRows.filter((r) => r.leading === 4 && r.trailing === 4).length;
const plantedSet = new Set(attempts.map((a) => a.planted.toLowerCase()));
const matchedPlanted = matchedRows.filter((r) => plantedSet.has((r.copies as string).toLowerCase())).length;
const explored = exploredRaw
  ? {
      seed: exploredRaw.seed,
      allowed: (({ sampled, copiesPayer, copiesPayee, unexplained }: Explored) => ({ sampled, copiesPayer, copiesPayee, unexplained }))(exploredRaw.allowed),
      unpaired: (({ sampled, copiesPayer, copiesPayee, unexplained }: Explored) => ({ sampled, copiesPayer, copiesPayee, unexplained }))(exploredRaw.unpaired),
    }
  : null;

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
const windowLabel = new Date(summary.window.startUtc).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const crossAgree =
  Object.values(summary.crossCheck as Record<string, { agree: boolean }>).every((c) => c.agree) &&
  Object.values((summary.lossSearch ?? {}) as Record<string, { crossCheckAgree: boolean }>).every((c) => c.crossCheckAgree);

// ------------------------------------------------------------------ controls

/** Flagged pairs that share 6 or more characters at one end: far beyond chance, from a few senders. */
const runs = flagged.filter((f) => f.leading >= 6 || f.trailing >= 6);
const runSenders = tally(runs.map((f) => f.sender));
const runGroups = new Map<string, Set<string>>();
for (const f of runs) {
  const key = `${f.sender}:${f.r1.slice(2, 5)}:${f.r1.slice(-6)}`;
  const set = runGroups.get(key) ?? new Set<string>();
  set.add(f.r1);
  set.add(f.r2);
  runGroups.set(key, set);
}
const runExample = [...runGroups.values()].sort((a, b) => b.size - a.size)[0];
const others = flagged.filter((f) => !(f.leading >= 6 || f.trailing >= 6));
const otherPairs = new Map<string, Flagged[]>();
for (const f of others) {
  const key = [f.r1, f.r2].sort().join(":");
  otherPairs.set(key, [...(otherPairs.get(key) ?? []), f]);
}
const chancePairs = summary.controls.distinctPairs / 16 ** 6;

// ------------------------------------------------------------------ losses

const lookAlikeLosses = losses.filter((l) => l.refusedByRule).sort((x, y) => y.amountUsd - x.amountUsd);
const lookAlikeLossUsd = Math.round(lookAlikeLosses.reduce((s, l) => s + l.amountUsd, 0) * 100) / 100;
const lookAlikeVictims = new Set(lookAlikeLosses.map((l) => l.victim)).size;
const senderOf = new Map(attempts.map((a) => [a.tx, a.sentBy]));
/** Broad "losses" whose zero transfer was sent by one of the planters. */
const lossesFromPlanters = losses.filter((l) => planterSet.has(senderOf.get(l.attemptTx) ?? ""));
const sameAsLookAlike =
  lossesFromPlanters.length > 0 &&
  lossesFromPlanters.length === lookAlikeLosses.length &&
  lossesFromPlanters.every((l) => lookAlikeLosses.some((k) => k.tx === l.tx));
const lossDay = day(Date.parse(summary.ranAt) / 1000);

const broadByVictim = new Map<string, { count: number; usd: number }>();
for (const l of losses) {
  const e = broadByVictim.get(l.victim) ?? { count: 0, usd: 0 };
  e.count++;
  e.usd += l.amountUsd;
  broadByVictim.set(l.victim, e);
}
const client = createPublicClient({ chain: mainnet, transport: http(process.env.ETH_RPC?.split(",")[0] ?? "https://eth.drpc.org", { retryCount: 3 }) });
/** "contract", "wallet" (no code) or "delegated" (an EIP-7702 wallet). */
const kind = new Map<string, string>();
for (const v of broadByVictim.keys()) {
  try {
    const code = await client.getCode({ address: v as Address });
    kind.set(v, !code || code === "0x" ? "wallet" : code.startsWith("0xef0100") ? "delegated" : "contract");
  } catch {
    kind.set(v, "unknown");
  }
}
const contractVictims = [...broadByVictim.keys()].filter((v) => kind.get(v) === "contract");
const contractUsd = contractVictims.reduce((s, v) => s + (broadByVictim.get(v)?.usd ?? 0), 0);
const KNOWN: Record<string, string> = {
  "0x000000000004444c5dc75cb358380d2e3de08a90": "Uniswap v4 PoolManager",
};
// The paper: 6,633 losses from about 270 million attempts.
const paperRate = 6633 / 270e6;

// ------------------------------------------------------------------ RESULTS.md

const md: string[] = [];
const p = (...lines: string[]) => md.push(...lines, "");
p(`# Results: real address poisoning on Ethereum, ${windowLabel}`);
p(
  `Generated by \`proof/src/report.ts\` from the scan run at ${summary.ranAt} (code ${String(summary.codeCommit).slice(0, 7)}). The method and the expected answers were committed first, in [PREREGISTERED.md](../PREREGISTERED.md) (commit 5d5a4c7); the one deviation is listed there. Paired attempts are in \`paired-attempts.csv.gz\`; the full list of attempts is rebuilt by \`pnpm scan\`.`,
);
p("## In short");
p(
  `- **Who plants them.** On ${windowLabel} (UTC), third parties moved zero USDT or USDC out of ${n(summary.victims)} addresses ${n(summary.attempts)} times. ${pct(fromPlanters, summary.attempts)} of those transfers were sent by ${n(planters.length)} addresses that also planted exact look-alikes; one of them sent ${n(planters[0][1])} of the look-alikes by itself.`,
  `- **What they copy.** ${n(summary.paired)} attempts came within an hour of a real payment by the same wallet, which pairs each one with the payee it follows, by timing alone. ${n(refused.length)} of them (${pct(refused.length, paired.length)}) copy at least the first 3 and the last 3 characters of that payee, which is what Second Look's rule refuses. Most copy more than that: ${n(exact44)} copy exactly the first 4 and the last 4.`,
  `- **How fast.** Half land within ${medianMinutes} minutes of the real payment; ${n(withinMinute)} within a minute.`,
  `- **What the rule lets through.** Of the ${n(allowed.length)} paired attempts it allows, ${n(chanceLevel)} share no more with that payee than unrelated addresses do by chance, and ${n(allowedFromTopFour)} were sent by the same four planters. ${explored ? `In a random sample of ${n(explored.allowed.sampled)}, ${n(explored.allowed.copiesPayee)} copy another payee the wallet paid in the day before (exploratory, see answer 1), so pairing by the last payment alone misses whom they imitate.` : "They most likely imitate some other counterparty of the wallet, which pairing by timing can't see."} ${n(nearMiss.length)} are near misses that copy one end but not the other.`,
  `- **Ordinary payments.** Among ${n(summary.controls.distinctPairs)} pairs of real payments by one wallet to two different addresses, the rule flags ${n(summary.controls.flagged)}. ${n(runs.length)} of those come from ${nw(runSenders.length)} wallets that paid runs of same-shaped addresses (for example ${nw(runExample?.size ?? 0)} addresses shaped ${runExample ? shape([...runExample][0]) : ""}), which looks like poisoners funding their own look-alikes rather than anyone paying two people. The other ${nw(others.length)} are ${of(otherPairs.size, "address pair")}, listed under answer 2.`,
  lookAlikeLosses.length
    ? `- **Losses.** By ${lossDay}, ${of(lookAlikeVictims, "wallet")} had paid a planted look-alike: ${usd(lookAlikeLossUsd)} in ${of(lookAlikeLosses.length, "payment")}. Second Look refuses ${lookAlikeLosses.length === 1 ? "that address" : "those addresses"}. The pre-registered definition of a loss turned out far too broad; see answer 3.`
    : `- **Losses.** By ${lossDay}, no wallet had paid a planted look-alike. The pre-registered definition of a loss turned out far too broad; see answer 3.`,
);
p("## Data");
md.push("| | |", "|---|---|");
md.push(`| Window | ${summary.window.startUtc} to ${summary.window.endUtc} |`);
md.push(`| Blocks | ${n(summary.window.start)} to ${n(summary.window.end)} (plus a 60-minute buffer from ${n(summary.window.bufferStart)}) |`);
md.push(`| Tokens | USDT, USDC |`);
md.push(`| Transfers in the window | ${n(transfersInWindow)} |`);
md.push(`| Of which zero-value | ${n(zeroInWindow)} |`);
md.push(`| Zero-value, sent by a third party (attempts) | ${n(summary.attempts)} (USDT ${n(summary.attemptsByToken.USDT)}, USDC ${n(summary.attemptsByToken.USDC)}), from ${n(summary.attackerSenders)} sending addresses |`);
md.push(`| Losses searched through block | ${n(summary.window.latest)}, ${n(lossRead)} transfers read |`);
md.push(`| Nodes | ${(summary.rpc as string[]).join(", ")} |`);
md.push(`| Cross-check between nodes | ${crossAgree ? "every count agreed" : "see summary.json: some counts differ"} |`);
md.push("");

p("## Expected answer 1: paired attempts are refused");
p(`Pre-registered: refuse all. Found: **${n(refused.length)} of ${n(paired.length)} (${pct(refused.length, paired.length)})**. Unpaired attempts (no real payment by the wallet in the hour before): ${n(summary.unpaired)}.`);
p("Characters the planted address shares with the payee it follows, most common first:");
md.push("| Leading | Trailing | Attempts | Rule |", "|---|---|---|---|");
for (const d of dist.slice(0, 16)) md.push(`| ${d.leading === 8 ? "8+" : d.leading} | ${d.trailing === 8 ? "8+" : d.trailing} | ${n(d.count)} | ${d.refused ? "refused" : "allowed"} |`);
md.push("");
p(
  `The shapes split in two: copies of both ends, or nothing in common. Of the ${n(allowed.length)} paired attempts the rule allows, ${n(nothing)} (${pct(nothing, allowed.length)}) share no character at either end with the payee they were paired with; for two unrelated addresses that happens ${(nothingByChance * 100).toFixed(1)}% of the time. ${n(chanceLevel)} share at most 2 at each end. They come from the same senders as the look-alikes: ${n(allowedFromTopFour)} of the ${n(allowed.length)} were sent by the four biggest planters below, so they are most likely poisoning aimed at another payee of the same wallet, which pairing by the last payment can't see${explored ? " (the exploratory check below tests this)" : ""}. ${n(nearMiss.length)} are near misses that copy one end and not the other; ${n(nearMissFirst)} of those copy the first 4 or more characters but only the last 2.`,
);
p(
  `Among the refused, ${n(exact44)} copy exactly 4 and 4 and ${n(atThreshold)} copy exactly 3 at one end, the least the rule refuses. A rule of 4 and 4 would have let those ${n(atThreshold)} through (see Sensitivity).`,
);
p("Paired attempts by the characters copied at the weaker end (the rule refuses 3 or more):");
md.push("| Copied | Attempts |", "|---|---|");
for (const w of weakerEnd) md.push(`| ${w.label} | ${n(w.count)} |`);
md.push("");
if (explored) {
  const e = explored;
  /** Wilson score interval, 95%. */
  const wilson = (k: number, total: number, z = 1.96) => {
    const q = k / total;
    const centre = q + (z * z) / (2 * total);
    const margin = z * Math.sqrt((q * (1 - q)) / total + (z * z) / (4 * total * total));
    const d = 1 + (z * z) / total;
    return [Math.round(((centre - margin) / d) * 100), Math.round(((centre + margin) / d) * 100)];
  };
  const describe = (g: Explored) => {
    const parts: string[] = [];
    if (g.copiesPayee) {
      const [lo, hi] = wilson(g.copiesPayee, g.sampled);
      parts.push(`${n(g.copiesPayee)} copy another payee the wallet paid in the day before (95% interval ${lo}% to ${hi}%)`);
    }
    if (g.copiesPayer) parts.push(`${n(g.copiesPayer)} copy someone who paid the wallet in the hour before`);
    if (!parts.length) parts.push("none copies anyone else the wallet dealt with");
    return `${parts.join(", ")}, and ${n(g.unexplained)} we couldn't place`;
  };
  p(
    `**Exploratory, not pre-registered** (\`src/counterparties.ts\`, \`counterparties.json\`, seed ${e.seed}). Pairing looks only at the wallet's last payment in the hour before. For a fixed random sample of ${n(e.allowed.sampled)} allowed and ${n(e.unpaired.sampled)} unpaired attempts, we looked for anyone else the wallet deals with whose first 3 and last 3 characters the planted address copies: anyone who paid the wallet at least $1 in the hour before, or anyone it paid at least $1 in the day before. Of the allowed, ${describe(e.allowed)}. Of the unpaired, ${describe(e.unpaired)}. Of the ${n(matchedRows.length)} matches, ${n(matched44)} copy exactly 4 and 4, like the refused look-alikes, and ${matchedPlanted === 0 ? "no matched payee is itself a planted address" : `${n(matchedPlanted)} matched payees are themselves planted addresses`}.${e.allowed.copiesPayer + e.unpaired.copiesPayer === 0 ? " None copies someone who paid the wallet: the planters imitate where a wallet sends money, not where it gets it." : ""}`,
  );
}
p("The addresses that sent the look-alikes the rule refuses (transaction senders):");
md.push("| Sender | Look-alikes (refused) | Paired, allowed | Unpaired |", "|---|---|---|---|");
for (const [s, count] of planters.slice(0, 8)) {
  const b = bySender(s);
  md.push(`| ${addr(s)} | ${n(count)} | ${n(b.allowed)} | ${n(b.unpaired)} |`);
}
if (planters.length > 8) md.push(`| ${n(planters.length - 8)} more | ${n(planters.slice(8).reduce((s, [, c]) => s + c, 0))} | | |`);
md.push("");

p("## Expected answer 2: ordinary payments are allowed");
p(
  `Pre-registered: allow all. Found: **${n(summary.controls.flagged)} flagged of ${n(summary.controls.distinctPairs)} distinct pairs (${pct(summary.controls.flagged, summary.controls.distinctPairs)})**, from ${n(summary.controls.consecutivePairs)} consecutive pairs. Chance alone would give about ${chancePairs.toFixed(2)} pairs matching 3 and 3 among this many, so the flagged pairs are not coincidences.`,
);
p(
  `${n(runs.length)} come from ${n(runSenders.length)} wallets (${runSenders.map(([s, c]) => `${addr(s)}: ${c}`).join(", ")}) that paid runs of addresses sharing their first 3 and last 6 or more characters. The longest run is ${n(runExample?.size ?? 0)} addresses shaped ${runExample ? shape([...runExample][0]) : ""}: ${runExample ? [...runExample].map((a) => addr(a)).join(", ") : ""}. That looks like poisoners funding their own look-alikes, not someone paying two people.`,
);
p(`The other ${n(others.length)} are ${n(otherPairs.size)} address pairs, each paid by more than one wallet or in both tokens:`);
md.push("| Token | Paid by | First | Second | Leading | Trailing |", "|---|---|---|---|---|---|");
for (const f of others) md.push(`| ${f.token} | ${addr(f.sender)} | ${addr(f.r1)} | ${addr(f.r2)} | ${f.leading} | ${f.trailing} |`);
md.push("");
p(
  "In a book, a flagged address can't be saved next to the payee it resembles. The owner would remove one of the two first: the contract has no override, on purpose, because an override is exactly what a scammer would ask for. `controls-flagged.json` lists all of them.",
);

p("## Expected answer 3: losses");
const broadVictims = broadByVictim.size;
p(
  `Pre-registered: any later transfer above zero from the wallet to an address planted in its history. Found: **${n(summary.losses.count)} transfers from ${n(broadVictims)} addresses, ${usd(summary.losses.totalUsd)}**. This definition turned out far too broad. ${n(contractVictims.length)} of the ${n(broadVictims)} are contracts, and they account for ${usd(contractUsd)} (${pct(contractUsd, summary.losses.totalUsd)}) of it. A contract never sends its own transactions, so by our definition every zero transfer out of one counts as sent by a third party, whatever it was for. Uniswap v4's PoolManager is one of them. The test that matters: only ${of(lossesFromPlanters.length, "of the " + n(summary.losses.count), "of the " + n(summary.losses.count))} followed a zero transfer sent by one of the ${nw(planters.length)} planters${sameAsLookAlike ? (lossesFromPlanters.length === 1 ? ", and it is the look-alike loss below" : ", and they are the look-alike losses below") : ""}.`,
);
if (lookAlikeLosses.length) {
  p(
    `The payments that are unmistakably poisoning went to a planted address that copied the ends of a payee the wallet had just paid: **${n(lookAlikeLosses.length)} payment${lookAlikeLosses.length === 1 ? "" : "s"} from ${n(lookAlikeVictims)} wallet${lookAlikeVictims === 1 ? "" : "s"}, ${usd(lookAlikeLossUsd)}**. Had the payee been saved in the wallet's Second Look book, the contract would have refused ${lookAlikeLosses.length === 1 ? "it" : "every one"}.`,
  );
  md.push("| Lost | Token | When | Wallet | Paid for real | Planted, then paid | Shares | Planted in | Paid in |", "|---|---|---|---|---|---|---|---|---|");
  for (const l of lookAlikeLosses.slice(0, 25)) {
    md.push(`| ${usd(l.amountUsd)} | ${l.token} | ${utc(l.ts)} | ${addr(l.victim)} | ${l.imitated ? addr(l.imitated) : ""} | ${addr(l.planted)} | ${l.leading} and ${l.trailing} | ${tx(l.attemptTx)} | ${tx(l.tx)} |`);
  }
  md.push("");
}
p(
  `For scale: [Tsuchiya, Dong, Soska and Christin (USENIX Security 2025)](https://www.usenix.org/conference/usenixsecurity25/presentation/tsuchiya) count 6,633 successful attacks from about 270 million attempts on Ethereum and BSC between July 2022 and June 2024, roughly one in ${n(Math.round(1 / paperRate / 1000) * 1000)}. At that rate ${n(refused.length)} look-alikes would produce about ${(refused.length * paperRate).toFixed(1)}, so ${nw(lookAlikeLosses.length)} by ${lossDay} is in line.`,
);
p("The broad list, by wallet, largest first:");
md.push("| Wallet | What it is | Transfers | Total |", "|---|---|---|---|");
for (const [v, e] of [...broadByVictim.entries()].sort((a, b) => b[1].usd - a[1].usd).slice(0, 12)) {
  md.push(`| ${addr(v)} | ${KNOWN[v] ?? kind.get(v) ?? ""} | ${n(e.count)} | ${usd(e.usd)} |`);
}
md.push("");

p("## Sensitivity (context only; the contract's rule was fixed before the scan)");
md.push("| Rule | Paired attempts refused | Ordinary pairs flagged |", "|---|---|---|");
for (const s of sensitivity) md.push(`| ${s.label} | ${n(s.pairedRefused)} (${pct(s.pairedRefused, paired.length)}) | ${n(s.controlsFlagged)} |`);
md.push("");

p("## The deployed contract's own answers");
if (onchain && onchain.chainId === 44005) {
  p(
    `Every distinct paired attempt and every flagged control was put to \`isLookAlike\` on the SecondLook contract ${onchain.contract} on Aevum testnet (chain 44005, block ${n(onchain.block)}) with \`eth_call\`. It agreed with this script on **${n(onchain.agreed)} of ${n(onchain.checked)}**.`,
  );
} else if (onchain) {
  p(`Checked on a local fork only (chain ${onchain.chainId}): ${n(onchain.agreed)} of ${n(onchain.checked)} agree. Re-run \`pnpm --filter proof onchain\` against Aevum once the contract is live there.`);
} else {
  p("Not run yet: `pnpm --filter proof onchain` once the contract is live on Aevum testnet.");
}
writeFileSync(join(RESULTS, "RESULTS.md"), md.join("\n"));

// ------------------------------------------------------------------ paired attempts, for publication

const cols = ["token", "block", "tx", "sentBy", "victim", "planted", "imitated", "imitatedTx", "minutesAfterPayment", "leading", "trailing", "refused"] as const;
const csv = [cols.join(","), ...paired.map((a) => cols.map((c) => String(a[c] ?? "")).join(","))].join("\n") + "\n";
writeFileSync(join(RESULTS, "paired-attempts.csv.gz"), gzipSync(csv, { level: 9 }));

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
    lostOn: day(l.ts),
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
  planters: planters.length,
  fromPlanters,
  topPlanter: planters[0]?.[1] ?? 0,
  refusedVictims,
  medianMinutes,
  withinMinute,
  exact44,
  atThreshold,
  allowedNothing: nothing,
  nothingByChancePct: Math.round(nothingByChance * 1000) / 10,
  allowedChance: chanceLevel,
  allowedFromTopFour,
  nearMisses: nearMiss.length,
  weakerEnd,
  explored,
  controls: {
    distinctPairs: summary.controls.distinctPairs,
    flagged: summary.controls.flagged,
    runs: runs.length,
    runSenders: runSenders.length,
    runExample: runExample ? { shape: shape([...runExample][0]), count: runExample.size } : null,
    others: others.length,
  },
  losses: { count: lookAlikeLosses.length, victims: lookAlikeVictims, totalUsd: lookAlikeLossUsd, searchedTo: lossDay, latestBlock: summary.window.latest },
  allLosses: {
    count: summary.losses.count,
    victims: broadVictims,
    totalUsd: summary.losses.totalUsd,
    contractVictims: contractVictims.length,
    contractUsd: Math.round(contractUsd),
    fromPlanters: lossesFromPlanters.length,
  },
  onchain: onchain && onchain.chainId === 44005 ? { contract: onchain.contract, chainId: onchain.chainId, agreed: onchain.agreed, checked: onchain.checked } : null,
  cases,
  matchDistribution: dist.slice(0, 10),
  sensitivity,
  crossCheckAgreed: crossAgree,
  codeCommit: summary.codeCommit,
  ranAt: summary.ranAt,
};
writeFileSync(SITE, `${JSON.stringify(site, null, 2)}\n`);
console.log("wrote proof/results/RESULTS.md, proof/results/paired-attempts.csv.gz and web/src/data/scan.json");
console.log(
  `paired ${paired.length}, refused ${refused.length} (${pct(refused.length, paired.length)}) from ${planters.length} planters; controls flagged ${summary.controls.flagged} (${runs.length} in runs); look-alike losses ${lookAlikeLosses.length} (${usd(lookAlikeLossUsd)}); broad losses ${summary.losses.count} (${usd(summary.losses.totalUsd)}, ${contractVictims.length} contract wallets)`,
);
