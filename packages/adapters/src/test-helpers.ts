import { ok, type AddressGuard } from "@raio-x-site/core";

import type { Timer } from "./http/timer.js";

/** A clock that only moves when someone sleeps or calls `advance`. Records every sleep. */
export class FakeTimer implements Timer {
  now = 0;
  readonly sleeps: number[] = [];
  readonly #deadlines: { at: number; controller: AbortController }[] = [];

  nowMs(): number {
    return this.now;
  }

  sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
    this.advance(ms);
    return Promise.resolve();
  }

  deadline(ms: number): AbortSignal {
    const controller = new AbortController();
    this.#deadlines.push({ at: this.now + ms, controller });
    return controller.signal;
  }

  /** Moves the clock and fires every deadline that has passed. */
  advance(ms: number): void {
    this.now += ms;
    for (const { at, controller } of this.#deadlines) {
      if (at <= this.now && !controller.signal.aborted) {
        controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
      }
    }
  }
}

export interface FakeRoute {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string | Uint8Array;
}

export interface RecordedCall {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly at: number;
}

/** A `fetch` backed by a URL → response table. Unknown URLs get a 404. Never touches the network. */
export const fakeFetch = (
  routes: Record<string, FakeRoute | ((init: RequestInit) => Promise<Response>)>,
  timer?: FakeTimer,
): { fetch: typeof fetch; calls: RecordedCall[] } => {
  const calls: RecordedCall[] = [];
  const fetchImpl = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({
      url,
      method: init.method ?? "GET",
      headers: { ...(init.headers as Record<string, string> | undefined) },
      at: timer?.now ?? 0,
    });
    const route = routes[url];
    if (typeof route === "function") return route(init);
    if (!route) return Promise.resolve(new Response("not found", { status: 404 }));
    const body = route.body ?? "";
    const status = route.status ?? 200;
    const nullBody = [101, 204, 205, 304].includes(status);
    return Promise.resolve(
      new Response(
        nullBody
          ? null
          : typeof body === "string"
            ? body
            : new Blob([body as Uint8Array<ArrayBuffer>]),
        {
          status,
          headers: route.headers ?? {},
        },
      ),
    );
  };
  return { fetch: fetchImpl, calls };
};

/** An AddressGuard that accepts every host and records the names it was asked about. */
export const permissiveGuard = (): AddressGuard & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    assertPublic: (hostname) => {
      asked.push(hostname);
      return Promise.resolve(ok(undefined));
    },
  };
};
