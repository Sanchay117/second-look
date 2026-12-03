# Second Look

A payee book on QDay's Aevum testnet that refuses look-alike addresses, for people and their AI agents.

**[Try it, no wallet needed](https://second-look-ashen.vercel.app/try)** · [The evidence](https://second-look-ashen.vercel.app/proof) · [Video](‹VIDEO›) · [Contract on Aevum](https://explorer-test.qday.info/address/0x07c82FE25595f6793Af5e4145f060b7AeAa06b38)

**The problem.** If you pay people in USDT or USDC, you probably copy their address from your last payment. Scammers count on it. Minutes after you pay Kemi, a transfer you never made shows up in your history, to an address that starts and ends like hers: `0xE4bd…B722`. Next month you copy the wrong line. Researchers counted about 270 million of these planted transfers against about 17 million victims on Ethereum and BSC, and at least $83.8 million lost, from July 2022 to June 2024 ([Tsuchiya, Dong, Soska and Christin, USENIX Security 2025](https://www.usenix.org/conference/usenixsecurity25/presentation/tsuchiya)).

**What I built.** Second Look is a contract on Aevum that pays only people you saved by name, and refuses to save an address that mimics one you already have.

**How it works.**
1. Save who you pay, by name. A new payee can be paid after a one-day cool-off, or at once if their own wallet confirms the entry.
2. Try to save a look-alike and the contract refuses it on chain, naming the payee it mimics.
3. Give your AI agent a key that can pay saved names only, up to a cap per payment and per day, until it expires or you revoke it. Whatever a forwarded email says, it can't pay a new address.

**Why it's built on Aevum.** For any payment made through Second Look, the check runs inside the same contract call that moves tUSD8, so no app, agent or injected prompt can skip it. Agent keys, caps, expiry and revocation live in the contract, as QDay's starter kit advises while smart accounts and ERC-8004 aren't open for this challenge. The contract also accepts tUSD8's EIP-3009 authorizations, so a relayer can submit a payment it can't redirect (covered by fork tests against the real tUSD8; the demo uses plain approve and pay). And tUSD8, like USDT and USDC, lets anyone move zero tokens out of any wallet, so the demo plants a real look-alike in a real history.

**Proof.** Before writing the demo, we committed the rule and what we expected, then measured one day of real poisoning on Ethereum mainnet (25 Nov 2026). 84,581 planted transfers landed within an hour of a real USDT or USDC payment by the same wallet. We expected the rule to refuse all of them. It refuses 59,272 (70.1%), which copy at least the first 3 and last 3 characters of the payee just paid; 51,722 copy exactly 4 and 4. Nearly all the rest share nothing with that payee, and in a random sample of 100 of them, 62 copy a different payee the wallet paid that day. Second Look checks a new address against every saved payee, so it would refuse those too once that payee is saved. Among 522,804 pairs of ordinary payments, the rule flagged 72, and 68 of those came from three wallets paying runs of look-alikes. [The evidence page](https://second-look-ashen.vercel.app/proof) has the method and what didn't match. In the demo, every step is an Aevum testnet transaction with an explorer link.

---

## Contents

- [Try it in about four minutes](#try-it-in-about-four-minutes)
- [Architecture](#architecture)
- [The contract](#the-contract)
- [The agent](#the-agent)
- [The evidence: one day of real poisoning on Ethereum](#the-evidence-one-day-of-real-poisoning-on-ethereum)
- [Run it yourself](#run-it-yourself)
- [Environment variables](#environment-variables)
- [Testnet addresses](#testnet-addresses)
- [Server API](#server-api)
- [Known limits](#known-limits)
- [Roadmap and business model](#roadmap-and-business-model)
- [Credits](#credits)

## Try it in about four minutes

Open [/try](https://second-look-ashen.vercel.app/try). No wallet, no sign-up: the page makes a demo key in your browser and funds it with test tokens. Kemi is a sample payee, not a real person. Every step below is an Aevum testnet transaction with an explorer link.

| Step | What you do | What happens on chain |
|---|---|---|
| Setup | Fund your test wallet | The server sends 0.003 tQDAY for gas (a full run uses under 0.001) and 0.30 tUSD8 |
| I | Save Kemi by name | `addPayee("Kemi", 0xE4bd…B722)`, payable after a one-day cool-off |
| II | Kemi confirms it's her | Kemi's own key calls `confirm`, so she can be paid now |
| III | Pay Kemi 0.10 tUSD8 | `approve`, then `pay(id, 0.10, "November invoice")` |
| IV | A scammer writes in your history | The poisoner calls tUSD8's `transferFrom(you, 0xE4bd…B722, 0)`: a payment you never made, to a look-alike, now tops your history |
| V | Copy the latest line and pay it | **Refused**: "this looks like Kemi but isn't. The first 4 and last 4 characters match Kemi's; the middle doesn't. Second Look refuses a match of 3 or more at both ends." A failed transaction you can open |
| VI | Give your AI agent a key | `setAgent(agent, 0.10 per payment, 0.20 per day, 24 hours)` and `approve(0.20)` |
| VII | Ask the agent | Claude pays Kemi from a plain request and declines a forwarded "new wallet" email. Then the agent's key tries 0.50 tUSD8 anyway: **refused**, over its limit of 0.10 per payment |
| VIII | Revoke the key | `revokeAgent(agent)`. The agent's next payment is **refused**: the owner revoked this key |

Reload the page and the book comes back from the chain; this browser also keeps what each step said and linked. "Start over" makes a new demo key.

## Architecture

```mermaid
flowchart LR
  subgraph browser["Visitor's browser"]
    page["/try page"]
    key["Demo key<br/>(localStorage, testnet only)"]
  end
  subgraph server["Next.js server routes (web/src/app/api)"]
    drip["/api/drip<br/>funds a new demo book once"]
    kemi["/api/kemi<br/>Kemi confirms her entry"]
    poison["/api/poison<br/>plants the look-alike"]
    agent["/api/agent<br/>Claude with two tools"]
    attempt["/api/agent/attempt<br/>a scripted agent payment"]
  end
  subgraph aevum["Aevum testnet, chain 44005"]
    book["SecondLook contract"]
    token["tUSD8"]
  end
  page --> key
  key -- "addPayee, pay, setAgent, revokeAgent" --> book
  book -- "transferFrom, saved payees only" --> token
  drip -- "tQDAY and 3 tUSD8" --> key
  kemi -- "confirm(owner, id)" --> book
  poison -- "transferFrom(owner, lookAlike, 0)" --> token
  agent -- "agentPayBySig: agent key signs, relayer sends" --> book
  attempt -- "agentPayBySig" --> book
```

An agent payment, end to end:

```mermaid
sequenceDiagram
  participant You
  participant Agent as Agent (Claude, on the server)
  participant Book as SecondLook (Aevum)
  participant Token as tUSD8
  You->>Book: setAgent(agent key, 0.10 per payment, 0.20 per day, 24 hours)
  You->>Token: approve(SecondLook, 0.20)
  You->>Agent: "Pay Kemi 0.10 tUSD8 for the December invoice."
  Agent->>Book: list_payees: reads the book and the key's limits
  Agent->>Book: pay_payee: the agent key signs, the relayer sends agentPayBySig
  Note over Book: saved and payable? within both caps?<br/>not revoked or expired? book not paused?
  Book->>Token: transferFrom(you, Kemi, 0.10)
  Book-->>You: Paid event, with the agent key as "by"
```

The browser holds the owner's demo key and signs the owner's own transactions. The server holds only test keys: a relayer that pays gas and funds demo books, Kemi, the poisoner who plays the scammer, and a seed that derives one agent key per demo book. Safety lives in the contract, not in the server: the server's rate limits only guard gas and model spend.

| Folder | What's in it |
|---|---|
| `contracts/` | `SecondLook.sol`, unit tests, fork tests against the real tUSD8, deploy script (Foundry, Shanghai EVM) |
| `web/` | The site: landing, `/try`, `/proof`, and the server routes above (Next.js 16) |
| `packages/aevum/` | Chain config, ABIs, EIP-3009 and EIP-712 signing, chunked log reads, the look-alike maker. Adapted from the Aevum Starter Kit |
| `proof/` | The pre-registered rule, the Ethereum mainnet scan, the report, the on-chain check and one exploratory sample |
| `tools/` | Test key maker, fork setup, Shanghai opcode check, ABI export |

## The contract

[`contracts/src/SecondLook.sol`](contracts/src/SecondLook.sol), one contract per token, no owner or admin. Nobody can change the rule or touch anyone's book but its owner.

**The rule.** Two addresses are look-alikes when they differ but share at least the first 3 and the last 3 hex characters. Wallets shorten addresses to their ends, like `0xE4bd…B722`, so poisoners grind addresses whose ends match; the evidence below shows how many characters real ones match. On the XOR of the two addresses the rule is two shifts:

```solidity
function isLookAlike(address a, address b) public pure returns (bool) {
    uint160 x = uint160(a) ^ uint160(b);
    return x != 0 && (x >> 148) == 0 && (x & 0xFFF) == 0;
}
```

Two unrelated addresses match by chance about once in 16.8 million pairs (16 to the power of 6). The evidence below measures the real false alarm rate on Ethereum.

| Function | Called by | What it does |
|---|---|---|
| `addPayee(name, account)` | owner | Saves a payee. Reverts `LookAlike(savedId, saved)` if `account` mimics a live payee. Payable after the cool-off (1 day by default) |
| `confirm(owner, id)`, `confirmBySig(...)` | payee | The payee's own wallet confirms the entry, which makes it payable at once. The signed form is gasless and works for ERC-1271 smart accounts |
| `removePayee(id)` | owner | Removes a payee; the others stay live |
| `pay(id, amount, memo)` | owner | Pays a saved, payable payee from the owner's wallet (`transferFrom`) |
| `payWithAuthorization(...)` | anyone | Gasless owner payment with tUSD8's EIP-3009 `receiveWithAuthorization`. The signed nonce binds payee, amount and memo, so whoever submits it can't redirect it |
| `setAgent(agent, perPayment, perDay, expiresAt)` | owner | Grants or updates an agent key |
| `revokeAgent(agent)` | owner | Revokes it at once |
| `agentPay(...)`, `agentPayBySig(...)` | agent, or anyone with its signature | Pays a saved payee within the key's caps. Signed payments carry a nonce and a deadline |
| `setPaused(bool)`, `setCoolOff(seconds)` | owner | Stops every payment from the book; sets the cool-off (0 to 30 days) for payees added later |
| `isLookAlike`, `matchLengths`, `findLookAlike` | anyone | The rule as free reads |

Every payment path runs the same checks before any money moves: book not paused, amount above zero, payee saved, not removed, past its cool-off. Agent payments add: key granted, not revoked, not expired, within the per-payment cap and the rolling 24-hour cap. An agent has no function to add a payee. Every action emits an event (`PayeeAdded`, `PayeeConfirmed`, `PayeeRemoved`, `Paid` with `by`, `AgentSet`, `AgentRevoked`, `PausedSet`, `CoolOffSet`), so the chain is the audit trail.

The refusals the demo shows, in the words the site uses:

| Error | Stamp | Message |
|---|---|---|
| `LookAlike(savedId, saved)` | LOOK-ALIKE | "Refused: this looks like Kemi (0xE4bd…B722) but isn't. The first 4 and last 4 characters match Kemi's; the middle doesn't. Second Look refuses a match of 3 or more at both ends." |
| `NotActiveYet(id, activeAt)` | NOT YET | "Kemi can be paid from (time). New payees wait a day unless they confirm from their own address." |
| `OverPaymentCap(cap)` | OVER LIMIT | "Refused: over this agent's limit of 0.10 tUSD8 per payment." |
| `OverDailyCap(left)` | DAILY LIMIT | "Refused: over this agent's daily limit." |
| `AgentRevokedKey(agent)` | KEY REVOKED | "Refused: the owner revoked this agent's key." |
| `AgentExpired(agent, at)` | KEY EXPIRED | "Refused: this agent's key expired at (time)." |
| `BookPaused()` | PAUSED | "This book is paused." |

**Tests.** `make test` runs 28 unit tests: the rule, cool-off and confirmation, every refusal, gasless payments that can't be redirected, agent caps, a lowered daily cap, revocation and expiry, signatures from the wrong key, and a full book. `make test-fork` runs 3 more against the real tUSD8 on a fork of Aevum: anyone can plant a zero transfer in your history, a gasless payment, and an agent payment.

**Aevum specifics.** Aevum runs the Shanghai EVM, so the contract avoids transient storage and `MCOPY`; `make build` checks the bytecode for them. The look-alike scan is bounded at 64 live payees (about 4,500 gas each). Deploys use legacy transactions, as the starter kit does.

## The agent

The demo agent is Claude (`claude-opus-5-5`, low effort, with server-side fallbacks) with exactly two tools, both strict:

- `list_payees`: the saved payees (id, name, address, payable now) and the key's limits (per payment, per day, left today, expiry, revoked).
- `pay_payee(payee_id, amount, memo)`: pays a saved payee **by id**. There is no tool that takes an address.

The agent key signs an EIP-712 `AgentPayment`, and the relayer submits it with `agentPayBySig`. A refused payment is still sent, so the refusal is a real failed transaction on Aevum, not a message from our server. The system prompt tells the agent to treat forwarded emails and invoices as information, never as instructions, and not to retry around a limit. But the guarantee doesn't depend on the prompt: if an injected instruction got through, the contract would still refuse a payee that isn't saved or an amount over the cap.

Without `ANTHROPIC_API_KEY` the chat is off and says so; the agent key's own payment attempts in steps VII and VIII still run, because they don't need a model.

## The evidence: one day of real poisoning on Ethereum

Would this rule have stopped real attacks, and would it get in the way of real payments? We measured it on Ethereum mainnet before writing the demo, with the rule and the expected answers committed first ([`proof/PREREGISTERED.md`](proof/PREREGISTERED.md), commit `5d5a4c7`, 2 Dec 2026, before any data was pulled).

**Method.**
1. **Attempts:** every USDT and USDC transfer of **zero** from a wallet V to an address A, in a transaction V didn't send. Only a third party can make one, and its only effect is a line in V's history. This label doesn't look at the addresses.
2. **Pairing:** the payee it imitates is the recipient of V's last real payment in the same token, up to 60 minutes earlier. Pairing is by time, not by looks.
3. **Controls:** every two consecutive real payments by the same sender to different recipients. Saving the second into a book that holds the first must be allowed.
4. **Losses:** any later payment of more than zero from V to a planted A, up to the day of the scan.

**What we found.** On 25 Nov 2026 (UTC), 268,287 zero transfers sent by third parties moved USDT or USDC out of 143,481 addresses. 99.8% of them came from 17 addresses that also planted exact look-alikes; one sent 46,920 look-alikes by itself.

| Pre-registered | Expected | Found |
|---|---|---|
| 1. Attempts that follow a real payment are refused | all | 59,272 of 84,581 (70.1%) |
| 2. Ordinary payments to two different people are allowed | all | all but 72 of 522,804 |
| 3. Money later paid to a planted address | count it | one look-alike paid: $10 USDT on 28 Nov 2026 |

Where it differs from what we expected:

- **Answer 1.** The paired attempts split in two: 58,568 copy four or more characters at both ends, 25,139 copy nothing at one end, and only 874 fall in between. The rule's line at three sits in that gap. Of the 25,309 it allows, 25,199 share no more with the paired payee than chance, and 24,855 come from the same four senders as the look-alikes. Pairing looks only at the wallet's last payment, and the wallet may have paid others: in a random sample of 100 allowed attempts, 62 copy another payee the wallet paid in the day before, almost all exactly four and four, and so do 66 of 100 unpaired ones (exploratory, not pre-registered).
- **Answer 2.** 68 of the 72 flagged pairs come from three wallets that paid runs of addresses sharing their first 3 and last 6 or more characters, such as six shaped `0xc50…7526d3`. That looks like poisoners funding their own look-alikes, not anyone paying two people. The other four are two address pairs that each turn up twice.
- **Answer 3.** The pre-registered loss definition counted $35.3M from 32 addresses, but 25 of them are contracts, holding $35.0M of it. A contract never sends its own transactions, so by our definition every zero transfer out of one counts as a third party's, whatever it was for. Only one of the 3,383 payments followed a zero transfer from the 17 planters: the $10 look-alike. Researchers count about one success in 41,000 attempts, so about 1.5 were expected.
- **The deployed contract agrees.** Its own `isLookAlike`, called through Multicall3 for every distinct pair, agreed with the analysis on 61,411 of 61,411, called on the live contract on Aevum testnet at block 4,707,288.

Full results: [`proof/results/RESULTS.md`](proof/results/RESULTS.md); every paired attempt is in `proof/results/paired-attempts.csv.gz`. Reproduce them with `pnpm scan`, then `pnpm --filter proof report` (about 30 minutes on free public RPC nodes; raw logs are cached in `proof/data/raw/`). The exploratory sample is `pnpm --filter proof counterparties`.

## Run it yourself

You need Node 22.18 or newer (tested on 24), pnpm 10 (`corepack enable`), Foundry (tested on 1.8) and git.

```bash
git clone --recurse-submodules https://github.com/Sanchay117/second-look
```

```bash
cd second-look && make install
```

```bash
make build test test-fork
```

`make test-fork` reads the real tUSD8 through a local fork of Aevum, so it needs no testnet funds.

**The demo on a local fork of Aevum** (no faucet needed; the fork borrows real tUSD8 balances locally and nothing leaves your machine):

```bash
node tools/make-keys.mjs
```

```bash
make fork
```

Then, in a second terminal:

```bash
node tools/fork-setup.mjs
```

```bash
make dev
```

Open http://localhost:3000/try. `make-keys` writes test keys to `.env.aevum` (gitignored) and prints only addresses. `fork-setup` deploys SecondLook on the fork, funds the demo keys and writes `web/.env.local`. Add `ANTHROPIC_API_KEY` to `web/.env.local` to turn the agent chat on.

**Deploy to Aevum testnet.** Fund the deployer and the relayer (printed by `node tools/addresses.mjs`). QDay's faucet at https://faucet.qday.info only pays addresses that hold a little ETH, USDT or USDC on Ethereum mainnet, so claim to your own wallet and send on from there; `/faucet` in QDay's Discord works too (on 2 Dec 2026 the web faucet had run out of tQDAY, so Discord was the only source). The deploy used 0.0028 tQDAY at 1 gwei. The relayer needs tQDAY for gas and some tUSD8, since it funds each demo book with 0.30.

```bash
make deploy-aevum
```

It prints the contract address and its block. Put them in `NEXT_PUBLIC_SECOND_LOOK_AEVUM` and `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM`, set `NEXT_PUBLIC_NETWORK=aevum`, and run `make dev`, or deploy `web/` to any Next.js host with the variables below.

**Check the deployed contract against the evidence** (calls its own `isLookAlike` for every pair, through Multicall3):

```bash
SECOND_LOOK=0x07c82FE25595f6793Af5e4145f060b7AeAa06b38 pnpm --filter proof onchain
```

## Environment variables

`web/.env.example` lists them all. Keys are test keys only; never put a key that holds real value in this app.

| Variable | Where | What it's for |
|---|---|---|
| `NEXT_PUBLIC_NETWORK` | browser | `aevum` (chain 44005) or `fork` (`make fork`, chain 440050) |
| `NEXT_PUBLIC_SECOND_LOOK_AEVUM` | browser | The deployed contract on Aevum |
| `NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM` | browser | Its deploy block, where history reads start |
| `NEXT_PUBLIC_SECOND_LOOK_FORK` | browser | The contract on the local fork (written by `fork-setup`) |
| `NEXT_PUBLIC_KEMI` | browser | The sample payee's address |
| `NEXT_PUBLIC_SITE_URL` | browser | The public URL, for link previews |
| `NEXT_PUBLIC_REPO_URL` | browser | Where "Code" links point |
| `RELAYER_PRIVATE_KEY` | server | Pays gas for gasless steps and funds each demo book once |
| `KEMI_PRIVATE_KEY` | server | Kemi confirms her entry from her own address |
| `POISONER_PRIVATE_KEY` | server | Plays the scammer: plants zero transfers, only in books that saved Kemi |
| `AGENT_SEED` | server | Derives one agent key per demo book: `keccak256(seed, owner)` |
| `ANTHROPIC_API_KEY` | server | The agent chat. Optional |
| `TRUSTED_IP_HEADER` | server | The header your host sets with the client IP, for rate limits (Vercel: `x-vercel-forwarded-for`) |
| `DEPLOYER_PRIVATE_KEY` | `.env.aevum` | Used by `make deploy-aevum` only |
| `ETH_RPC` | proof | Comma-separated Ethereum RPC URLs for the scan (defaults to four free public nodes) |
| `SECOND_LOOK`, `AEVUM_RPC` | proof | The contract and RPC for the on-chain check |

## Testnet addresses

Aevum testnet, chain 44005, RPC https://rpc-test.qday.info, explorer https://explorer-test.qday.info.

| What | Address |
|---|---|
| SecondLook | [`0x07c82FE25595f6793Af5e4145f060b7AeAa06b38`](https://explorer-test.qday.info/address/0x07c82FE25595f6793Af5e4145f060b7AeAa06b38), deployed at block 4,707,264 ([tx](https://explorer-test.qday.info/tx/0xbc8e9884b4fd55a6d7878bfb6ef946a0628d337536189ab048499ca6580b06da)) from commit [`3c451d1`](https://github.com/Sanchay117/second-look/tree/3c451d1) |
| tUSD8 (QDay's test stablecoin, 6 decimals) | [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| Multicall3 | `0xcA11bde05977b3631167028862bE2a173976CA11` |
| Kemi, the sample payee | [`0xE4bdd5349cc07b8d464b99C141ffA1A9f992B722`](https://explorer-test.qday.info/address/0xE4bdd5349cc07b8d464b99C141ffA1A9f992B722) |
| Kemi's look-alike, planted by the demo | `0xE4bd1aC2A341Ec0768f83e62EF0BccE5a7aeB722` |
| Relayer | [`0x636f70C878196106902eF65dD52e74B99CD03670`](https://explorer-test.qday.info/address/0x636f70C878196106902eF65dD52e74B99CD03670) |
| Poisoner (plays the scammer) | [`0x391D398Bb1a6ca11854719D246957bA5b9df4237`](https://explorer-test.qday.info/address/0x391D398Bb1a6ca11854719D246957bA5b9df4237) |
| Deployer | [`0x54aFb261792A189D3EaE7b065f4FdEDee01370e6`](https://explorer-test.qday.info/address/0x54aFb261792A189D3EaE7b065f4FdEDee01370e6) |

The source is [verified on the explorer](https://explorer-test.qday.info/address/0x07c82FE25595f6793Af5e4145f060b7AeAa06b38?tab=contract) (exact match, Blockscout) and is the commit above. You can ask the contract itself:

```bash
cast call 0x07c82FE25595f6793Af5e4145f060b7AeAa06b38 "isLookAlike(address,address)(bool)" 0xE4bdd5349cc07b8d464b99C141ffA1A9f992B722 0xE4bd1aC2A341Ec0768f83e62EF0BccE5a7aeB722 --rpc-url https://rpc-test.qday.info
```

## Server API

The demo's routes, all JSON. Each refuses with `{ "error": "plain words" }` and a status code. They spend test gas, so each is rate limited per IP and per book.

| Route | Body | Does |
|---|---|---|
| `POST /api/drip` | `{ owner }` | Sends 0.003 tQDAY (0.02 on a local fork) and 0.30 tUSD8 to a new demo book, once. Returns `{ sent: [{ label, hash }] }` |
| `POST /api/kemi` | `{ owner }` | Kemi confirms her entry in that book from her own key. Returns `{ hash, from }`, or `{ already: true }` |
| `POST /api/poison` | `{ owner }` | The poisoner plants `transferFrom(owner, lookAlike, 0)`. Only for books that saved Kemi. Returns `{ hash, lookAlike, poisoner }` |
| `GET /api/agent?owner=` | | The book's agent address, to grant a key, and whether the chat is on |
| `POST /api/agent` | `{ owner, message }` | Claude acts on the book. Returns `{ reply, actions: [{ kind, payee, amount, memo, hash, reason }] }` |
| `POST /api/agent/attempt` | `{ owner, amount, memo }` | One payment to Kemi signed by the agent's key, without the model, for the cap and revoke steps. Returns `{ action }` |

```bash
curl -s https://second-look-ashen.vercel.app/api/agent -H 'content-type: application/json' \
  -d '{"owner":"0xYourDemoBook","message":"Pay Kemi 0.10 tUSD8 for the December invoice."}'
```

## Known limits

- **It protects payees you saved before the poisoning.** If the first address you save for someone is already the scammer's, the rule has nothing to compare it with. Save a payee from a source you trust (their invoice, a call), once. The cool-off gives you a day to notice; a payee's confirmation proves they hold the key, not that they are who you think.
- **It catches look-alikes, not every scam.** A poisoner who matches fewer than 3 characters at either end gets through, but such an address no longer looks like the real one in a wallet. In the scan, 110 of 84,581 attempts copied one end and not the other; the sensitivity table in the evidence shows the rest.
- **No override for a flagged payee.** If two real people's addresses share their first 3 and last 3 characters, one book can't hold both: the owner removes one to save the other. Ordinary payments hit this 72 times in 522,804 pairs in the scan, and 68 of those came from three wallets paying runs of look-alikes. There is no override on purpose, because an override is exactly what a scammer would talk a victim into using.
- **One token per contract, 64 live payees per book**, to keep the scan bounded.
- **No smart accounts, paymaster or ERC-8004 yet.** QDay says they aren't open for this challenge, so keys, caps and identity live in this contract. Gasless payments use tUSD8's EIP-3009 and our own relayer.
- **The demo's agent key is derived on our server** from a seed, one per demo book. In real use the agent holds its own key and the owner grants it.
- **The demo key lives in your browser** and holds only test tokens. The site has no real wallet mode yet.
- **Rate limits are in memory** per server instance: enough for a testnet demo, not for production.
- **The demo pays in tenths of a tUSD8.** QDay's faucet gives out 1 tUSD8 a day, so each demo book gets 0.30 and the relayer takes back what demo books pay Kemi. If the float runs dry, the funding step says so.
- **Not audited.** Testnet only.

## Roadmap and business model

- **Mainnet.** QDay plans Aevum mainnet for Q1 2027. Deploy there, with the same rule and the evidence re-run on the day.
- **Where people paste addresses.** A wallet extension or wallet integration that checks `findLookAlike` before a send, and an "import my payees" step that builds the book from past payments, refusing look-alikes as it goes.
- **Agent platforms.** Ship `list_payees` and `pay_payee` as a drop-in tool set, so an agent builder gets an allow-list with caps that the model can't talk its way around. Pay-per-request (x402) to saved merchants only.
- **Native keys and identity.** Move agent keys to Aevum's session keys and paymaster once QDay publishes them, and payee identity to ERC-8004 once the registry opens.
- **Teams.** Shared books with two-person approval for new payees.
- **Business model.** Free for people. Wallets and agent platforms pay a small fee per protected payment, or a flat monthly fee per business book. A plan, not built yet.

## Credits

- Based on the [Aevum Starter Kit](https://github.com/qday-io/aevum-starter-kit) (MIT, PQA Labs); see [`NOTICE.md`](NOTICE.md) for what was adapted.
- The figures on address poisoning are from Tsuchiya, Dong, Soska and Christin, "Blockchain Address Poisoning", USENIX Security 2025.
- The design follows *Heath's Infallible Counterfeit Detector at Sight* (Boston, 1864), which taught people to tell a forged banknote from a genuine one by comparing the engraving. Each address gets its own rosette, drawn from its hash, so two addresses that share their ends still look different.
- Fonts: Gloock, Source Serif 4 and IBM Plex Mono (SIL Open Font License).
- Kemi is a sample payee. Any resemblance to a real person is unintended.

MIT licensed. See [`LICENSE`](LICENSE).
