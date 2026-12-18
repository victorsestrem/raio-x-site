import { afterEach, describe, expect, it, vi } from "vitest";

import { NodeAddressGuard, type LookupAll } from "./node-address-guard.js";

const resolvingTo =
  (...addresses: string[]): LookupAll =>
  () =>
    Promise.resolve(
      addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
    );

describe("NodeAddressGuard", () => {
  it("accepts a host whose addresses are all public", async () => {
    const guard = new NodeAddressGuard(resolvingTo("93.184.215.14", "2606:2800::1"));
    expect(await guard.assertPublic("example.com")).toEqual({ ok: true, value: undefined });
  });

  it.each([
    ["127.0.0.1"],
    ["10.0.0.7"],
    ["169.254.169.254"],
    ["::1"],
    ["fd00::5"],
    ["::ffff:192.168.1.1"],
  ])("refuses a host resolving to %s", async (address) => {
    const guard = new NodeAddressGuard(resolvingTo(address));
    const result = await guard.assertPublic("sneaky.example.com");
    expect(result).toMatchObject({ ok: false, error: { kind: "blocked" } });
    expect(JSON.stringify(result)).toContain(address);
  });

  it("refuses when any one of several addresses is private", async () => {
    const guard = new NodeAddressGuard(resolvingTo("93.184.215.14", "10.0.0.1"));
    expect((await guard.assertPublic("mixed.example.com")).ok).toBe(false);
  });

  it("judges IP literals without a lookup", async () => {
    const guard = new NodeAddressGuard(() => Promise.reject(new Error("must not be called")));
    expect((await guard.assertPublic("8.8.8.8")).ok).toBe(true);
    expect((await guard.assertPublic("[::1]")).ok).toBe(false);
    expect((await guard.assertPublic("192.168.0.1")).ok).toBe(false);
  });

  it("reports a host that does not resolve as a network error", async () => {
    const guard = new NodeAddressGuard(() => Promise.reject(new Error("ENOTFOUND")));
    expect(await guard.assertPublic("nope.example")).toMatchObject({
      ok: false,
      error: { kind: "network", message: "Could not resolve nope.example: ENOTFOUND" },
    });
  });

  it("reports non-Error lookup failures and empty answers", async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- simulating a broken resolver
    const weird = new NodeAddressGuard(() => Promise.reject("EAI_AGAIN"));
    expect(JSON.stringify(await weird.assertPublic("a.example"))).toContain("EAI_AGAIN");
    const empty = new NodeAddressGuard(resolvingTo());
    expect(await empty.assertPublic("a.example")).toMatchObject({
      ok: false,
      error: { kind: "network" },
    });
  });

  describe("deadline", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("gives up on a resolver that never answers", async () => {
      vi.useFakeTimers();
      const guard = new NodeAddressGuard(() => new Promise(() => undefined), 300);
      const pending = guard.assertPublic("slow.example");
      await vi.advanceTimersByTimeAsync(299);
      let settled = false;
      void pending.then(() => (settled = true));
      await Promise.resolve();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual({ ok: false, error: { kind: "timeout", afterMs: 300 } });
    });

    it("waits 5 s by default and clears its timer on a fast answer", async () => {
      vi.useFakeTimers();
      const guard = new NodeAddressGuard(() => new Promise(() => undefined));
      const pending = guard.assertPublic("slow.example");
      await vi.advanceTimersByTimeAsync(5000);
      expect(await pending).toMatchObject({ error: { kind: "timeout", afterMs: 5000 } });

      const fast = new NodeAddressGuard(resolvingTo("93.184.215.14"), 300);
      expect((await fast.assertPublic("example.com")).ok).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("uses the system resolver by default", async () => {
    // Resolving an IP literal never leaves the machine, so this stays offline.
    expect((await new NodeAddressGuard().assertPublic("127.0.0.1")).ok).toBe(false);
  });
});
