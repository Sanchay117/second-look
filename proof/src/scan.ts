/**
 * Scan: real address-poisoning attempts on Ethereum mainnet, tested against the pre-registered rule.
 * Read proof/PREREGISTERED.md first: every definition here comes from it.
 *
 *   pnpm --filter proof scan            (ETH_RPC=<url> to use another node)
 *
 * Raw logs are cached in proof/data/raw/ (gitignored), so a re-run only refetches what's missing.
 * Results land in proof/results/.
 */
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchLengths, SENSITIVITY } from "./rule.ts";
import { hex, pool, Rpc, type RawLog } from "./rpc.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = join(HERE, "..", "data", "raw");
const OUT = join(HERE, "..", "results");
mkdirSync(RAW, { recursive: true });
mkdirSync(OUT, { recursive: true });

const RPC_URL = process.env.ETH_RPC ?? "https://ethereum-rpc.publicnode.com";
const rpc = new Rpc(RPC_URL);

// ---- pre-registered parameters (PREREGISTERED.md) ----
const WINDOW_START = Date.UTC(2026, 10, 25, 0, 0, 0) / 1000; // 25 Nov 2026 00:00 UTC
const WINDOW_END = WINDOW_START + 24 * 3600;
const PAIR_LOOKBACK = 60 * 60; // seconds
const TOKENS = {
  USDT: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  USDC: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
} as const;
type Token = keyof typeof TOKENS;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";

interface Transfer {
  token: Token;
  block: number;
  li: number;
  tx: string;
  from: string;
  to: string;
  value: bigint;
  ts: number;
}

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const topicAddr = (t: string) => `0x${t.slice(26)}`.toLowerCase();
const padTopic = (a: string) => `0x${"0".repeat(24)}${a.slice(2).toLowerCase()}`;
const cmp = (a: { block: number; li: number }, b: { block: number; li: number }) => a.block - b.block || a.li - b.li;

function readJson<T>(file: string): T | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined;
}

// ------------------------------------------------------------------ 1. blocks

async function windowBlocks() {
  const file = join(RAW, "blocks.json");
  const cached = readJson<{ bufferStart: number; start: number; end: number; latest: number }>(file);
  if (cached) return cached;
  const latest = await rpc.blockNumber();
  const bufferStart = await rpc.blockAtOrAfter(WINDOW_START - PAIR_LOOKBACK, latest);
  const start = await rpc.blockAtOrAfter(WINDOW_START, latest);
  const end = (await rpc.blockAtOrAfter(WINDOW_END, latest)) - 1; // last block before 24:00
  const out = { bufferStart, start, end, latest };
  writeFileSync(file, JSON.stringify(out));
  return out;
}

async function timestamps(from: number, to: number): Promise<Map<number, number>> {
  const file = join(RAW, `timestamps-${from}-${to}.json`);
  let pairs = readJson<[number, number][]>(file);
  if (!pairs) {
    const nums = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const chunks: number[][] = [];
    for (let i = 0; i < nums.length; i += 100) chunks.push(nums.slice(i, i + 100));
    const results = await pool(chunks, 4, async (chunk) => {
      const res = await rpc.batch<{ number: string; timestamp: string }>(
        chunk.map((n) => ({ method: "eth_getBlockByNumber", params: [hex(n), false] })),
      );
      return res.map((r, i) => {
        if (!r.result) throw new Error(`block ${chunk[i]}: ${r.error}`);
        return [chunk[i], Number(r.result.timestamp)] as [number, number];
      });
    });
    pairs = results.flat();
    writeFileSync(file, JSON.stringify(pairs));
  }
  return new Map(pairs);
}

// ------------------------------------------------------------------ 2. transfers

