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

## Writing a check

A check is a small plugin: given the snapshot of the site (already collected by
`packages/collector`), it returns findings. It makes no network calls: everything it needs is in the
snapshot — pages with their parsed `document` (title, meta tags, headings, links, Open Graph,
JSON-LD…), headers, `robots.txt`, sitemap, redirect probes and DNS. If a check needs data that is not
there yet, extend the collector first.

1. Pick the area (`seo`, `security`, `links`…) and a stable id per rule: `<area>/<slug>`, e.g.
   `seo/favicon`. The id never changes once released.
2. Create `packages/checks/src/<area>/<slug>.ts`. This is the real favicon check,
   [`packages/checks/src/seo/favicon.ts`](packages/checks/src/seo/favicon.ts):

   ```ts
   import { failed, notChecked, passed, snapshotCheck, startPage, type Rule } from "../define.js";

   export const favicon: Rule = {
     id: "seo/favicon",
     area: "seo",
     severity: "low",
     title: "Ícone do site (favicon) não declarado",
     passedTitle: "Ícone do site declarado",
     whyItMatters:
       "O favicon aparece na aba do navegador, nos favoritos e ao lado do seu site no resultado do Google no celular. Sem ele, o site parece inacabado.",
     howToFix:
       'Adicione <link rel="icon" href="/favicon.png"> (32×32 px ou maior) e <link rel="apple-touch-icon" href="/apple-touch-icon.png"> (180×180 px).',
   };

   export const faviconCheck = snapshotCheck(
     { id: "seo/favicon", area: "seo", title: "Ícone do site" },
     (snapshot) => {
       const start = startPage(snapshot);
       if (start === null)
         return [notChecked(favicon, "A página inicial não pôde ser lida como HTML.")];
       const icons = start.document.icons;
       return [
         icons.length > 0
           ? passed(favicon, icons.join(", "))
           : failed(favicon, 'Nenhum <link rel="icon"> na página inicial.'),
       ];
     },
   );
   ```

   - A `Rule` holds the owner-facing texts, in Brazilian Portuguese (the report language): the title
     when it fails, the title when it passes, `whyItMatters` and `howToFix`.
   - `snapshotCheck` turns a pure, synchronous `(snapshot) => Finding[]` into a core `Check`. If it
     throws, `runChecks` records a `not-checked` finding instead of breaking the report.
   - `passed`, `failed` and `notChecked` build the finding. Evidence is cleaned of control characters
     and capped, because it quotes the website.
   - Without the data it needs (here: the start page is not HTML), return `notChecked`: never guess,
     and never lower the score for what could not be seen.

3. Write it for a **site owner**: `whyItMatters` in plain language, `howToFix` actionable. Never
   include exploitation steps.
4. Pick the severity honestly (`critical` · `high` · `medium` · `low` · `info`). It drives the score —
   see the rule in [`packages/core/src/score.ts`](packages/core/src/score.ts).
5. Test it offline: build snapshots from HTML with the helpers in
   [`packages/checks/src/test-helpers.ts`](packages/checks/src/test-helpers.ts) (`site`, `page`,
   `probe`…) — one case where the site passes, one where it fails, one where it cannot be checked.
   See [`packages/checks/src/seo/seo-checks.test.ts`](packages/checks/src/seo/seo-checks.test.ts):

   ```ts
   describe("seo/favicon", () => {
     it("passes with an icon link and fails without", async () => {
       expect(await statuses(faviconCheck, good)).toEqual({ "seo/favicon": "passed" });
       expect(await statuses(faviconCheck, bad)).toEqual({ "seo/favicon": "failed" });
       expect(await statuses(faviconCheck, notHtml)).toEqual({ "seo/favicon": "not-checked" });
     });
   });
   ```

6. Register it in the area's list (`SEO_CHECKS` in
   [`packages/checks/src/seo/index.ts`](packages/checks/src/seo/index.ts), `SECURITY_CHECKS`,
   `LINKS_CHECKS` or `TECH_STACK_CHECKS` in their folders; every list is gathered in
   [`packages/checks/src/all.ts`](packages/checks/src/all.ts)), update the findings snapshot
   (`pnpm vitest run -u` and review the diff) and add a changeset (`pnpm changeset`).
7. Information that is not a problem (what the site is built with) uses severity `info`: it is shown
   in the report but never changes a score.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): what changes`, e.g.
  `feat(checks): add missing HSTS check`, `fix(core): round overall score`. Types: `feat`, `fix`,
  `docs`, `chore`, `refactor`, `test`, `perf`, `build`, `ci`, `revert`.
- One topic per commit and per PR; small PRs are reviewed faster.
- Fill in the PR template (Summary, Changes, How I tested, Security notes). The PR hygiene workflow
  checks the title and these sections.
- User-visible changes to a package need a changeset.
