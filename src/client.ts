/**
 * HTTP client for the Pathly public `/v1` API.
 *
 * Hand-written so creates stay idempotent, `Retry-After` is honoured, and a
 * missing resource (404) stays distinct from a transport failure.
 */

import { APIError, parseApiError } from "./errors.js";
import type {
  Account,
  Incident,
  IncidentUpdate,
  ListRunsOptions,
  ListScenariosOptions,
  MaintenanceWindow,
  MaintenanceWindowInput,
  Member,
  Run,
  RunTrigger,
  Scenario,
  ScenarioInput,
  Settings,
  SettingsUpdate,
  SlaStatus,
  SlaTarget,
  SlaTargetInput,
  Space,
  SpaceInput,
  SpaceList,
  StatusPage,
  StatusPageInput,
  StatusPageUpdate,
  Webhook,
  WebhookInput,
} from "./types.js";
import { omitUndefined } from "./types.js";
import { DEFAULT_USER_AGENT } from "./version.js";

export const DEFAULT_BASE_URL = "https://api.pathlyhq.com";
export const MAX_ATTEMPTS = 4;
export const MAX_RETRY_WAIT_MS = 90_000;
export const PAGE_SIZE = 200;
export const MAX_PAGES = 200;

export type FetchFn = typeof fetch;
export type SleepFn = (ms: number) => Promise<void>;

export interface ClientOptions {
  /** API token. Defaults to `PATHLY_API_TOKEN`. Never logged. */
  token?: string;
  /** API base URL. Defaults to `PATHLY_API_URL` or production. */
  baseUrl?: string;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
  userAgent?: string;
  /** Injectable `fetch` for tests or a corporate proxy. */
  fetch?: FetchFn;
  /** Injectable sleep between retries (defaults to real wait). */
  sleep?: SleepFn;
}

