import { err, ok, type AddressGuard } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { createBrowserRequestGate } from "./browser-request-gate.js";

/** Resolves `*.internal-dns.example` to a private address and everything else to a public one. */
const guard = (): AddressGuard & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    assertPublic: (hostname) => {
      asked.push(hostname);
      return Promise.resolve(
        hostname.endsWith("internal-dns.example")
          ? err({ kind: "blocked", reason: `${hostname} resolves to 10.0.0.5` })
          : ok(undefined),
      );
    },
  };
};

describe("createBrowserRequestGate", () => {
  it("lets public http(s) addresses through", async () => {
    const gate = createBrowserRequestGate({ guard: guard() });
    expect(await gate("https://cdn.example.com/app.js")).toBeNull();
    expect(await gate("http://example.com/")).toBeNull();
  });

  it("refuses cloud metadata, loopback, private and link-local addresses", async () => {
    const gate = createBrowserRequestGate({ guard: guard() });
    expect(await gate("http://169.254.169.254/latest/meta-data/")).toContain("reserved");
    expect(await gate("http://127.0.0.1/")).toContain("reserved");
    expect(await gate("http://10.1.2.3/")).toContain("reserved");
    expect(await gate("http://[::1]/")).toContain("reserved");
    expect(await gate("http://localhost:8080/")).toContain("Blocked");
    expect(await gate("http://printer.local/")).toContain("internal host name");
  });

  it("refuses a public-looking name that resolves inside the network", async () => {
    const gate = createBrowserRequestGate({ guard: guard() });
    expect(await gate("https://api.internal-dns.example/")).toContain("10.0.0.5");
  });

  it("checks WebSockets like the http(s) address they upgrade from", async () => {
    const gate = createBrowserRequestGate({ guard: guard() });
    expect(await gate("wss://chat.example.com/socket")).toBeNull();
    expect(await gate("ws://127.0.0.1:9000/")).toContain("Blocked");
    expect(await gate("ws://192.168.0.10/")).toContain("reserved");
  });

  it("refuses other schemes and nonsense, and ignores data: and blob:", async () => {
    const gate = createBrowserRequestGate({ guard: guard() });
    expect(await gate("ftp://example.com/file")).toContain("Only http and https");
    expect(await gate("not a url")).toBe("not a valid address");
    expect(await gate("data:image/png;base64,AAAA")).toBeNull();
    expect(await gate("blob:https://example.com/1234")).toBeNull();
  });

  it("asks the address guard once per host", async () => {
    const recorder = guard();
    const gate = createBrowserRequestGate({ guard: recorder });
    await gate("https://cdn.example.com/a.js");
    await gate("https://cdn.example.com/b.js");
    await gate("https://fonts.example.org/f.woff2");
    expect(recorder.asked).toEqual(["cdn.example.com", "fonts.example.org"]);
  });

  it("asks again once the verdict is older than its TTL", async () => {
    const recorder = guard();
    let clock = 0;
    const gate = createBrowserRequestGate({
      guard: recorder,
      verdictTtlMs: 1000,
      nowMs: () => clock,
    });
    await gate("https://cdn.example.com/a.js");
    clock = 999;
    await gate("https://cdn.example.com/b.js");
    clock = 1000;
    await gate("https://cdn.example.com/c.js");
    expect(recorder.asked).toEqual(["cdn.example.com", "cdn.example.com"]);
  });

  it("lets only the exact test origins through, never the rest of the machine", async () => {
    const gate = createBrowserRequestGate({
      guard: guard(),
      allowOriginsForTesting: ["http://127.0.0.1:41234"],
    });
    expect(await gate("http://127.0.0.1:41234/page.html")).toBeNull();
    expect(await gate("http://127.0.0.1:41235/")).toContain("Blocked");
    expect(await gate("http://localhost:41234/")).toContain("Blocked");
  });
});
