import { describe, expect, it } from "vitest";

import type { Check } from "./check.js";
import { runCheck, runChecks } from "./check.js";
import { err, ok } from "./result.js";
import { makeFinding, makePorts, snapshot } from "./test-helpers.js";

const checkWith = (run: Check["run"]): Check => ({
  id: "security/hsts",
  area: "security",
  title: "HSTS header",
  run,
});

describe("runCheck", () => {
  it("returns the findings of a successful check", async () => {
    const finding = makeFinding({ id: "security/hsts", area: "security" });
    const findings = await runCheck(
      checkWith(() => Promise.resolve(ok([finding]))),
      snapshot,
      makePorts(),
    );
    expect(findings).toEqual([finding]);
  });

  it.each([
    [{ kind: "timeout", afterMs: 5000 } as const, "Timed out after 5000 ms"],
    [{ kind: "network", message: "ECONNRESET" } as const, "Network error: ECONNRESET"],
    [{ kind: "unavailable", message: "quota" } as const, "Unavailable: quota"],
    [{ kind: "check-failed", checkId: "x", message: "no html" } as const, "no html"],
    [{ kind: "invalid-url", reason: "bad" } as const, "Invalid URL: bad"],
    [{ kind: "blocked", reason: "private address" } as const, "Blocked: private address"],
  ])("turns an error result (%o) into a not-checked finding", async (error, evidence) => {
    const ports = makePorts();
    const [finding, ...rest] = await runCheck(
      checkWith(() => Promise.resolve(err(error))),
      snapshot,
      ports,
    );
    expect(rest).toHaveLength(0);
    expect(finding).toMatchObject({
      id: "security/hsts",
      area: "security",
      status: "not-checked",
      severity: "info",
      title: "HSTS header",
      evidence,
    });
    expect(ports.logger.entries).toEqual([{ level: "warn", message: "check returned an error" }]);
  });

  it("turns a thrown exception into a not-checked finding instead of crashing", async () => {
    const ports = makePorts();
    const findings = await runCheck(
      checkWith(() => Promise.reject(new Error("boom"))),
      snapshot,
      ports,
    );
    expect(findings[0]?.status).toBe("not-checked");
    expect(findings[0]?.evidence).toBe("Unexpected error: boom");
    expect(ports.logger.entries[0]?.level).toBe("error");
  });

  it("handles non-Error throws", async () => {
    const findings = await runCheck(
      checkWith(() => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- simulating a misbehaving plugin
        throw "plain string";
      }),
      snapshot,
      makePorts(),
    );
    expect(findings[0]?.evidence).toBe("Unexpected error: plain string");
  });
});

describe("runChecks", () => {
  it("runs every check, in order, and keeps going after a failure", async () => {
    const calls: string[] = [];
    const a: Check = {
      id: "seo/title",
      area: "seo",
      title: "Title",
      run: () => {
        calls.push("a");
        return Promise.reject(new Error("broken"));
      },
    };
    const b: Check = {
      id: "seo/h1",
      area: "seo",
      title: "H1",
      run: () => {
        calls.push("b");
        return Promise.resolve(ok([makeFinding({ id: "seo/h1", status: "passed" })]));
      },
    };
    const findings = await runChecks([a, b], snapshot, makePorts());
    expect(calls).toEqual(["a", "b"]);
    expect(findings.map((f) => [f.id, f.status])).toEqual([
      ["seo/title", "not-checked"],
      ["seo/h1", "passed"],
    ]);
  });
});
