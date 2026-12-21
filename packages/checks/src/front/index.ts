import type { Check } from "@raio-x-site/core";

import { consoleErrorsCheck } from "./console-errors.js";
import { duplicateIdsCheck } from "./duplicate-ids.js";
import { exposedKeysCheck } from "./exposed-keys.js";
import { htmlCommentsCheck } from "./html-comments.js";
import { vulnerableLibrariesCheck } from "./vulnerable-libraries.js";

/**
 * Every front-end check, in report order. Console errors need the browser; the others read the
 * HTML (and, with the browser, the JavaScript files the page loaded). Vulnerable libraries asks
 * the optional `VulnerabilityDb` port.
 */
export const FRONT_CHECKS: readonly Check[] = [
  exposedKeysCheck,
  vulnerableLibrariesCheck,
  consoleErrorsCheck,
  duplicateIdsCheck,
  htmlCommentsCheck,
];
