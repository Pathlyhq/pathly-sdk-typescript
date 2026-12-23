# @pathly/sdk

> **Pathly V7: this repository is frozen at 0.2. Install `@pathly/sdk` 1.x (`npm install @pathly/sdk`).**
> Version 1 adds site discovery, suggested checks, scenario activation, replay
> after a deployment, site status, monthly report and variants, with types
> generated from the API contract. `Client` becomes `PathlyClient`, and `APIError`
> becomes `PathlyApiError`. The examples below are for 0.2 (`npm install @pathly/sdk@0.2`).

Official TypeScript / JavaScript SDK for the [Pathly](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) public `/v1` API: scenarios, runs, incidents, Spaces, status pages, SLA, settings, account and members.

**English** · [Français](README.fr.md) · [Español](README.es.md)


[![Powered by Pathly](https://img.shields.io/badge/Powered%20by-Pathly-0B5FFF?style=flat-square)](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript)
[![Website](https://img.shields.io/badge/Website-pathlyhq.com-111827?style=flat-square)](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript)
[![API docs](https://img.shields.io/badge/API-developers-2563eb?style=flat-square)](https://pathlyhq.com/en/developers?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript)
[![Start free](https://img.shields.io/badge/Free%20trial-14%20days-16a34a?style=flat-square)](https://pathlyhq.com/en/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript)

**To use this SDK, you need an API key. Get your free API key by signing up here: [https://pathlyhq.com/en/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta](https://pathlyhq.com/en/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta).**

> **Get started in one click.** Create a free account on [Pathly](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) ([sign up](https://pathlyhq.com/en/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta)), create an API key in the console, then export `PATHLY_API_TOKEN`. This project is the official bridge to [Pathly monitoring](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) — real-browser and HTTP checks for checkout, login and availability, with data hosted in the EU. Full API reference: [pathlyhq.com/en/developers](https://pathlyhq.com/en/developers?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript).

**Guides:** [Pathly with TypeScript SDK](https://pathlyhq.com/en/developers/sdk-typescript?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) · [Try a Flow on your own site, no account needed](https://pathlyhq.com/en/try-flow?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript)

## Install

```bash
npm install @pathly/sdk@0.2
```

Requires Node.js 18+ (built-in `fetch`).

## Auth

Set `PATHLY_API_TOKEN`, or pass `token` to the constructor. The token is never logged.

```ts
import { Client } from "@pathly/sdk";

const client = new Client(); // uses PATHLY_API_TOKEN
// or: new Client({ token: process.env.PATHLY_API_TOKEN })
await client.ping();
```

Optional: `PATHLY_API_URL` (default `https://api.pathlyhq.com`).

## Quick start

```ts
import { Client } from "@pathly/sdk";

const client = new Client({ token: process.env.PATHLY_API_TOKEN! });

// One Space per client, site or application.
const space = await client.createSpace({ name: "Acme Shop", kind: "client" });

const scenario = await client.createScenario({
  name: "Home page",
  url: "https://shop.example.com/",
  intervalSec: 300,
  expectText: "Our products",
  spaceId: space.id,
});

// Run it now, then read the verdict.
await client.runScenario(scenario.id);
const [run] = await client.listRuns({ scenarioId: scenario.id });
console.log(run?.status, run?.latency_ms);

// Close an incident with a public postmortem.
const open = (await client.listIncidents()).filter((i) => i.status === "open");
if (open[0]) {
  await client.updateIncident(open[0].id, {
    status: "resolved",
    postmortem: "CDN cache purged, checkout back at 14:05.",
    publicPostmortem: true,
  });
}

// Publish the status page of the Space.
const page = await client.createStatusPage({ spaceId: space.id });
await client.updateStatusPage(page.id, { public: true });

// SLA objective, then its measured uptime and error budget.
await client.upsertSlaTarget({
  monitorId: scenario.id,
  name: "Home page — 99.9 %",
  objectivePct: 99.9,
  windowDays: 30,
});
console.log(await client.getSla());

// Plan, quotas, settings and members.
const account = await client.getAccount();
console.log(account.plan.name, account.quotas.flow);
await client.updateSettings({ alertEmails: ["ops@example.com"] });
console.log(await client.listMembers());
```

## Resources

| Resource | Methods |
|---|---|
| Scenario | `createScenario`, `getScenario`, `updateScenario`, `deleteScenario`, `listScenarios({ spaceId })`, `muteScenario`, `setScenarioBaseline` |
| Run | `runScenario`, `listRuns({ scenarioId })`, `getRun` (signed screenshot link of a failed step) |
| Incident | `listIncidents`, `updateIncident` (resolve, reopen, postmortem, publish) |
| Space | `createSpace`, `getSpace`, `updateSpace`, `archiveSpace`, `listSpaces` |
| Status page | `createStatusPage`, `getStatusPage`, `updateStatusPage`, `listStatusPages` |
| SLA | `getSla` (measured), `upsertSlaTarget` (PUT), `getSlaTarget`, `deleteSlaTarget`, `listSlaTargets` |
| Settings | `getSettings`, `updateSettings` |
| Account | `getAccount` (organization, plan, quotas) |
| Member | `listMembers` (read only) |
| Webhook | `createWebhook`, `getWebhook`, `deleteWebhook`, `listWebhooks` (no PATCH; secret only on create) |
| Maintenance window | `createMaintenanceWindow`, `getMaintenanceWindow`, `deleteMaintenanceWindow`, `listMaintenanceWindows` |

Scenarios carry `spaceId`: set it on create or update to file a scenario in a Space, `null` to take it out. Runs and incidents keep the API's snake_case field names (`monitor_id`, `latency_ms`, `opened_at`).

Creates send an `Idempotency-Key` (auto-generated UUID unless you pass one). Transient failures (`429`, `5xx`, network) retry up to **4** attempts, honouring `Retry-After` (capped at **90 s**).

The test suite runs the SDK against a server simulated from the API's OpenAPI contract (`test/fixtures/openapi.json`): a call the contract does not describe fails the build.

## Errors

```ts
import { APIError, isNotFound } from "@pathly/sdk";

try {
  await client.getScenario("missing");
} catch (err) {
  if (isNotFound(err)) {
    // gone from this organization
  } else if (err instanceof APIError) {
    console.error(err.statusCode, err.message);
  }
}
```

## Docs & examples

- [docs/](./docs/) — API surface and retry behaviour
- [examples/](./examples/) — runnable snippets


## Related packages

| Package | Role |
|---|---|
| [pathly-sdk-python](https://github.com/pathlyhq/pathly-sdk-python) | Python SDK |
| [pathly-sdk-go](https://github.com/pathlyhq/pathly-sdk-go) | Go SDK |
| [pathly-sdk-php](https://github.com/pathlyhq/pathly-sdk-php) | PHP SDK |
| [pathly-sdk-ruby](https://github.com/pathlyhq/pathly-sdk-ruby) | Ruby gem |
| [terraform-provider-pathly](https://github.com/Pathlyhq/terraform-provider-pathly) | Terraform / OpenTofu |
| [pathly-github-action](https://github.com/pathlyhq/pathly-github-action) | GitHub Action |
| [Pathly product](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) | [Pathly monitoring](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) |
## About Pathly

[Pathly](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) is synthetic monitoring for any website: it replays what visitors do (contact form, login, booking, checkout) in a real browser, tells you which step breaks, and keeps the evidence (screenshot, step, what to do). Product: [pathlyhq.com](https://pathlyhq.com/en?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) · Developers: [pathlyhq.com/en/developers](https://pathlyhq.com/en/developers?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript) · Status & pricing: [pathlyhq.com/en/pricing](https://pathlyhq.com/en/pricing?utm_source=github&utm_medium=readme&utm_campaign=pathly-sdk-typescript).

## Author

| | |
|---|---|
| **Company** | Pathly |
| **Author** | Pathly |

See [AUTHORS](AUTHORS).

## License
Apache-2.0
