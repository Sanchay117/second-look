/**
 * Which free Ethereum nodes will serve week-old logs, and do they agree?
 * Asks each one for the same 50 blocks of USDT transfers and compares the counts.
 *
 *   node src/probe.ts
 */
const CANDIDATES = [
  "https://eth.llamarpc.com",
  "https://eth.drpc.org",
  "https://cloudflare-eth.com",
  "https://1rpc.io/eth",
  "https://eth.merkle.io",
  "https://eth-mainnet.public.blastapi.io",
  "https://ethereum.blockpi.network/v1/rpc/public",
  "https://rpc.mevblocker.io",
  "https://eth-pokt.nodies.app",
  "https://rpc.payload.de",
  "https://api.zan.top/eth-mainnet",
  "https://gateway.tenderly.co/public/mainnet",
  "https://eth.blockrazor.xyz",
  "https://rpc.flashbots.net",
];
const USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const FROM = 26488169;
const hex = (n: number) => `0x${n.toString(16)}`;

async function rpc(url: string, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function probe(url: string) {
  const t = Date.now();
  try {
    const out = (await rpc(url, {
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getLogs",
      params: [{ address: USDT, topics: [TRANSFER], fromBlock: hex(FROM), toBlock: hex(FROM + 49) }],
    })) as { result?: unknown[]; error?: { message: string } };
    if (out.error) return { url, error: out.error.message.slice(0, 90) };
    const logs = out.result?.length ?? -1;
    let batch = "no";
    try {
      const b = await rpc(url, [1, 2, 3].map((i) => ({ jsonrpc: "2.0", id: i, method: "eth_blockNumber", params: [] })));
      batch = Array.isArray(b) ? "yes" : "no";
    } catch {
      batch = "error";
    }
    return { url, logs, ms: Date.now() - t, batch };
  } catch (e) {
    return { url, error: String((e as Error).message).slice(0, 90) };
  }
}

const results = await Promise.all(CANDIDATES.map(probe));
for (const r of results) console.log(JSON.stringify(r));
