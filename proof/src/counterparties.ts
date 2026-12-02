/**
 * Exploratory, not pre-registered. Pairing by timing explains 59,272 attempts. This looks at a fixed
 * random sample of the ones it can't explain (paired but allowed, and unpaired) and asks whether the
 * planted address copies someone else the wallet deals with: anyone who paid it in the hour before
 * (at least $1), or anyone it paid in the day before (at least $1).
 * Reads attempts.json (from the scan); writes proof/results/counterparties.json for report.ts.
 *
 *   pnpm --filter proof counterparties
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, fallback, http, parseAbiItem, type Address } from "viem";
import { mainnet } from "viem/chains";

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, "..", "results");
const PER_GROUP = 100;
const SEED = 20261202;
const HOUR = 300; // blocks
const DAY = 7_200;
const CHUNK = 1_800;
const MIN_UNITS = 1_000_000n; // $1 in USDT or USDC units, so dust from other look-alikes doesn't count
const TOKENS: Address[] = ["0xdAC17F958D2ee523a2206206994597C13D831ec7", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"];
const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

const urls = (process.env.ETH_RPC ?? "https://eth.drpc.org,https://rpc.mevblocker.io,https://eth-pokt.nodies.app,https://gateway.tenderly.co/public/mainnet").split(",");
const client = createPublicClient({ chain: mainnet, transport: fallback(urls.map((u) => http(u.trim(), { timeout: 30_000, retryCount: 3 }))) });

interface Attempt {
  block: number;
  tx: string;
  sentBy: string;
  victim: string;
  planted: string;
  imitated?: string;
  refused?: boolean;
}

/** mulberry32: a small seeded generator, so the sample is the same on every run. */
function rng(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
function sample<T>(xs: T[], k: number): T[] {
  const pool = [...xs];
  const out: T[] = [];
  while (out.length < k && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

const ends = (x: string, y: string) => {
  const a = x.toLowerCase().slice(2);
  const b = y.toLowerCase().slice(2);
  let l = 0;
  while (l < 40 && a[l] === b[l]) l++;
  let t = 0;
  while (t < 40 && a[39 - t] === b[39 - t]) t++;
  return { leading: l, trailing: t };
};
const copies = (planted: string, other: string) => {
  const e = ends(planted, other);
  return planted.toLowerCase() !== other.toLowerCase() && e.leading >= 3 && e.trailing >= 3 ? e : null;
};

async function logs(args: { from?: Address; to?: Address }, fromBlock: number, toBlock: number) {
  const out = [];
  for (let start = fromBlock; start <= toBlock; start += CHUNK) {
    const end = Math.min(toBlock, start + CHUNK - 1);
    out.push(...(await client.getLogs({ address: TOKENS, event: transfer, args, fromBlock: BigInt(start), toBlock: BigInt(end) })));
  }
  return out;
}

async function explain(a: Attempt) {
  const victim = a.victim as Address;
  const payers = (await logs({ to: victim }, a.block - HOUR, a.block))
    .filter((l) => (l.args.value ?? 0n) >= MIN_UNITS)
    .map((l) => l.args.from as string);
  const payees = (await logs({ from: victim }, a.block - DAY, a.block))
    .filter((l) => (l.args.value ?? 0n) >= MIN_UNITS)
    .map((l) => l.args.to as string);
  for (const p of payers) {
    const e = copies(a.planted, p);
    if (e) return { tx: a.tx, victim: a.victim, planted: a.planted, copies: p, as: "paid the wallet in the hour before", ...e };
  }
  for (const p of payees) {
    const e = copies(a.planted, p);
    if (e) return { tx: a.tx, victim: a.victim, planted: a.planted, copies: p, as: "was paid by the wallet in the day before", ...e };
  }
  return { tx: a.tx, victim: a.victim, planted: a.planted, copies: null, payers: payers.length, payees: payees.length };
}

const attempts = JSON.parse(readFileSync(join(RESULTS, "attempts.json"), "utf8")) as Attempt[];
const groups = {
  allowed: sample(
    attempts.filter((a) => a.imitated && !a.refused),
    PER_GROUP,
  ),
  unpaired: sample(
    attempts.filter((a) => !a.imitated),
    PER_GROUP,
  ),
};

const out: Record<string, unknown> = { seed: SEED, perGroup: PER_GROUP, minUsd: 1, hourBlocks: HOUR, dayBlocks: DAY, ranAt: new Date().toISOString() };
for (const [name, list] of Object.entries(groups)) {
  const rows = [];
  for (let i = 0; i < list.length; i += 4) {
    rows.push(...(await Promise.all(list.slice(i, i + 4).map(explain))));
    process.stdout.write(`\r${name} ${rows.length}/${list.length}`);
  }
  process.stdout.write("\n");
  const payer = rows.filter((r) => r.copies && r.as?.startsWith("paid the wallet")).length;
  const payee = rows.filter((r) => r.copies && r.as?.startsWith("was paid")).length;
  out[name] = { sampled: rows.length, copiesPayer: payer, copiesPayee: payee, unexplained: rows.length - payer - payee, rows };
  console.log(`${name}: ${payer} copy a payer, ${payee} copy an earlier payee, ${rows.length - payer - payee} unexplained`);
}
writeFileSync(join(RESULTS, "counterparties.json"), `${JSON.stringify(out, null, 2)}\n`);