interface RequestOptions {
  body?: unknown;
  idempotencyKey?: string;
  expectJson?: boolean;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `sdk-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function esc(value: string): string {
  return encodeURIComponent(value);
}

function backoffMs(attempt: number): number {
  return attempt * 500;
}

function waitForMs(headers: Headers, attempt: number): number {
  const raw = headers.get("Retry-After");
  if (raw) {
    const secs = Number.parseFloat(raw.trim());
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(secs * 1000, MAX_RETRY_WAIT_MS);
    }
  }
  return backoffMs(attempt);
}

/**
 * Thread-safe client. The token is never logged.
 */
export class Client {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly userAgent: string;
  private readonly token: string;
  private readonly fetchFn: FetchFn;
  private readonly sleep: SleepFn;

  constructor(options: ClientOptions = {}) {
    const resolved = (options.token ?? process.env.PATHLY_API_TOKEN ?? "").trim();
    if (!resolved) {
      throw new Error(
        "PATHLY_API_TOKEN is required. Export it, or pass token to Client().",
      );
    }

    let url = (options.baseUrl ?? process.env.PATHLY_API_URL ?? "").trim();
    if (!url) {
      url = DEFAULT_BASE_URL;
    }

    this.baseUrl = url.replace(/\/+$/, "");
    this.token = resolved;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.sleep = options.sleep ?? defaultSleep;
  }

  // ------------------------------------------------------------------ HTTP

  async request<T = unknown>(
    method: string,
    path: string,
    opts: RequestOptions = {},
  ): Promise<T> {
    const expectJson = opts.expectJson !== false;
    let payload: string | undefined;
    if (opts.body !== undefined) {
      payload = JSON.stringify(opts.body);
    }

    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
      const outcome = await this.attempt<T>(
        method,
        path,
        payload,
        opts.idempotencyKey,
        expectJson,
        attempt,
        false,
      );
      if (outcome.retryMs <= 0) {
        if (outcome.error) {
          throw outcome.error;
        }
        return outcome.result as T;
      }
      await this.sleep(outcome.retryMs);
    }

    const last = await this.attempt<T>(
      method,
      path,
      payload,
      opts.idempotencyKey,
      expectJson,
      MAX_ATTEMPTS,
      true,
    );
    if (last.error) {
      throw last.error;
    }
    return last.result as T;
  }

  private async attempt<T>(
    method: string,
    path: string,
    payload: string | undefined,
    idempotencyKey: string | undefined,
    expectJson: boolean,
    attempt: number,
    last: boolean,
  ): Promise<{ retryMs: number; result?: T; error?: Error }> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      Accept: "application/json",
      "User-Agent": this.userAgent,
    };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (idempotencyKey) {
      headers["Idempotency-Key"] = idempotencyKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let res: Response;
    try {
      res = await this.fetchFn(this.baseUrl + path, {
        method,
        headers,
        body: payload,
        signal: controller.signal,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const wrapped = new APIError(
        0,
        `calling ${method} ${path}: ${reason}`,
        path,
      );
      if (last) {
        return { retryMs: 0, error: wrapped };
      }
      return { retryMs: backoffMs(attempt), error: wrapped };
    } finally {
      clearTimeout(timer);
    }

    let raw: string;
    try {
      raw = await res.text();
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const wrapped = new APIError(
        0,
        `reading the response of ${method} ${path}: ${reason}`,
        path,
      );
      if (last) {
        return { retryMs: 0, error: wrapped };
      }
      return { retryMs: backoffMs(attempt), error: wrapped };
    }

    if (res.status === 429 || res.status >= 500) {
      const failure = parseApiError(res.status, path, raw);
      if (last) {
        return { retryMs: 0, error: failure };
      }
      return { retryMs: waitForMs(res.headers, attempt), error: failure };
    }

    if (res.status >= 400) {
      return { retryMs: 0, error: parseApiError(res.status, path, raw) };
    }

    if (!expectJson || raw.length === 0) {
      return { retryMs: 0, result: undefined };
    }

    try {
      return { retryMs: 0, result: JSON.parse(raw) as T };
    } catch (err) {
      return {
        retryMs: 0,
        error: new APIError(
          res.status,
          `unreadable response from ${method} ${path}: ${String(err)}`,
          path,
        ),
      };
    }
  }

  /**
   * Verify the token. A 403 is accepted (key valid, missing `org:read`).
   */
  async ping(): Promise<void> {
    try {
      await this.request("GET", "/v1/usage");
    } catch (err) {
      if (err instanceof APIError && err.statusCode === 403) {
        return;
      }
      throw err;
    }
  }

  // -------------------------------------------------------------- Scenarios

  async createScenario(
    data: ScenarioInput,
    idempotencyKey?: string,
  ): Promise<Scenario> {
    return this.request<Scenario>("POST", "/v1/scenarios", {
      body: omitUndefined(data),
      idempotencyKey: idempotencyKey ?? newIdempotencyKey(),
    });
  }

  async getScenario(scenarioId: string): Promise<Scenario> {
    return this.request<Scenario>("GET", `/v1/scenarios/${esc(scenarioId)}`);
  }

  async updateScenario(
    scenarioId: string,
    data: ScenarioInput,
  ): Promise<Scenario> {
    return this.request<Scenario>("PATCH", `/v1/scenarios/${esc(scenarioId)}`, {
      body: omitUndefined(data),
    });
  }

  async deleteScenario(scenarioId: string): Promise<void> {
    await this.request("DELETE", `/v1/scenarios/${esc(scenarioId)}`, {
      expectJson: false,
    });
  }

  /** All scenarios, or those of one Space with `{ spaceId }`. */
  async listScenarios(options: ListScenariosOptions = {}): Promise<Scenario[]> {
    const filters: Record<string, string> = {};
    if (options.spaceId) {
      filters.space_id = options.spaceId;
    }
    return this.listPaged<Scenario>("/v1/scenarios", filters);
  }

  /** Mute or unmute. Pass `null` / omit to clear the mute. */
  async muteScenario(
    scenarioId: string,
    mutedUntil: string | null = null,
  ): Promise<void> {
    await this.request(
      "POST",
      `/v1/scenarios/${esc(scenarioId)}/mute`,
      {
        body: { mutedUntil },
        expectJson: false,
      },
    );
  }

  /** Use the last successful run as the comparison baseline of the scenario. */
  async setScenarioBaseline(
    scenarioId: string,
  ): Promise<{ ok: boolean; baselineRunId: string }> {
    return this.request("POST", `/v1/scenarios/${esc(scenarioId)}/baseline`);
  }

  // ------------------------------------------------------------------- Runs

  /** Queue a run now. Poll `listRuns({ scenarioId })` or `getRun` for the verdict. */
  async runScenario(scenarioId: string): Promise<RunTrigger> {
    return this.request<RunTrigger>(
      "POST",
      `/v1/scenarios/${esc(scenarioId)}/run`,
    );
  }

  /** Runs, most recent first, across every page. */
  async listRuns(options: ListRunsOptions = {}): Promise<Run[]> {
    const filters: Record<string, string> = {};
    if (options.scenarioId) {
      filters.scenarioId = options.scenarioId;
    }
    return this.listPaged<Run>("/v1/runs", filters);
  }

  /** One run, its verdict and, on failure, a signed screenshot link. */
  async getRun(runId: string): Promise<Run> {
    return this.request<Run>("GET", `/v1/runs/${esc(runId)}`);
  }

  // -------------------------------------------------------------- Incidents

  /** Incidents, most recent first, across every page. */
  async listIncidents(): Promise<Incident[]> {
    return this.listPaged<Incident>("/v1/incidents");
  }

  /** Resolve or reopen an incident, or write and publish its postmortem. */
  async updateIncident(
    incidentId: string,
    data: IncidentUpdate,
  ): Promise<Incident> {
    const out = await this.request<{ item: Incident }>(
      "PATCH",
      `/v1/incidents/${esc(incidentId)}`,
      { body: omitUndefined(data) },
    );
    return out.item;
  }

  // ---------------------------------------------------------------- Members

  /** Organization members (read only: invitations stay in the console). */
  async listMembers(): Promise<Member[]> {
    return this.listAll<Member>("/v1/members");
  }

  // ----------------------------------------------------------------- Spaces

  /** Active Spaces and the plan limit (`maxSpaces`). */
  async listSpaces(): Promise<SpaceList> {
    const out = await this.request<SpaceList>("GET", "/v1/spaces");
    return { items: out.items ?? [], maxSpaces: out.maxSpaces ?? null };
  }

  async createSpace(data: SpaceInput & { name: string }): Promise<Space> {
    return this.request<Space>("POST", "/v1/spaces", {
      body: omitUndefined(data),
    });
  }

  /** One Space with the ids of its scenarios (`scenarioIds`). */
  async getSpace(spaceId: string): Promise<Space> {
    return this.request<Space>("GET", `/v1/spaces/${esc(spaceId)}`);
  }

  async updateSpace(spaceId: string, data: SpaceInput): Promise<Space> {
    return this.request<Space>("PATCH", `/v1/spaces/${esc(spaceId)}`, {
      body: omitUndefined(data),
    });
  }

  /** Archive a Space. Its scenarios stay in the organization. */
  async archiveSpace(spaceId: string): Promise<void> {
    await this.request("DELETE", `/v1/spaces/${esc(spaceId)}`, {
      expectJson: false,
    });
  }

  // ----------------------------------------------------------- Status pages

  async listStatusPages(): Promise<StatusPage[]> {
    return this.listAll<StatusPage>("/v1/status-pages");
  }

  /** Create the organization page, or a Space page with `spaceId`. */
  async createStatusPage(
    data: StatusPageInput,
    idempotencyKey?: string,
  ): Promise<StatusPage> {
    return this.request<StatusPage>("POST", "/v1/status-pages", {
      body: omitUndefined(data),
      idempotencyKey: idempotencyKey ?? newIdempotencyKey(),
    });
  }

  async getStatusPage(pageId: string): Promise<StatusPage> {
    return this.request<StatusPage>("GET", `/v1/status-pages/${esc(pageId)}`);
  }

  /** Publish, unpublish or rename a status page. */
  async updateStatusPage(
    pageId: string,
    data: StatusPageUpdate,
  ): Promise<StatusPage> {
    return this.request<StatusPage>(
      "PATCH",
      `/v1/status-pages/${esc(pageId)}`,
      { body: omitUndefined(data) },
    );
  }

  // ------------------------------------------------------ Settings, account

  async getSettings(): Promise<Settings> {
    const out = await this.request<{ settings: Settings }>("GET", "/v1/settings");
    return out.settings;
  }

  async updateSettings(data: SettingsUpdate): Promise<Settings> {
    const out = await this.request<{ settings: Settings }>(
      "PATCH",
      "/v1/settings",
      { body: omitUndefined(data) },
    );
    return out.settings;
  }

  /** Organization, plan and quotas (or the Space of a Space key). */
  async getAccount(): Promise<Account> {
    return this.request<Account>("GET", "/v1/account");
  }

  // ---------------------------------------------------- Maintenance windows

  async createMaintenanceWindow(
    data: MaintenanceWindowInput,
    idempotencyKey?: string,
  ): Promise<MaintenanceWindow> {
    return this.request<MaintenanceWindow>("POST", "/v1/maintenance-windows", {
      body: omitUndefined(data),
      idempotencyKey: idempotencyKey ?? newIdempotencyKey(),
    });
  }

  async getMaintenanceWindow(windowId: string): Promise<MaintenanceWindow> {
    return this.request<MaintenanceWindow>(
      "GET",
      `/v1/maintenance-windows/${esc(windowId)}`,
    );
  }

  async deleteMaintenanceWindow(windowId: string): Promise<void> {
    await this.request(
      "DELETE",
      `/v1/maintenance-windows/${esc(windowId)}`,
      { expectJson: false },
    );
  }

  async listMaintenanceWindows(): Promise<MaintenanceWindow[]> {
    return this.listAll<MaintenanceWindow>("/v1/maintenance-windows");
  }

  // --------------------------------------------------------------- Webhooks

  async createWebhook(
    data: WebhookInput,
    idempotencyKey?: string,
  ): Promise<Webhook> {
    const body: Record<string, unknown> = { url: data.url };
    if (data.events !== undefined) {
      body.events = data.events;
    }
    return this.request<Webhook>("POST", "/v1/webhooks", {
      body,
      idempotencyKey: idempotencyKey ?? newIdempotencyKey(),
    });
  }

  async getWebhook(webhookId: string): Promise<Webhook> {
    return this.request<Webhook>("GET", `/v1/webhooks/${esc(webhookId)}`);
  }

  async deleteWebhook(webhookId: string): Promise<void> {
    await this.request("DELETE", `/v1/webhooks/${esc(webhookId)}`, {
      expectJson: false,
    });
  }

  async listWebhooks(): Promise<Webhook[]> {
    return this.listAll<Webhook>("/v1/webhooks");
  }

  // ------------------------------------------------------------ SLA targets

  async upsertSlaTarget(
    data: SlaTargetInput,
    idempotencyKey?: string,
  ): Promise<SlaTarget> {
    return this.request<SlaTarget>("PUT", "/v1/sla-targets", {
      body: omitUndefined(data),
      idempotencyKey: idempotencyKey ?? newIdempotencyKey(),
    });
  }

  async getSlaTarget(targetId: string): Promise<SlaTarget> {
    return this.request<SlaTarget>("GET", `/v1/sla-targets/${esc(targetId)}`);
  }

  async deleteSlaTarget(targetId: string): Promise<void> {
    await this.request("DELETE", `/v1/sla-targets/${esc(targetId)}`, {
      expectJson: false,
    });
  }

  async listSlaTargets(): Promise<SlaTarget[]> {
    return this.listAll<SlaTarget>("/v1/sla-targets");
  }

  /** Every SLA objective with its measured uptime and error budget. */
  async getSla(): Promise<SlaStatus[]> {
    return this.listAll<SlaStatus>("/v1/sla");
  }

  // -------------------------------------------------------------- Pagination

  /** Lists the API returns whole, without `limit` or `cursor`. */
  private async listAll<T>(path: string): Promise<T[]> {
    const out = await this.request<{ items?: T[] }>("GET", path);
    return out.items ?? [];
  }

  private async listPaged<T>(
    base: string,
    filters: Record<string, string> = {},
  ): Promise<T[]> {
    const items: T[] = [];
    let cursor = "";
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({ ...filters, limit: String(PAGE_SIZE) });
      if (cursor) {
        query.set("cursor", cursor);
      }
      const path = `${base}?${query.toString()}`;
      const out = await this.request<{ items?: T[]; nextCursor?: string | null }>(
        "GET",
        path,
      );
      items.push(...(out.items ?? []));
      const next = out.nextCursor;
      if (!next) {
        return items;
      }
      cursor = String(next);
    }
    throw new APIError(
      0,
      `pagination exceeded ${MAX_PAGES} pages for ${base}`,
      base,
    );
  }
}
