# Contributing

Thanks for helping! This guide is short on purpose. The architecture is explained in the
[README](README.md#architecture) and in the [ADRs](docs/adr/).

## The rule before all others

Raio-X only uses **public data** — what any visitor sees while browsing. A contribution that guesses
hidden paths, tries to log in, sends malicious input or scans ports will not be accepted, however
useful it looks. See [Responsible use](README.md#responsible-use).

Found a vulnerability? Do not open an issue: follow [SECURITY.md](SECURITY.md).

## Setup

Requirements: Node.js 24 (see [`.nvmrc`](.nvmrc)) and pnpm 10 (`corepack enable`).

```bash
pnpm install       # also installs the pre-commit hook (lint-staged)
pnpm test          # Vitest
pnpm test:coverage # with coverage thresholds (90%)
pnpm lint          # ESLint, zero warnings allowed
pnpm typecheck     # TypeScript strict
pnpm build
pnpm format        # Prettier
```

CI runs the same commands on every pull request.

## Project rules

- **English** for code, identifiers, comments, commits and PRs. User-facing text is Brazilian
  Portuguese.
- **`packages/core` never imports Node.js APIs** (`node:*`, `process`, `Buffer`, `fetch`). It must run
  on Cloudflare Workers and Node.js alike. Need I/O? Declare a port in
  [`packages/core/src/ports.ts`](packages/core/src/ports.ts) and implement it in an adapter. ESLint
  enforces this.
- **No exceptions for expected failures.** Return a `Result` (`ok` / `err`) with a typed
  `DomainError`. A check that cannot run becomes a `not-checked` finding; it never breaks the report.
- **No `any`, no empty `catch`.** Validate external input with zod at the edges.
- **Tests first for bugs:** write the failing test, then the fix.

## How to write a new check

A check is a small plugin: given a snapshot of the site (already collected), it returns findings. It
makes no network calls of its own unless it really needs one, and then only through the ports.

1. Pick the area (`seo`, `security`, `links`…) and a stable id: `<area>/<slug>`, e.g.
   `security/missing-hsts`. The id never changes once released.
2. Create the check in `packages/checks/src/<area>/<slug>.ts` (the package arrives in Phase 1):

   ```ts
   import { ok, type Check, type Finding } from "@raio-x-site/core";

   export const missingHsts: Check = {
     id: "security/missing-hsts",
     area: "security",
     title: "HSTS header",
     run: (snapshot) => {
       const hsts = snapshot.pages[0]?.headers["strict-transport-security"];
       const finding: Finding = {
         id: "security/missing-hsts",
         area: "security",
         severity: "medium",
         status: hsts ? "passed" : "failed",
         title: "Browsers are not told to always use HTTPS",
         evidence: hsts
           ? `strict-transport-security: ${hsts}`
           : "No Strict-Transport-Security header",
         whyItMatters:
           "Without HSTS, a visitor on public Wi-Fi can be downgraded to an insecure connection.",
         howToFix:
           "Send `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS responses.",
       };
       return Promise.resolve(ok([finding]));
     },
   };
   ```

3. Write it for a **site owner**: `whyItMatters` in plain language, `howToFix` actionable. Never
   include exploitation steps.
4. Pick the severity honestly (`critical` · `high` · `medium` · `low` · `info`). It drives the score —
   see the rule in [`packages/core/src/score.ts`](packages/core/src/score.ts).
5. Test it offline with a hand-written or saved snapshot: one test where the site passes, one where
   it fails, and edge cases (missing page, odd header casing).
6. Register it in the area's index and add a changeset (`pnpm changeset`).

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): what changes`, e.g.
  `feat(checks): add missing HSTS check`, `fix(core): round overall score`. Types: `feat`, `fix`,
  `docs`, `chore`, `refactor`, `test`, `perf`, `build`, `ci`, `revert`.
- One topic per commit and per PR; small PRs are reviewed faster.
- Fill in the PR template (Summary, Changes, How I tested, Security notes). The PR hygiene workflow
  checks the title and these sections.
- User-visible changes to a package need a changeset.
