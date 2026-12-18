export { AREAS, type Area } from "./area.js";
export { describeError, notCheckedFinding, runCheck, runChecks, type Check } from "./check.js";
export type { Finding, FindingStatus } from "./finding.js";
export type {
  AddressGuard,
  BrowserPage,
  Clock,
  DnsResolver,
  HttpClient,
  HttpRequest,
  HttpResponse,
  Logger,
  MxRecord,
  Ports,
  Viewport,
} from "./ports.js";
export { buildReport, type BuildReportInput, type Report } from "./report.js";
export { err, ok, type DomainError, type Result } from "./result.js";
export { scoreArea, SEVERITY_PENALTY, type AreaScore } from "./score.js";
export { SEVERITIES, severityRank, type Severity } from "./severity.js";
export type { PageSnapshot, SiteSnapshot } from "./snapshot.js";
export { parseTargetUrl, type TargetUrl } from "./target-url.js";
