import { createServer } from "node:net";
import type { AddressInfo } from "node:net";

import type { Browser } from "playwright-core";

const SELF_TEST_TIMEOUT_MS = 5000;

/**
 * - `isolated`: the browser gave up at once, without reaching our listener. The only good answer.
 * - `connects`: it reached the listener by itself.
 * - `unproven`: it neither reached the listener nor was refused in time (or something answered in
 *   the listener's place), so nothing is known about the protection.
 */
export type SelfTestResult = "isolated" | "connects" | "unproven";

/**
 * Whether a browser that was just started can reach this machine by itself, past the dead proxy: it
 * is told to open a listener of ours on 127.0.0.1, in a context where nothing is routed. A flag that
 * an engine renamed or a system ignores would otherwise open every way out without a sound.
 */
export const testIsolation = async (
  browser: Browser,
  timeoutMs = SELF_TEST_TIMEOUT_MS,
): Promise<SelfTestResult> => {
  // An object, not a `let`: TypeScript does not see assignments made inside the callback.
  const listened = { reached: false };
  const listener = createServer((socket) => {
    listened.reached = true;
    socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject).listen(0, "127.0.0.1", resolve);
  });
  try {
    const page = await browser.newPage();
    const { port } = listener.address() as AddressInfo;
    const refused = await page
      .goto(`http://127.0.0.1:${String(port)}/`, { timeout: timeoutMs })
      .then(() => false)
      .catch((thrown: unknown) => !(thrown instanceof Error && thrown.name === "TimeoutError"));
    await page.close();
    if (listened.reached) return "connects";
    return refused ? "isolated" : "unproven";
  } finally {
    listener.close();
  }
};
