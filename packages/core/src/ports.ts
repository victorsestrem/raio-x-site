import type { Result } from "./result.js";

/**
 * Ports: the only way the core talks to the outside world. Adapters (Cloudflare Worker, Node CLI,
 * tests) implement them. Interfaces only — no implementation lives in this package.
 */

export interface HttpRequest {
  readonly url: string;
  readonly method: "GET" | "HEAD";
  readonly headers?: Readonly<Record<string, string>>;
  /** Hard deadline for the whole request, redirects included. */
  readonly timeoutMs: number;
}

export interface HttpResponse {
  /** Final URL after redirects. */
  readonly url: string;
  readonly status: number;
  /** Header names lower-cased. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  /** Every URL visited before `url`, in order. */
  readonly redirects: readonly string[];
}

/**
 * Polite HTTP: implementations must rate-limit, honour robots.txt beyond the first page and refuse
 * private, loopback and link-local addresses on every hop (SSRF protection).
 */
export interface HttpClient {
  request(request: HttpRequest): Promise<Result<HttpResponse>>;
}

export interface DnsResolver {
  resolveTxt(hostname: string): Promise<Result<readonly string[]>>;
  resolveAddresses(hostname: string): Promise<Result<readonly string[]>>;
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

/** Everything a check may use. `browser` is absent when no browser is available. */
export interface Ports {
  readonly http: HttpClient;
  readonly dns: DnsResolver;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly browser?: BrowserPage;
}
