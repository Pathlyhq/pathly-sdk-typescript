/**
 * Typed payloads exchanged with the Pathly `/v1` API.
 *
 * Field names match the JSON wire format (camelCase) so responses map 1:1.
 */

export interface Scenario {
  id: string;
  name: string;
  type: string;
  url?: string | null;
  enabled?: boolean | null;
  intervalSec?: number | null;
  method?: string | null;
  expectedStatus?: number | null;
  maxLatencyMs?: number | null;
  expectText?: string | null;
  runbook?: string | null;
  cron?: string | null;
  lastStatus?: string | null;
  regions?: string[];
  tags?: string[];
  folder?: string | null;
  severity?: string | null;
  mutedUntil?: string | null;
  scenarioFingerprint?: string | null;
  createdAt?: string | null;
  /** Space the scenario is filed in, `null` when it belongs to no Space. */
  spaceId?: string | null;
}

/** Journey tree accepted on write. The API never returns the steps on read. */
export interface ScenarioAst {
  steps?: ScenarioStep[];
  headers?: Record<string, string>;
  clickDelayMs?: number;
  viewport?: string;
  locale?: string;
  timezone?: string;
  basicAuth?: { username: string; password: string };
}

export interface ScenarioStep {
  op: string;
  url?: string;
  selector?: string;
  value?: string;
  text?: string;
  ms?: number;
  timeoutMs?: number;
  includes?: string;
  file?: string;
  newTab?: boolean;
  href?: string;
  urlIncludes?: string;
  ignoreCase?: boolean;
  /** Boolean on `assert_text`, string on `assert_url`. */
  regex?: boolean | string;
  path?: string;
  ignoreHash?: boolean;
  ignoreQuery?: boolean;
  key?: string;
  status?: number;
  retryTimes?: number;
  currency?: string;
  min?: number;
  max?: number;
  /** Number on `assert_amount`, string on `assert_json_path`. */
  equals?: number | string;
  name?: string;
  username?: string;
  password?: string;
}

export interface ScenarioInput {
  name?: string;
  type?: string;
  url?: string;
  intervalSec?: number;
  method?: string;
  expectedStatus?: number;
  maxLatencyMs?: number;
  expectText?: string;
  regions?: string[];
  tags?: string[];
  folder?: string;
  severity?: string;
  runbook?: string;
  cron?: string;
  enabled?: boolean;
  scenario?: ScenarioAst;
  httpChain?: Array<Record<string, unknown>>;
  /** File the scenario in a Space. On update, `null` takes it out of its Space. */
  spaceId?: string | null;
}

/** Filters for `listScenarios`. */
export interface ListScenariosOptions {
  /** Only the scenarios of this Space (`space_id` query parameter). */
  spaceId?: string;
}

/** Answer of `POST /v1/scenarios/{id}/run`. */
export interface RunTrigger {
  ok: boolean;
  queued: boolean;
  /** Queued job, `null` when the API could not read it back. */
  jobId: string | null;
}

/**
 * One execution. The API returns the run row as stored, in snake_case; the
 * fields below are the stable ones, other columns may appear.
 */
export interface Run {
  id: string;
  monitor_id: string;
  status: string;
  latency_ms?: number | null;
  message?: string | null;
  probe_region?: string | null;
  triage_verdict?: string | null;
  triage_reason?: string | null;
  in_maintenance?: boolean | null;
  created_at?: string | null;
  monitor_name?: string | null;
  /** Signed link to the failed step screenshot (15 minutes), on `getRun` only. */
  screenshotUrl?: string | null;
  screenshotExpiresAt?: string | null;
  [column: string]: unknown;
}

/** Filters for `listRuns`. */
export interface ListRunsOptions {
  /** Only the runs of this scenario. Required with a Space key. */
  scenarioId?: string;
}

/** One incident, in the snake_case of the API. Other columns may appear. */
export interface Incident {
  id: string;
  monitor_id: string;
  status: "open" | "resolved" | string;
  title?: string | null;
  opened_at?: string | null;
  resolved_at?: string | null;
  postmortem?: string | null;
  monitor_name?: string | null;
  assignee_email?: string | null;
  assignee_name?: string | null;
  [column: string]: unknown;
}

/** Fields of `PATCH /v1/incidents/{id}`; send at least one. */
export interface IncidentUpdate {
  status?: "open" | "resolved";
  postmortem?: string;
  publicPostmortem?: boolean;
}

/** Organization member, read only. */
export interface Member {
  id: string;
  email: string;
  name?: string | null;
  role: string;
}

/** Measured SLA objective (`GET /v1/sla`). */
export interface SlaStatus {
  id: string;
  monitorId: string | null;
  monitorName: string | null;
  spaceId: string | null;
  spaceName: string | null;
  name: string;
  objectivePct: number;
  windowDays: number;
  excludeMaintenance: boolean;
  warnAtBudgetRatio: number;
  enabled: boolean;
  /** Uptime, error budget and state computed by the API. */
  status: Record<string, unknown>;
}

