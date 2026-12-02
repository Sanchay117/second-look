#!/usr/bin/env node
// Prints the public addresses of the demo's test keys in .env.aevum. Never prints a key.
//
//   node tools/addresses.mjs
import { existsSync, readFileSync } from "node:fs";
import { privateKeyToAddress } from "viem/accounts";

const file = new URL("../.env.aevum", import.meta.url);
if (!existsSync(file)) throw new Error("No .env.aevum yet. Run: node tools/make-keys.mjs");
const env = {};
for (const line of readFileSync(file, "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].trim();
}
for (const name of ["DEPLOYER", "RELAYER", "KEMI", "POISONER"]) {
  const key = env[`${name}_PRIVATE_KEY`];
  console.log(`${name.toLowerCase().padEnd(9)} ${key ? privateKeyToAddress(key) : "(not set)"}`);
}
