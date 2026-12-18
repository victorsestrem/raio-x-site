# Security policy

Raio-X do Site opens URLs that strangers type. That makes two things especially important: the
service must never be turned against internal networks (SSRF), and the reports must never become an
attack tool. If you found a way to break either — or any other vulnerability — please tell us
privately before going public.

## Reporting a vulnerability

1. Use **"Report a vulnerability"** in the repository's
   [Security tab](https://github.com/victorsestrem/raio-x-site/security/advisories/new). Only you and
   the maintainers see the report.
2. If the button is not available, open an [issue](https://github.com/victorsestrem/raio-x-site/issues)
   asking for a private channel — **without any details of the flaw**.

Include steps to reproduce, the affected version or commit, and the impact you expect. Test only
against sites you own or a local fixture. We aim to acknowledge reports within 7 days.

## In scope

- SSRF: making the engine request private, loopback, link-local or cloud-metadata addresses, directly
  or through redirects / DNS rebinding.
- Making the engine break its own [responsible-use rules](README.md#responsible-use): requesting
  hidden paths, exceeding the rate limit, ignoring `robots.txt`.
- Injection of site content into the report (HTML/JS in the web report, Markdown, terminal escapes in
  the CLI).
- Abuse of the public service beyond its limits (rate limiting, Turnstile bypass) once it exists.
- Secrets or credentials committed to the repository, or weaknesses in the CI workflows.

## Third parties

The domain being analyzed is sent to the public DNS-over-HTTPS resolvers of Cloudflare
(`cloudflare-dns.com`) and, if that fails, Google (`dns.google`) to read its TXT and MX records.
Nothing else about the analysis leaves the machine running it.

## Out of scope

- Findings the tool reports about **other people's websites**: contact the owner of that site.
- Vulnerabilities in GitHub Pages, Cloudflare or other third-party platforms themselves.
- Reports produced by automated scanners without a demonstrated impact.

## Supported versions

The project is in development; only the `main` branch receives security fixes.
