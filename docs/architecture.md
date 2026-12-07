# Architecture

This document covers what rarely changes: the shape of the system, where things live, and the rules the
code keeps. For how to run it, see the [README](../README.md).

## Bird's-eye view

A broker and a carrier agree detention terms for one stop: rate, free time, cap and the signers whose
times count. The broker reserves the cap in tUSD8 with one signature. At the dock, the driver and the
facility each sign arrival and departure times. When the times agree within the tolerance, the contract
records the amount the terms produce. A settlement agent, limited by a grant the broker signed, then
pays the carrier and returns the rest to the broker in the same transaction.

Two parts make that happen:

- **`DockDueSettlement`**, one immutable Solidity contract on Aevum testnet (chain 44005). It holds every
  reserve and is the only thing that moves money.
- **The web app**, one Next.js deployable with one Postgres database. It shows agreements read from the
  chain, and it runs the demo: labelled operator keys play every role so a visitor can watch a real stop
  settle in under a minute.

The chain is the source of truth for terms, evidence and money. Postgres only records which demo run a
visitor holds and the transactions behind it.

## Codemap

```
contracts/
  src/DetentionMath.sol         pure payout formula: anchor, free time, window, rounding, cap
  src/DockDueSettlement.sol     reserves, evidence, candidate amount, agent grants, disputes, closes
  test/                         unit, fuzz and invariant tests; Fixtures.sol has tUSD8 and registry doubles
  script/Deploy.s.sol           refuses any chain but 44005
tools/
  check-shanghai.mjs            fails the build if bytecode contains a Cancun-only opcode
  export-abi.mjs                writes web/src/lib/abi.ts from the Foundry artifact
deployments/
  aevum.json                    the live contract, agent identity and demo role addresses
  aevum-runs.json               the pre-staged scenarios and their transactions
web/src/
  lib/                          code safe for the browser: chain config, terms and EIP-712 types,
                                the payout formula in TypeScript, settlement decoding, formatting
  server/                       code that never reaches the browser
    operator.ts                 signs and sends every demo transaction for the seven roles
    runs.ts                     the live-run pool: claim, advance, settle, recycle, refill
    chain.ts                    keyless public reads for the stop and agent pages
    proof-data.ts               settlement rows from the snapshot plus live runs
    env.ts, db.ts, http.ts      configuration, Postgres, problem+json responses
  app/                          pages (/, /proof, /stops/[id], /agent) and the /api/v1/runs API
  components/                   UI; live-run.tsx is the only stateful flow
  copy.ts                       every user-facing string
web/scripts/
  stage.ts                      deploys and records the judge scenarios on Aevum, resumable by step
  verify-bytecode.ts            rebuilds and compares the deployed runtime code byte for byte
  pool.ts, migrate.ts           operator chores
```

## Invariants

- The contract always holds at least the sum of live reserves, and live reserves equal funded minus
  released. A closed agreement holds nothing and paid no more than its cap. Both are checked by
  invariant tests over random sequences of every entry point.
- A reserve leaves the contract only to the beneficiary and refund address both parties signed. No call
  takes a recipient as an argument.
- The contract has no owner, no pause, no upgrade path and no sweep.
- An agent can settle only an agreement its grant covers, only after a candidate amount exists and the
  challenge window has passed, only within its per-payment and total caps, and only while the grant is
  active.
- `web/src/lib` never imports from `web/src/server`. Nothing that can see a private key is bundled for
  the browser.
- The web app never writes terms, times or amounts to Postgres as facts. Pages that show them read the
  chain.
- Every RPC call has a timeout. Pages read contract views rather than scanning logs, because Aevum serves
  `eth_getLogs` over at most 1,000 blocks per call.

## Boundaries

| Boundary | Trusted for | Not trusted for |
| --- | --- | --- |
| Driver and facility signatures | Who stated a time | That the truck was there |
| tUSD8 | Transfers, EIP-3009 authorisations | Availability: the issuer can pause or blacklist, and then the whole call reverts with the reserve intact |
| QDay AgentIdentity registry | The agent's id and owner | Anything else; it is undocumented, so DockDue uses only `register`, `ownerOf` and `getAgentWallet` |
| The browser | Display | Nothing; every limit is enforced on the server and the contract |

