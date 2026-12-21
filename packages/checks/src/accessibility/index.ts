import type { Check } from "@raio-x-site/core";

import { accessibilityCheck } from "./audit.js";

/** One check that reads the audit of the optional browser (axe-core, once per page and device). */
export const ACCESSIBILITY_CHECKS: readonly Check[] = [accessibilityCheck];
