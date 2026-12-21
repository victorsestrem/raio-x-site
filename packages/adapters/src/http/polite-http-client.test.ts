import { err, type AddressGuard } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { FakeTimer, fakeFetch, permissiveGuard, type FakeRoute } from "../test-helpers.js";
import {
  PoliteHttpClient,
  userAgentFor,
  type PoliteHttpClientOptions,
} from "./polite-http-client.js";

const UA = userAgentFor("0.1.0");

const setup = (
  routes: Parameters<typeof fakeFetch>[0],
  options: Partial<PoliteHttpClientOptions> = {},
) => {
  const timer = new FakeTimer();
  const { fetch, calls } = fakeFetch(routes, timer);
  const guard = permissiveGuard();
  const client = new PoliteHttpClient({ userAgent: UA, guard, fetch, timer, ...options });
  return { client, calls, timer, guard };
};

const get = (url: string, timeoutMs = 10_000) => ({ url, method: "GET" as const, timeoutMs });

const redirect = (location: string, status = 301): FakeRoute => ({ status, headers: { location } });

describe("PoliteHttpClient — basics", () => {
  it("returns status, lower-cased headers, body and timing", async () => {
    const { client } = setup({
      "https://example.com/": {
        headers: { "Content-Type": "text/html; charset=utf-8", "X-Powered-By": "PHP" },
        body: "<h1>Olá</h1>",
      },
    });
    const result = await client.request(get("https://example.com/"));
    expect(result).toEqual({
      ok: true,
      value: {
        url: "https://example.com/",
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8", "x-powered-by": "PHP" },
        body: "<h1>Olá</h1>",
        bodyTruncated: false,
        redirects: [],
        elapsedMs: 0,
      },
    });
  });

  it("identifies itself with the project User-Agent and cannot be overridden", async () => {
    const { client, calls } = setup({ "https://example.com/": {} });
    await client.request({ ...get("https://example.com/"), headers: { "user-agent": "evil" } });
    expect(UA).toBe("RaioXSite/0.1.0 (+https://github.com/victorsestrem/raio-x-site)");
    expect(calls[0]?.headers["user-agent"]).toBe(UA);
  });

  it("keeps each Set-Cookie value on its own line", async () => {
    const headers = new Headers();
    headers.append("set-cookie", "a=1; Secure");
    headers.append("set-cookie", "b=2, with comma; HttpOnly");
    const { client } = setup({
      "https://example.com/": () => Promise.resolve(new Response("", { headers })),
    });
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value.headers["set-cookie"]).toBe(
      "a=1; Secure\nb=2, with comma; HttpOnly",
    );
  });

  it("does not read the body of a HEAD request", async () => {
    const { client } = setup({ "https://example.com/": { body: "ignored" } });
    const result = await client.request({ ...get("https://example.com/"), method: "HEAD" });
    expect(result.ok && result.value.body).toBe("");
  });

  it("decodes the body with the charset of the Content-Type", async () => {
    const latin1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9]); // "café" in ISO-8859-1
    const { client } = setup({
      "https://example.com/": {
        headers: { "content-type": "text/html; charset=ISO-8859-1" },
        body: latin1,
      },
      "https://example.com/bad": {
        headers: { "content-type": "text/html; charset=nope" },
        body: "ok",
      },
    });
    const a = await client.request(get("https://example.com/"));
    const b = await client.request(get("https://example.com/bad"));
    expect(a.ok && a.value.body).toBe("café");
    expect(b.ok && b.value.body).toBe("ok");
  });
});

describe("PoliteHttpClient — pacing", () => {
  it("waits at least 1 s between two requests to the same host", async () => {
    const { client, calls } = setup({ "https://example.com/a": {}, "https://example.com/b": {} });
    await client.request(get("https://example.com/a"));
    await client.request(get("https://example.com/b"));
    expect(calls.map((c) => c.at)).toEqual([0, 1000]);
  });

  it("paces each redirect hop too", async () => {
    const { client, calls } = setup({
      "http://example.com/": redirect("https://example.com/"),
      "https://example.com/": {},
    });
    await client.request(get("http://example.com/"));
    expect(calls.map((c) => c.at)).toEqual([0, 1000]);
  });

  it("honours a custom interval", async () => {
    const { client, calls } = setup(
      { "https://example.com/a": {}, "https://example.com/b": {} },
      { minIntervalMs: 2500 },
    );
    await client.request(get("https://example.com/a"));
    await client.request(get("https://example.com/b"));
    expect(calls.map((c) => c.at)).toEqual([0, 2500]);
  });
});

