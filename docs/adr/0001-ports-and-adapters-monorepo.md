# ADR 0001 — Ports & Adapters in a pnpm monorepo

- **Status:** accepted
- **Date:** 2026-12-18

## Context

The same analysis engine must run in very different places: a Cloudflare Worker (no Node.js APIs,
10 ms of CPU per call), a CLI on the user's machine (Node.js with Playwright) and, later, a GitHub
Action. Each check must be testable without the network, and the code is a public showcase, so the
structure should be one that reviewers recognize.

## Decision

- **Hexagonal architecture (Ports & Adapters).** `packages/core` holds the domain — `Check`,
  `Finding`, `Severity`, `Area`, `Report`, scoring and `Result` — plus the **ports**: interfaces for
  `HttpClient`, `DnsResolver`, `Clock`, `Logger` and an optional `BrowserPage`. It has no I/O and does
  not import Node.js: ESLint forbids every `node:*` module and the `process`, `Buffer` and `fetch`
  globals there, and its `tsconfig.json` loads no ambient types (`"types": []`). The only web API it
  relies on, WHATWG `URL`, is declared explicitly.
- **Collect, then check.** The analysis is split into _collect_ (adapters build a `SiteSnapshot`) →
  _check_ (pure functions over the snapshot) → _score_ → _report_. Checks can be tested with a saved
  snapshot, offline.
- **Typed failures.** Expected failures are values (`Result<T, DomainError>`), not exceptions.
  `runCheck` turns an error or an unexpected throw into a `not-checked` finding, so one broken check
  never brings the report down, and unverified items never lower a score.
- **pnpm workspaces, no build orchestrator.** `packages/*` (core, checks, adapters, report) and
  `apps/*` (cli, web, worker). Turborepo or Nx can come later if build times justify it.

## Consequences

- Adding a runtime means writing adapters, not touching the domain.
- The core cannot take shortcuts (reading env vars, calling `fetch`): everything goes through a port,
  which costs a little boilerplate.
- Checks are cheap to unit-test, so coverage thresholds (90%) are realistic.
- A wrong import into the core fails lint in CI rather than at deploy time on Workers.
