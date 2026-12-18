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
  TlsCertificate,
  TlsInspector,
  Viewport,
} from "./ports.js";
export {
  buildReport,
  REPORT_SCHEMA_VERSION,
  type BuildReportInput,
  type Report,
} from "./report.js";
export { reportJsonSchema, reportSchema } from "./report-schema.js";
export { err, ok, type DomainError, type Result } from "./result.js";
export { scoreArea, SEVERITY_PENALTY, type AreaScore } from "./score.js";
export { SEVERITIES, severityRank, type Severity } from "./severity.js";
export type {
  CollectionFailure,
  DnsSnapshot,
  FormSnapshot,
  HeadingSnapshot,
  LinkCheckSnapshot,
  LinkKind,
  LinkResult,
  PageDocument,
  PageSnapshot,
  RdapSnapshot,
  RedirectProbe,
  ResourceKind,
  ResourceRef,
  SiteSnapshot,
  SitemapSnapshot,
  TextResource,
  TlsCertificateInfo,
  TlsSnapshot,
} from "./snapshot.js";
export { parseTargetUrl, type TargetUrl } from "./target-url.js";
export { stripControlCharacters } from "./text.js";
