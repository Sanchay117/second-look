# Notices

Second Look is MIT licensed (see `LICENSE`). It builds on the work below.

## Adapted code

**Aevum Starter Kit**, MIT, Copyright (c) 2026 PQA Labs. Full text in `LICENSE-aevum-starter-kit`.
These files started from the kit and were changed for Second Look:

- `packages/aevum/*` (chain config, contract helpers, EIP-3009 signing, log paging, local chain helpers)
- `tools/check-shanghai.mjs`
- `contracts/foundry.toml`
- `contracts/src/mocks/MockUSD8.sol` (used only in local tests and on a local chain)
- `contracts/test/Signing.sol`
- `contracts/script/Deploy.s.sol`
- `Makefile`

## Libraries

| Library | Version | License |
|---|---|---|
| OpenZeppelin Contracts | 5.1.0 | MIT |
| forge-std | 1.9.6 | MIT or Apache-2.0 |
| viem | 2.57.12 | MIT |

The web app's own dependencies are listed in `web/package.json`; each keeps its own license.
