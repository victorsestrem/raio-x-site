import {
  createPageSpeedClient,
  DEFAULT_MAX_PAGESPEED_BYTES,
  DohDnsResolver,
  OsvVulnerabilityDb,
  PoliteHttpClient,
  userAgentFor,
} from "@raio-x-site/adapters";
import { NodeAddressGuard, NodeTlsInspector } from "@raio-x-site/adapters/node";
import type {
  AddressGuard,
  Clock,
  DnsResolver,
  Logger,
  PageSpeedClient,
  Ports,
  Result,
  TlsInspector,
} from "@raio-x-site/core";

export interface NodePortsOptions {
  readonly version: string;
  readonly stderr: (text: string) => void;
  /** Test seams. The CLI entry point never sets them. */
  readonly fetch?: typeof fetch;
  readonly dns?: DnsResolver;
  readonly tls?: TlsInspector;
  readonly clock?: Clock;
  readonly minIntervalMs?: number;
  /** Test-only, see `PoliteHttpClientOptions.allowPrivateForTesting`. Never reachable from argv. */
  readonly allowPrivateForTesting?: boolean;
}

/** Only errors reach stderr: a check that could not run already shows up as "not checked". */
const stderrLogger = (write: (text: string) => void): Logger => {
  const quiet = (): void => undefined;
  return {
    debug: quiet,
    info: quiet,
    warn: quiet,
    error: (message, context) => {
      write(`[erro] ${message}${context ? ` ${JSON.stringify(context)}` : ""}\n`);
    },
  };
};

/**
 * The real adapters, wired for Node.js: polite HTTP with both SSRF layers, DoH DNS, the TLS
 * certificate reader (Node only), the system clock and the public OSV database (asked in
 * every run, with or without `--full`, about the libraries whose file address carries a version: it
 * receives a library name and version, nothing else).
 */
export const createNodePorts = (options: NodePortsOptions): Ports => {
  const guard = new NodeAddressGuard();
  const http = new PoliteHttpClient({
    userAgent: userAgentFor(options.version),
    guard,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.minIntervalMs === undefined ? {} : { minIntervalMs: options.minIntervalMs }),
    ...(options.allowPrivateForTesting === true ? { allowPrivateForTesting: true } : {}),
  });
  return {
    http,
    dns: options.dns ?? new DohDnsResolver(options.fetch ? { fetch: options.fetch } : {}),
    tls: options.tls ?? new NodeTlsInspector(guard),
    clock: options.clock ?? { now: () => new Date() },
    logger: stderrLogger(options.stderr),
    vulnerabilities: new OsvVulnerabilityDb(http),
  };
};

/**
 * PageSpeed Insights with the key from `PAGESPEED_API_KEY`. It has a polite HTTP client of its own,
 * with the same SSRF gate and pace, because a Lighthouse answer is larger than a web page is allowed
 * to be.
 */
export const createNodePageSpeed = (
  apiKey: string,
  version: string,
  /** Test seams. The CLI entry point never sets them. */
  seams: { readonly fetch?: typeof fetch; readonly guard?: AddressGuard } = {},
): Result<PageSpeedClient> => {
  const guard = seams.guard ?? new NodeAddressGuard();
  return createPageSpeedClient({
    http: new PoliteHttpClient({
      userAgent: userAgentFor(version),
      guard,
      maxBodyBytes: DEFAULT_MAX_PAGESPEED_BYTES,
      ...(seams.fetch ? { fetch: seams.fetch } : {}),
    }),
    guard,
    apiKey,
  });
};
