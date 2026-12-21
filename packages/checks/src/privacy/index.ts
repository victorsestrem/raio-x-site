import type { Check } from "@raio-x-site/core";

import { beforeConsentCheck } from "./before-consent.js";
import { cookieNoticeCheck } from "./cookie-notice.js";
import { policyLinkCheck } from "./policy-link.js";

/**
 * Every privacy (LGPD) check, in report order. The first two need the browser, which opens the page
 * and touches nothing; the policy link is read from the HTML.
 */
export const PRIVACY_CHECKS: readonly Check[] = [
  beforeConsentCheck,
  cookieNoticeCheck,
  policyLinkCheck,
];
