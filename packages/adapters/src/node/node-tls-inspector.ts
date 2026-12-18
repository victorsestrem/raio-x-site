import { isIP } from "node:net";
import { connect as tlsConnect } from "node:tls";

import {
  err,
  ok,
  type AddressGuard,
  type Result,
  type TlsCertificate,
  type TlsInspector,
} from "@raio-x-site/core";

import { checkUrlIsPublic } from "../net/url-guard.js";

/** The parts of a peer certificate we read (a subset of `tls.PeerCertificate`). */
export interface PeerCertificateLike {
  readonly issuer?: Readonly<Record<string, string | string[] | undefined>>;
  readonly valid_from?: string;
  readonly valid_to?: string;
}

/** The parts of a `tls.TLSSocket` we use, so tests can hand in a fake. */
export interface TlsSocketLike {
  readonly authorized: boolean;
  readonly authorizationError?: Error | string | null;
  once(event: "secureConnect", listener: () => void): unknown;
  once(event: "error", listener: (error: Error) => void): unknown;
  setTimeout(ms: number, listener: () => void): unknown;
  getPeerCertificate(): PeerCertificateLike;
  getProtocol(): string | null;
  destroy(): unknown;
}

export interface TlsConnectOptions {
  readonly host: string;
  readonly port: number;
  /** Server Name Indication: a host name only, never an IP literal (RFC 6066 forbids it). */
  readonly servername?: string;
  /** Always false: an expired or untrusted certificate is exactly what we want to report. */
  readonly rejectUnauthorized: false;
}

export type TlsConnect = (options: TlsConnectOptions) => TlsSocketLike;

const systemConnect: TlsConnect = (options) => tlsConnect({ ...options, ALPNProtocols: [] });

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/**
 * Reads the certificate a host presents on port 443 with `node:tls`. Node.js only: the Worker has no
 * raw TLS sockets, so there the port is absent and certificate checks say `not-checked` (ADR 0004).
 *
 * The same two SSRF layers as the HTTP client run before connecting: the URL layer (no internal
 * names, no reserved IP literals) and the `AddressGuard` (the name must resolve to public addresses
 * only). The DNS rebinding limit of ADR 0003 applies here too. Nothing is sent but the TLS handshake.
 */
export class NodeTlsInspector implements TlsInspector {
  constructor(
    private readonly guard: AddressGuard,
    private readonly connect: TlsConnect = systemConnect,
  ) {}

  async inspect(hostname: string, timeoutMs: number): Promise<Result<TlsCertificate>> {
    const url = checkUrlIsPublic(`https://${hostname}/`);
    if (!url.ok) return url;
    const host = url.value.hostname;
    const resolved = await this.guard.assertPublic(host);
    if (!resolved.ok) return resolved;

    return new Promise((resolve) => {
      let socket: TlsSocketLike;
      try {
        // URL keeps the brackets of an IPv6 literal; the socket wants the bare address.
        const bare = host.replace(/^\[|\]$/g, "");
        const sni = isIP(bare) === 0 ? { servername: bare } : {};
        // On purpose: the inspector must read expired or untrusted certificates to report them.
        // It sends no data over this socket, and trust is measured from socket.authorized.
        socket = this.connect({ host: bare, port: 443, ...sni, rejectUnauthorized: false });
      } catch (thrown: unknown) {
        resolve(err({ kind: "network", message: messageOf(thrown) }));
        return;
      }
      // A wall-clock deadline: the socket's own timeout only fires when it is idle, so a server
      // that trickles bytes could otherwise hold the handshake open forever.
      const timeout = (): void => {
        settle(err({ kind: "timeout", afterMs: timeoutMs }));
      };
      const deadline = setTimeout(timeout, timeoutMs);
      let settled = false;
      const settle = (result: Result<TlsCertificate>): void => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        socket.destroy();
        resolve(result);
      };
      socket.setTimeout(timeoutMs, timeout);
      socket.once("error", (error) => {
        settle(err({ kind: "network", message: error.message }));
      });
      socket.once("secureConnect", () => {
        settle(readCertificate(socket));
      });
    });
  }
}

const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? thrown.message : String(thrown);

const readCertificate = (socket: TlsSocketLike): Result<TlsCertificate> => {
  const cert = socket.getPeerCertificate();
  if (cert.valid_from === undefined || cert.valid_to === undefined) {
    return err({ kind: "unavailable", message: "the server sent no certificate" });
  }
  const issuer = first(cert.issuer?.["O"]) ?? first(cert.issuer?.["CN"]) ?? "unknown issuer";
  const trustError = socket.authorized
    ? null
    : socket.authorizationError === null || socket.authorizationError === undefined
      ? "untrusted certificate"
      : messageOf(socket.authorizationError);
  return ok({
    issuer,
    validFrom: new Date(cert.valid_from),
    validTo: new Date(cert.valid_to),
    protocol: socket.getProtocol(),
    trusted: socket.authorized,
    trustError,
  });
};
