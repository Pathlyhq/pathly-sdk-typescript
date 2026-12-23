# @pathly/sdk

> **Pathly V7: este repositorio queda congelado en 0.2. Instale `@pathly/sdk` 1.x (`npm install @pathly/sdk`).**
> La versión 1 añade el descubrimiento de un sitio, las verificaciones propuestas,
> la activación de un escenario, la nueva ejecución tras una puesta en línea, el
> estado del sitio, el balance mensual y las variantes, con tipos generados desde el
> contrato de la API. `Client` pasa a ser `PathlyClient` y `APIError`, `PathlyApiError`.
> Los ejemplos de abajo son para la 0.2 (`npm install @pathly/sdk@0.2`).

[English](README.md) · [Français](README.fr.md) · **Español**


[![Powered by Pathly](https://img.shields.io/badge/Powered%20by-Pathly-0B5FFF?style=flat-square)](https://pathlyhq.com)
[![Website](https://img.shields.io/badge/Website-pathlyhq.com-111827?style=flat-square)](https://pathlyhq.com)
[![API docs](https://img.shields.io/badge/API-developers-2563eb?style=flat-square)](https://pathlyhq.com/es/developers)
[![Start free](https://img.shields.io/badge/Free%20trial-14%20days-16a34a?style=flat-square)](https://pathlyhq.com/es/login?mode=signup)

**Para usar este SDK necesita una clave API. Obtenga su clave gratuita registrándose aquí: [https://pathlyhq.com/es/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta](https://pathlyhq.com/es/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta).**

> **Empiece en un clic.** Cree una cuenta gratuita en [Pathly](https://pathlyhq.com) ([registro](https://pathlyhq.com/es/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta)), genere una clave API en la consola y exporte `PATHLY_API_TOKEN`. Este repositorio es el puente oficial hacia [la monitorización Pathly](https://pathlyhq.com): comprobaciones HTTP y de navegador (carrito, login, disponibilidad), con datos en la UE. Referencia API: [pathlyhq.com/es/developers](https://pathlyhq.com/es/developers).

> **La versión en inglés es la referencia.** Este documento traduce [`README.md`](README.md).

SDK oficial TypeScript / JavaScript para la API pública [Pathly](https://pathlyhq.com) `/v1`.

## Instalación

```bash
npm install @pathly/sdk@0.2
```

Requiere Node.js 18+ (`fetch` integrado).

## Autenticación

Defina `PATHLY_API_TOKEN`, o pase `token` al constructor. El token nunca se registra en logs.

```ts
import { Client } from "@pathly/sdk";

const client = new Client(); // uses PATHLY_API_TOKEN
// or: new Client({ token: process.env.PATHLY_API_TOKEN })
await client.ping();
```

Opcional: `PATHLY_API_URL` (por defecto `https://api.pathlyhq.com`).

## Inicio rápido

```ts
import { Client } from "@pathly/sdk";

const client = new Client({ token: process.env.PATHLY_API_TOKEN! });

// Un Espacio por cliente, sitio o aplicación.
const space = await client.createSpace({ name: "Acme Shop", kind: "client" });

const scenario = await client.createScenario({
  name: "Página de inicio",
  url: "https://shop.example.com/",
  intervalSec: 300,
  expectText: "Nuestros productos",
  spaceId: space.id,
});

// Ejecutar ahora y leer el veredicto.
await client.runScenario(scenario.id);
const [run] = await client.listRuns({ scenarioId: scenario.id });
console.log(run?.status, run?.latency_ms);

// Cerrar un incidente con un informe público.
const open = (await client.listIncidents()).filter((i) => i.status === "open");
if (open[0]) {
  await client.updateIncident(open[0].id, {
    status: "resolved",
    postmortem: "Caché CDN purgada, pago restablecido a las 14:05.",
    publicPostmortem: true,
  });
}

// Publicar la página de estado del Espacio.
const page = await client.createStatusPage({ spaceId: space.id });
await client.updateStatusPage(page.id, { public: true });

// Objetivo SLA, luego disponibilidad medida y presupuesto de error.
await client.upsertSlaTarget({
  monitorId: scenario.id,
  name: "Página de inicio — 99,9 %",
  objectivePct: 99.9,
  windowDays: 30,
});
console.log(await client.getSla());

// Plan, cuotas, ajustes y miembros.
const account = await client.getAccount();
console.log(account.plan.name, account.quotas.flow);
await client.updateSettings({ alertEmails: ["ops@example.com"] });
console.log(await client.listMembers());
```

## Recursos

| Recurso | Métodos |
|---|---|
| Escenario | `createScenario`, `getScenario`, `updateScenario`, `deleteScenario`, `listScenarios({ spaceId })`, `muteScenario`, `setScenarioBaseline` |
| Ejecución | `runScenario`, `listRuns({ scenarioId })`, `getRun` (enlace firmado a la captura del paso fallido) |
| Incident | `listIncidents`, `updateIncident` (cerrar, reabrir, informe, publicar) |
| Espacio | `createSpace`, `getSpace`, `updateSpace`, `archiveSpace`, `listSpaces` |
| Página de estado | `createStatusPage`, `getStatusPage`, `updateStatusPage`, `listStatusPages` |
| SLA | `getSla` (medición), `upsertSlaTarget` (PUT), `getSlaTarget`, `deleteSlaTarget`, `listSlaTargets` |
| Ajustes | `getSettings`, `updateSettings` |
| Cuenta | `getAccount` (organización, plan, cuotas) |
| Miembro | `listMembers` (solo lectura) |
| Webhook | `createWebhook`, `getWebhook`, `deleteWebhook`, `listWebhooks` (sin PATCH; secreto solo al crear) |
| Ventana de mantenimiento | `createMaintenanceWindow`, `getMaintenanceWindow`, `deleteMaintenanceWindow`, `listMaintenanceWindows` |

Los escenarios llevan `spaceId`: al crear o modificar para archivar un escenario en un Espacio, `null` para sacarlo. Las ejecuciones e incidentes conservan los nombres de campo de la API en snake_case (`monitor_id`, `latency_ms`, `opened_at`).

Las creaciones envían una `Idempotency-Key` (UUID automático salvo que pases una). Los fallos transitorios (`429`, `5xx`, red) se reintentan hasta **4** veces, respetando `Retry-After` (máximo **90 s**).

Los tests ejecutan el SDK contra un servidor simulado a partir del contrato OpenAPI de la API (`test/fixtures/openapi.json`): una llamada ausente del contrato hace fallar la CI.

## Errores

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

## Documentación y ejemplos

- [docs/](./docs/) — superficie de la API y comportamiento de reintentos
- [examples/](./examples/) — fragmentos ejecutables


## Paquetes relacionados

| Package | Role |
|---|---|
| [pathly-sdk-python](https://github.com/pathlyhq/pathly-sdk-python) | Python SDK |
| [pathly-sdk-go](https://github.com/pathlyhq/pathly-sdk-go) | Go SDK |
| [pathly-sdk-php](https://github.com/pathlyhq/pathly-sdk-php) | PHP SDK |
| [pathly-sdk-ruby](https://github.com/pathlyhq/pathly-sdk-ruby) | Ruby gem |
| [terraform-provider-pathly](https://github.com/Pathlyhq/terraform-provider-pathly) | Terraform / OpenTofu |
| [pathly-github-action](https://github.com/pathlyhq/pathly-github-action) | GitHub Action |
| [Pathly product](https://pathlyhq.com) | [Pathly monitoring](https://pathlyhq.com) |
## Acerca de Pathly

[Pathly](https://pathlyhq.com) es monitorización sintética para agencias y e-commerce: reproduce el recorrido del cliente, detecta un checkout roto antes de la llamada, y deja la prueba (captura, paso, runbook) lista para la factura. Producto: [pathlyhq.com](https://pathlyhq.com) · Desarrolladores: [pathlyhq.com/es/developers](https://pathlyhq.com/es/developers) · Precios: [pathlyhq.com/es/pricing](https://pathlyhq.com/es/pricing).

## Autor

| | |
|---|---|
| **Empresa** | Pathly |
| **Autor** | Pathly |

Véase [AUTHORS](AUTHORS).

## Licencia
Apache-2.0
