import type { Check } from "@raio-x-site/core";

import { certificateCheck } from "./certificate.js";
import { cookiesCheck } from "./cookies.js";
import { cspCheck } from "./csp.js";
import { domainExpiryCheck } from "./domain-expiry.js";
import { emailAuthCheck } from "./email-auth.js";
import { formsCheck } from "./forms.js";
import { frameProtectionCheck } from "./frame-protection.js";
import { hstsCheck } from "./hsts.js";
import { httpsCheck } from "./https.js";
import { mixedContentCheck } from "./mixed-content.js";
import { serverVersionCheck } from "./server-version.js";
import {
  contentTypeOptionsCheck,
  permissionsPolicyCheck,
  referrerPolicyCheck,
} from "./simple-headers.js";

/** Every visible-security check, in report order. Public data only: headers, TLS, DNS, RDAP, HTML. */
export const SECURITY_CHECKS: readonly Check[] = [
  httpsCheck,
  certificateCheck,
  hstsCheck,
  cspCheck,
  frameProtectionCheck,
  contentTypeOptionsCheck,
  referrerPolicyCheck,
  permissionsPolicyCheck,
  serverVersionCheck,
  cookiesCheck,
  formsCheck,
  mixedContentCheck,
  emailAuthCheck,
  domainExpiryCheck,
];