async function transfers(token: Token, from: number, to: number, ts: Map<number, number>): Promise<Transfer[]> {
  const STEP = 50;
  const ranges: [number, number][] = [];
  for (let b = from; b <= to; b += STEP) ranges.push([b, Math.min(b + STEP - 1, to)]);
  let done = 0;
  const chunks = await pool(ranges, 4, async ([a, b]) => {
    const file = join(RAW, `${token}-${a}-${b}.json`);
    let rows = readJson<[number, number, string, string, string, string][]>(file);
    if (!rows) {
      const logs: RawLog[] = await rpc.getLogs({ address: TOKENS[token], topics: [TRANSFER] }, a, b);
      rows = logs
        .filter((l) => l.topics.length === 3)
        .map((l) => [
          Number(l.blockNumber),
          Number(l.logIndex),
          l.transactionHash,
          topicAddr(l.topics[1]),
          topicAddr(l.topics[2]),
          l.data,
        ]);
      writeFileSync(file, JSON.stringify(rows));
    }
    if (++done % 20 === 0) log(`${token}: ${done}/${ranges.length} chunks`);
    return rows;
  });
  return chunks.flat().map(([block, li, tx, f, t, data]) => ({
    token,
    block,
    li,
    tx,
    from: f,
    to: t,
    value: data === "0x" ? 0n : BigInt(data),
    ts: ts.get(block) ?? NaN,
  }));
}

async function senders(txs: string[], token: Token): Promise<Map<string, string>> {
  const file = join(RAW, `txfrom-${token}.json`);
  const cached = new Map(readJson<[string, string][]>(file) ?? []);
  const missing = txs.filter((t) => !cached.has(t));
  const chunks: string[][] = [];
  for (let i = 0; i < missing.length; i += 50) chunks.push(missing.slice(i, i + 50));
  let done = 0;
  await pool(chunks, 4, async (chunk) => {
    const res = await rpc.batch<{ from: string }>(
      chunk.map((h) => ({ method: "eth_getTransactionByHash", params: [h] })),
    );
    res.forEach((r, i) => {
      if (r.result?.from) cached.set(chunk[i], r.result.from.toLowerCase());
    });
    if (++done % 40 === 0) {
      log(`${token}: tx senders ${done}/${chunks.length}`);
      writeFileSync(file, JSON.stringify([...cached]));
    }
  });
  writeFileSync(file, JSON.stringify([...cached]));
  return cached;
}

// ------------------------------------------------------------------ 3. analysis

interface Attempt {
  token: Token;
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
  token: Token;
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

function lastBefore(list: Transfer[], at: { block: number; li: number }): Transfer | undefined {
  let lo = 0;
  let hi = list.length; // first index >= at
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cmp(list[mid], at) < 0) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 ? list[lo - 1] : undefined;
}

