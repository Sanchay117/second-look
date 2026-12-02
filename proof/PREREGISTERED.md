# Pre-registered: the look-alike rule and how we test it

Written on 2 Dec 2026, before any data was pulled, and committed to git before the first scan ran. The commit time is the proof of order. Any change after the first run is listed under "Deviations" at the bottom, with its reason.

## The rule (what the contract enforces)

Second Look refuses to save an address that shares **at least the first 3 and the last 3 hex characters** (after `0x`) with a payee already saved in the same book, unless it is the same address.

Case doesn't matter: addresses are compared as numbers.

## Data

- Chain: Ethereum mainnet.
- Tokens: USDT `0xdAC17F958D2ee523a2206206994597C13D831ec7` and USDC `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`.
- Window: the 24 hours of **25 Nov 2026, 00:00 to 24:00 UTC**, resolved to blocks by timestamp. Prior transfers are read from a 60-minute buffer before the window, so attempts early in the window can be paired.
- Source: standard `eth_getLogs` and `eth_getTransactionByHash` on a public RPC. The raw counts and the script are published next to the results.

## What counts as a poisoning attempt (labels that don't use the rule)

A `Transfer` of USDT or USDC with **value 0**, from a wallet V to an address A (A ≠ V, V ≠ 0x0), in a transaction that **V did not send** (`tx.from ≠ V`). Only a third party can create one, by calling `transferFrom(V, A, 0)`, which both tokens allow. Its only purpose is to put A in V's history.

Not covered: dust attacks (a tiny real amount sent from A to V) and fake-token attacks (a counterfeit token contract emitting transfers). Both are real, but their labels are less clean, so they are left out rather than guessed.

## Which address the attempt imitates (paired by time, not by looks)

For an attempt (V, A) at time t, the imitated payee R is the recipient of V's **last transfer of the same token with value > 0, sent before t and no more than 60 minutes earlier**. Poisoners react to a real payment within minutes, so timing pairs them without looking at the addresses. Attempts with no such transfer are reported as unpaired.

## Expected answers, written before the run

1. **Paired attempts (V, R, A): refuse.** If R were saved in V's book, saving A must fail.
2. **Control pairs: allow.** For every sender in the window, take each two consecutive real transfers (value > 0, same token) to different recipients R1 then R2, leaving out any address that appears as A in an attempt. Saving R2 into a book that holds R1 must succeed.
3. **Losses: refuse.** Any later transfer with value > 0 from V to a planted A, found by a topic-filtered search from the attempt's block to the day of the scan. Each is reported with its amount and transaction hash.

## What gets reported

- Attempts found, paired and unpaired.
- For paired attempts: how many the rule refuses (expected: all), and the distribution of matching leading and trailing characters.
- Control pairs checked, and how many the rule wrongly refuses (expected: none).
- Losses: count, amounts, dates, links.
- Sensitivity, for context only (the contract rule above stays the one that counts): first-and-last 2, 4 and 5; last 4 only; first 4 only.
- The same answers from the deployed contract's own `isLookAlike`, called with `eth_call` on Aevum, so the result is about the code that runs, not a copy of it.

## Deviations

1. **2 Dec 2026, how losses are searched (the definition is unchanged).** The plan above says a topic-filtered search per (victim, planted) pair. The window has 230,496 such pairs, and on free public nodes that search ran at about 18 pairs a minute, roughly ten days in all. We stopped it after about 2,750 pairs, before it had written or logged any result. Instead, the scan now reads every USDT and USDC `Transfer` once, from the start of the window's 60-minute buffer to block 26,540,668 (the latest block when the scan started, 2 Dec 2026), and matches each one against the planted pairs locally. A loss is still any transfer with value > 0 from V to a planted A after the attempt. Five of the later block ranges are counted again on every node, as the window's were, and the counts are published with the results.

## Added after the first run (exploratory, not part of the plan)

Written on 2 Dec 2026, after the scan's results were in. None of these change the pre-registered answers above; they explain them, and `results/RESULTS.md` labels them as added.

1. **Who sent the attempts.** Each attempt's transaction sender, to group the refused look-alikes by planter and see who sent the attempts the rule allows.
2. **Which loss "wallets" are contracts.** One `eth_getCode` per address in the loss list, because a contract never sends its own transactions, so the "sent by a third party" label can't separate poisoning from a contract's ordinary zero transfers.
3. **Whom the allowed and unpaired attempts imitate** (`src/counterparties.ts`). For a fixed random sample (seed 20261202) of 100 allowed and 100 unpaired attempts: does the planted address copy the first 3 and last 3 characters of anyone who paid the wallet at least $1 in the hour before, or anyone it paid at least $1 in the day before?
