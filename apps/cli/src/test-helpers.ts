import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FixtureRoute {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

export interface FixtureServer {
  /** A `fetch` that sends every request to the fixture server, whatever host the URL names. */
  readonly fetch: typeof fetch;
  readonly requests: string[];
  close(): Promise<void>;
}

/**
 * A real HTTP server on 127.0.0.1 (ephemeral port) serving fake sites by full URL. The returned
 * `fetch` rewrites `https://site.test/x` to `http://127.0.0.1:<port>/x` and passes the original
 * scheme and host in headers, so the CLI exercises real sockets and real HTTP without internet.
 */
export const startFixtureServer = async (
  routes: Record<string, FixtureRoute>,
): Promise<FixtureServer> => {
  const requests: string[] = [];
  const server: Server = createServer((req, res) => {
    const original = `${String(req.headers["x-fixture-proto"])}://${String(req.headers["x-fixture-host"])}${req.url ?? "/"}`;
    requests.push(`${req.method ?? "GET"} ${original}`);
    const route = routes[original];
    if (!route) {
      res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      return;
    }
    res
      .writeHead(route.status ?? 200, route.headers ?? {})
      .end(req.method === "HEAD" ? undefined : route.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  const fetchImpl = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(init.headers);
    headers.set("x-fixture-proto", url.protocol.replace(":", ""));
    headers.set("x-fixture-host", url.host);
    return fetch(`http://127.0.0.1:${String(port)}${url.pathname}${url.search}`, {
      ...init,
      headers,
    });
  };

  return {
    fetch: fetchImpl,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
};
