import {
  err,
  ok,
  type HttpClient,
  type HttpRequest,
  type HttpResponse,
  type PageSpeedClient,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { PoliteHttpClient } from "../http/polite-http-client.js";
import { FakeTimer, permissiveGuard } from "../test-helpers.js";
import {
  createPageSpeedClient,
  PAGESPEED_ENDPOINT,
  parsePageSpeedAnswer,
  type PageSpeedClientOptions,
} from "./pagespeed-client.js";

/** A made-up key in the documented format: letters, digits, `-` and `_`. Not a real key. */
const KEY = "TEST-only_key-0000000000000000000000";

interface AnswerInput {
  readonly score?: number | null;
  readonly audits?: Record<string, unknown>;
  readonly loadingExperience?: unknown;
  readonly originLoadingExperience?: unknown;
  readonly runtimeError?: unknown;
}

/**
 * An answer built from the shape the v5 reference documents (`lighthouseResult.categories`,
 * `audits.{id}.score/displayValue`, `loadingExperience.metrics.{key}.percentile/category`), with the
 * `numericValue` Lighthouse adds. Never a copy of a real site's answer.
 */
const answer = (input: AnswerInput = {}): Record<string, unknown> => ({
  kind: "pagespeedonline#result",
  id: "https://example.com/",
  analysisUTCTimestamp: "2026-12-21T12:00:00.000Z",
  ...(input.loadingExperience === undefined ? {} : { loadingExperience: input.loadingExperience }),
  ...(input.originLoadingExperience === undefined
    ? {}
    : { originLoadingExperience: input.originLoadingExperience }),
  lighthouseResult: {
    finalUrl: "https://example.com/",
    lighthouseVersion: "13.0.1",
    configSettings: { formFactor: "mobile" },
    runWarnings: [],
    ...(input.runtimeError === undefined ? {} : { runtimeError: input.runtimeError }),
    categories: {
      performance: { id: "performance", score: input.score === undefined ? 0.42 : input.score },
    },
    audits: input.audits ?? {
      "largest-contentful-paint": { score: 0.1, numericValue: 5300, displayValue: "5,3 s" },
      "cumulative-layout-shift": { score: 0.5, numericValue: 0.18, displayValue: "0,18" },
      "total-byte-weight": { score: 0.3, numericValue: 4_800_000, displayValue: "4.700 KiB" },
      "image-delivery-insight": { score: 0, displayValue: "Economia estimada de 2.100 KiB" },
      "uses-optimized-images": { score: 1 },
      "font-display-insight": { score: 1 },
      "unused-javascript": { score: 0.5, displayValue: "Economia estimada de 310 KiB" },
      "unused-css-rules": { score: null, scoreDisplayMode: "notApplicable" },
      "document-latency-insight": { score: 1 },
      "use-cache-insight": { score: 0.5, displayValue: "Economia estimada de 900 KiB" },
      "server-response-time": { score: 1, details: { items: [] } },
    },
  },
});

const json = (body: unknown, status = 200): HttpResponse => ({
  url: PAGESPEED_ENDPOINT,
  status,
  headers: { "content-type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
  bodyTruncated: false,
  redirects: [],
  elapsedMs: 5,
});

const fakeHttp = (reply: (request: HttpRequest) => ReturnType<HttpClient["request"]>) => {
  const requests: HttpRequest[] = [];
  const http: HttpClient = {
    request: (request) => {
      requests.push(request);
      return reply(request);
    },
  };
  return { http, requests };
};

const client = (
  http: HttpClient,
  options: Partial<PageSpeedClientOptions> = {},
): PageSpeedClient => {
  const created = createPageSpeedClient({
    http,
    guard: permissiveGuard(),
    apiKey: KEY,
    ...options,
  });
  if (!created.ok) throw new Error("test key refused");
  return created.value;
};

/** Every text of a result, to prove the key is in none of them. */
const everyText = (value: unknown): string => JSON.stringify(value);

describe("PageSpeed client — the request", () => {
  it("asks for one strategy, category performance, in Portuguese, with the key in `key`", async () => {
    const fake = fakeHttp(() => Promise.resolve(ok(json(answer()))));
    await client(fake.http).analyze("https://example.com/", "mobile");
    const [request] = fake.requests;
    const url = new URL(request?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(PAGESPEED_ENDPOINT);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      url: "https://example.com/",
      strategy: "mobile",
      category: "performance",
      locale: "pt-BR",
      key: KEY,
    });
    expect(request?.method).toBe("GET");
    expect(request?.timeoutMs).toBe(60_000);
  });

  it("never asks Google about an address that is not public", async () => {
    const fake = fakeHttp(() => Promise.resolve(ok(json(answer()))));
    const pagespeed = client(fake.http);
    for (const url of [
      "http://127.0.0.1/",
      "http://169.254.169.254/latest",
      "ftp://example.com/",
    ]) {
      const result = await pagespeed.analyze(url, "mobile");
      expect(result.ok).toBe(false);
    }
    const refused = await client(fake.http, {
      guard: { assertPublic: () => Promise.resolve(err({ kind: "blocked", reason: "private" })) },
    }).analyze("https://intranet.example.com/", "desktop");
    expect(refused).toEqual(err({ kind: "blocked", reason: "private" }));
    expect(fake.requests).toEqual([]);
  });

  it("refuses a key that is not shaped like one, without repeating it", () => {
    const { http } = fakeHttp(() => Promise.resolve(ok(json(answer()))));
    for (const apiKey of ["", "short", `${KEY}&url=http://x`, `${KEY} `, "a".repeat(101)]) {
      const created = createPageSpeedClient({ http, guard: permissiveGuard(), apiKey });
      expect(created.ok).toBe(false);
      if (!created.ok && apiKey !== "") expect(everyText(created.error)).not.toContain(apiKey);
    }
  });
});

describe("PageSpeed client — the answer", () => {
  it("keeps a compact picture: score, LCP, CLS, weight and the rated topics", async () => {
    const fake = fakeHttp(() => Promise.resolve(ok(json(answer()))));
    const result = await client(fake.http).analyze("https://example.com/", "mobile");
    expect(result).toEqual(
      ok({
        strategy: "mobile",
        finalUrl: "https://example.com/",
        lighthouseVersion: "13.0.1",
        lab: { score: 42, lcpMs: 5300, cls: 0.18, totalBytes: 4_800_000 },
        audits: [
          {
            topic: "page-weight",
            auditId: "total-byte-weight",
            score: 0.3,
            displayValue: "4.700 KiB",
          },
          {
            topic: "images",
            auditId: "image-delivery-insight",
            score: 0,
            displayValue: "Economia estimada de 2.100 KiB",
          },
          { topic: "fonts", auditId: "font-display-insight", score: 1, displayValue: null },
          {
            topic: "unused-javascript",
            auditId: "unused-javascript",
            score: 0.5,
            displayValue: "Economia estimada de 310 KiB",
          },
          {
            topic: "compression",
            auditId: "document-latency-insight",
            score: 1,
            displayValue: null,
          },
          {
            topic: "cache",
            auditId: "use-cache-insight",
            score: 0.5,
            displayValue: "Economia estimada de 900 KiB",
          },
        ],
        field: null,
      }),
    );
  });

  it("falls back to the audits of older Lighthouse versions", () => {
    const result = parsePageSpeedAnswer(
      answer({
        audits: {
          "uses-optimized-images": { score: 0.4 },
          "uses-text-compression": { score: 0 },
          "uses-long-cache-ttl": { score: 0.2 },
          "font-display": { score: 1 },
        },
      }),
      "desktop",
    );
    expect(result.ok && result.value.audits.map((a) => a.auditId)).toEqual([
      "uses-optimized-images",
      "font-display",
      "uses-text-compression",
      "uses-long-cache-ttl",
    ]);
  });

  it("reads real visitors' data and says when it is the whole site's", () => {
    const experience = {
      id: "https://example.com/",
      metrics: {
        LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2100, category: "FAST", distributions: [] },
        INTERACTION_TO_NEXT_PAINT: { percentile: 350, category: "AVERAGE" },
        CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 30, category: "SLOW" },
      },
      overall_category: "AVERAGE",
      initial_url: "https://example.com/",
    };
    const page = parsePageSpeedAnswer(answer({ loadingExperience: experience }), "mobile");
    expect(page.ok && page.value.field).toEqual({
      scope: "page",
      overall: "average",
      lcp: { percentileMs: 2100, category: "fast" },
      inp: { percentileMs: 350, category: "average" },
      cls: { percentileMs: null, category: "slow" },
    });
    const fallback = parsePageSpeedAnswer(
      answer({ loadingExperience: { ...experience, origin_fallback: true } }),
      "mobile",
    );
    expect(fallback.ok && fallback.value.field?.scope).toBe("origin");
    const originOnly = parsePageSpeedAnswer(
      answer({
        loadingExperience: { id: "https://example.com/" },
        originLoadingExperience: { metrics: { INTERACTION_TO_NEXT_PAINT: { category: "NONE" } } },
      }),
      "mobile",
    );
    expect(originOnly.ok && originOnly.value.field).toEqual({
      scope: "origin",
      overall: null,
      lcp: null,
      inp: { percentileMs: null, category: null },
      cls: null,
    });
  });

  it("explains a run where Google could not measure the page", () => {
    expect(
      parsePageSpeedAnswer(
        answer({ score: null, runtimeError: { code: "NO_FCP", message: "…" } }),
        "mobile",
      ),
    ).toEqual(
      err({ kind: "unavailable", message: "o Google não conseguiu medir a página (NO_FCP)" }),
    );
    expect(
      parsePageSpeedAnswer(answer({ score: null, runtimeError: { code: "<script>" } }), "mobile"),
    ).toEqual(err({ kind: "unavailable", message: "o Google não conseguiu medir a página" }));
  });

  it("cleans and cuts Lighthouse's own text, and drops a final URL that is not a web address", () => {
    const result = parsePageSpeedAnswer(
      {
        lighthouseResult: {
          finalUrl: "javascript:alert(1)",
          lighthouseVersion: "13<b>",
          categories: { performance: { score: 0.9 } },
          audits: {
            "unused-javascript": { score: 0, displayValue: `\u001b[31m${"x".repeat(300)}` },
          },
        },
      },
      "desktop",
    );
    expect(result.ok && result.value.finalUrl).toBeNull();
    expect(result.ok && result.value.lighthouseVersion).toBeNull();
    const text = result.ok ? (result.value.audits[0]?.displayValue ?? "") : "";
    expect(text).toHaveLength(120);
    expect(text).not.toContain("\u001b");
  });
});

