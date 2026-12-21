import { describeError, type AddressGuard } from "@raio-x-site/core";

import { checkUrlIsPublic } from "./url-guard.js";

export interface BrowserRequestGateOptions {
  /** Second SSRF layer: the host must resolve to public addresses only. */
  readonly guard: AddressGuard;
  /**
   * Exact origins (`http://127.0.0.1:41234`) let through without either SSRF layer, so tests can
   * serve a fixture page on loopback. Test-only: no CLI flag or environment variable reaches it.
   * Any other origin on the same machine (`localhost`, another port) is still refused.
   */
  readonly allowOriginsForTesting?: readonly string[];
  /** How long a host's verdict is reused. Default 30 s: short, so a changed DNS answer is seen. */
  readonly verdictTtlMs?: number;
  /** Test seam for the TTL. Defaults to `Date.now`. */
  readonly nowMs?: () => number;
}

export const DEFAULT_VERDICT_TTL_MS = 30_000;

/** Why a request must not leave the machine, or `null` to let it through. */
export type BrowserRequestGate = (url: string) => Promise<string | null>;

/** WebSockets are checked like the http(s) address they upgrade from. */
const asHttp = (url: URL): string => {
  if (url.protocol === "ws:") return `http:${url.href.slice("ws:".length)}`;
  if (url.protocol === "wss:") return `https:${url.href.slice("wss:".length)}`;
  return url.href;
};

/**
 * The SSRF gate for every request a real browser makes: the page itself, its images, scripts,
 * `fetch` calls, iframes and WebSockets. The same two layers as `PoliteHttpClient` (ADR 0003): the
 * URL layer (http(s) on a standard port, no internal names, no reserved IP literals) and the
 * `AddressGuard` (the name resolves to public addresses only). The guard's verdict is reused per
 * host for a few seconds, because a page asks for the same hosts dozens of times; the short TTL
 * keeps a DNS answer that changes later from being trusted for the whole run. The DNS rebinding
 * limit of ADR 0003 still applies between this lookup and the connection (ADR 0005).
 *
 * `data:` and `blob:` URLs never reach the network and are not routed by the browser.
 */
export const createBrowserRequestGate = (
  options: BrowserRequestGateOptions,
): BrowserRequestGate => {
  const allowed = new Set(options.allowOriginsForTesting ?? []);
  const ttl = options.verdictTtlMs ?? DEFAULT_VERDICT_TTL_MS;
  const now = options.nowMs ?? Date.now;
  const hostVerdicts = new Map<string, { at: number; verdict: Promise<string | null> }>();

  const hostVerdict = (hostname: string): Promise<string | null> => {
    const cached = hostVerdicts.get(hostname);
    if (cached !== undefined && now() - cached.at < ttl) return cached.verdict;
    const verdict = options.guard
      .assertPublic(hostname)
      .then((result) => (result.ok ? null : describeError(result.error)));
    hostVerdicts.set(hostname, { at: now(), verdict });
    return verdict;
  };

  return async (raw) => {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return "not a valid address";
    }
    if (url.protocol === "data:" || url.protocol === "blob:") return null;
    const http = asHttp(url);
    if (allowed.has(new URL(http).origin)) return null;

    const checked = checkUrlIsPublic(http);
    if (!checked.ok) return describeError(checked.error);
    return hostVerdict(checked.value.hostname);
  };
};
