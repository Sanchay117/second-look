# HACKATHON.md

The source of truth for this entry. Check every decision against it, and keep it current.

## The event
- **Name and link:** Aevum Builder Challenge #1, QDay (qday.io, Abelian Foundation / PQA Labs). https://dorahacks.io/hackathon/qday/detail
- **Not to confuse with:** QoreChain "Build Before Q-Day" (../qorechain), a different chain and event.
- **Track:** the DoraHacks page lists no tracks. The starter kit's docs page lists eight "tracks" (really suggestions): Invoice Payments, Payroll and Vesting, Crowdfunding, Confirmation of Payee, Decentralized Payments, Digital Ownership, Native AI Assistants, Other business payment tools. Criterion 4 asks for work that goes "beyond standard templates, sample tracks", so treat these as the crowded lane.
- **Deadline:** Fri 11 Dec 2026, 16:00 HKT (08:00 UTC) = **Fri 11 Dec, 13:30 IST**. Late entries not accepted.
- **Judging:** 12 to 14 Dec. **Demo Day** Tue 15 Dec, 14:00 HKT = 11:30 IST: top 5 give a live 3 to 5 minute video call with the working flow, winners announced.
- **Judges:** not named. Presumably the QDay team (the same people who wrote a careful starter kit: front-running, relayer rails, replay protection).
- **Prizes:** $1,500 USDT: 1st $800, 2nd $500, 3rd $200. Top entries also get a fast track into the mainnet builder program (mainnet Q1 2027).
- **Field (2 Dec):** 680 registered hackers. Builds are hidden ("The organizer is reviewing Builds"). tUSD8 has 1,174 holders and 33,113 transfers on the explorer, mostly faucet. About 25 contracts hold tUSD8 in the top 50 holders, none verified. Real submissions are probably a few dozen.

## Judging criteria (quoted exactly, no weights published)
| Criterion | Weight | What would score a 10 here |
|---|---|---|
| 1. User experience and presentation: "Intuitive interface and onboarding: A clean, accessible, and responsive design (desktop/mobile) that enables first-time users to complete actions quickly with clear status feedback and plain-language error handling." "Compelling narrative and delivery: A concise, confident pitch that clearly articulates the problem statement, user journey, and product value." | ? | One link, no wallet needed to see it work, phone width, every status and refusal in plain words. |
| 2. Demo clear and well-structured: "Reliable end-to-end execution: A well-paced, reproducible walkthrough showing the core flow, agent actions, and edge cases working reliably on testnet." "Verifiable on-chain activity: Transparent proof of live execution, including visible transaction hashes, explorer links, and verifiable state changes." | ? | Every action on screen has an explorer link; edge cases (refusals) are shown as real reverted or blocked attempts. |
| 3. Comprehensive documentation: "Turnkey setup and architecture: A clear README with architectural flowcharts, environment variable specifications, testnet addresses, and working step-by-step reproduction instructions." "Integration depth and specifications: Detailed documentation explaining how each platform technology is integrated, complete with API examples, known constraints, and future roadmap items." | ? | README top is the pitch; below it a diagram, env table, addresses at the exact commit, repro steps, known limits, roadmap. |
| 4. Innovation and originality: "Fresh problem-solving: A distinct, non-derivative approach that goes beyond standard templates, sample tracks, and existing hackathon submissions." "Creative agentic mechanics: Novel implementations of autonomous agents, agentic payment primitives, or emerging on-chain business models." | ? | A primitive nobody else ships, with an agent that uses it. |
| 5. Technical quality and platform integration: "Idiomatic platform integration: Deep, correct adoption of native platform tooling, including smart accounts, scoped session keys, spending limits, and identity primitives." "Resilience and code excellence: Clean, well-structured, and tested code that robustly handles retries, asynchronous confirmations, edge cases, and smart contract security best practices." | ? | Scoped keys, limits and identity written into our own contract (the kit says no official AA/8004 support), Shanghai-safe, fork tests against real tUSD8. |
| 6. Real-world utility and market potential: "Workflow fit and user demand: A practical solution targeting a well-defined audience with genuine demand, designed to slot smoothly into real merchant or automated agent operations." "Path to scale and monetization: A viable business model supported by a sensible distribution plan and a realistic roadmap toward production and mainnet adoption." | ? | One named user type with a sourced loss; a plain fee model; a mainnet plan. |
| 7. Safety, trust and controls: "Proactive risk parameters: Strict adherence to least-privilege permissions, session expiration, and spend caps to guard against compromised keys, runaway spending, or prompt injection." "Auditability and user sovereignty: Clear transaction review and approval steps, instant revocation mechanisms, full user data privacy, and verifiable on-chain audit trails." | ? | Caps, expiry and revoke enforced by the contract, a prompt-injection attempt refused on chain, every action logged as an event. |

