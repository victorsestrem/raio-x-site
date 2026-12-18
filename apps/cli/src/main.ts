import { readFileSync } from "node:fs";

import {
  describeError,
  parseTargetUrl,
  stripControlCharacters,
  type Ports,
} from "@raio-x-site/core";

import { analyze } from "./analyze.js";
import { parseCliArgs, USAGE } from "./args.js";
import { createNodePorts } from "./node-ports.js";
import { formatSummary } from "./summary.js";

export const EXIT_OK = 0;
export const EXIT_CRITICAL = 1;
export const EXIT_ERROR = 2;

export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

export interface CliDeps {
  /** Builds the ports. Defaults to the real Node.js adapters. */
  readonly createPorts?: (io: CliIo, version: string) => Ports;
}

export const readVersion = (): string => {
  const raw: unknown = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  return typeof raw === "object" &&
    raw !== null &&
    "version" in raw &&
    typeof raw.version === "string"
    ? raw.version
    : "0.0.0";
};

/** Characters JSON.stringify leaves raw that a terminal may act on: DEL, C1 controls, bidi, separators. */
const TERMINAL_UNSAFE = /[\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * JSON output stays lossless (it is for machines) but safe to print: characters a terminal could
 * act on are written as `\uXXXX` escapes, which parse back to the same string.
 */
export const terminalSafeJson = (value: unknown): string =>
  JSON.stringify(value, null, 2).replace(
    TERMINAL_UNSAFE,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

const defaultPorts = (io: CliIo, version: string): Ports =>
  createNodePorts({ version, stderr: io.stderr });

/**
 * The whole CLI as a function: arguments in, exit code out. `bin.ts` only wires it to the process.
 * A bug that throws must never look like "critical finding" (exit 1): it is an error (exit 2).
 */
export const run = async (
  argv: readonly string[],
  io: CliIo,
  deps: CliDeps = {},
): Promise<number> => {
  // Error text can quote the site (a redirect target, a header): stderr never prints it raw.
  const safeIo: CliIo = {
    stdout: io.stdout,
    stderr: (text) => {
      io.stderr(stripControlCharacters(text));
    },
  };
  try {
    return await runUnsafe(argv, safeIo, deps);
  } catch (thrown: unknown) {
    const message = thrown instanceof Error ? thrown.message : String(thrown);
    safeIo.stderr(`Erro inesperado: ${message}\n`);
    return EXIT_ERROR;
  }
};

const runUnsafe = async (argv: readonly string[], io: CliIo, deps: CliDeps): Promise<number> => {
  const args = parseCliArgs(argv);
  const version = readVersion();
  switch (args.kind) {
    case "help":
      io.stdout(USAGE);
      return EXIT_OK;
    case "version":
      io.stdout(`${version}\n`);
      return EXIT_OK;
    case "error":
      io.stderr(`${args.message}\n\n${USAGE}`);
      return EXIT_ERROR;
    case "run":
      break;
  }

  const target = parseTargetUrl(args.options.url);
  if (!target.ok) {
    io.stderr(`Endereço inválido: ${describeError(target.error)}\n`);
    return EXIT_ERROR;
  }

  const ports = (deps.createPorts ?? defaultPorts)(io, version);
  const analysis = await analyze(target.value, ports, {
    maxPages: args.options.maxPages,
    timeoutMs: args.options.timeoutMs,
  });
  if (!analysis.ok) {
    io.stderr(`Não foi possível analisar o site. ${describeError(analysis.error)}\n`);
    return EXIT_ERROR;
  }

  const { report } = analysis.value;
  io.stdout(args.options.json ? `${terminalSafeJson(report)}\n` : formatSummary(report));
  const critical = report.findings.some((f) => f.status === "failed" && f.severity === "critical");
  return critical ? EXIT_CRITICAL : EXIT_OK;
};
