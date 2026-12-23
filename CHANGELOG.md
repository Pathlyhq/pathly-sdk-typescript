# Changelog

## Unreleased

### Deprecated

- This repository stays at 0.2. `@pathly/sdk` 1.x covers the Pathly V7 routes; nothing is published on npm from here anymore.

## [0.3.0](https://github.com/Pathlyhq/pathly-sdk-typescript/compare/v0.2.0...v0.3.0) (2026-12-23)


### Features

* runs, incidents, Spaces, status pages, settings, account, members and SLA (0.2.0) ([#3](https://github.com/Pathlyhq/pathly-sdk-typescript/issues/3)) ([8a6283e](https://github.com/Pathlyhq/pathly-sdk-typescript/commit/8a6283eaa5bc6b012f0f49ea523c2fbc492173df))


### Bug Fixes

* publish under npm scope [@pathly](https://github.com/pathly) (account pathly) ([df3a542](https://github.com/Pathlyhq/pathly-sdk-typescript/commit/df3a542fe8363fea25882e9b4cc2d8adfb7c6697))

## 0.2.0 — 2026-12-09

### Added

- Runs: `runScenario`, `listRuns({ scenarioId })`, `getRun` (verdict and signed screenshot link of the failed step).
- Incidents: `listIncidents`, `updateIncident` (resolve, reopen, write and publish the postmortem).
- Spaces: `createSpace`, `getSpace`, `updateSpace`, `archiveSpace`, `listSpaces`.
- Status pages: `createStatusPage`, `getStatusPage`, `updateStatusPage`, `listStatusPages`.
- Settings (`getSettings`, `updateSettings`), account (`getAccount`), members (`listMembers`), measured SLA (`getSla`), `setScenarioBaseline`.
- `spaceId` on scenarios (create, update, read) and `listScenarios({ spaceId })` (pathly#256).
- Contract tests: the SDK runs against a server simulated from the API OpenAPI contract.

### Fixed

- `listWebhooks`, `listMaintenanceWindows` and `listSlaTargets` no longer send `limit` and `cursor`, which these routes do not take.

### Changed

- Package author is now Pathly.

## 0.1.1 — 2026-09-26

- `ScenarioInput.httpChain` for Chain hops (`httpChain` on `/v1/scenarios`).

## 0.1.0 — 2026-09-23

- Premier publish : client HTTP (`fetch`), scénarios, webhooks, fenêtres de maintenance, objectifs SLA.
- `Idempotency-Key` sur les créations, retries (`Retry-After`, max 4, plafond 90 s).
- `ping()` via `GET /v1/usage` (403 accepté).
- Dual ESM + CJS, TypeScript strict.
