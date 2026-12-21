import type { Check } from "@raio-x-site/core";

import { ACCESSIBILITY_CHECKS } from "./accessibility/index.js";
import { FRONT_CHECKS } from "./front/index.js";
import { LINKS_CHECKS } from "./links/index.js";
import { MOBILE_CHECKS } from "./mobile/index.js";
import { PERFORMANCE_CHECKS } from "./performance/index.js";
import { PRIVACY_CHECKS } from "./privacy/index.js";
import { SALES_CHECKS } from "./sales/index.js";
import { SECURITY_CHECKS } from "./security/index.js";
import { SEO_CHECKS } from "./seo/index.js";
import { TECH_STACK_CHECKS } from "./tech-stack/index.js";

/** Every check of this phase, in report order. */
export const ALL_CHECKS: readonly Check[] = [
  ...PERFORMANCE_CHECKS,
  ...SEO_CHECKS,
  ...SECURITY_CHECKS,
  ...LINKS_CHECKS,
  ...FRONT_CHECKS,
  ...MOBILE_CHECKS,
  ...ACCESSIBILITY_CHECKS,
  ...PRIVACY_CHECKS,
  ...SALES_CHECKS,
  ...TECH_STACK_CHECKS,
];
