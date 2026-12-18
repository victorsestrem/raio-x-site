import { EventEmitter } from "node:events";

import { err, ok } from "@raio-x-site/core";
import { describe, expect, it, vi } from "vitest";

import { permissiveGuard } from "../test-helpers.js";
import {
  NodeTlsInspector,
  type PeerCertificateLike,
  type TlsConnect,
  type TlsSocketLike,
} from "./node-tls-inspector.js";

type Outcome =
  | {
      readonly kind: "secure";
      readonly cert: PeerCertificateLike;
      readonly authorized?: boolean;
      readonly authorizationError?: Error | string | null;
    }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "silent" }
  | { readonly kind: "trickle" };

/** A fake TLS socket that answers on the next tick, as configured. Never touches the network. */
const fakeConnect = (outcome: Outcome) => {
  const destroyed: string[] = [];
  const connect = vi.fn<TlsConnect>((options) => {
    const emitter = new EventEmitter();
    let onTimeout: (() => void) | undefined;
    const socket: TlsSocketLike = {
      authorized: outcome.kind === "secure" ? (outcome.authorized ?? true) : false,
      authorizationError: outcome.kind === "secure" ? (outcome.authorizationError ?? null) : null,
      once: (event: string, listener: (error: Error) => void) => emitter.once(event, listener),
      setTimeout: (_ms: number, listener: () => void) => (onTimeout = listener),
      getPeerCertificate: () => (outcome.kind === "secure" ? outcome.cert : {}),
      getProtocol: () => "TLSv1.3",
      destroy: () => destroyed.push(options.host),
    };
    setTimeout(() => {
      if (outcome.kind === "secure") emitter.emit("secureConnect");
      else if (outcome.kind === "error") emitter.emit("error", new Error(outcome.message));
      else if (outcome.kind === "silent") onTimeout?.();
      // "trickle": keeps the socket busy, so the idle timeout never fires.
    }, 0);
    return socket;
  });
  return { connect, destroyed };
};

const CERT: PeerCertificateLike = {
  issuer: { C: "US", O: "Let's Encrypt", CN: "R11" },
  valid_from: "Oct  1 00:00:00 2026 GMT",
  valid_to: "Dec 30 00:00:00 2026 GMT",
};