## Key decisions

**One contract, not several.** Funding, evidence, the agent mandate, disputes and payouts share one
contract so every close is a single atomic transfer pair. Separate escrow and policy contracts would add
cross-contract calls on the money path for no gain.

**The agreement id is the EIP-712 hash of the terms, and funding commits to it.** The broker signs one
tUSD8 `receiveWithAuthorization` whose nonce is `keccak256(agreementId, offerNonce)`. That one signature
both moves the reserve and accepts the exact terms, so the broker pays no gas and signs nothing else.
Rejected: `approve` plus `transferFrom` (two transactions, gas for the broker) and EIP-2612 `permit`
(tUSD8 implements EIP-3009, and a permit would not bind the terms).

**The agent's limits live in the contract, not in a smart account.** QDay publishes no bundler or
paymaster for Aevum, so an ERC-4337 session key could not be exercised. A grant stored in the settlement
contract gives the same guarantee (caller, scope, caps, expiry, revocation) and is checked at the moment
of payment. The agent sends an ordinary transaction.

**A pre-funded pool for live runs.** Funding when a visitor clicks would add a confirmation and a failure
mode to the first ten seconds. The server keeps a small pool of funded agreements whose arrival window
opens 30 seconds after funding, and refills it after each run.

**One live run at a time.** A Postgres advisory lock serialises claims. This keeps the operator's nonces
sequential without a nonce manager and makes the daily budget predictable.

**Recycled demo funds.** The faucet gives about 5 tUSD8 per claim. After each run the demo carrier sends
its payout back to the payer in a separate, labelled transaction, so the payer's balance only drains by
gas.

**Rebuild-and-compare instead of explorer verification.** Explorer source verification does not work on
this testnet. `verify:bytecode` compiles this commit and compares the deployed code byte for byte,
allowing only immutables whose values the deployment implies. The proof page re-hashes the live code in
the visitor's browser.

**Shanghai, legacy transactions, polling.** Aevum runs the Shanghai EVM, so the build pins
`evm_version = "shanghai"` and a check rejects Cancun opcodes. Transactions are sent as legacy type 0, as
QDay's own faucet does. There is no WebSocket RPC, so everything polls over HTTPS.

## Defaults applied

- **Database:** PostgreSQL (Neon in production).
- **IDs:** identity column internally; a UUIDv4 `public_id` in URLs and the API. v4 rather than v7
  because holding a run's id is what lets a client advance it, so it must be unguessable.
- **Time:** `timestamptz`, computed in UTC, sent as RFC 3339 with `Z`. On-chain times are unix seconds
  and the stop page renders them in UTC.
- **Money:** integer micro-units of tUSD8 (6 decimals) everywhere, `numeric(78, 0)` in Postgres. No
  floats. tUSD8 has no ISO 4217 code, so the token is named instead.
- **Strings:** `text` with `CHECK` constraints.
- **API errors:** RFC 9457 `application/problem+json` with a stable `code`; no stack traces.
- **API versioning:** `/api/v1`, additive changes only.
- **Idempotency:** run steps are idempotent by state: each step runs only from the state before it, so a
  retried request cannot record evidence or settle twice. No `Idempotency-Key` header is needed for that
  reason.
- **Rate limits:** 429 with `Retry-After` for the per-visitor and daily limits; 409 with `Retry-After`
  while another run is active.
- **Visitor identity:** no accounts and no stored IPs. A daily HMAC of the IP, keyed with a server
  secret, enforces the per-visitor limit.
- **Config and secrets:** environment variables, validated once with zod; a bad key fails loudly.
- **Logging:** structured JSON errors with a reference id that the API returns to the client; no keys or
  IPs are logged.
- **UI:** WCAG 2.2 AA intent. Status is never shown by colour alone: each state has a shape and a word.
  Strings live in `copy.ts`.

## Not planned

- Mainnet or real money. tUSD8 is a testnet token.
- Accounts, logins or a broker dashboard. The demo operator holds every role's key, and the proof page
  says so.
- A bundler, paymaster, x402 service or LLM agent. None is published for Aevum, and the settlement agent's
  job is deterministic.
- Email or notifications.
