import { createServer } from "node:net";
import type { AddressInfo } from "node:net";

import type { Browser } from "playwright-core";

const SELF_TEST_TIMEOUT_MS = 5000;

/**
 * Whether a browser that was just started can reach this machine by itself, past the dead proxy: it
 * is told to open a listener of ours on 127.0.0.1, in a context where nothing is routed. A flag that
 * an engine renamed or a system ignores would otherwise open every way out without a sound.
 */
export const connectsDirectly = async (browser: Browser): Promise<boolean> => {
  let reached = false;
  const listener = createServer((socket) => {
    reached = true;
    socket.destroy();
  });
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject).listen(0, "127.0.0.1", resolve);
  });
  try {
    const page = await browser.newPage();
    const { port } = listener.address() as AddressInfo;
    // It is expected to fail: only whether the listener was reached matters.
    await page
      .goto(`http://127.0.0.1:${String(port)}/`, { timeout: SELF_TEST_TIMEOUT_MS })
      .catch(() => undefined);
    await page.close();
  } finally {
    listener.close();
  }
  return reached;
};