describe("PageSpeed client — what becomes “not checked”", () => {
  const cases: [string, ReturnType<HttpClient["request"]>, string][] = [
    [
      "400",
      Promise.resolve(ok(json({ error: { message: "Invalid url" } }, 400))),
      "(400): Invalid url",
    ],
    ["403", Promise.resolve(ok(json({ error: { code: 403 } }, 403))), "recusou a chave"],
    ["429", Promise.resolve(ok(json("{}", 429))), "limite de pedidos"],
    ["500", Promise.resolve(ok(json("oops", 500))), "erro do lado do Google (500)"],
    ["404", Promise.resolve(ok(json("", 404))), "respondeu 404"],
    ["invalid JSON", Promise.resolve(ok(json("{not json"))), "não é JSON"],
    ["unexpected shape", Promise.resolve(ok(json({ lighthouseResult: 3 }))), "formato inesperado"],
    ["too big", Promise.resolve(ok({ ...json(answer()), bodyTruncated: true })), "passou de 8 MB"],
  ];

  it.each(cases)("%s", async (_name, reply, reason) => {
    const fake = fakeHttp(() => reply);
    const result = await client(fake.http).analyze("https://example.com/", "mobile");
    expect(result.ok).toBe(false);
    expect(everyText(result)).toContain(reason);
    expect(everyText(result)).not.toContain(KEY);
  });

  it("marks a refused key and an exhausted quota so the caller does not ask again", async () => {
    for (const status of [401, 403, 429]) {
      const fake = fakeHttp(() => Promise.resolve(ok(json("{}", status))));
      const result = await client(fake.http).analyze("https://example.com/", "mobile");
      expect(!result.ok && result.error.kind).toBe("blocked");
    }
  });

  it("refuses an answer over its own size limit even when the transport did not cut it", async () => {
    const fake = fakeHttp(() => Promise.resolve(ok(json(answer()))));
    const result = await client(fake.http, { maxBytes: 100 }).analyze(
      "https://example.com/",
      "mobile",
    );
    expect(result).toEqual(
      err({ kind: "unavailable", message: "a resposta do PageSpeed passou de 0 MB" }),
    );
  });

  it("passes a timeout through", async () => {
    const fake = fakeHttp(() => Promise.resolve(err({ kind: "timeout", afterMs: 60_000 })));
    expect(await client(fake.http).analyze("https://example.com/", "mobile")).toEqual(
      err({ kind: "timeout", afterMs: 60_000 }),
    );
  });
});

