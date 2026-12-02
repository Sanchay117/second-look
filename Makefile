# Second Look. Run `make help` for the list. Adapted from Aevum Starter Kit (MIT, PQA Labs).
SHELL := /bin/bash
.DEFAULT_GOAL := help

AEVUM_RPC   ?= https://rpc-test.qday.info
LOCAL_RPC   ?= http://127.0.0.1:8545
FORK_PORT   ?= 8555
FORK_RPC    ?= http://127.0.0.1:$(FORK_PORT)
FORK_CHAIN  := 440050
ANVIL_0     := 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266

.PHONY: help install build test test-fork check anvil fork deploy-local deploy-aevum dev scan

help: ## Show this list
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36mmake %-14s\033[0m %s\n", $$1, $$2}'

install: ## Fetch Solidity libs and JS packages
	git submodule update --init --recursive
	pnpm install

build: ## Compile contracts and check they are Shanghai-safe
	cd contracts && forge build
	node tools/check-shanghai.mjs contracts/out

test: ## Unit tests (local, no network)
	cd contracts && forge test --no-match-path 'test/fork/*' -vv

test-fork: ## Tests against the real tUSD8 on a local fork of Aevum (no funds needed)
	cd contracts && forge test --match-path 'test/fork/*' --fork-url $(AEVUM_RPC) -vv

check: build test test-fork ## Everything CI runs
	pnpm -r typecheck

anvil: ## Empty local chain (31337) with Aevum's EVM rules
	anvil --hardfork shanghai

fork: ## Local copy of Aevum testnet on 127.0.0.1:8555 (chain 440050)
	anvil --fork-url $(AEVUM_RPC) --hardfork shanghai --chain-id $(FORK_CHAIN) --port $(FORK_PORT)

deploy-local: ## Deploy MockUSD8 + SecondLook to `make anvil`
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(LOCAL_RPC) --broadcast --unlocked --sender $(ANVIL_0)

deploy-aevum: ## Deploy SecondLook to Aevum testnet. ACCOUNT=<keystore>, or DEPLOYER_PRIVATE_KEY in .env.aevum
	@if [ -n "$(ACCOUNT)" ]; then signer="--account $(ACCOUNT)"; \
	elif [ -f .env.aevum ]; then set -a; . ./.env.aevum; set +a; signer="--private-key $$DEPLOYER_PRIVATE_KEY"; \
	else echo "Set ACCOUNT=<keystore> (cast wallet import <name> --interactive) or run: node tools/make-keys.mjs"; exit 1; fi; \
	cd contracts && forge script script/Deploy.s.sol --rpc-url $(AEVUM_RPC) --broadcast --legacy $$signer

dev: ## Start the web app on http://localhost:3000
	pnpm dev

scan: ## Re-run the Ethereum mainnet poisoning scan (proof/)
	pnpm scan
