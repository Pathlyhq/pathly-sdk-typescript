# @pathly/sdk

> **Pathly V7 : ce dépôt est figé en 0.2. Installez `@pathly/sdk` 1.x (`npm install @pathly/sdk`).**
> La version 1 ajoute la découverte d'un site, les vérifications proposées,
> l'activation d'un scénario, le rejeu après une mise en ligne, l'état du site, le
> bilan mensuel et les variantes, avec des types générés depuis le contrat de l'API.
> `Client` devient `PathlyClient`, `APIError` devient `PathlyApiError`. Les exemples
> ci-dessous valent pour la 0.2 (`npm install @pathly/sdk@0.2`).

[English](README.md) · **Français** · [Español](README.es.md)


[![Powered by Pathly](https://img.shields.io/badge/Powered%20by-Pathly-0B5FFF?style=flat-square)](https://pathlyhq.com)
[![Website](https://img.shields.io/badge/Website-pathlyhq.com-111827?style=flat-square)](https://pathlyhq.com)
[![API docs](https://img.shields.io/badge/API-developers-2563eb?style=flat-square)](https://pathlyhq.com/fr/developers)
[![Start free](https://img.shields.io/badge/Free%20trial-14%20days-16a34a?style=flat-square)](https://pathlyhq.com/fr/login?mode=signup)

**Pour utiliser ce SDK, vous avez besoin d’une clé API. Obtenez votre clé gratuite en vous inscrivant ici : [https://pathlyhq.com/fr/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta](https://pathlyhq.com/fr/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta).**

> **Démarrage en un clic.** Créez un compte gratuit sur [Pathly](https://pathlyhq.com) ([inscription](https://pathlyhq.com/fr/login?mode=signup&utm_source=github&utm_medium=readme&utm_campaign=signup_cta)), générez une clé API dans la console, puis exportez `PATHLY_API_TOKEN`. Ce dépôt est le pont officiel vers [la surveillance Pathly](https://pathlyhq.com) — contrôles HTTP et parcours navigateur (panier, connexion, disponibilité), données hébergées dans l’UE. Référence API : [pathlyhq.com/fr/developers](https://pathlyhq.com/fr/developers).

SDK TypeScript / JavaScript officiel pour l’API publique Pathly `/v1`.

## Installation

```bash
npm install @pathly/sdk@0.2
```

Node.js 18+ requis (`fetch` natif).

## Authentification

Exporter `PATHLY_API_TOKEN`, ou passer `token` au constructeur. Le jeton n’est jamais journalisé.

```ts
import { Client } from "@pathly/sdk";

const client = new Client(); // lit PATHLY_API_TOKEN
await client.ping();
```

Optionnel : `PATHLY_API_URL` (défaut `https://api.pathlyhq.com`).

## Démarrage rapide

```ts
import { Client } from "@pathly/sdk";

const client = new Client({ token: process.env.PATHLY_API_TOKEN! });

// Un Espace par client, site ou application.
const space = await client.createSpace({ name: "Acme Shop", kind: "client" });

const scenario = await client.createScenario({
  name: "Page d’accueil",
  url: "https://shop.example.com/",
  intervalSec: 300,
  expectText: "Nos produits",
  spaceId: space.id,
});

// Lancer maintenant, puis lire le verdict.
await client.runScenario(scenario.id);
const [run] = await client.listRuns({ scenarioId: scenario.id });
console.log(run?.status, run?.latency_ms);

// Clore un incident avec un constat public.
const open = (await client.listIncidents()).filter((i) => i.status === "open");
if (open[0]) {
  await client.updateIncident(open[0].id, {
    status: "resolved",
    postmortem: "Cache CDN purgé, paiement rétabli à 14 h 05.",
    publicPostmortem: true,
  });
}

// Publier la page de statut de l’Espace.
const page = await client.createStatusPage({ spaceId: space.id });
await client.updateStatusPage(page.id, { public: true });

// Objectif SLA, puis disponibilité mesurée et budget d’erreur.
await client.upsertSlaTarget({
  monitorId: scenario.id,
  name: "Page d’accueil — 99,9 %",
  objectivePct: 99.9,
  windowDays: 30,
});
console.log(await client.getSla());

// Offre, quotas, réglages et membres.
const account = await client.getAccount();
console.log(account.plan.name, account.quotas.flow);
await client.updateSettings({ alertEmails: ["ops@example.com"] });
console.log(await client.listMembers());
```

## Ressources

| Ressource | Méthodes |
|---|---|
| Scénario | `createScenario`, `getScenario`, `updateScenario`, `deleteScenario`, `listScenarios({ spaceId })`, `muteScenario`, `setScenarioBaseline` |
| Exécution | `runScenario`, `listRuns({ scenarioId })`, `getRun` (lien signé vers la capture de l’étape en échec) |
| Incident | `listIncidents`, `updateIncident` (clore, rouvrir, constat, publication) |
| Espace | `createSpace`, `getSpace`, `updateSpace`, `archiveSpace`, `listSpaces` |
| Page de statut | `createStatusPage`, `getStatusPage`, `updateStatusPage`, `listStatusPages` |
| SLA | `getSla` (mesure), `upsertSlaTarget` (PUT), `getSlaTarget`, `deleteSlaTarget`, `listSlaTargets` |
| Réglages | `getSettings`, `updateSettings` |
| Compte | `getAccount` (organisation, offre, quotas) |
| Membre | `listMembers` (lecture seule) |
| Webhook | `createWebhook`, `getWebhook`, `deleteWebhook`, `listWebhooks` (pas de PATCH ; secret uniquement à la création) |
| Fenêtre de maintenance | `createMaintenanceWindow`, `getMaintenanceWindow`, `deleteMaintenanceWindow`, `listMaintenanceWindows` |

Les scénarios portent `spaceId` : à la création ou en modification pour ranger un scénario dans un Espace, `null` pour l’en sortir. Les exécutions et incidents gardent les noms de champs de l’API en snake_case (`monitor_id`, `latency_ms`, `opened_at`).

Les créations envoient une `Idempotency-Key` (UUID auto sauf si vous en fournissez une). Les échecs transitoires (`429`, `5xx`, réseau) sont retentés jusqu’à **4** fois, en respectant `Retry-After` (plafond **90 s**).

Les tests exécutent le SDK contre un serveur simulé à partir du contrat OpenAPI de l’API (`test/fixtures/openapi.json`) : un appel absent du contrat fait échouer la CI.

## Erreurs

```ts
import { APIError, isNotFound } from "@pathly/sdk";

try {
  await client.getScenario("absent");
} catch (err) {
  if (isNotFound(err)) {
    // disparu de cette organisation
  } else if (err instanceof APIError) {
    console.error(err.statusCode, err.message);
  }
}
```

## Documentation et exemples

- [docs/](./docs/) — surface API et retries
- [examples/](./examples/) — extraits exécutables


## Packages associés

| Package | Role |
|---|---|
| [pathly-sdk-python](https://github.com/pathlyhq/pathly-sdk-python) | Python SDK |
| [pathly-sdk-go](https://github.com/pathlyhq/pathly-sdk-go) | Go SDK |
| [pathly-sdk-php](https://github.com/pathlyhq/pathly-sdk-php) | PHP SDK |
| [pathly-sdk-ruby](https://github.com/pathlyhq/pathly-sdk-ruby) | Ruby gem |
| [terraform-provider-pathly](https://github.com/Pathlyhq/terraform-provider-pathly) | Terraform / OpenTofu |
| [pathly-github-action](https://github.com/pathlyhq/pathly-github-action) | GitHub Action |
| [Pathly product](https://pathlyhq.com) | [Pathly monitoring](https://pathlyhq.com) |
## À propos de Pathly

[Pathly](https://pathlyhq.com) surveille tous les sites : il rejoue dans un vrai navigateur ce que font les visiteurs (contact, connexion, réservation, panier), indique l’étape qui bloque et garde la preuve (capture, étape, quoi faire). Produit : [pathlyhq.com](https://pathlyhq.com) · Développeurs : [pathlyhq.com/fr/developers](https://pathlyhq.com/fr/developers) · Tarifs : [pathlyhq.com/fr/pricing](https://pathlyhq.com/fr/pricing).

## Auteur

| | |
|---|---|
| **Entreprise** | Pathly |
| **Auteur** | Pathly |

Voir [AUTHORS](AUTHORS).

## Licence
Apache-2.0
