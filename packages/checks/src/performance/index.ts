import type { Check } from "@raio-x-site/core";

import { AUDIT_CHECKS } from "./audits.js";
import { fieldDataCheck } from "./field-data.js";
import { labVitalsCheck } from "./lab-metrics.js";
import { labScoreCheck } from "./lab-score.js";

export { NEEDS_KEY } from "./shared.js";

/** Velocidade: what PageSpeed measured in its lab, then what real visitors saw. */
export const PERFORMANCE_CHECKS: readonly Check[] = [
  labScoreCheck,
  labVitalsCheck,
  ...AUDIT_CHECKS,
  fieldDataCheck,
];
