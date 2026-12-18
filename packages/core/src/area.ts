/** The report sections. Each area gets its own 0–100 score. */
export const AREAS = [
  "performance",
  "seo",
  "links",
  "frontend-errors",
  "security",
  "mobile-ui",
  "accessibility",
  "sales",
  "privacy",
  "tech-stack",
] as const;

export type Area = (typeof AREAS)[number];
