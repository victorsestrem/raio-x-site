export { AREAS, type Area } from "./area.js";
export { describeError, notCheckedFinding, runCheck, runChecks, type Check } from "./check.js";
export type { Finding, FindingStatus } from "./finding.js";
export type {
  AccessibilityAudit,
  AccessibilityImpact,
  AccessibilityRuleResult,
  AddressGuard,
  BrowserConsoleEntry,
  BrowserCookie,
  BrowserEngine,
  BrowserPage,
  BrowserRequestRecord,
  BrowserScript,
  BrowserVisit,
  BrowserVisitRequest,
  Clock,
  CookieNotice,
  DnsResolver,
  HttpClient,
  HttpRequest,
  HttpResponse,
  LayoutMeasures,
  Logger,
  MxRecord,
  NoticeButton,
  Ports,
  PublicVulnerability,
  ScreenshotStore,
  SmallTextMeasure,
  TapTargetMeasure,
  TlsCertificate,
  TlsInspector,
  Viewport,
  VulnerabilityDb,
  VulnerablePackage,
} from "./ports.js";
export {
  buildReport,
  REPORT_SCHEMA_VERSION,
  type BuildReportInput,
  type Report,
  type ScreenshotRef,
} from "./report.js";
export { reportJsonSchema, reportSchema } from "./report-schema.js";
export { err, ok, type DomainError, type Result } from "./result.js";
export {
  AREA_ANCHOR,
  OUT_OF_OVERALL,
  scoreArea,
  SEVERITY_PENALTY,
  type AreaScore,
} from "./score.js";
export { SEVERITIES, severityRank, type Severity } from "./severity.js";
export type {
  BrowserSnapshot,
  BrowserVisitSnapshot,
  CollectionFailure,
  DnsSnapshot,
  FormSnapshot,
  HeadingSnapshot,
  LinkCheckSnapshot,
  LinkKind,
  LinkResult,
  LinkText,
  PageDocument,
  PageSnapshot,
  RdapSnapshot,
  RedirectProbe,
  ResourceKind,
  ResourceRef,
  SalesSignals,
  SiteSnapshot,
  SitemapSnapshot,
  TextResource,
  TlsCertificateInfo,
  TlsSnapshot,
  ViewportId,
} from "./snapshot.js";
export { parseTargetUrl, type TargetUrl } from "./target-url.js";
export { KEY_FORMATS, maskKey, maskKeys, type KeyFormat } from "./keys.js";
export { stripControlCharacters } from "./text.js";