## Must-do items
- [ ] Register on DoraHacks (user) and join the QDay Discord, react ✅ in #verify (user). Discord help hours Mon to Fri 10:00 to 18:00 HKT = 07:30 to 15:30 IST.
- [x] Test funds (2 Dec): the user's Discord `/faucet` to the relayer gave 1 tQDAY + 5 tUSD8; the web faucet gave their MetaMask 1 tUSD8 but its tQDAY wallet was empty (0 tQDAY at 0x4551…1564). Discord invite https://discord.gg/bYPhjmrSfK (linked from qday.io and the starter kit README). Discord `/faucet <address>` gives 1 tQDAY + 5 tUSD8 once per account and address. Web faucet https://faucet.qday.info (checked 2 Dec): connect a wallet, then 5 tQDAY and **1 tUSD8** per 24 h; the recipient can be any address but must hold about 0.0001 ETH, 1 USDT or 1 USDC on Ethereum mainnet. Our fresh test keys hold nothing on mainnet, so the user claims to their own wallet and sends on. tUSD8 is the scarce input: the demo pays in tenths (0.30 per demo book) and the relayer takes back what books pay Kemi.
- [ ] All code written in the build window (16 Nov to 11 Dec). Old repos can't be reused; ideas can. Templates allowed if licensed (the starter kit is MIT: keep its LICENSE and credit "Based on Aevum Starter Kit (MIT, PQA Labs)").
- [ ] All activity on Aevum testnet (chain 44005). Settling on another chain (e.g. x402 on Base) does not count.
- [x] Public GitHub repo with a permissive license; list third-party licenses (NOTICE). https://github.com/Sanchay117/second-look (the user created and pushed it, 2 Dec).
- [x] Live deployment (demo, prototype UI or Docker image). Vercel https://second-look-ashen.vercel.app (the user set it up, env vars and `ANTHROPIC_API_KEY` in, redeployed from 02baab6 on 3 Dec). Full `/try` run passed on it.
- [ ] Demo video (DoraHacks marks it required).
- [ ] README: problem, architecture diagram, workflows, tech list, env vars, testnet addresses, exact deployed commit, tx hashes, repro steps.
- [x] Contract source verified on the explorer (exact match) with `forge verify-contract ... --verifier blockscout --verifier-url https://explorer-test.qday.info/api/ --chain 44005`, despite the kit saying verification was broken.

## Submission form
| Field | Limit | Status |
|---|---|---|
| BUIDL name, tagline, description | check form | |
| GitHub link | required | |
| Demo video | required | |
| Live link | | |
| Track | the Builds page has a Tracks filter; check the form | |

