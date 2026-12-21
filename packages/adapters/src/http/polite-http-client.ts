import {
  err,
  ok,
  stripControlCharacters,
  type AddressGuard,
  type HttpClient,
  type HttpRequest,
  type HttpResponse,
  type Result,
} from "@raio-x-site/core";

import { checkUrlIsPublic } from "../net/url-guard.js";
import { forbiddenPathReason } from "./forbidden-paths.js";
import { HostPacer } from "./host-pacer.js";
import { readLimitedBody } from "./read-body.js";
import { systemTimer, type Timer } from "./timer.js";

export const PROJECT_URL = "https://github.com/victorsestrem/raio-x-site";

/** `RaioXSite/<version> (+<project url>)`: site owners can see who is visiting and why. */
export const userAgentFor = (version: string): string => `RaioXSite/${version} (+${PROJECT_URL})`;

export const DEFAULT_MIN_INTERVAL_MS = 1000;
export const DEFAULT_MAX_REDIRECTS = 5;
export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface PoliteHttpClientOptions {
  readonly userAgent: string;
  /** Resolves each host and refuses private addresses (second half of SSRF protection). */
  readonly guard: AddressGuard;
  /** Defaults to the global `fetch`. */
  readonly fetch?: typeof fetch;
  readonly timer?: Timer;
  /** Minimum gap between two requests to the same host. Default 1000 ms (1 request per second). */
  readonly minIntervalMs?: number;
  readonly maxRedirects?: number;
  readonly maxBodyBytes?: number;
  /**
   * Turns off both SSRF layers so tests can reach a fixture server on 127.0.0.1. Test-only: no
   * public entry point (CLI flag, Worker, environment variable) may ever set it.
   */
  readonly allowPrivateForTesting?: boolean;
}

type FetchOutcome = Result<Response>;

/**
 * The only way the engine talks to a website. Every hop — the first URL and each redirect — goes
 * through the same gate: http(s) on a standard port, not a forbidden path, not an internal host or
 * reserved IP, resolved to public addresses only, and paced to one request per second per host.
 * Redirects are followed manually so that gate can run before each one.
 */
export class PoliteHttpClient implements HttpClient {
  readonly #fetch: typeof fetch;
  readonly #timer: Timer;
  readonly #pacer: HostPacer;
  readonly #maxRedirects: number;
  readonly #maxBodyBytes: number;

