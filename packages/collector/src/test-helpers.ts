import { ok, type Clock, type DnsResolver, type MxRecord, type TargetUrl } from "@raio-x-site/core";
import { PoliteHttpClient, type Timer } from "@raio-x-site/adapters";

/** A clock that only moves when someone sleeps. Deadlines never fire: the fake site answers at once. */
export class FakeTimer implements Timer {
  now = 0;
  nowMs(): number {
    return this.now;
  }
  sleep(ms: number): Promise<void> {
    this.now += ms;
    return Promise.resolve();
  }
  deadline(): AbortSignal {
    return new AbortController().signal;
  }
}

export interface SitePage {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

export interface Hit {
  readonly url: string;
  readonly method: string;
  readonly at: number;
}

/**
 * An in-memory website behind the real PoliteHttpClient (with a fake clock and a fake `fetch`), so
 * the collection is tested together with pacing, redirects and the forbidden-path gate — offline.
 */
export const fakeSite = (pages: Record<string, SitePage>) => {
  const timer = new FakeTimer();
  const hits: Hit[] = [];
  const fetchImpl = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    hits.push({ url, method: init.method ?? "GET", at: timer.now });
    const page = pages[url];
    if (!page) return Promise.reject(new TypeError(`fetch failed: ${url} is not on the fake site`));
    const status = page.status ?? 200;
    const body = init.method === "HEAD" || [204, 304].includes(status) ? null : (page.body ?? "");
    return Promise.resolve(new Response(body, { status, headers: page.headers ?? {} }));
  };
  const http = new PoliteHttpClient({
    userAgent: "RaioXSite/test",
    guard: { assertPublic: () => Promise.resolve(ok(undefined)) },
    fetch: fetchImpl,
    timer,
  });
  return { http, hits, timer };
};

export const fixedClock: Clock = { now: () => new Date("2026-12-18T12:00:00.000Z") };

export const fakeDns = (
  txt: readonly string[] = ["v=spf1 -all"],
  mx: readonly MxRecord[] = [{ exchange: "mail.example.com", priority: 10 }],
  dmarc: readonly string[] = ["v=DMARC1; p=reject"],
): DnsResolver => ({
  resolveTxt: (name) => Promise.resolve(ok(name.startsWith("_dmarc.") ? dmarc : txt)),
  resolveMx: () => Promise.resolve(ok(mx)),
  resolveAddresses: () => Promise.resolve(ok(["93.184.215.14"])),
});

export const target = (href: string): TargetUrl => {
  const url = new URL(href);
  return { href: url.href, origin: url.origin, hostname: url.hostname };
};

export const html = (body: string, head = ""): string =>
  `<!doctype html><html lang="pt-BR"><head>${head}</head><body>${body}</body></html>`;

export const HTML = { "content-type": "text/html; charset=utf-8" };

export const JSON_HEADERS = { "content-type": "application/rdap+json" };

/** An RDAP domain answer with an expiration event. */
export const rdapBody = (expiration: string | null): string =>
  JSON.stringify({
    objectClassName: "domain",
    ldhName: "example.com",
    events: [
      { eventAction: "registration", eventDate: "2010-01-01T00:00:00Z" },
      ...(expiration === null ? [] : [{ eventAction: "expiration", eventDate: expiration }]),
    ],
  });
