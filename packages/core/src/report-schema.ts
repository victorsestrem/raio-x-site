import { z } from "zod";

import { AREAS } from "./area.js";
import { REPORT_SCHEMA_VERSION } from "./report.js";
import { SEVERITIES } from "./severity.js";

const count = z.number().int().nonnegative();
const score = z.number().int().min(0).max(100).nullable();

const findingSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z-]+\/[a-z0-9-]+$/)
    .describe("Stable id, `<area>/<slug>`."),
  area: z.enum(AREAS),
  severity: z.enum(SEVERITIES),
  status: z.enum(["failed", "passed", "not-checked"]),
  title: z.string(),
  evidence: z.string().describe("What was observed. Public data only."),
  whyItMatters: z.string(),
  howToFix: z.string(),
});

const areaScoreSchema = z.object({
  area: z.enum(AREAS),
  score: score.describe(
    "0–100, or null when nothing in the area, or not its main check, could be verified.",
  ),
  failed: count,
  passed: count,
  notChecked: count,
});

const screenshotSchema = z.object({
  pageUrl: z.string(),
  viewport: z.enum([
    "phone-portrait",
    "phone-landscape",
    "tablet-portrait",
    "tablet-landscape",
    "laptop",
    "desktop",
  ]),
  width: count,
  height: count,
  engine: z.enum(["chromium", "webkit"]),
  engineNote: z.string().nullable(),
  path: z.string().describe("PNG file, relative to the report file. Never the image itself."),
});

/** The JSON a `Report` serializes to (`raio-x-site <url> --json`). */
export const reportSchema = z
  .object({
    schemaVersion: z.literal(REPORT_SCHEMA_VERSION),
    targetUrl: z.string(),
    pagesAnalyzed: z.array(z.string()),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime(),
    durationMs: count,
    overallScore: score,
    areas: z.array(areaScoreSchema),
    findings: z.array(findingSchema),
    partial: z.boolean().describe("True when at least one finding is not-checked."),
    screenshots: z
      .array(screenshotSchema)
      .describe("Prints in six screen sizes, when a browser ran (CLI with --full)."),
  })
  .meta({
    title: "Raio-X do Site report",
    description:
      "Website check-up report produced by Raio-X do Site (https://github.com/victorsestrem/raio-x-site).",
  });

/** JSON Schema (draft 2020-12) of the report, generated from `reportSchema`. */
export const reportJsonSchema = (): Record<string, unknown> => z.toJSONSchema(reportSchema);
