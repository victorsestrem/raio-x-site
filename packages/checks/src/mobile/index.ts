import type { Check } from "@raio-x-site/core";

import { ctaBelowFoldCheck } from "./cta-below-fold.js";
import { horizontalScrollCheck } from "./horizontal-scroll.js";
import { intrusivePopupCheck } from "./intrusive-popup.js";
import { mobileMenuCheck } from "./mobile-menu.js";
import { smallTextCheck } from "./small-text.js";
import { tapTargetsCheck } from "./tap-targets.js";

/**
 * Every mobile check, in report order. They read `snapshot.browser` (layout measured right after
 * load, without clicking) and never open a browser themselves.
 */
export const MOBILE_CHECKS: readonly Check[] = [
  horizontalScrollCheck,
  intrusivePopupCheck,
  mobileMenuCheck,
  tapTargetsCheck,
  smallTextCheck,
  ctaBelowFoldCheck,
];