describe("PoliteHttpClient — redirects", () => {
  it("follows redirects manually and records the chain", async () => {
    const { client, calls } = setup({
      "http://example.com/": redirect("https://example.com/"),
      "https://example.com/": redirect("/home", 302),
      "https://example.com/home": { body: "home" },
    });
    const result = await client.request(get("http://example.com/"));
    expect(result).toMatchObject({
      ok: true,
      value: {
        url: "https://example.com/home",
        redirects: ["http://example.com/", "https://example.com/"],
        body: "home",
      },
    });
    expect(calls.map((c) => c.url)).toHaveLength(3);
  });

  it("switches to GET after a 303", async () => {
    const { client, calls } = setup({
      "https://example.com/": redirect("https://example.com/next", 303),
      "https://example.com/next": {},
    });
    await client.request({ ...get("https://example.com/"), method: "HEAD" });
    expect(calls.map((c) => c.method)).toEqual(["HEAD", "GET"]);
  });

  it("sends a POST body, keeps it on a 307 and drops it on a 302, as browsers do", async () => {
    const bodies: (string | null)[] = [];
    const record = (status: number, location?: string) => (init: RequestInit) => {
      bodies.push(typeof init.body === "string" ? init.body : null);
      return Promise.resolve(
        new Response(status >= 300 ? null : "{}", {
          status,
          headers: location === undefined ? {} : { location },
        }),
      );
    };
    const { client, calls } = setup({
      "https://api.example.org/v1/query": record(307, "https://api.example.org/v2/query"),
      "https://api.example.org/v2/query": record(302, "https://api.example.org/done"),
      "https://api.example.org/done": record(200),
    });
    const result = await client.request({
      url: "https://api.example.org/v1/query",
      method: "POST",
      body: '{"q":1}',
      timeoutMs: 10_000,
    });
    expect(result.ok).toBe(true);
    expect(calls.map((c) => c.method)).toEqual(["POST", "POST", "GET"]);
    expect(bodies).toEqual(['{"q":1}', '{"q":1}', null]);
  });

  it("never sends a body with GET, even if one is given", async () => {
    let sent: unknown = "unset";
    const { client } = setup({
      "https://example.com/": (init) => {
        sent = init.body;
        return Promise.resolve(new Response("ok"));
      },
    });
    await client.request({ ...get("https://example.com/"), body: "ignored" });
    expect(sent).toBeUndefined();
  });

  it("treats a 3xx without Location as the final response", async () => {
    const { client } = setup({ "https://example.com/": { status: 304 } });
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value.status).toBe(304);
  });

  it("stops after 5 redirects", async () => {
    const routes: Record<string, FakeRoute> = {};
    for (let i = 0; i < 10; i++)
      routes[`https://example.com/${String(i)}`] = redirect(`/${String(i + 1)}`);
    const { client, calls } = setup(routes);
    const result = await client.request(get("https://example.com/0"));
    expect(result).toMatchObject({ ok: false, error: { kind: "network" } });
    expect(!result.ok && JSON.stringify(result.error)).toContain("More than 5 redirects");
    expect(calls).toHaveLength(6);
  });

  it.each([["http://["], ["https://a.b:99999/"]])(
    "refuses a malformed Location (%s) instead of throwing",
    async (location) => {
      const { client, calls } = setup({ "https://example.com/": redirect(location) });
      const result = await client.request(get("https://example.com/"));
      expect(result).toMatchObject({ ok: false, error: { kind: "invalid-url" } });
      expect(calls).toHaveLength(1);
    },
  );

  it("quotes a hostile malformed Location cut short and without control or bidi characters", async () => {
    const evil = `http://[\u001b[31m\u202Eevil${"x".repeat(500)}`;
    // A real Headers object refuses these characters, but bytes on the wire can carry them.
    const response = {
      status: 302,
      headers: new Map([["location", evil]]),
      body: null,
    } as unknown as Response;
    const { client } = setup({ "https://example.com/": () => Promise.resolve(response) });
    const result = await client.request(get("https://example.com/"));
    expect(result).toMatchObject({ ok: false, error: { kind: "invalid-url" } });
    const reason = result.ok || result.error.kind !== "invalid-url" ? "" : result.error.reason;
    // eslint-disable-next-line no-control-regex -- asserting control characters are gone
    expect(reason).not.toMatch(/[\u001b\u202E]/);
    expect(reason).toContain("\uFFFD[31m\uFFFDevil");
    expect(reason.length).toBeLessThan(260);
    expect(reason.endsWith("…")).toBe(true);
  });

  it("asks refuseRedirect before each hop and sends nothing to a refused one", async () => {
    const { client, calls } = setup({
      "https://example.com/a": redirect("/b"),
      "https://example.com/b": redirect("/admin/"),
      "https://example.com/admin/": {},
    });
    const asked: string[] = [];
    const result = await client.request({
      ...get("https://example.com/a"),
      refuseRedirect: (url) => {
        asked.push(url);
        return url.includes("/admin/") ? "robots.txt disallows /admin/" : null;
      },
    });
    expect(result).toEqual({
      ok: false,
      error: { kind: "blocked", reason: "robots.txt disallows /admin/" },
    });
    expect(asked).toEqual(["https://example.com/b", "https://example.com/admin/"]);
    expect(calls.map((c) => c.url)).toEqual(["https://example.com/a", "https://example.com/b"]);
  });

  it("drops the fragment of a redirect target", async () => {
    const { client } = setup({
      "https://example.com/": redirect("/page#top"),
      "https://example.com/page": {},
    });
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value.url).toBe("https://example.com/page");
  });
});