async function main() {
  const t0 = Date.now();
  const blocks = await windowBlocks();
  log("window blocks", blocks);
  const ts = await timestamps(blocks.bufferStart, blocks.end);
  log(`timestamps for ${ts.size} blocks`);

  const attempts: Attempt[] = [];
  const realOutByToken = new Map<Token, Map<string, Transfer[]>>();
  const counts: Record<string, Record<string, number>> = {};

  for (const token of Object.keys(TOKENS) as Token[]) {
    const all = await transfers(token, blocks.bufferStart, blocks.end, ts);
    all.sort(cmp);
    const inWindow = (t: Transfer) => t.ts >= WINDOW_START && t.ts < WINDOW_END;

    const realOut = new Map<string, Transfer[]>();
    for (const t of all) {
      if (t.value > 0n && t.from !== ZERO) {
        let l = realOut.get(t.from);
        if (!l) realOut.set(t.from, (l = []));
        l.push(t);
      }
    }
    realOutByToken.set(token, realOut);

    const zero = all.filter((t) => t.value === 0n && t.from !== ZERO && t.to !== t.from && inWindow(t));
    const by = await senders([...new Set(zero.map((z) => z.tx))], token);
    let unknownSender = 0;
    for (const z of zero) {
      const sentBy = by.get(z.tx);
      if (!sentBy) {
        unknownSender++;
        continue;
      }
      if (sentBy === z.from) continue; // the wallet sent its own zero transfer: not an attempt
      attempts.push({
        token,
        block: z.block,
        li: z.li,
        ts: z.ts,
        tx: z.tx,
        sentBy,
        victim: z.from,
        planted: z.to,
      });
    }
    counts[token] = {
      transfersFetched: all.length,
      transfersInWindow: all.filter(inWindow).length,
      zeroValueInWindow: zero.length,
      zeroValueSenderUnknown: unknownSender,
    };
    log(token, counts[token]);
  }

  // Pair each attempt with the victim's last real payment in the 60 minutes before it.
  for (const a of attempts) {
    const prior = lastBefore(realOutByToken.get(a.token)!.get(a.victim) ?? [], a);
    if (!prior || prior.ts < a.ts - PAIR_LOOKBACK || prior.to === a.planted) continue;
    const m = matchLengths(a.planted, prior.to);
    a.imitated = prior.to;
    a.imitatedTx = prior.tx;
    a.minutesAfterPayment = Math.round(((a.ts - prior.ts) / 60) * 10) / 10;
    a.leading = m.leading;
    a.trailing = m.trailing;
    a.refused = SENSITIVITY.first3last3(m);
  }
  const paired = attempts.filter((a) => a.imitated);
  const planted = new Set(attempts.map((a) => a.planted));

  // Controls: consecutive real payments to two different recipients, neither ever planted.
  let controlPairs = 0;
  const distinct = new Set<string>();
  const flaggedControls: { token: Token; sender: string; r1: string; r2: string; leading: number; trailing: number }[] = [];
  const controlFlagsByVariant: Record<string, number> = Object.fromEntries(Object.keys(SENSITIVITY).map((k) => [k, 0]));
  for (const [token, realOut] of realOutByToken) {
    for (const [sender, list] of realOut) {
      const w = list.filter((t) => t.ts >= WINDOW_START && t.ts < WINDOW_END);
      for (let i = 1; i < w.length; i++) {
        const r1 = w[i - 1].to;
        const r2 = w[i].to;
        if (r1 === r2 || planted.has(r1) || planted.has(r2)) continue;
        controlPairs++;
        const key = `${token}:${sender}:${r1 < r2 ? r1 + r2 : r2 + r1}`;
        const fresh = !distinct.has(key);
        distinct.add(key);
        if (!fresh) continue;
        const m = matchLengths(r1, r2);
        for (const [name, f] of Object.entries(SENSITIVITY)) if (f(m)) controlFlagsByVariant[name]++;
        if (SENSITIVITY.first3last3(m)) flaggedControls.push({ token, sender, r1, r2, ...m });
      }
    }
  }
  log(`controls: ${controlPairs} consecutive pairs, ${distinct.size} distinct, ${flaggedControls.length} flagged`);

  // Losses: later real transfers from a victim to its planted address, up to today.
  const lossesFile = join(RAW, `losses-${blocks.latest}.json`);
  let losses = readJson<Loss[]>(lossesFile);
  if (!losses) {
    const firstByPair = new Map<string, Attempt>();
    for (const a of [...attempts].sort(cmp)) {
      const k = `${a.token}:${a.victim}:${a.planted}`;
      if (!firstByPair.has(k)) firstByPair.set(k, a);
    }
    const pairs = [...firstByPair.values()];
    log(`loss search over ${pairs.length} victim/planted pairs`);
    const found: Loss[] = [];
    const groups: Attempt[][] = [];
    for (let i = 0; i < pairs.length; i += 10) groups.push(pairs.slice(i, i + 10));
    let done = 0;
    await pool(groups, 3, async (group) => {
      const res = await rpc.batch<RawLog[]>(
        group.map((a) => ({
          method: "eth_getLogs",
          params: [
            {
              address: TOKENS[a.token],
              topics: [TRANSFER, padTopic(a.victim), padTopic(a.planted)],
              fromBlock: hex(a.block),
              toBlock: hex(blocks.latest),
            },
          ],
        })),
      );
      for (let i = 0; i < group.length; i++) {
        const a = group[i];
        let logs = res[i].result;
        if (!logs) logs = await rpc.getLogs(
          { address: TOKENS[a.token], topics: [TRANSFER, padTopic(a.victim), padTopic(a.planted)] },
          a.block,
          blocks.latest,
        );
        for (const l of logs) {
          const value = l.data === "0x" ? 0n : BigInt(l.data);
          const block = Number(l.blockNumber);
          if (value === 0n || (block === a.block && Number(l.logIndex) <= a.li)) continue;
          const pairedAttempt = paired.find((p) => p.token === a.token && p.victim === a.victim && p.planted === a.planted);
          found.push({
            token: a.token,
            victim: a.victim,
            planted: a.planted,
            imitated: pairedAttempt?.imitated,
            amount: value.toString(),
            amountUsd: Number(value) / 1e6,
            tx: l.transactionHash,
            block,
            leading: pairedAttempt?.leading,
            trailing: pairedAttempt?.trailing,
            refusedByRule: pairedAttempt?.refused,
            attemptTx: a.tx,
          });
        }
      }
      if (++done % 50 === 0) log(`loss search ${done}/${groups.length}`);
    });
    // Timestamps for loss blocks.
    const res = await rpc.batch<{ timestamp: string }>(
      found.map((f) => ({ method: "eth_getBlockByNumber", params: [hex(f.block), false] })),
    );
    res.forEach((r, i) => (found[i].ts = r.result ? Number(r.result.timestamp) : undefined));
    losses = found.sort((x, y) => y.amountUsd - x.amountUsd);
    writeFileSync(lossesFile, JSON.stringify(losses));
  }

  // ---- summary ----
  const dist: Record<string, number> = {};
  for (const a of paired) {
    const k = `${Math.min(a.leading!, 8)}|${Math.min(a.trailing!, 8)}`;
    dist[k] = (dist[k] ?? 0) + 1;
  }
  const sensitivity = Object.fromEntries(
    Object.entries(SENSITIVITY).map(([name, f]) => [
      name,
      {
        pairedRefused: paired.filter((a) => f({ leading: a.leading!, trailing: a.trailing! })).length,
        distinctControlsFlagged: controlFlagsByVariant[name],
      },
    ]),
  );
  const commit = (() => {
    try {
      return execSync("git rev-parse HEAD", { cwd: HERE }).toString().trim();
    } catch {
      return "unknown";
    }
  })();
  const summary = {
    ranAt: new Date().toISOString(),
    codeCommit: commit,
    rpc: RPC_URL,
    window: { startUtc: new Date(WINDOW_START * 1000).toISOString(), endUtc: new Date(WINDOW_END * 1000).toISOString(), ...blocks },
    counts,
    attempts: attempts.length,
    attemptsByToken: { USDT: attempts.filter((a) => a.token === "USDT").length, USDC: attempts.filter((a) => a.token === "USDC").length },
    victims: new Set(attempts.map((a) => a.victim)).size,
    attackerSenders: new Set(attempts.map((a) => a.sentBy)).size,
    paired: paired.length,
    unpaired: attempts.length - paired.length,
    rule: "first 3 and last 3 hex characters",
    pairedRefused: paired.filter((a) => a.refused).length,
    pairedAllowed: paired.filter((a) => !a.refused).length,
    matchDistribution: dist,
    sensitivity,
    controls: { consecutivePairs: controlPairs, distinctPairs: distinct.size, flagged: flaggedControls.length },
    losses: {
      count: losses.length,
      victims: new Set(losses.map((l) => l.victim)).size,
      totalUsd: Math.round(losses.reduce((s, l) => s + l.amountUsd, 0) * 100) / 100,
      ofWhichPaired: losses.filter((l) => l.imitated).length,
      pairedRefusedByRule: losses.filter((l) => l.refusedByRule).length,
    },
    rpcCalls: rpc.calls,
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  writeFileSync(join(OUT, "attempts.json"), JSON.stringify(attempts.sort(cmp)) + "\n");
  writeFileSync(join(OUT, "losses.json"), JSON.stringify(losses, null, 2) + "\n");
  writeFileSync(join(OUT, "controls-flagged.json"), JSON.stringify(flaggedControls, null, 2) + "\n");
  log("done", JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
