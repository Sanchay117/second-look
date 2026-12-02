#!/usr/bin/env node
// Readies `make fork` (a local copy of Aevum testnet on 127.0.0.1:8555, chain 440050) for the web demo:
//   1. gives the demo's test keys some tQDAY on the fork,
//   2. deploys SecondLook from contracts/out (run `make build` first),
//   3. moves 100 real tUSD8 to the relayer from a holder impersonated on the fork (nothing leaves the fork),
//   4. writes web/.env.local for the fork, copying the keys from .env.aevum. Keys are never printed.
//
//   make fork                 (in another terminal)
//   node tools/fork-setup.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  defineChain,
  getAbiItem,
  http,
  parseAbi,
  parseEther,
  parseUnits,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = process.env.FORK_RPC ?? "http://127.0.0.1:8555";
const CHAIN_ID = 440050;
const TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";
const FLOAT = parseUnits("100", 6);

const chain = defineChain({
  id: CHAIN_ID,
  name: "Aevum fork (local)",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

function readEnv(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const keys = readEnv(new URL("../.env.aevum", import.meta.url));
for (const name of ["DEPLOYER_PRIVATE_KEY", "RELAYER_PRIVATE_KEY", "KEMI_PRIVATE_KEY", "POISONER_PRIVATE_KEY", "AGENT_SEED"]) {
  if (!keys[name]) throw new Error(`${name} is missing from .env.aevum. Run: node tools/make-keys.mjs`);
}

const pub = createPublicClient({ chain, transport: http(RPC) });
const test = createTestClient({ chain, mode: "anvil", transport: http(RPC) });

const found = await pub.getChainId().catch(() => undefined);
if (found !== CHAIN_ID) throw new Error(`No fork at ${RPC} (expected chain ${CHAIN_ID}, got ${found ?? "nothing"}). Start it with: make fork`);

// 1. Gas for every actor.
const actors = {
  deployer: privateKeyToAccount(keys.DEPLOYER_PRIVATE_KEY),
  relayer: privateKeyToAccount(keys.RELAYER_PRIVATE_KEY),
  kemi: privateKeyToAccount(keys.KEMI_PRIVATE_KEY),
  poisoner: privateKeyToAccount(keys.POISONER_PRIVATE_KEY),
};
for (const [name, a] of Object.entries(actors)) {
  await test.setBalance({ address: a.address, value: parseEther("10") });
  console.log(`${name.padEnd(9)} ${a.address}`);
}

// 2. Deploy.
const artifact = JSON.parse(readFileSync(new URL("../contracts/out/SecondLook.sol/SecondLook.json", import.meta.url), "utf8"));
const deployer = createWalletClient({ chain, account: actors.deployer, transport: http(RPC) });
const deployHash = await deployer.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [TUSD8], type: "legacy" });
const deployed = await pub.waitForTransactionReceipt({ hash: deployHash });
const book = deployed.contractAddress;
console.log(`SecondLook ${book} (block ${deployed.blockNumber})`);

// 3. A tUSD8 float for the relayer, from a wallet that holds enough (an EOA, found in recent transfers).
const transfer = getAbiItem({ abi: erc20, name: "Transfer" });
const latest = await pub.getBlockNumber();
let holder;
for (let back = 0n; back < 20n && !holder; back++) {
  const to = latest - back * 1000n;
  const logs = await pub.getLogs({ address: TUSD8, event: transfer, fromBlock: to - 999n, toBlock: to });
  const seen = new Set();
  for (const l of logs.reverse()) {
    for (const a of [l.args.from, l.args.to]) {
      if (!a || seen.has(a) || /^0x0{40}$/i.test(a)) continue;
      seen.add(a);
      const [balance, code] = await Promise.all([
        pub.readContract({ address: TUSD8, abi: erc20, functionName: "balanceOf", args: [a] }),
        pub.getCode({ address: a }),
      ]);
      if (balance >= FLOAT * 2n && (!code || code === "0x")) {
        holder = a;
        break;
      }
    }
    if (holder) break;
  }
}
if (!holder) throw new Error("Couldn't find a tUSD8 holder to borrow a float from on the fork.");
await test.impersonateAccount({ address: holder });
await test.setBalance({ address: holder, value: parseEther("1") });
const lender = createWalletClient({ chain, account: holder, transport: http(RPC) });
const floatHash = await lender.writeContract({ address: TUSD8, abi: erc20, functionName: "transfer", args: [actors.relayer.address, FLOAT], type: "legacy" });
await pub.waitForTransactionReceipt({ hash: floatHash });
await test.stopImpersonatingAccount({ address: holder });
const float = await pub.readContract({ address: TUSD8, abi: erc20, functionName: "balanceOf", args: [actors.relayer.address] });
console.log(`relayer float ${Number(float) / 1e6} tUSD8 (from ${holder}, on the fork only)`);

// 4. web/.env.local for the fork. Lines this script doesn't own (an ANTHROPIC_API_KEY, say) are kept.
const envPath = new URL("../web/.env.local", import.meta.url);
const ours = {
  NEXT_PUBLIC_NETWORK: "fork",
  NEXT_PUBLIC_SECOND_LOOK_FORK: book,
  NEXT_PUBLIC_KEMI: actors.kemi.address,
  RELAYER_PRIVATE_KEY: keys.RELAYER_PRIVATE_KEY,
  KEMI_PRIVATE_KEY: keys.KEMI_PRIVATE_KEY,
  POISONER_PRIVATE_KEY: keys.POISONER_PRIVATE_KEY,
  AGENT_SEED: keys.AGENT_SEED,
};
const kept = existsSync(envPath)
  ? readFileSync(envPath, "utf8")
      .split("\n")
      .filter((l) => l.trim() && !Object.keys(ours).some((k) => l.startsWith(`${k}=`)))
  : [];
const body = ["# Written by tools/fork-setup.mjs for `make fork`. Test keys only. Never commit.", ...Object.entries(ours).map(([k, v]) => `${k}=${v}`), ...kept.filter((l) => !l.startsWith("# Written by"))];
writeFileSync(envPath, `${body.join("\n")}\n`, { mode: 0o600 });
console.log("wrote web/.env.local (restart `pnpm dev` to pick it up)");