const urlOf = (input: RequestInfo | URL): string =>
  input instanceof Request ? input.url : input instanceof URL ? input.href : input;

describe("PageSpeed client — the key never leaks", () => {
  it("cuts the key out of every error the HTTP client returns, whatever its kind", async () => {
    const withKey = `${PAGESPEED_ENDPOINT}?url=x&key=${KEY}`;
    const errors = [
      { kind: "network", message: `fetch failed for ${withKey}` },
      { kind: "unavailable", message: `down: ${encodeURIComponent(KEY)}` },
      { kind: "blocked", reason: `redirect to ${withKey}` },
      { kind: "invalid-url", reason: `Not a URL: ${withKey}` },
      { kind: "check-failed", checkId: "x", message: KEY },
    ] as const;
    for (const error of errors) {
      const fake = fakeHttp(() => Promise.resolve(err(error)));
      const result = await client(fake.http).analyze("https://example.com/", "mobile");
      expect(everyText(result)).not.toContain(KEY);
      expect(everyText(result)).toContain("<chave>");
    }
  });

  it("hides it from a real polite HTTP client's errors too: redirects, network and timeout", async () => {
    const timer = new FakeTimer();
    const seen: string[] = [];
    const loop = new PoliteHttpClient({
      userAgent: "RaioXSite/test",
      guard: permissiveGuard(),
      timer,
      minIntervalMs: 0,
      fetch: (input) => {
        seen.push(urlOf(input));
        return Promise.resolve(
          new Response(null, { status: 302, headers: { location: urlOf(input) } }),
        );
      },
    });
    const redirected = await client(loop).analyze("https://example.com/", "mobile");
    expect(redirected.ok).toBe(false);
    expect(everyText(redirected)).not.toContain(KEY);
    expect(seen.length).toBeGreaterThan(1);

    const broken = new PoliteHttpClient({
      userAgent: "RaioXSite/test",
      guard: permissiveGuard(),
      timer,
      minIntervalMs: 0,
      fetch: (input) => Promise.reject(new TypeError(`connect ECONNREFUSED ${urlOf(input)}`)),
    });
    const failed = await client(broken).analyze("https://example.com/", "desktop");
    expect(!failed.ok && failed.error.kind).toBe("network");
    expect(everyText(failed)).not.toContain(KEY);
  });
});
