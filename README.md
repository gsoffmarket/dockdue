# DockDue

**Stablecoin detention pay for freight: brokers reserve detention money before the truck arrives, and a contract-limited agent pays the carrier in tUSD8 on QDay's Aevum testnet as soon as the driver and the dock confirm the times.**

[![CI](https://github.com/gsoffmarket/dockdue/actions/workflows/ci.yml/badge.svg)](https://github.com/gsoffmarket/dockdue/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Solidity 0.8.28](https://img.shields.io/badge/Solidity-0.8.28-363636)
![EVM Shanghai](https://img.shields.io/badge/EVM-Shanghai-555)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000)

DockDue turns a detention clause into money that is already there. The broker and carrier sign the terms once; the broker locks the maximum with a single gasless signature; the driver and the facility each sign arrival and departure; and the settlement contract computes the amount, pays the carrier and returns the rest to the broker in one transaction. Nobody invoices, and nobody chases payment.

## What it is

- **`DockDueSettlement`**: one immutable Solidity contract holding every reserve. No owner, no pause, no upgrade, no sweep.
- **Settlement agent**: an identity registered in QDay's AgentIdentity registry, allowed by a broker-signed grant to close listed agreements within caps until the grant expires or is revoked.
- **Web app**: a Next.js site that reads agreements straight from the chain, plus a live demo where a visitor runs a real stop on Aevum in under a minute.
- **Proof path**: recorded scenarios with explorer links, a byte-for-byte check that the deployed contract is this repository's build, and receipts the visitor's browser can decode itself.

## The problem it solves

1. Fleets are paid for fewer than half of the detention invoices they send ([ATRI, 2024](https://truckingresearch.org/2024/09/new-research-documents-substantial-financial-and-safety-impacts-from-truck-driver-detention/)).
2. Detention is billed after the fact, so the carrier carries the credit risk and the paperwork.
3. Arrival and departure times are disputed because each side keeps its own record.
4. Payment depends on someone at the broker approving each invoice.

DockDue moves the money up front and makes the payout a function of times both sides signed, so payment needs no approval and the only possible disagreement is about evidence, which the contract holds rather than pays.

## How it works

```mermaid
sequenceDiagram
    participant B as Broker
    participant C as Carrier
    participant D as Driver and dock
    participant S as DockDueSettlement
    participant A as Settlement agent
    B->>C: terms (rate, free time, cap, signers)
    C-->>B: accepts terms (EIP-712 signature)
    B->>S: one tUSD8 receiveWithAuthorization: reserve locked, terms accepted
    D->>S: signed arrival times (driver and dock)
    D->>S: signed departure times (driver and dock)
    S->>S: times agree within tolerance: amount recorded
    A->>S: settle (checked against the grant)
    S->>C: payout in tUSD8
    S->>B: remainder returned
```

1. **Agree.** Broker and carrier sign the same terms. The agreement id is the EIP-712 hash of those terms.
2. **Reserve.** The broker signs one EIP-3009 authorisation whose nonce is derived from the agreement id, so the same signature moves the reserve and accepts the exact terms. The broker pays no gas.
3. **Confirm.** The driver and the facility each sign arrival and departure. If the two arrival times differ by more than the agreed tolerance, the stop is held and no amount can be recorded.
4. **Settle.** The agent calls `settle`. The contract checks the caller, the grant's scope, its time window and caps, then pays the beneficiary and refunds the broker in the same transaction.

## Key features

| Area | Capability |
| --- | --- |
| Funding | One gasless signature reserves the cap and accepts the terms |
| Evidence | Driver and facility sign each time; conflicting times hold the stop instead of paying |
| Payout | Free time, billable window, anchor and rounding modes, per-stop cap, computed on chain |
| Agent mandate | Caller, scope, per-payment cap, total cap, expiry and revocation enforced by the contract |
| Disputes | Either party can dispute; both parties or the named resolver close it with a signed amount |
| Safety | Reserves fully backed (invariant-tested); funds go only to the addresses both parties signed |
| Proof | Recorded scenarios, deployed-bytecode match, in-browser receipt decoding |
| Demo | Live stop on Aevum with a pre-funded pool and recycled demo funds |

## Verified results

| Result | Reproduce |
| --- | --- |
| 60 contract tests pass: unit, fuzz (1,000 runs each) and two invariants over random call sequences | `pnpm test:contracts` |
| 36 web tests pass, including the operator driving paid, held and revoked stops against the real contract on anvil (Shanghai) | `pnpm test` |
| Compiled bytecode contains no Cancun-only opcode | `pnpm check:shanghai` |
| All five judge scenarios (paid, nothing due, held, agent revoked, dispute resolved) ran end to end on a fork of Aevum against the live tUSD8 and AgentIdentity contracts | `scripts/stage.ts` with `STAGE_DIR` and `AEVUM_RPC_URL` pointing at an anvil fork |

Testnet transactions, confirmation times and gas figures are published on the `/proof` page and in [`deployments/aevum-runs.json`](deployments/aevum-runs.json) once staging has run on Aevum.

## How it is built

- One contract owns the whole money path, so every close is a single atomic payout-and-refund.
- The chain is the source of truth: pages read contract views; Postgres only tracks demo runs.
- Agent limits live in the contract because Aevum has no published bundler or paymaster.
- Code that can see a key never reaches the browser (`web/src/lib` never imports `web/src/server`).
- Aevum specifics are designed in: Shanghai EVM, legacy transactions, HTTPS polling, 1,000-block log limit.

| Milestone | State |
| --- | --- |
| Settlement contract, payout math, agent grants, disputes | Built |
| Contract tests, fuzzing, invariants, Shanghai opcode check | Built |
| Operator, live-run pool and API | Built |
| Landing, proof, stop and agent pages | Built |
| Fork rehearsal of all judge scenarios | Built |
| Testnet deployment and recorded scenarios | Next |
| Hosted demo on Vercel with Neon Postgres | Next |

## Quick start

Prerequisites: Node 22+, pnpm 10, [Foundry](https://getfoundry.sh) 1.8, and Docker for local Postgres.

```bash
git clone --recurse-submodules https://github.com/gsoffmarket/dockdue
cd dockdue
pnpm install
pnpm check
```

`pnpm check` runs the typecheck, web tests, contract tests and Solidity format check.

## Reproduce the results

1. Run the contract suite. Expect `60 tests passed`.
   ```bash
   pnpm test:contracts
   ```
2. Check the bytecode is Shanghai-safe. Expect `bytecode blobs are Shanghai-safe`.
   ```bash
   pnpm check:shanghai
   ```
3. Run the web tests, including the anvil integration test. Expect `36 passed`.
   ```bash
   pnpm test
   ```
4. After a deployment, prove the live contract is this commit's build. Expect `MATCH`.
   ```bash
   (cd contracts && forge build) && pnpm verify:bytecode
   ```

## Run it anywhere

| Environment | How |
| --- | --- |
| Laptop against a fork | `anvil --fork-url https://rpc-test.qday.info --hardfork shanghai --block-time 1`, set `AEVUM_RPC_URL` in `web/.env.local` to it, then `pnpm dev` |
| Laptop against Aevum | Copy `web/.env.example` to `web/.env.local`, fill the demo keys, `pnpm --filter web db:migrate`, `pnpm dev` |
| Vercel + Neon | Import the repo with root `web`, set the variables from `web/.env.example`, run `db:migrate` and `pool` once against the Neon URL |

Local Postgres in Docker:

```bash
docker run -d --name dockdue-pg -e POSTGRES_USER=dockdue -e POSTGRES_PASSWORD=dockdue -e POSTGRES_DB=dockdue -p 54329:5432 postgres:17-alpine
```

## Command and API reference

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the web app |
| `pnpm check` | Typecheck, web tests, contract tests, format check |
| `pnpm abi` | Regenerates `web/src/lib/abi.ts` from the contract |
| `pnpm verify:bytecode` | Compares deployed code with this commit's build (`--record` stores the hash) |
| `pnpm --filter web stage` | Deploys and records the judge scenarios on Aevum (needs demo keys) |
| `pnpm --filter web pool` | Finishes abandoned runs and tops up the live-run pool |
| `pnpm --filter web db:migrate` | Applies forward-only SQL migrations |

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/runs` | Claim a pre-funded stop (409 busy, 429 limits, 503 pool empty) |
| `GET /api/v1/runs/{id}` | Read a run |
| `POST /api/v1/runs/{id}/{arrival,departure,settlement}` | Advance a run one confirmed step |

Errors are RFC 9457 `application/problem+json` with a stable `code`.

## Project structure

```
contracts/      Solidity: settlement contract, payout math, tests, deploy script
tools/          Shanghai opcode check and ABI export
deployments/    the live deployment and recorded scenarios on Aevum
web/
  src/app/      pages and the /api/v1 routes
  src/lib/      browser-safe chain config, terms, payout math, decoding
  src/server/   operator keys, live-run pool, chain reads, Postgres
  scripts/      stage, pool, migrate, verify-bytecode
  migrations/   SQL migrations
docs/           architecture
```

## Documentation

- [docs/architecture.md](docs/architecture.md): codemap, invariants, key decisions and defaults applied.
- [docs/brand.md](docs/brand.md): how the logo is built and used.
- [SECURITY.md](SECURITY.md): reporting, scope and what the system trusts.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup and how to make a change.
- [NOTICE](NOTICE): credits, including the Aevum Starter Kit.

## Contributing and security

Contributions are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

Built for the Aevum Builder Challenge on testnet; tUSD8 has no monetary value and the demo operator holds every role's key.

## License

[MIT](LICENSE)
