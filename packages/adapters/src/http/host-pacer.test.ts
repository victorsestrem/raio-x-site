import { describe, expect, it } from "vitest";

import { FakeTimer } from "../test-helpers.js";
import { HostPacer } from "./host-pacer.js";
import { systemTimer } from "./timer.js";

describe("HostPacer", () => {
  it("lets the first request through and spaces the next ones by the interval", async () => {
    const timer = new FakeTimer();
    const pacer = new HostPacer(timer, 1000);
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      await pacer.wait("example.com");
      times.push(timer.now);
    }
    expect(times).toEqual([0, 1000, 2000]);
  });

  it("does not wait when enough time has already passed", async () => {
    const timer = new FakeTimer();
    const pacer = new HostPacer(timer, 1000);
    await pacer.wait("example.com");
    timer.now = 5000;
    await pacer.wait("example.com");
    expect(timer.sleeps).toEqual([]);
  });

  it("only waits the remainder of the interval", async () => {
    const timer = new FakeTimer();
    const pacer = new HostPacer(timer, 1000);
    await pacer.wait("example.com");
    timer.now = 400;
    await pacer.wait("example.com");
    expect(timer.sleeps).toEqual([600]);
  });

  it("queues concurrent callers in arrival order", async () => {
    const timer = new FakeTimer();
    const pacer = new HostPacer(timer, 1000);
    const done: number[] = [];
    await Promise.all(
      [1, 2, 3].map(async (n) => {
        await pacer.wait("a.com");
        done.push(n);
      }),
    );
    expect(done).toEqual([1, 2, 3]);
    // The fake clock advances on each sleep, so the third caller waits the remaining 1000 ms.
    expect(timer.now).toBe(2000);
  });

  it("keeps hosts independent", async () => {
    const timer = new FakeTimer();
    const pacer = new HostPacer(timer, 1000);
    await pacer.wait("a.com");
    await pacer.wait("b.com");
    expect(timer.sleeps).toEqual([]);
  });
});

describe("systemTimer", () => {
  it("sleeps and aborts a deadline with a TimeoutError on the real clock", async () => {
    const signal = systemTimer.deadline(5);
    expect(signal.aborted).toBe(false);
    await systemTimer.sleep(30);
    expect(signal.aborted).toBe(true);
    expect((signal.reason as Error).name).toBe("TimeoutError");
    expect(systemTimer.nowMs()).toBeGreaterThan(0);
  });

  it("accepts a fractional or tiny deadline (remaining time is measured with performance.now)", () => {
    expect(() => systemTimer.deadline(9995.722875)).not.toThrow();
    expect(() => systemTimer.deadline(0.2)).not.toThrow();
  });
});
