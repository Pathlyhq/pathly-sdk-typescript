/**
 * The SDK against a server simulated from the API contract (see
 * `mockServer.ts`). Every operation of the contract must be called once by
 * this suite, so a route added to the SDK without its contract, or the other
 * way round, breaks the build.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APIError, Client } from "../src/index.js";
import { operationIds, startMockServer, validate, type MockServer } from "./mockServer.js";

const SCENARIO = "11111111-1111-4111-8111-111111111111";
const RUN = "22222222-2222-4222-8222-222222222222";
const INCIDENT = "33333333-3333-4333-8333-333333333333";
const SPACE = "44444444-4444-4444-8444-444444444444";
const PAGE = "55555555-5555-4555-8555-555555555555";
const WEBHOOK = "66666666-6666-4666-8666-666666666666";
const WINDOW = "77777777-7777-4777-8777-777777777777";
const TARGET = "88888888-8888-4888-8888-888888888888";

let server: MockServer;
let client: Client;

beforeAll(async () => {
  server = await startMockServer();
  client = new Client({
    token: "test-token",
    baseUrl: server.url,
    sleep: async () => {},
  });
});

afterAll(async () => {
  expect(server.violations).toEqual([]);
  const called = new Set(server.calls.map((c) => c.operationId));
  expect(operationIds().filter((id) => !called.has(id))).toEqual([]);
  await server.close();
});

function last() {
  const call = server.calls.at(-1);
  if (!call) throw new Error("no call recorded");
  return call;
}

describe("contract: scenarios and Spaces filing", () => {
  it("creates, reads, updates, lists, mutes and deletes", async () => {
    server.on("post_v1_scenarios", (c) => ({
      status: 201,
      body: { id: SCENARIO, ...(c.body as object), spaceId: SPACE },
    }));
    const created = await client.createScenario({
      name: "Checkout",
      type: "http",
      url: "https://shop.example.com/",
      intervalSec: 300,
      spaceId: SPACE,
    });
    expect(created.spaceId).toBe(SPACE);
    expect(last().headers["idempotency-key"]).toBeTruthy();
    expect(last().body).toMatchObject({ spaceId: SPACE });

    server.on("get_v1_scenarios__id_", () => ({
      body: { id: SCENARIO, name: "Checkout", type: "http", spaceId: null },
    }));
    expect((await client.getScenario(SCENARIO)).spaceId).toBeNull();

    server.on("patch_v1_scenarios__id_", (c) => ({
      body: { id: SCENARIO, name: "Checkout", type: "http", ...(c.body as object) },
    }));
    const moved = await client.updateScenario(SCENARIO, { spaceId: null });
    expect(moved.spaceId).toBeNull();
    expect(last().body).toEqual({ spaceId: null });

    server.on("get_v1_scenarios", (c) => ({
      body: {
        items: [{ id: SCENARIO, name: "Checkout", type: "http", spaceId: c.query.space_id ?? null }],
        nextCursor: null,
      },
    }));
    const inSpace = await client.listScenarios({ spaceId: SPACE });
    expect(last().query).toEqual({ space_id: SPACE, limit: "200" });
    expect(inSpace[0]?.spaceId).toBe(SPACE);
    await client.listScenarios();
    expect(last().query).toEqual({ limit: "200" });

    await client.muteScenario(SCENARIO, "2099-01-01T00:00:00Z");
    expect(last().body).toEqual({ mutedUntil: "2099-01-01T00:00:00Z" });

    server.on("post_v1_scenarios__id__baseline", () => ({
      body: { ok: true, baselineRunId: RUN },
    }));
    expect((await client.setScenarioBaseline(SCENARIO)).baselineRunId).toBe(RUN);

    await client.deleteScenario(SCENARIO);
    expect(last().operationId).toBe("delete_v1_scenarios__id_");
  });
});

describe("contract: runs", () => {
  it("triggers a run, then reads it back", async () => {
    server.on("post_v1_scenarios__id__run", () => ({
      body: { ok: true, queued: true, jobId: "job-1" },
    }));
    expect(await client.runScenario(SCENARIO)).toEqual({
      ok: true,
      queued: true,
      jobId: "job-1",
    });

    server.on("get_v1_runs", (c) => ({
      body: c.query.cursor
        ? { items: [{ id: RUN, monitor_id: SCENARIO, status: "ok" }] }
        : { items: [{ id: RUN, monitor_id: SCENARIO, status: "fail" }], nextCursor: "next" },
    }));
    const runs = await client.listRuns({ scenarioId: SCENARIO });
    expect(runs.map((r) => r.status)).toEqual(["fail", "ok"]);
    expect(last().query).toEqual({ scenarioId: SCENARIO, limit: "200", cursor: "next" });
    await client.listRuns();
    expect(last().query.scenarioId).toBeUndefined();

    server.on("get_v1_runs__id_", () => ({
      body: {
        id: RUN,
        monitor_id: SCENARIO,
        status: "fail",
        screenshotUrl: "https://api.example/shot",
        screenshotExpiresAt: "2099-01-01T00:15:00Z",
      },
    }));
    const run = await client.getRun(RUN);
    expect(run.screenshotUrl).toContain("shot");
  });
});

describe("contract: incidents and members", () => {
  it("lists incidents and closes one with a public postmortem", async () => {
    server.on("get_v1_incidents", () => ({
      body: { items: [{ id: INCIDENT, monitor_id: SCENARIO, status: "open" }], nextCursor: null },
    }));
    const incidents = await client.listIncidents();
    expect(incidents[0]?.status).toBe("open");
    server.on("get_v1_incidents", () => ({ body: {} }));
    expect(await client.listIncidents()).toEqual([]);

    server.on("patch_v1_incidents__id_", (c) => ({
      body: { item: { id: INCIDENT, monitor_id: SCENARIO, ...(c.body as object) } },
    }));
    const closed = await client.updateIncident(INCIDENT, {
      status: "resolved",
      postmortem: "CDN purge",
      publicPostmortem: true,
    });
    expect(closed.status).toBe("resolved");
    expect(last().body).toEqual({
      status: "resolved",
      postmortem: "CDN purge",
      publicPostmortem: true,
    });
  });

  it("lists members, empty list included", async () => {
    server.on("get_v1_members", () => ({
      body: { items: [{ id: "u1", email: "ops@example.com", name: "Ops", role: "owner" }] },
    }));
    expect((await client.listMembers())[0]?.role).toBe("owner");
    server.on("get_v1_members", () => ({ body: {} }));
    expect(await client.listMembers()).toEqual([]);
  });
});

describe("contract: Spaces", () => {
  it("creates, reads, renames, lists and archives a Space", async () => {
    server.on("post_v1_spaces", (c) => ({
      status: 201,
      body: { id: SPACE, ...(c.body as object) },
    }));
    const space = await client.createSpace({ name: "Client A", kind: "client" });
    expect(space.id).toBe(SPACE);

    server.on("get_v1_spaces__id_", () => ({
      body: { id: SPACE, name: "Client A", scenarioIds: [SCENARIO] },
    }));
    expect((await client.getSpace(SPACE)).scenarioIds).toEqual([SCENARIO]);

    server.on("patch_v1_spaces__id_", (c) => ({
      body: { id: SPACE, ...(c.body as object) },
    }));
    expect((await client.updateSpace(SPACE, { name: "Client B" })).name).toBe("Client B");

    server.on("get_v1_spaces", () => ({
      body: { items: [{ id: SPACE, name: "Client B", sites: 1 }], maxSpaces: 10 },
    }));
    expect(await client.listSpaces()).toEqual({
      items: [{ id: SPACE, name: "Client B", sites: 1 }],
      maxSpaces: 10,
    });
    server.on("get_v1_spaces", () => ({ body: {} }));
    expect(await client.listSpaces()).toEqual({ items: [], maxSpaces: null });

    server.on("delete_v1_spaces__id_", () => ({ body: { ok: true, archived: SPACE } }));
    await client.archiveSpace(SPACE);
    expect(last().operationId).toBe("delete_v1_spaces__id_");
  });
});

describe("contract: status pages", () => {
  it("creates a Space page, publishes it and lists the pages", async () => {
    const page = {
      id: PAGE,
      kind: "space",
      spaceId: SPACE,
      slug: "acme/client-a",
      public: false,
    };
    server.on("post_v1_status_pages", (c) => ({
      status: 201,
      body: { ...page, ...(c.body as object) },
    }));
    const created = await client.createStatusPage({ spaceId: SPACE }, "idem-1");
    expect(created.kind).toBe("space");
    expect(last().headers["idempotency-key"]).toBe("idem-1");
    await client.createStatusPage({ slug: "acme", public: true });
    expect(last().headers["idempotency-key"]).toBeTruthy();

    server.on("get_v1_status_pages__id_", () => ({ body: page }));
    expect((await client.getStatusPage(PAGE)).slug).toBe("acme/client-a");

    server.on("patch_v1_status_pages__id_", (c) => ({
      body: { ...page, ...(c.body as object) },
    }));
    expect((await client.updateStatusPage(PAGE, { public: true })).public).toBe(true);

    server.on("get_v1_status_pages", () => ({ body: { items: [page] } }));
    expect(await client.listStatusPages()).toHaveLength(1);
    server.on("get_v1_status_pages", () => ({ body: {} }));
    expect(await client.listStatusPages()).toEqual([]);
  });
});

describe("contract: settings, account, SLA", () => {
  it("reads and updates the settings", async () => {
    server.on("get_v1_settings", () => ({
      body: { settings: { timezone: "Europe/Paris", hasSlackWebhook: false } },
    }));
    expect((await client.getSettings()).timezone).toBe("Europe/Paris");

    server.on("patch_v1_settings", (c) => ({ body: { settings: c.body } }));
    const updated = await client.updateSettings({
      alertEmails: ["ops@example.com"],
      sslWarnDays: [30, 7],
      weeklyDigestEmail: null,
    });
    expect(updated.sslWarnDays).toEqual([30, 7]);
  });

  it("reads the account and its quotas", async () => {
    server.on("get_v1_account", () => ({
      body: {
        organization: { id: "org-1", name: "Acme" },
        space: null,
        plan: { id: "solo", name: "Solo", priceMonthlyEur: 9 },
        quotas: { flow: { used: 1, limit: 3, remaining: 2 }, spaces: null },
        billingUrl: "https://app.example/billing",
      },
    }));
    const account = await client.getAccount();
    expect(account.quotas.flow?.remaining).toBe(2);
  });

  it("reads the measured SLA", async () => {
    server.on("get_v1_sla", () => ({
      body: { items: [{ id: TARGET, name: "Checkout", objectivePct: 99.9, status: { state: "ok" } }] },
    }));
    expect((await client.getSla())[0]?.objectivePct).toBe(99.9);
    server.on("get_v1_sla", () => ({ body: {} }));
    expect(await client.getSla()).toEqual([]);
  });
});

describe("contract: webhooks, maintenance windows, SLA targets, usage", () => {
  it("covers the 0.1 surface", async () => {
    server.on("post_v1_webhooks", () => ({ status: 201, body: { id: WEBHOOK, secret: "s" } }));
    await client.createWebhook({ url: "https://hooks.example.com/p", events: ["run.failed"] });
    server.on("get_v1_webhooks__id_", () => ({ body: { id: WEBHOOK } }));
    await client.getWebhook(WEBHOOK);
    server.on("get_v1_webhooks", () => ({ body: { items: [] } }));
    await client.listWebhooks();
    await client.deleteWebhook(WEBHOOK);

    server.on("post_v1_maintenance_windows", () => ({ status: 201, body: { id: WINDOW } }));
    await client.createMaintenanceWindow({
      monitorId: SCENARIO,
      startsAt: "2099-01-01T00:00:00Z",
      endsAt: "2099-01-01T01:00:00Z",
    });
    server.on("get_v1_maintenance_windows__id_", () => ({ body: { id: WINDOW } }));
    await client.getMaintenanceWindow(WINDOW);
    server.on("get_v1_maintenance_windows", () => ({ body: { items: [] } }));
    await client.listMaintenanceWindows();
    await client.deleteMaintenanceWindow(WINDOW);

    server.on("put_v1_sla_targets", () => ({ body: { id: TARGET } }));
    await client.upsertSlaTarget({ monitorId: SCENARIO, objectivePct: 99.9, windowDays: 30 });
    server.on("get_v1_sla_targets__id_", () => ({ body: { id: TARGET } }));
    await client.getSlaTarget(TARGET);
    server.on("get_v1_sla_targets", () => ({ body: { items: [] } }));
    await client.listSlaTargets();
    await client.deleteSlaTarget(TARGET);

    server.on("get_v1_usage", () => ({ body: { planId: "solo" } }));
    await client.ping();
  });
});

describe("the simulated server", () => {
  it("rejects what the contract does not describe", async () => {
    const before = server.violations.length;
    await expect(
      client.request("PATCH", `/v1/spaces/${SPACE}`, { body: { colour: "red" } }),
    ).rejects.toBeInstanceOf(APIError);
    await expect(client.request("GET", "/v1/nowhere")).rejects.toBeInstanceOf(APIError);
    await expect(client.request("GET", "/v1/runs/not-a-uuid")).rejects.toBeInstanceOf(APIError);
    await expect(client.request("GET", "/v1/runs?verbose=1")).rejects.toBeInstanceOf(APIError);
    expect(server.violations.length - before).toBe(4);
    server.violations.splice(before);
  });

  it("validates schema types", () => {
    const schema = {
      type: "object",
      required: ["a"],
      additionalProperties: false,
      properties: {
        a: { type: "integer" },
        b: { type: "array", items: { type: "string", format: "email" } },
        c: { type: "string", enum: ["x"] },
        d: { type: "boolean" },
        e: { type: "number" },
        f: { type: "string", format: "date-time" },
      },
    };
    expect(validate({ a: 1, b: ["a@b.c"], c: "x", d: true, e: 1.5, f: "2099-01-01T00:00:00Z" }, schema)).toEqual([]);
    expect(validate({ b: ["nope"], c: "y", d: 1, e: "1", f: "x", z: 1 }, schema)).toHaveLength(7);
    expect(validate(null, { type: "string" })).toHaveLength(1);
  });
});
