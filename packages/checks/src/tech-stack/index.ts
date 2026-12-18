import type { Check } from "@raio-x-site/core";

import { cmsCheck } from "./cms.js";
import { hostingCheck } from "./hosting.js";
import { librariesCheck } from "./libraries.js";

/** "De que é feito": information only, never a score. Version-based failures are Phase 2 (OSV). */
export const TECH_STACK_CHECKS: readonly Check[] = [cmsCheck, hostingCheck, librariesCheck];
