/** How bad a finding is, from worst to harmless. Order matters: it is used for sorting. */
export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export type Severity = (typeof SEVERITIES)[number];

/** Lower rank = more severe. Useful to sort findings worst-first. */
export const severityRank = (severity: Severity): number => SEVERITIES.indexOf(severity);