## Platform facts (from qday.io/build and github.com/qday-io/aevum-starter-kit, commit e87bcff, 20 Nov)
- Chain ID 44005, RPC https://rpc-test.qday.info (HTTPS only, no WebSocket), explorer https://explorer-test.qday.info (Blockscout), gas token tQDAY, about 1 gwei.
- **tUSD8** `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals, USDC-style: EIP-2612 permit and EIP-3009 (`transferWithAuthorization`, `receiveWithAuthorization`), EIP-712 domain name "tUSD8", version "2".
- Multicall3 `0xcA11bde05977b3631167028862bE2a173976CA11`.
- **Shanghai EVM.** No MCOPY/TSTORE; keep `evm_version = "shanghai"`, fork anvil with `--hardfork shanghai`, no OpenZeppelin `*Transient`.
- `eth_getLogs` max 1,000 blocks per call (kit has `getLogsChunked`). Kit sends legacy (type 0) transactions.
- **What QDay markets vs what the challenge supports:** qday.io says x402 facilitator, stablecoin paymaster, ERC-4337 smart accounts and "agent wallets and session keys" are live on Aevum, but docs/addresses are unpublished and the SDK is "coming soon". The starter kit FAQ says: no officially supported bundler or paymaster; "For budgets, limits, expiry and revoke, write them into your own contract"; ERC-8004 registry "is still in internal testing and isn't open for this challenge, so keep the name-to-address mapping in your own contract". Gasless = EIP-3009 + our own relayer.
- QDay's homepage headline: "The trust layer behind every agentic transaction". Tagline: "designed for AI agents to pay per request".

## What the sponsor is pushing this round
- Agent payments: pay-per-request, x402, session-scoped agent wallets with spending limits and time-bounded access (https://qday.io/build).
- Activity on Aevum in tUSD8 (kit README: "Judging counts activity on Aevum").
- Builders who will carry on to mainnet (fast track into the mainnet builder program).

## Past winners
- None: this is challenge #1.

## The user
- Hours available: (ask) Note the Fiber hackathon runs Dec 4 to 18 in parallel.
- Team and skills: (ask) Usually solo. Strong on Next.js, viem, Solidity/Foundry, agent pipelines.
- Already built: nothing for this event. Related ideas (not code) from Countersign (SERV, x402 guard) and Nightclerk (Agentware, AP agent, still in judging until Dec 11; its code can't be reused here and its idea overlaps).

## Ideas considered (2 Dec)

Scored 1 to 10 on the seven criteria in order (UX, Demo, Docs, Originality, Platform, Market, Safety), equal weights.

1. **Look-alike payee guard ("payee book")**: stablecoin payers lose money to address poisoning, where a scammer plants an address with the same first and last characters in your history. A contract on Aevum that only pays saved payees, refuses addresses that look like a saved one, and gives an agent a key that can only pay the book, under a cap, until expiry. Number: about 270 million poisoning attempts against about 17 million victims on Ethereum and BSC, at least $83.8M lost in 6,633 incidents, July 2022 to June 2024 (Tsuchiya, Dong, Soska, Christin, USENIX Security 2025, https://www.usenix.org/conference/usenixsecurity25/presentation/tsuchiya ; CMU CyLab, 7 Jan 2026, https://cylab.cmu.edu/news/2026/01/07-blockchain-address-poisoning.html). Real proof: scan real poisoning transfers on Ethereum mainnet USDT/USDC from public data and register the expected answers before the run. Score 8,8,7,7,7,7,9 = 7.6.
2. **Pay-per-read for AI agents**: a publisher charges agents per article in tUSD8 over HTTP 402, settled on Aevum. Number: Cloudflare crawl-to-refer ratios (Anthropic near 50,000:1 in one Radar snapshot, figures vary by snapshot; https://blog.cloudflare.com/ai-search-crawl-refer-ratio-on-radar). Crowded (x402 paywalls are the default agent-payments project), and Cloudflare already moved to paying per citation on 1 Jul 2026. Score 7,8,7,4,6,6,6 = 6.3.
3. **Vendor-change guard for accounts payable**: an agent pays invoices only to registered vendors; changed payment details are held for the owner. Number: business email compromise cost about $3.0B in 2025 (FBI IC3 2025 report, via https://www.securityweek.com/fbi-cybercrime-losses-neared-21-billion-in-2025 ; check the IC3 PDF before quoting). Overlaps Nightclerk, which is still in judging elsewhere. Score 7,7,7,5,7,7,9 = 7.0.
4. **Metered tab, pay per delivered unit**: an agent buys work unit by unit and releases tUSD8 only for units that pass a check (the Pawlr pattern that won Kite at SERV). No sourced loss number; both buyer and seller would be ours. Score 6,7,7,7,7,5,7 = 6.6.
5. **Bills, not cash**: a migrant worker funds an allowance that pays the family's bills to listed payees only. Number: 6.49% average cost to send $200, Q1 2025 (World Bank Remittance Prices Worldwide, https://remittanceprices.worldbank.org). Payees don't accept tUSD8, so market potential is hand-waved. Score 7,6,7,6,6,5,7 = 6.3.

## Chosen idea: Second Look
- **One line:** a payee book on Aevum that refuses look-alike addresses, for people and their AI agents.
- **Who:** an ops lead at a small remote studio who pays contractors in stablecoins each month by copying addresses from wallet history. Demo payee: Kemi, a freelance designer (sample person, labelled on screen).
- **What they lose (number + source):** about 270M address-poisoning attempts against about 17M victims, at least $83.8M lost in 6,633 incidents on Ethereum and BSC, Jul 2022 to Jun 2024 (Tsuchiya et al., USENIX Security 2025). Our own measured, dated cases from Ethereum mainnet go in `proof/`.
- **The demo moment:** a look-alike lands in your history right after you pay Kemi (we play the scammer, on Aevum, with tUSD8's own zero-value `transferFrom`). You copy it, try to pay it, and the contract refuses on chain: "looks like Kemi". Then your agent, told to pay the week's invoices, pays Kemi and can't pay the look-alike or more than its cap.
- **What's real:** forced zero-value USDT/USDC transfers on Ethereum mainnet (labels independent of our rule, pre-registered in `proof/PREREGISTERED.md`), run through the deployed contract's own `isLookAlike`. Every demo action is a real Aevum transaction.
- **Why it needs the sponsor's tech:** the check runs inside the same contract call that moves tUSD8, so no app, agent or injected prompt can skip it; agent keys with caps, expiry and revocation are written into the contract (the kit says to, since AA and ERC-8004 aren't open); gasless payments use tUSD8's EIP-3009.
- **Picked by the user on:** 2 Dec 2026.

### Launch post (drafted before building, Jenny style)
> Scammers plant look-alike addresses in your wallet history: same first and last characters, different middle. Researchers counted about 270M attempts and at least $83.8M lost. [Dated real case from proof/.] So I built Second Look on QDay's Aevum testnet:
> 1. Save who you pay, by name.
> 2. The contract refuses any address that mimics a saved one.
> 3. Your AI agent gets a key that can only pay saved names, under a cap, until it expires.
> Try it, no wallet: [link]

### Build plan
- `contracts/SecondLook.sol`: payee book (look-alike refusal at save time, cool-off or payee confirmation before first payment), owner payments (approve or EIP-3009 gasless), agent keys (per-payment cap, daily cap, expiry, revoke, pause), events as the audit trail. Shanghai, bounded loops.
- `proof/`: pre-registered rule, Ethereum mainnet scan, results run through the deployed contract.
- `web/`: landing, `/try` (no wallet: a burner key in the browser, funded by a server drip), `/proof`, `/app` (real wallet). Agent: Claude with two tools (list saved payees, pay a saved payee); it can never pay a raw address.

## Timeline (IST; 217 h from Wed 2 Dec 11:46 to Fri 11 Dec 13:30)
| By | Milestone | Done |
|---|---|---|
| 40% · Sat 5 Dec 23:00 | Core flow live at the public URL, contract on Aevum | |
| 70% · Tue 8 Dec 19:30 | Judge path on the live URL, real data. Feature freeze. | |
| 80% · Wed 9 Dec 17:30 | Judge test done, fixes on the live URL | |
| Target · Thu 10 Dec 22:00 | Submitted (hard stop: Fri 11 Dec 11:30, two hours early) | |

## Progress
- **2 Dec, build:** contract (28 unit + 3 fork tests against real tUSD8), `/try` judge path, landing, `/proof`, README, agent chat. Whole flow verified on a local Aevum fork (`make fork`, chain 440050). Commits a1819ca (README, report, Next 16.4.6 after the build flagged a vulnerability in 16.4.3) and c7bf1da (demo pays in tenths of a tUSD8).
- **2 Dec, evidence:** mainnet scan of 25 Nov 2026 done (1,911 s, 4,024 calls, every node count agreed). 17 addresses planted 59,272 look-alikes of payees 36,976 wallets had just paid, median 12.6 min after the payment; 51,722 copy exactly 4 and 4. Paired refused 70.1% against an expected "all": the allowed ones share nothing with the paired payee and 24,855 of 25,309 come from the same four planters. Controls 72 of 522,804 flagged, 68 from three wallets paying look-alike runs. One real look-alike loss ($10 USDT, 28 Nov). The pre-registered loss definition was too broad ($35.3M, 99.3% contracts). Contract `isLookAlike` agrees on 61,411 of 61,411 pairs (fork). Write-up: `proof/results/RESULTS.md`.

- **2 Dec (late), deployed:** SecondLook `0x07c82FE25595f6793Af5e4145f060b7AeAa06b38` on Aevum, block 4,707,264, tx 0xbc8e9884…0b06da, from commit 3c451d1, 0.0028 tQDAY of gas. Source verified on the explorer. `isLookAlike` on the live contract agrees on 61,411 of 61,411 pairs (block 4,707,288). Full `/try` run on Aevum from a local server: every step landed, the look-alike save, the over-cap agent payment and the revoked key were each refused on chain; one run used about 0.0008 tQDAY of the 0.003 drip. Gas drip cut from 0.02 to 0.003 tQDAY on Aevum (tQDAY is scarce). After the run the relayer held 0.977 tQDAY and 4.7 tUSD8.
- **3 Dec, live:** pushed 02baab6; Vercel redeployed with the env vars and `ANTHROPIC_API_KEY`. Full `/try` run on https://second-look-ashen.vercel.app (test wallet 0x49C8…553d): fund (about 15 s), save Kemi, Kemi confirms, pay 0.10, plant the look-alike, saving it REFUSED (0x646e1b79…), grant key, Claude agent paid Kemi 0.10 (0x81059bb5…), refused the "new wallet" email in words, 0.50 attempt REFUSED over limit (0x576b50e0…), revoke, then the agent's attempt REFUSED as revoked (0x7a4aafbb…). Landing, `/try` and `/proof` fit 375 px with no sideways scroll; `/proof` shows 61,411 of 61,411. Only console error: `/favicon.ico` 404 (add with the OG image). Relayer after: 0.973 tQDAY, 4.4 tUSD8.
- **Float budget:** each full run costs the system about 0.10 tUSD8 (the visitor keeps 0.10 of the 0.30 drip; Kemi's 0.20 is recycled to the relayer when it runs low) and about 0.003 tQDAY. About 4.7 tUSD8 in the system covers roughly 45 full runs, fewer if visitors fund and leave (0.30 each). Top up before posting publicly.
- **3 Dec, preview and judge fixes live:** pushed 9419a7f to 4619266. Link preview (`opengraph-image.png`, `twitter-image.png`, 1200x630, alt text), `/favicon.ico` and the absolute og:image URL all serve on live; `/og-card` is a 404 there. Fresh full `/try` run at 375 px on live passed all eight steps: step II shows DONE at once, the refusal names the 3-or-more rule, the agent's reply has no hash and says "My key can pay 0.10 tUSD8 more today" (key panel agrees: left 0.10, expires Fri 11:57), only the pressed agent button spins, the page stays 375 px wide with the email open, and a reload keeps all 9 step labels, the 14-line record, the chat and the history labels. No failed requests on a fresh load. After the judge run and this one: relayer 0.967 tQDAY and 3.8 tUSD8, Kemi 0.8 tUSD8 (recycled when the relayer runs low), so 4.6 tUSD8 in the system, about 40 full runs.

- **3 Dec, v2 (cards, paying by address, x402-style invoices, gasless payroll):** the user asked for the five improvements after judge test 1. Contract adds `addPayeeWithCard`, `payTo`, `lookUp`, `payMany`, `payManyWithAuthorization`, `agentPayTo(BySig)` and `NotSaved` (41 unit + 5 fork tests). Deployed `0x1562C19DbD2fBEa06a6472C1c5491e8097da726E`, block 4,767,906, tx 0xcba1fd31…e81b49, source verified. `/try` is now seven steps: save Kemi and Ravi from their cards, one-signature gasless payroll (relayer pays gas), plant, paste-and-pay REFUSED (`payTo`), grant, agent pays invoice links (402, pay through the book, retry with X-PAYMENT, 200), forged invoice and over-cap attempts REFUSED, revoke. Ravi's key is derived from AGENT_SEED, so no new Vercel env var; the book address is a default in `env.ts`. Full local run against Aevum passed every step, plus the x402 loop on Aevum (402, paid 0x16a3d2e3…, retry 200 with X-PAYMENT-RESPONSE). The model loop with `pay_invoice` is untested until it's live (no Claude key locally). README pitch, "Where it goes", agent, API and a real roadmap and business model section answer judge 1's utility point. The demo film shows v1's flow (save, confirm, approve and pay); re-film the changed steps before uploading.
- **3 Dec, v2 live and re-filmed:** pushed 4619266..d7fe8de. Full live `/try` run passed: cards saved, payroll in one tx, paste-and-pay REFUSED, Claude paid Kemi's invoice through the book (0x3a83f73a…) and declined the forged email in words, the scammer's invoice and the 0.50 attempt REFUSED, revoked key REFUSED. Film re-shot from a fresh live run (14 txs, 10 through, 4 refused): 2:46, uploaded by the user as https://youtu.be/qt1agYOvwBk (7 Dec).

## Deploy checklist
1. ~~Fund deployer and relayer~~ (done 2 Dec, Discord faucet to the relayer, 0.01 tQDAY moved to the deployer).
2. ~~`make deploy-aevum`~~ (done).
3. ~~Vercel env~~ (done 3 Dec, live run passed): import `.env.vercel` (gitignored; relayer, Kemi and poisoner test keys, agent seed, `NEXT_PUBLIC_SITE_URL`), plus `ANTHROPIC_API_KEY` for the agent chat. Contract address, deploy block and Kemi are built-in defaults in `web/src/lib/env.ts`, and the network defaults to Aevum.
4. ~~On-chain check on Aevum and report~~ (done).
5. ~~README video link~~ (done 7 Dec: https://youtu.be/qt1agYOvwBk).

## Judge-test findings
**Blind judge 1 (3 Dec, fresh subagent, phone width, README top as the form text, no video):** scores UX 7, demo 8, docs 9, innovation 7, technical 8, utility 6, safety 9. Finished all eight steps, including its own request (two payments in one ask: paid once, then stopped at the daily cap). Its top ask: the video. First three lines read correctly: stops address poisoning, for people paying in stablecoins and their agents.
- Step VII at 375 px: opening "The email" widened the page to 393 px, and the agent's reply printed a 66-character hash that pushed it to 650 px → email, bubbles and results wrap (`overflow-wrap: anywhere`, chat grid `minmax(0, 1fr)`); the agent is told not to write hashes, and its tool results no longer contain them → re-tested on live: yes (3 Dec, 375 px wide with the email open and after both agent replies).
- Agent replies landed below the text box with no scroll → replies render right under the buttons, and the latest turn scrolls into view → live: yes (3 Dec).
- Spinner showed on "Pay Kemi" when the email was forwarded → each agent button tracks its own busy state → live: yes (3 Dec).
- Agent said "you can pay 0.10 more today" and got the amount left wrong → the system prompt says the limits are the key's, and each pay result states what the key can still pay today, worked out on the server → live: yes (3 Dec).
- Key panel "Expires 11:42" had no day → shows the weekday, like step II → live: yes (3 Dec).
- After a reload, tx links, the step V refusal, the record and the history labels were gone → this browser keeps each step's result and the chat in localStorage per test wallet → live: yes (3 Dec).
- "About two minutes" took 4 to 5 → copy says about four minutes (landing, /try, README).
- "First 3 and last 3" vs the refusal's "first 4 and last 4" read as a contradiction → the refusal adds "Second Look refuses a match of 3 or more at both ends."
- Proof paragraph read as circular (59,272 is the count the rule refuses; the 70.1% was left out) and the 61,411 agreement as padding → rewritten to lead with 84,581 attempts, the 70.1%, what the rest are, and why saved payees cover them; 61,411 stays in the evidence section only.
- "No app can skip it" and the EIP-3009 claim overstated → scoped to payments made through Second Look; EIP-3009 marked as tested on a fork, not shown in the demo.
- Utility 6 ("the real attack is pasting into a normal wallet") → answered in v2 with code and pitch: `lookUp` (one free read for any wallet's send screen) and `payTo` (paste and pay, checked on chain, shown in step IV), plus the README's "Where it goes" and roadmap. Re-test with a blind judge.
- Not fixed, by choice: The 1864 section on the landing page stays. The README video link waits for the video.
- Earlier fix the same day: step II's DONE label lagged because the page re-read the chain before Kemi's block → the confirm step now waits for its receipt block → live: yes (3 Dec).

## Links
- Live (no sign-up): https://second-look-ashen.vercel.app/try
- Video:
- Code: https://github.com/Sanchay117/second-look
- Contract: https://explorer-test.qday.info/address/0x1562C19DbD2fBEa06a6472C1c5491e8097da726E (v1: 0x07c82FE25595f6793Af5e4145f060b7AeAa06b38)
- Social post:

## Retro (after results)
- Result:
- What placed in the track, and why:
- What we'd do differently:
