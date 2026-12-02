#!/usr/bin/env node
// Creates the TEST keys the demo needs and appends them to .env.aevum (gitignored).
// Prints addresses only. Refuses to overwrite keys that already exist.
//
//   node tools/make-keys.mjs
//
// DEPLOYER_PRIVATE_KEY  deploys SecondLook (needs a little tQDAY)
// RELAYER_PRIVATE_KEY   pays gas for gasless actions and funds demo wallets (tQDAY + tUSD8)
// KEMI_PRIVATE_KEY      the demo payee "Kemi", a sample person: confirms her entry, receives payments
// POISONER_PRIVATE_KEY  plays the scammer in the demo: plants zero transfers in demo books' histories
// AGENT_SEED            derives one agent key per demo book (keccak256(seed, owner))
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";

const file = new URL("../.env.aevum", import.meta.url);
const current = existsSync(file) ? readFileSync(file, "utf8") : "";
const names = ["DEPLOYER_PRIVATE_KEY", "RELAYER_PRIVATE_KEY", "KEMI_PRIVATE_KEY", "POISONER_PRIVATE_KEY", "AGENT_SEED"];
const lines = [];
for (const name of names) {
  if (new RegExp(`^${name}=`, "m").test(current)) {
    console.log(`${name}: already set, kept`);
    continue;
  }
  const key = generatePrivateKey();
  lines.push(`${name}=${key}`);
  if (name !== "AGENT_SEED") console.log(`${name.replace("_PRIVATE_KEY", "").toLowerCase()}: ${privateKeyToAddress(key)}`);
  else console.log("AGENT_SEED: created");
}
if (lines.length) appendFileSync(file, (current && !current.endsWith("\n") ? "\n" : "") + lines.join("\n") + "\n", { mode: 0o600 });