/** Organization settings. Only the fields the API exposes. */
export interface Settings {
  alertEmail?: string | null;
  alertEmails?: string[] | null;
  alertOnRecovery?: boolean | null;
  escalationAfterFails?: number | null;
  escalationEmail?: string | null;
  weeklyDigestEmail?: string | null;
  weeklyDigestEnabled?: boolean | null;
  statusSlug?: string | null;
  statusPublic?: boolean | null;
  timezone?: string | null;
  sslWarnDays?: number[] | null;
  domainWarnDays?: number[] | null;
  triageEnabled?: boolean | null;
  triageConfirmEnabled?: boolean | null;
  triageLatencyFactor?: number | null;
  hasSlackWebhook?: boolean | null;
  hasTeamsWebhook?: boolean | null;
  hasDiscordWebhook?: boolean | null;
  hasPagerduty?: boolean | null;
  hasOpsgenie?: boolean | null;
  hasDatadog?: boolean | null;
  hasSentry?: boolean | null;
}

/** Writable settings (`PATCH /v1/settings`). */
export interface SettingsUpdate {
  alertEmail?: string | null;
  alertEmails?: string[];
  alertOnRecovery?: boolean;
  escalationAfterFails?: number;
  escalationEmail?: string | null;
  weeklyDigestEmail?: string | null;
  weeklyDigestEnabled?: boolean;
  statusSlug?: string | null;
  statusPublic?: boolean;
  timezone?: string;
  sslWarnDays?: number[];
  domainWarnDays?: number[];
  triageEnabled?: boolean;
  triageConfirmEnabled?: boolean;
  triageLatencyFactor?: number;
}

export type SpaceKind = "client" | "site" | "application";

/** A Space groups the scenarios of one client, site or application. */
export interface Space {
  id: string;
  name: string;
  slug?: string | null;
  kind?: SpaceKind | string | null;
  brandName?: string | null;
  brandColor?: string | null;
  brandLogoUrl?: string | null;
  brandFooter?: string | null;
  statusPublic?: boolean | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  /** Number of scenarios, on `listSpaces` only. */
  sites?: number;
  /** Scenarios filed in the Space, on `getSpace` only. */
  scenarioIds?: string[];
}

export interface SpaceInput {
  name?: string;
  kind?: SpaceKind;
}

/** Answer of `GET /v1/spaces`: the Spaces and the plan limit. */
export interface SpaceList {
  items: Space[];
  maxSpaces?: number | null;
}

/** Public status page of the organization or of a Space. */
export interface StatusPage {
  id: string;
  kind: "organization" | "space" | string;
  spaceId?: string | null;
  name?: string | null;
  slug: string;
  public: boolean;
  url?: string | null;
  badgeUrl?: string | null;
}

export interface StatusPageInput {
  /** Space of the page; omit for the organization page. */
  spaceId?: string;
  slug?: string;
  public?: boolean;
}

export interface StatusPageUpdate {
  public?: boolean;
  slug?: string;
}

/** Used and allowed count for one quota (`limit` is `null` when unlimited). */
export interface Quota {
  used: number;
  limit: number | null;
  remaining: number | null;
  [field: string]: unknown;
}

/** Organization, plan and quotas (`GET /v1/account`). */
export interface Account {
  organization: { id: string; name: string };
  /** The Space of a Space key, `null` otherwise. */
  space: { id: string; name: string } | null;
  plan: { id: string; name: string; priceMonthlyEur?: number | null };
  quotas: Record<string, Quota | null>;
  billingUrl?: string | null;
}

export interface MaintenanceWindow {
  id: string;
  monitorId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  reason?: string | null;
  weekday?: number | null;
  startMinute?: number | null;
  durationMin?: number | null;
}

export interface MaintenanceWindowInput {
  monitorId?: string;
  startsAt?: string;
  endsAt?: string;
  reason?: string;
  weekday?: number;
  startMinute?: number;
  durationMin?: number;
}

export interface Webhook {
  id: string;
  events?: string[];
  enabled?: boolean | null;
  hasSecret?: boolean | null;
  urlFingerprint?: string | null;
  createdAt?: string | null;
  /** Present only on create. */
  secret?: string | null;
}

export interface WebhookInput {
  url: string;
  events?: string[];
}

export interface SlaTarget {
  id: string;
  monitorId?: string | null;
  name?: string | null;
  objectivePct?: number | null;
  windowDays?: number | null;
  excludeMaintenance?: boolean | null;
  warnAtBudgetRatio?: number | null;
  enabled?: boolean | null;
}

export interface SlaTargetInput {
  objectivePct: number;
  windowDays: number;
  monitorId?: string;
  name?: string;
  excludeMaintenance?: boolean;
  warnAtBudgetRatio?: number;
  enabled?: boolean;
}

export interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}

/** Drop keys whose value is `undefined` so the API keeps existing fields. */
export function omitUndefined(
  input: object,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}
