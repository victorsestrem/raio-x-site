import type { Result } from "./result.js";

/**
 * Ports: the only way the core talks to the outside world. Adapters (Cloudflare Worker, Node CLI,
 * tests) implement them. Interfaces only — no implementation lives in this package.
 */

export interface HttpRequest {
  readonly url: string;
  readonly method: "GET" | "HEAD";
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * Deadline for the network time of the whole request, redirects included. Waiting for the
   * per-host pace does not count against it.
   */
  readonly timeoutMs: number;
  /**
   * Asked before each redirect hop is requested. Returns why the hop must not be followed (for
   * example, robots.txt disallows it) or `null` to follow it. A refused hop ends the request with a
   * `blocked` error and nothing is sent to that address.
   */
  readonly refuseRedirect?: (url: string) => string | null;
}

export interface HttpResponse {
  /** Final URL after redirects. */
  readonly url: string;
  readonly status: number;
  /**
   * Header names lower-cased. Repeated headers are joined with `", "`, except `set-cookie`, whose
   * values are joined with a line break (cookie values may contain commas).
   */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  /** True when the body was cut at the adapter's size limit. */
  readonly bodyTruncated: boolean;
  /** Every URL visited before `url`, in order. */
  readonly redirects: readonly string[];
  /** Wall-clock time of the whole request, redirects included. */
  readonly elapsedMs: number;
}

/**
 * Polite HTTP: implementations must rate-limit per host, refuse forbidden (hidden) paths and refuse
 * private, loopback and link-local addresses on every hop (SSRF protection). Honouring robots.txt
 * beyond the first page is the collector's job, because only it knows which page is the first.
 */
export interface HttpClient {
  request(request: HttpRequest): Promise<Result<HttpResponse>>;
}

export interface MxRecord {
  readonly exchange: string;
  readonly priority: number;
}

export interface DnsResolver {
  resolveTxt(hostname: string): Promise<Result<readonly string[]>>;
  resolveMx(hostname: string): Promise<Result<readonly MxRecord[]>>;
  resolveAddresses(hostname: string): Promise<Result<readonly string[]>>;
}

/**
 * The second half of SSRF protection: resolves a host name and refuses it when any address is
 * private, loopback, link-local or otherwise reserved. Each runtime has its own implementation
 * (Node.js now, the Worker in Phase 3), because how a host is resolved before connecting differs.
 */
export interface AddressGuard {
  assertPublic(hostname: string): Promise<Result<void>>;
}

export interface TlsCertificate {
  readonly issuer: string;
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly protocol: string | null;
  readonly trusted: boolean;
  readonly trustError: string | null;
}

/**
 * Reads the TLS certificate a host presents on port 443. Optional: the Cloudflare Worker cannot open
 * raw TLS sockets, so there the certificate checks report `not-checked`. Implementations must refuse
 * private addresses like the HTTP client does.
 */
export interface TlsInspector {
  inspect(hostname: string, timeoutMs: number): Promise<Result<TlsCertificate>>;
}

export interface Clock {
  now(): Date;
}

export interface Logger {
  debug(message: string, context?: Readonly<Record<string, unknown>>): void;
  info(message: string, context?: Readonly<Record<string, unknown>>): void;
  warn(message: string, context?: Readonly<Record<string, unknown>>): void;
  error(message: string, context?: Readonly<Record<string, unknown>>): void;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** A real browser tab. Optional: the Worker may have no browser quota left. */
export interface BrowserPage {
  open(url: string, viewport: Viewport): Promise<Result<void>>;
  screenshot(): Promise<Result<Uint8Array>>;
  consoleErrors(): Promise<Result<readonly string[]>>;
  close(): Promise<void>;
}

/**
 * Everything a check may use. `browser` is absent when no browser is available; `tls` is absent
 * where raw TLS sockets are not allowed (the Worker).
 */
export interface Ports {
  readonly http: HttpClient;
  readonly dns: DnsResolver;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly browser?: BrowserPage;
  readonly tls?: TlsInspector;
}