describe("NodeTlsInspector", () => {
  it("reads issuer, dates and protocol, without verifying the chain, and closes the socket", async () => {
    const { connect, destroyed } = fakeConnect({ kind: "secure", cert: CERT });
    const guard = permissiveGuard();
    const result = await new NodeTlsInspector(guard, connect).inspect("example.com", 5000);
    expect(result).toEqual(
      ok({
        issuer: "Let's Encrypt",
        validFrom: new Date("2026-10-01T00:00:00Z"),
        validTo: new Date("2026-12-30T00:00:00Z"),
        protocol: "TLSv1.3",
        trusted: true,
        trustError: null,
      }),
    );
    expect(connect).toHaveBeenCalledWith({
      host: "example.com",
      port: 443,
      servername: "example.com",
      rejectUnauthorized: false,
    });
    expect(guard.asked).toEqual(["example.com"]);
    expect(destroyed).toEqual(["example.com"]);
  });

  it("sends no server name when the host is an IP address", async () => {
    const { connect } = fakeConnect({ kind: "secure", cert: CERT });
    await new NodeTlsInspector(permissiveGuard(), connect).inspect("93.184.215.14", 5000);
    expect(connect).toHaveBeenCalledWith({
      host: "93.184.215.14",
      port: 443,
      rejectUnauthorized: false,
    });
    await new NodeTlsInspector(permissiveGuard(), connect).inspect("[2606:4700:4700::1111]", 5000);
    expect(connect).toHaveBeenLastCalledWith({
      host: "2606:4700:4700::1111",
      port: 443,
      rejectUnauthorized: false,
    });
  });

  it("reports an untrusted certificate with the reason, and falls back to the issuer CN", async () => {
    const { connect } = fakeConnect({
      kind: "secure",
      cert: { ...CERT, issuer: { CN: ["Self Signed", "x"] } },
      authorized: false,
      authorizationError: new Error("CERT_HAS_EXPIRED"),
    });
    const result = await new NodeTlsInspector(permissiveGuard(), connect).inspect("a.com", 5000);
    expect(result).toMatchObject({
      ok: true,
      value: { issuer: "Self Signed", trusted: false, trustError: "CERT_HAS_EXPIRED" },
    });
  });

  it("says why when the reason is missing or a string, and when the issuer is unknown", async () => {
    const noReason = fakeConnect({
      kind: "secure",
      cert: { ...CERT, issuer: {} },
      authorized: false,
    });
    expect(
      await new NodeTlsInspector(permissiveGuard(), noReason.connect).inspect("a.com", 1),
    ).toMatchObject({
      value: { issuer: "unknown issuer", trustError: "untrusted certificate" },
    });
    const text = fakeConnect({
      kind: "secure",
      cert: CERT,
      authorized: false,
      authorizationError: "SELF_SIGNED",
    });
    expect(
      await new NodeTlsInspector(permissiveGuard(), text.connect).inspect("a.com", 1),
    ).toMatchObject({
      value: { trustError: "SELF_SIGNED" },
    });
  });

  it("fails when the server sends no certificate", async () => {
    const { connect } = fakeConnect({ kind: "secure", cert: {} });
    const result = await new NodeTlsInspector(permissiveGuard(), connect).inspect("a.com", 5000);
    expect(result).toMatchObject({ ok: false, error: { kind: "unavailable" } });
  });

  it("turns connection errors, thrown errors and silence into typed errors", async () => {
    const refused = fakeConnect({ kind: "error", message: "ECONNREFUSED" });
    expect(
      await new NodeTlsInspector(permissiveGuard(), refused.connect).inspect("a.com", 5000),
    ).toEqual(err({ kind: "network", message: "ECONNREFUSED" }));
    const silent = fakeConnect({ kind: "silent" });
    expect(
      await new NodeTlsInspector(permissiveGuard(), silent.connect).inspect("a.com", 700),
    ).toEqual(err({ kind: "timeout", afterMs: 700 }));
    const trickle = fakeConnect({ kind: "trickle" });
    expect(
      await new NodeTlsInspector(permissiveGuard(), trickle.connect).inspect("a.com", 20),
    ).toEqual(err({ kind: "timeout", afterMs: 20 }));
    expect(trickle.destroyed).toEqual(["a.com"]);
    const throwing: TlsConnect = () => {
      throw new Error("bad options");
    };
    expect(await new NodeTlsInspector(permissiveGuard(), throwing).inspect("a.com", 1)).toEqual(
      err({ kind: "network", message: "bad options" }),
    );
    const throwingValue: TlsConnect = () => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- simulating a broken dependency
      throw "boom";
    };
    expect(
      await new NodeTlsInspector(permissiveGuard(), throwingValue).inspect("a.com", 1),
    ).toEqual(err({ kind: "network", message: "boom" }));
  });

  it.each(["localhost", "127.0.0.1", "169.254.169.254", "intranet"])(
    "refuses %s before connecting (URL layer)",
    async (host) => {
      const { connect } = fakeConnect({ kind: "secure", cert: CERT });
      const result = await new NodeTlsInspector(permissiveGuard(), connect).inspect(host, 5000);
      expect(result.ok).toBe(false);
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it("refuses a name that resolves to a private address (address layer)", async () => {
    const { connect } = fakeConnect({ kind: "secure", cert: CERT });
    const guard = {
      assertPublic: () => Promise.resolve(err({ kind: "blocked" as const, reason: "private" })),
    };
    const result = await new NodeTlsInspector(guard, connect).inspect("sneaky.example.com", 5000);
    expect(result).toEqual(err({ kind: "blocked", reason: "private" }));
    expect(connect).not.toHaveBeenCalled();
  });
});