  constructor(private readonly options: PoliteHttpClientOptions) {
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#timer = options.timer ?? systemTimer;
    this.#pacer = new HostPacer(this.#timer, options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS);
    this.#maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
    this.#maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  }

  async request(request: HttpRequest): Promise<Result<HttpResponse>> {
    const startedAt = this.#timer.nowMs();
    // The deadline covers network time only. Each hop gets what is left of it, and its clock starts
    // after the pacer: waiting for our own 1 request/s rule must not eat the site's time.
    let networkMs = 0;
    const redirects: string[] = [];
    let url = request.url;
    let method = request.method;
    let body = request.method === "POST" ? request.body : undefined;

    for (;;) {
      const gate = await this.#gate(url);
      if (!gate.ok) return gate;

      await this.#pacer.wait(gate.value.host);
      const hopStartedAt = this.#timer.nowMs();
      const remainingMs = request.timeoutMs - networkMs;
      if (remainingMs <= 0) return err({ kind: "timeout", afterMs: request.timeoutMs });
      const signal = this.#timer.deadline(remainingMs);
      const fetched = await this.#send(gate.value.href, method, body, request, signal);
      networkMs += this.#timer.nowMs() - hopStartedAt;
      if (!fetched.ok) return fetched;
      const response = fetched.value;

      const location = response.headers.get("location");
      if (REDIRECT_STATUSES.has(response.status) && location !== null) {
        await response.body?.cancel();
        if (redirects.length >= this.#maxRedirects) {
          return err({
            kind: "network",
            message: `More than ${String(this.#maxRedirects)} redirects starting at ${request.url}`,
          });
        }
        const next = resolveLocation(location, gate.value.href);
        if (!next.ok) return next;
        const refused = request.refuseRedirect?.(next.value) ?? null;
        if (refused !== null) return err({ kind: "blocked", reason: refused });
        redirects.push(gate.value.href);
        url = next.value;
        // As browsers do: 303, and 301/302 after a POST, continue as a GET without the body.
        if (response.status === 303 || (method === "POST" && response.status <= 302)) {
          method = "GET";
          body = undefined;
        }
        continue;
      }

      const read =
        method === "HEAD"
          ? ok({ text: "", truncated: false })
          : await this.#readBody(response, request.timeoutMs);
      if (!read.ok) return read;

      return ok({
        url: gate.value.href,
        status: response.status,
        headers: headersToRecord(response.headers),
        body: read.value.text,
        bodyTruncated: read.value.truncated,
        redirects,
        elapsedMs: Math.round(this.#timer.nowMs() - startedAt),
      });
    }
  }

  /** The checks every hop must pass before a single byte is sent. */
  async #gate(raw: string): Promise<Result<URL>> {
    const allowPrivate = this.options.allowPrivateForTesting === true;
    let url: URL;
    if (allowPrivate) {
      try {
        url = new URL(raw);
      } catch {
        return err({ kind: "invalid-url", reason: `Not a URL: ${raw}` });
      }
    } else {
      const checked = checkUrlIsPublic(raw);
      if (!checked.ok) return checked;
      url = checked.value;
    }

    const forbidden = forbiddenPathReason(url.pathname);
    if (forbidden !== null) return err({ kind: "blocked", reason: forbidden });

    if (!allowPrivate) {
      const resolved = await this.options.guard.assertPublic(url.hostname);
      if (!resolved.ok) return resolved;
    }
    url.hash = "";
    return ok(url);
  }

  async #send(
    url: string,
    method: HttpRequest["method"],
    body: string | undefined,
    request: HttpRequest,
    signal: AbortSignal,
  ): Promise<FetchOutcome> {
    try {
      const response = await this.#fetch(url, {
        method,
        redirect: "manual",
        ...(body === undefined ? {} : { body }),
        signal,
        headers: {
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          ...request.headers,
          "user-agent": this.options.userAgent,
        },
      });
      return ok(response);
    } catch (thrown: unknown) {
      return err(toDomainError(thrown, request.timeoutMs));
    }
  }

  async #readBody(
    response: Response,
    timeoutMs: number,
  ): Promise<Result<{ text: string; truncated: boolean }>> {
    try {
      return ok(await readLimitedBody(response, this.#maxBodyBytes));
    } catch (thrown: unknown) {
      return err(toDomainError(thrown, timeoutMs));
    }
  }
}

/** How much of a raw `Location` header an error message may quote. */
const MAX_QUOTED_LOCATION = 200;

/**
 * A malformed `Location` refuses the hop instead of throwing: the client never throws. The header
 * comes straight from the site, so the error quotes it cut short and without control characters.
 */
const resolveLocation = (location: string, base: string): Result<string> => {
  try {
    return ok(new URL(location, base).href);
  } catch {
    const cut =
      location.length > MAX_QUOTED_LOCATION
        ? `${location.slice(0, MAX_QUOTED_LOCATION)}…`
        : location;
    return err({
      kind: "invalid-url",
      reason: `Redirect to an invalid address: ${stripControlCharacters(cut)}`,
    });
  }
};

const toDomainError = (
  thrown: unknown,
  timeoutMs: number,
): { kind: "timeout"; afterMs: number } | { kind: "network"; message: string } => {
  if (thrown instanceof Error && (thrown.name === "TimeoutError" || thrown.name === "AbortError")) {
    return { kind: "timeout", afterMs: timeoutMs };
  }
  const message = thrown instanceof Error ? thrown.message : String(thrown);
  return { kind: "network", message };
};

const headersToRecord = (headers: Headers): Record<string, string> => {
  const record: Record<string, string> = {};
  headers.forEach((value, name) => {
    const key = name.toLowerCase();
    if (key === "set-cookie") return;
    record[key] = value;
  });
  const cookies = headers.getSetCookie();
  if (cookies.length > 0) record["set-cookie"] = cookies.join("\n");
  return record;
};
