import { parseArgs } from "node:util";

import { MAX_PAGES_LIMIT } from "@raio-x-site/collector";
import { z } from "zod";

export interface CliOptions {
  readonly url: string;
  readonly json: boolean;
  readonly maxPages: number;
  readonly timeoutMs: number;
}

export type ParsedArgs =
  | { readonly kind: "run"; readonly options: CliOptions }
  | { readonly kind: "help" }
  | { readonly kind: "version" }
  | { readonly kind: "error"; readonly message: string };

export const USAGE = `Uso: raio-x-site <endereço> [opções]

Analisa um site usando só o que qualquer visitante vê (SEO, por enquanto).

Opções:
  --json             imprime o relatório completo em JSON
  --max-pages <n>    quantas páginas ler, a inicial incluída (1 a ${String(MAX_PAGES_LIMIT)}, padrão ${String(MAX_PAGES_LIMIT)})
  --timeout <seg>    prazo de cada pedido, em segundos (1 a 60, padrão 10)
  -h, --help         mostra esta ajuda
  -v, --version      mostra a versão

Saída: 0 sem problema crítico · 1 achou problema crítico · 2 erro (endereço inválido, site fora do ar…)

Exemplo:
  raio-x-site exemplo.com.br
`;

const optionsSchema = z.object({
  url: z.string(),
  json: z.boolean(),
  maxPages: z.coerce
    .number({ error: "--max-pages precisa ser um número" })
    .int("--max-pages precisa ser um número inteiro")
    .min(1, "--max-pages vai de 1 a 15")
    .max(MAX_PAGES_LIMIT, "--max-pages vai de 1 a 15"),
  timeoutSeconds: z.coerce
    .number({ error: "--timeout precisa ser um número" })
    .min(1, "--timeout vai de 1 a 60 segundos")
    .max(60, "--timeout vai de 1 a 60 segundos"),
});

/** Validates the command line at the edge; nothing past this point sees raw arguments. */
export const parseCliArgs = (argv: readonly string[]): ParsedArgs => {
  let parsed: ReturnType<typeof parseRaw>;
  try {
    parsed = parseRaw(argv);
  } catch (thrown: unknown) {
    return { kind: "error", message: thrown instanceof Error ? thrown.message : String(thrown) };
  }
  const { values, positionals } = parsed;
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };
  if (positionals.length !== 1) {
    return {
      kind: "error",
      message: positionals.length === 0 ? "Falta o endereço do site." : "Passe um endereço só.",
    };
  }

  const checked = optionsSchema.safeParse({
    url: positionals[0],
    json: values.json,
    maxPages: values["max-pages"] ?? MAX_PAGES_LIMIT,
    timeoutSeconds: values.timeout ?? 10,
  });
  if (!checked.success) {
    return { kind: "error", message: checked.error.issues[0]?.message ?? "Opção inválida." };
  }
  const { url, json, maxPages, timeoutSeconds } = checked.data;
  return {
    kind: "run",
    options: { url, json, maxPages, timeoutMs: Math.round(timeoutSeconds * 1000) },
  };
};

const parseRaw = (argv: readonly string[]) =>
  parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean", default: false },
      "max-pages": { type: "string" },
      timeout: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
