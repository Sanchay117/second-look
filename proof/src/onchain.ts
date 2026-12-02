/**
 * Puts every paired attempt and every flagged control to the deployed contract's own `isLookAlike`
 * (eth_call through Multicall3), so the results describe the code that runs, not a copy of it.
 * Writes proof/results/onchain.json; run report.ts afterwards.
 *
 *   SECOND_LOOK=0x... pnpm --filter proof onchain                                  (Aevum testnet)
 *   SECOND_LOOK=0x... AEVUM_RPC=http://127.0.0.1:8555 pnpm --filter proof onchain   (a fork, dry run)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createPublicClient, http, isAddress, parseAbi, type Address } from "viem";

const HERE = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(HERE, "..", "results");
const RPC = process.env.AEVUM_RPC ?? "https://rpc-test.qday.info";
const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";
const PER_CALL = 500;

const contract = process.env.SECOND_LOOK?.trim();
if (!contract || !isAddress(contract)) throw new Error("Set SECOND_LOOK to the deployed contract's address.");

const abi = parseAbi(["function isLookAlike(address a, address b) pure returns (bool)"]);
const client = createPublicClient({ transport: http(RPC, { timeout: 30_000, retryCount: 3 }) });

interface Flagged {
  r1: string;
  r2: string;
}
const read = <T>(name: string): T => JSON.parse(readFileSync(join(RESULTS, name), "utf8")) as T;

/** The paired attempts as report.ts published them, so this runs from a fresh clone. */
const csv = gunzipSync(readFileSync(join(RESULTS, "paired-attempts.csv.gz"))).toString("utf8").trim().split("\n");
const header = csv[0].split(",");
const col = (name: string) => {
  const i = header.indexOf(name);
  if (i < 0) throw new Error(`paired-attempts.csv.gz has no ${name} column`);
  return i;
};
const [PLANTED, IMITATED, REFUSED] = [col("planted"), col("imitated"), col("refused")];

const seen = new Set<string>();
const pairs: { a: Address; b: Address; expected: boolean; kind: "attempt" | "control" }[] = [];
for (const line of csv.slice(1)) {
  const cells = line.split(",");
  const [planted, imitated] = [cells[PLANTED], cells[IMITATED]];
  if (!imitated) continue;
  const key = `${planted}:${imitated}`;
  if (seen.has(key)) continue;
  seen.add(key);
  pairs.push({ a: planted as Address, b: imitated as Address, expected: cells[REFUSED] === "true", kind: "attempt" });
}
for (const f of read<Flagged[]>("controls-flagged.json")) {
  const key = `${f.r2}:${f.r1}`;
  if (seen.has(key)) continue;
  seen.add(key);
  pairs.push({ a: f.r2 as Address, b: f.r1 as Address, expected: true, kind: "control" });
}

const chainId = await client.getChainId();
const block = await client.getBlockNumber();
const code = await client.getCode({ address: contract as Address });
if (!code || code === "0x") throw new Error(`No contract at ${contract} on chain ${chainId}.`);
console.log(`chain ${chainId}, block ${block}, ${pairs.length} distinct pairs to check`);

let agreed = 0;
const disagreements: { a: string; b: string; expected: boolean; got: boolean; kind: string }[] = [];
for (let i = 0; i < pairs.length; i += PER_CALL) {
  const part = pairs.slice(i, i + PER_CALL);
  const answers = await client.multicall({
    multicallAddress: MULTICALL3,
    allowFailure: false,
    batchSize: 0,
    blockNumber: block,
    contracts: part.map((p) => ({ address: contract as Address, abi, functionName: "isLookAlike" as const, args: [p.a, p.b] as const })),
  });
  answers.forEach((got, j) => {
    const p = part[j];
    if (got === p.expected) agreed++;
    else if (disagreements.length < 50) disagreements.push({ a: p.a, b: p.b, expected: p.expected, got, kind: p.kind });
  });
  if ((i / PER_CALL) % 20 === 0) console.log(`${Math.min(i + PER_CALL, pairs.length)}/${pairs.length}`);
}

const out = { contract, chainId, rpc: RPC, block: Number(block), checked: pairs.length, agreed, disagreements, ranAt: new Date().toISOString() };
writeFileSync(join(RESULTS, "onchain.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(`agreed on ${agreed} of ${pairs.length}`);
