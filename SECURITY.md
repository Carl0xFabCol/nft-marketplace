# Security policy

## Status

- **Testnet only.** This project is a portfolio project. It is deployed only to test networks; test tokens have no monetary value. Do not use it with real funds.
- **Not third-party audited.** The smart contracts have not been audited by an independent firm. They have internal reviews and an extensive Foundry test suite (unit, invariant and integration tests), plus an end-to-end rehearsal (see [`docs/ENGINEERING_NOTES.md`](docs/ENGINEERING_NOTES.md)). Treat them as unaudited code.
- **No bug bounty.** There is no paid bounty program.

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

1. Use GitHub's **private vulnerability reporting**: the repository's *Security* tab → *Report a vulnerability*.
2. If that is unavailable, contact the maintainer at: `<SECURITY_CONTACT>`.

Please include:
- the affected component (contracts, indexer, web app, database migrations);
- the commit or deployment it applies to;
- reproduction steps or a proof of concept against a **local** chain or database.

Do not test against shared testnet deployments in ways that affect other users, and do not access data that is not yours.

You can expect an acknowledgement within a reasonable time. This is a one-person project, so there is no formal SLA.

## Scope

In scope:
- Solidity contracts in `packages/contracts/foundry/src`
- the indexer in `apps/indexer`
- the web app in `apps/web`
- the database migrations in `packages/database/migrations`

Out of scope:
- third-party dependencies (report those upstream)
- vendored libraries under `packages/contracts/foundry/lib`
- test fixtures that intentionally use Anvil's public test keys