describe("PoliteHttpClient — SSRF protection", () => {
  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://10.1.2.3/",
    "http://metadata.google.internal/",
  ])("refuses %s before sending anything", async (url) => {
    const { client, calls, guard } = setup({});
    const result = await client.request(get(url));
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(calls).toHaveLength(0);
    expect(guard.asked).toHaveLength(0);
  });

  it.each([
    "http://127.0.0.1/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::ffff:192.168.0.1]/",
    "http://localhost:80/",
  ])("blocks a redirect to an internal address (%s)", async (target) => {
    const { client, calls } = setup({ "https://example.com/": redirect(target) });
    const result = await client.request(get("https://example.com/"));
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(calls.map((c) => c.url)).toEqual(["https://example.com/"]);
  });

  it("asks the address guard about every hop and stops when it refuses", async () => {
    const asked: string[] = [];
    const guard: AddressGuard = {
      assertPublic: (host) => {
        asked.push(host);
        return Promise.resolve(
          host === "rebind.example.net"
            ? err({ kind: "blocked", reason: "rebind.example.net resolves to 10.0.0.1" })
            : { ok: true, value: undefined },
        );
      },
    };
    const { client, calls } = setup(
      { "https://example.com/": redirect("https://rebind.example.net/") },
      { guard },
    );
    const result = await client.request(get("https://example.com/"));
    expect(asked).toEqual(["example.com", "rebind.example.net"]);
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(calls).toHaveLength(1);
  });

  it("can reach a private fixture only with the test-only switch", async () => {
    const { client } = setup(
      { "http://127.0.0.1/": { body: "fixture" } },
      { allowPrivateForTesting: true },
    );
    const result = await client.request(get("http://127.0.0.1/"));
    expect(result.ok && result.value.body).toBe("fixture");
  });

  it("still refuses forbidden paths with the test-only switch", async () => {
    const { client, calls } = setup({}, { allowPrivateForTesting: true });
    const result = await client.request(get("http://127.0.0.1/.env"));
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(calls).toHaveLength(0);
  });

  it("reports an unparseable URL with the test-only switch", async () => {
    const { client } = setup({}, { allowPrivateForTesting: true });
    expect(await client.request(get("::nope"))).toMatchObject({
      ok: false,
      error: { kind: "invalid-url" },
    });
  });
});

describe("PoliteHttpClient — forbidden paths", () => {
  it.each(["/.env", "/.git/config", "/wp-admin/", "/wp-login.php", "/backup.zip", "/db.sql"])(
    "never requests %s",
    async (path) => {
      const { client, calls } = setup({});
      const result = await client.request(get(`https://example.com${path}`));
      expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
      expect(calls).toHaveLength(0);
    },
  );

  it("never follows a redirect to a forbidden path", async () => {
    const { client, calls } = setup({ "https://example.com/": redirect("/.git/HEAD") });
    const result = await client.request(get("https://example.com/"));
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(calls).toHaveLength(1);
  });
});

