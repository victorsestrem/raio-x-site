import { connect } from "node:net";

import type { Browser, BrowserType } from "playwright-core";
import { describe, expect, it } from "vitest";

import { permissiveGuard } from "../../test-helpers.js";
import { createPlaywrightBrowser } from "./playwright-browser.js";
import { testIsolation } from "./self-test.js";

interface FakeBrowser {
  readonly browser: Browser;
  /** How many times the whole browser was closed. */
  readonly closed: () => number;
}

/** A browser that does only what the self-test asks: open one page at one address. */
const fakeBrowser = (goto: (url: string) => Promise<unknown>): FakeBrowser => {
  let closed = 0;
  return {
    browser: {
      newPage: () => Promise.resolve({ goto, close: () => Promise.resolve() }),
      close: () => {
        closed += 1;
        return Promise.resolve();
      },
    } as unknown as Browser,
    closed: () => closed,
  };
};

const timeout = (): Promise<never> =>
  Promise.reject(Object.assign(new Error("Timeout 5000ms exceeded."), { name: "TimeoutError" }));

const refused = (): Promise<never> => Promise.reject(new Error("net::ERR_PROXY_CONNECTION_FAILED"));

/** What an engine that ignores the dead proxy does: it connects to the address it was given. */
const connectTo = async (url: string): Promise<never> => {
  await new Promise<void>((resolve) => {
    connect(Number(new URL(url).port), "127.0.0.1").once("close", () => {
      resolve();
    });
  });
  throw new Error("net::ERR_EMPTY_RESPONSE");
};

describe("testIsolation", () => {
  it.each([
    ["isolated", "is refused at once", refused],
    ["connects", "reaches the listener", connectTo],
    ["unproven", "runs out of time", timeout],
    ["unproven", "gets an answer from something else", () => Promise.resolve(null)],
  ] as const)("is %s when the browser %s", async (expected, _case, goto) => {
    expect(await testIsolation(fakeBrowser(goto).browser)).toBe(expected);
  });
});

describe("an engine that did not pass the self-test", () => {
  const start = (fake: FakeBrowser) => {
    const type = { launch: () => Promise.resolve(fake.browser) } as unknown as BrowserType;
    return createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test",
      load: () => Promise.resolve({ chromium: type, webkit: type, devices: {} }),
    });
  };

  it("is closed and not used when the test ran out of time", async () => {
    const fake = fakeBrowser(timeout);
    const created = await start(fake);
    expect(created).toMatchObject({ ok: false, error: { kind: "unavailable" } });
    expect(JSON.stringify(created)).toContain("o teste da proteção não terminou a tempo");
    expect(fake.closed()).toBe(1);
  });

  it("is closed and not used when the test itself fails", async () => {
    const fake = fakeBrowser(refused);
    const broken = {
      ...fake,
      browser: { ...fake.browser, newPage: () => Promise.reject(new Error("page crashed")) },
    } as unknown as FakeBrowser;
    const created = await start(broken);
    expect(created).toMatchObject({ ok: false, error: { kind: "unavailable" } });
    expect(JSON.stringify(created)).toContain("não abriu: page crashed");
    expect(fake.closed()).toBe(1);
  });
});
