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
  try {
    return await runUnsafe(argv, io, deps);
  } catch (thrown: unknown) {
    const message = thrown instanceof Error ? thrown.message : String(thrown);
    io.stderr(`Erro inesperado: ${stripControlCharacters(message)}\n`);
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
  io.stdout(args.options.json ? `${JSON.stringify(report, null, 2)}\n` : formatSummary(report));
  const critical = report.findings.some((f) => f.status === "failed" && f.severity === "critical");
  return critical ? EXIT_CRITICAL : EXIT_OK;
};
