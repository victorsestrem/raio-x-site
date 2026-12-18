# @raio-x-site/core

The pure domain of Raio-X do Site: `Check`, `Finding`, `Severity`, `Area`, scoring and the ports
(`HttpClient`, `DnsResolver`, `Clock`, `Logger`, `BrowserPage`) that adapters implement.

No I/O and no Node.js APIs: this package runs unchanged on Cloudflare Workers, Node.js and the browser.
ESLint enforces it (`no-restricted-imports` for every `node:*` module) and `tsconfig.json` loads no
ambient types (`"types": []`). See [ADR 0001](../../docs/adr/0001-ports-and-adapters-monorepo.md).
