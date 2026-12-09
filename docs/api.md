# API surface

Base URL: `https://api.pathlyhq.com` (override with `PATHLY_API_URL` or `Client({ baseUrl })`).

Auth: `Authorization: Bearer <PATHLY_API_TOKEN>`.

## Endpoints

### Scenarios — `/v1/scenarios`

| Method | Path | Notes |
|---|---|---|
| `POST` | `/v1/scenarios` | Create (`Idempotency-Key`) |
| `GET` | `/v1/scenarios/{id}` | |
| `PATCH` | `/v1/scenarios/{id}` | Partial update |
| `DELETE` | `/v1/scenarios/{id}` | |
| `GET` | `/v1/scenarios?limit=&cursor=&space_id=` | Pages `{ items, nextCursor }`; `space_id` filters one Space |
| `POST` | `/v1/scenarios/{id}/mute` | Body `{ mutedUntil }` (`null` to unmute) |
| `POST` | `/v1/scenarios/{id}/baseline` | Last successful run becomes the baseline |

`spaceId` is read and written on scenarios (`null` on update takes it out of its Space).

### Runs — `/v1/runs`

| Method | Path | Notes |
|---|---|---|
| `POST` | `/v1/scenarios/{id}/run` | Queue a run: `{ ok, queued, jobId }` |
| `GET` | `/v1/runs?scenarioId=&limit=&cursor=` | Pages, most recent first (snake_case rows) |
| `GET` | `/v1/runs/{id}` | Verdict, `screenshotUrl` signed for 15 minutes |

### Incidents — `/v1/incidents`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v1/incidents?limit=&cursor=` | Pages, most recent first |
| `PATCH` | `/v1/incidents/{id}` | `{ status, postmortem, publicPostmortem }`, answer `{ item }` |

### Spaces — `/v1/spaces`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v1/spaces` | `{ items, maxSpaces }` |
| `POST` | `/v1/spaces` | `{ name, kind }` |
| `GET` | `/v1/spaces/{id}` | With `scenarioIds` |
| `PATCH` | `/v1/spaces/{id}` | `{ name, kind }` |
| `DELETE` | `/v1/spaces/{id}` | Archive |

Spaces answer 404 while they are not enabled for the organization.

### Status pages — `/v1/status-pages`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v1/status-pages` | `{ items }` |
| `POST` | `/v1/status-pages` | `{ spaceId, slug, public }` (`Idempotency-Key`) |
| `GET` | `/v1/status-pages/{id}` | |
| `PATCH` | `/v1/status-pages/{id}` | `{ public, slug }` |

### Organization

| Method | Path | Notes |
|---|---|---|
| `GET` / `PATCH` | `/v1/settings` | `{ settings }` |
| `GET` | `/v1/account` | Organization, plan, quotas |
| `GET` | `/v1/members` | `{ items }`, read only |
| `GET` | `/v1/sla` | Measured SLA objectives `{ items }` |

### Webhooks — `/v1/webhooks`

| Method | Path | Notes |
|---|---|---|
| `POST` | `/v1/webhooks` | Create; `secret` returned **once** |
| `GET` | `/v1/webhooks/{id}` | No URL, no secret |
| `DELETE` | `/v1/webhooks/{id}` | |
| `GET` | `/v1/webhooks` | List `{ items }` |

No `PATCH`: change destination by recreate.

### Maintenance windows — `/v1/maintenance-windows`

| Method | Path | Notes |
|---|---|---|
| `POST` | `/v1/maintenance-windows` | Create (`Idempotency-Key`) |
| `GET` | `/v1/maintenance-windows/{id}` | |
| `DELETE` | `/v1/maintenance-windows/{id}` | |
| `GET` | `/v1/maintenance-windows` | List |

No in-place update.

### SLA targets — `/v1/sla-targets`

| Method | Path | Notes |
|---|---|---|
| `PUT` | `/v1/sla-targets` | Upsert by scenario (`Idempotency-Key`) |
| `GET` | `/v1/sla-targets/{id}` | |
| `DELETE` | `/v1/sla-targets/{id}` | |
| `GET` | `/v1/sla-targets` | List |

### Health / auth check

`Client.ping()` calls `GET /v1/usage`. HTTP **403** is success (token valid, missing `org:read`).

## Retries

- Max **4** attempts.
- Retried: transport errors, HTTP `429`, HTTP `5xx`.
- Honour `Retry-After` (seconds), capped at **90 s**; otherwise backoff `attempt × 500 ms`.
- Same `Idempotency-Key` reused across attempts on creates.
