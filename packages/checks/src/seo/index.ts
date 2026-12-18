import type { Check } from "@raio-x-site/core";

import { canonicalCheck } from "./canonical.js";
import { duplicatesCheck } from "./duplicates.js";
import { faviconCheck } from "./favicon.js";
import { headingsCheck } from "./headings.js";
import { htmlLangCheck } from "./html-lang.js";
import { httpsAndWwwCheck } from "./https-and-www.js";
import { metaDescriptionCheck } from "./meta-description.js";
import { noindexCheck } from "./noindex.js";
import { robotsTxtCheck } from "./robots-txt.js";
import { sitemapCheck } from "./sitemap.js";
import { socialPreviewCheck } from "./social-preview.js";
import { structuredDataCheck } from "./structured-data.js";
import { titleCheck } from "./title.js";

/** Every SEO check, in report order. Adding a check = one file + one line here. */
export const SEO_CHECKS: readonly Check[] = [
  noindexCheck,
  titleCheck,
  metaDescriptionCheck,
  headingsCheck,
  htmlLangCheck,
  canonicalCheck,
  robotsTxtCheck,
  sitemapCheck,
  httpsAndWwwCheck,
  socialPreviewCheck,
  faviconCheck,
  structuredDataCheck,
  duplicatesCheck,
];
