import type { Check } from "@raio-x-site/core";

import { externalBrokenCheck } from "./external-broken.js";
import { internalBrokenCheck } from "./internal-broken.js";
import { pagesNotFoundCheck } from "./pages-not-found.js";
import { redirectChainsCheck } from "./redirect-chains.js";
import { resourcesBrokenCheck } from "./resources-broken.js";

/** Every links check, in report order. They read `snapshot.links`, filled by `checkLinksBatch`. */
export const LINKS_CHECKS: readonly Check[] = [
  internalBrokenCheck,
  pagesNotFoundCheck,
  resourcesBrokenCheck,
  externalBrokenCheck,
  redirectChainsCheck,
];
