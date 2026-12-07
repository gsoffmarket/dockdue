# Security

DockDue runs on Aevum testnet and moves only tUSD8, a token with no monetary value. Reports are still
welcome, because the contract and the demo operator are built as if the money were real.

## Reporting a vulnerability

Open a private advisory at
[github.com/gsoffmarket/dockdue/security/advisories/new](https://github.com/gsoffmarket/dockdue/security/advisories/new).
Do not open a public issue. Include the agreement id or transaction hash if the problem involves the
chain. Expect a first reply within three days.

## Scope

In scope:

- `contracts/src`: any way to move a reserve other than to the signed beneficiary and refund address,
  to pay more than the cap, to settle without matching evidence, or to act as an agent outside a grant.
- The web app: any way to make the demo operator sign something other than the next step of a claimed
  run, to exceed the live-run limits, or to read a private key or another visitor's data.

Out of scope: the tUSD8 token, QDay's AgentIdentity registry and the Aevum network itself. Report those to
QDay.

## What the system trusts

- Driver and facility signatures prove who stated a time, not that the truck was at the dock.
- The tUSD8 issuer can pause the token or blacklist an address. If a transfer fails, the whole call
  reverts and the reserve stays in the contract.
- In the hosted demo, one operator holds the keys for every role. The proof page labels them as demo
  operator keys. They show the mechanism, not independent parties.

## Handling of secrets

No private key, seed or API secret is committed to this repository. Demo keys live only in the hosting
platform's environment and in a local file outside the repository. The maintainer scans every commit with
gitleaks before creating it.