describe("PoliteHttpClient — limits and failures", () => {
  it("cuts a body larger than the limit and marks it", async () => {
    const { client } = setup(
      { "https://example.com/": { body: "x".repeat(5000) } },
      { maxBodyBytes: 1024 },
    );
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value.body).toHaveLength(1024);
    expect(result.ok && result.value.bodyTruncated).toBe(true);
  });

  it("cuts across chunks", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 4; i++) controller.enqueue(new TextEncoder().encode("a".repeat(400)));
        controller.close();
      },
    });
    const { client } = setup(
      { "https://example.com/": () => Promise.resolve(new Response(stream)) },
      { maxBodyBytes: 1000 },
    );
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value.body.length).toBe(1000);
    expect(result.ok && result.value.bodyTruncated).toBe(true);
  });

  it("handles a response without a body", async () => {
    const { client } = setup({
      "https://example.com/": () => Promise.resolve(new Response(null, { status: 204 })),
    });
    const result = await client.request(get("https://example.com/"));
    expect(result.ok && result.value).toMatchObject({
      status: 204,
      body: "",
      bodyTruncated: false,
    });
  });

  /** A site that never answers: the request only ends when its deadline aborts it. */
  const hangUntilAborted =
    (timer: FakeTimer, advanceMs: number) =>
    (init: RequestInit): Promise<Response> =>
      new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason as Error);
        });
        timer.advance(advanceMs);
      });

  it("turns a deadline into a timeout error", async () => {
    const timer = new FakeTimer();
    const { fetch } = fakeFetch({ "https://example.com/": hangUntilAborted(timer, 20) }, timer);
    const client = new PoliteHttpClient({ userAgent: UA, guard: permissiveGuard(), fetch, timer });
    const result = await client.request(get("https://example.com/", 20));
    expect(result).toEqual({ ok: false, error: { kind: "timeout", afterMs: 20 } });
  });

  it("does not count the wait for the per-host pace against the deadline", async () => {
    const { client, calls, timer } = setup({
      "https://example.com/a": {},
      "https://example.com/b": {},
    });
    await client.request(get("https://example.com/a", 500));
    // The second request waits 1000 ms for its slot — twice its 500 ms deadline — and still runs.
    const result = await client.request(get("https://example.com/b", 500));
    expect(result.ok).toBe(true);
    expect(calls.map((c) => c.at)).toEqual([0, 1000]);
    expect(timer.now).toBe(1000);
  });

  it("shares one network budget across redirect hops", async () => {
    const timer = new FakeTimer();
    const slowRedirect = (init: RequestInit): Promise<Response> => {
      timer.advance(300);
      return init.signal?.aborted
        ? Promise.reject(init.signal.reason as Error)
        : Promise.resolve(new Response(null, { status: 301, headers: { location: "/next" } }));
    };
    const { fetch } = fakeFetch(
      {
        "https://example.com/": slowRedirect,
        "https://example.com/next": slowRedirect,
      },
      timer,
    );
    const client = new PoliteHttpClient({
      userAgent: UA,
      guard: permissiveGuard(),
      fetch,
      timer,
      minIntervalMs: 0,
    });
    // 300 ms per hop, 500 ms in all: the second hop runs out; a third hop would get no time.
    const result = await client.request(get("https://example.com/", 500));
    expect(result).toEqual({ ok: false, error: { kind: "timeout", afterMs: 500 } });
  });

  it("gives up before sending when the budget is already spent", async () => {
    const timer = new FakeTimer();
    const spendAll = (): Promise<Response> => {
      timer.advance(600);
      return Promise.resolve(new Response(null, { status: 301, headers: { location: "/x" } }));
    };
    const { fetch, calls } = fakeFetch({ "https://example.com/": spendAll }, timer);
    const client = new PoliteHttpClient({ userAgent: UA, guard: permissiveGuard(), fetch, timer });
    const result = await client.request(get("https://example.com/", 500));
    expect(result).toEqual({ ok: false, error: { kind: "timeout", afterMs: 500 } });
    expect(calls).toHaveLength(1);
  });

  it("turns a body stream error into a network error", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("connection reset"));
      },
    });
    const { client } = setup({
      "https://example.com/": () => Promise.resolve(new Response(stream)),
    });
    const result = await client.request(get("https://example.com/"));
    expect(result).toEqual({ ok: false, error: { kind: "network", message: "connection reset" } });
  });

  it("turns a connection failure into a network error", async () => {
    const { client } = setup({
      "https://example.com/": () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(await client.request(get("https://example.com/"))).toEqual({
      ok: false,
      error: { kind: "network", message: "fetch failed" },
    });
  });

  it("reports non-Error rejections", async () => {
    const { client } = setup({
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- simulating a broken runtime
      "https://example.com/": () => Promise.reject("boom"),
    });
    expect(await client.request(get("https://example.com/"))).toEqual({
      ok: false,
      error: { kind: "network", message: "boom" },
    });
  });

  it("uses the global fetch and system timer by default", () => {
    const client = new PoliteHttpClient({ userAgent: UA, guard: permissiveGuard() });
    expect(client).toBeInstanceOf(PoliteHttpClient);
  });
});
