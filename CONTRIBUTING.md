# Contributing

Thanks for looking. DockDue is small on purpose; a change that removes code is as welcome as one that
adds it.

## Setup

You need Node 22+, pnpm 10, [Foundry](https://getfoundry.sh) 1.8 and Docker (for a local Postgres).

```bash
git clone --recurse-submodules https://github.com/gsoffmarket/dockdue
cd dockdue
pnpm install
pnpm check
```

`pnpm check` runs the typecheck, web tests (including an integration test against anvil), the contract
tests and the Solidity format check. CI runs the same, plus the Shanghai opcode scan and a check that
`web/src/lib/abi.ts` matches the contract.

## Making a change

- One self-contained change per pull request, small enough to review in one sitting. Keep refactors
  apart from behaviour changes.
- Tests go in the same change as the code they cover. A bug fix comes with a test that fails without it.
- Contract changes: run `pnpm check:shanghai` and regenerate the ABI with `pnpm abi`. Aevum runs the
  Shanghai EVM, so Cancun opcodes deploy and then revert.
- UI changes: every string goes in `web/src/copy.ts`. Check 375, 768 and 1280 px for horizontal overflow.
  Never show a status by colour alone.
- Commit messages use conventional prefixes (`feat`, `fix`, `refactor`, `test`, `docs`, `ci`, `chore`)
  with an imperative subject under 72 characters and a body that says why.

## Where things are

[docs/architecture.md](docs/architecture.md) has the codemap, the invariants and the reasons behind the
main decisions. Read it before changing the contract or the live-run flow.
