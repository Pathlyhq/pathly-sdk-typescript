/**
 * HTTP server simulated from the OpenAPI contract of the Pathly API.
 *
 * `test/fixtures/openapi.json` holds the operations this SDK calls, taken
 * from the contract the API publishes (`/public/openapi.json`). The server
 * refuses any call the contract does not describe: unknown route or method,
 * undeclared query parameter, malformed path id, body field that is missing,
 * unknown, of the wrong type or outside its enum. A client that drifts from
 * the API therefore fails here instead of in production.
 */

import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

type Schema = {
  type?: string;
  format?: string;
  enum?: unknown[];
  nullable?: boolean;
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean;
  items?: Schema;
};

type Parameter = { name: string; in: string; required?: boolean; schema?: Schema };

type Operation = {
  operationId: string;
  parameters?: Parameter[];
  requestBody?: { content: { "application/json": { schema: Schema } } };
  responses: Record<string, unknown>;
};

type Contract = { paths: Record<string, Record<string, Operation>> };

export type Recorded = {
  operationId: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: IncomingMessage["headers"];
  body: unknown;
};

export type Reply = { status?: number; body?: unknown };
export type Handler = (call: Recorded) => Reply;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const contract = JSON.parse(
  readFileSync(new URL("./fixtures/openapi.json", import.meta.url), "utf8"),
) as Contract;

/** Every `operationId` of the contract. */
export function operationIds(): string[] {
  return Object.values(contract.paths).flatMap((item) =>
    Object.values(item).map((op) => op.operationId),
  );
}

function checkFormat(value: string, format: string | undefined, at: string): string[] {
  if (format === "uuid" && !UUID.test(value)) return [`${at}: not a uuid`];
  if (format === "email" && !/^[^@\s]+@[^@\s]+$/.test(value)) return [`${at}: not an email`];
  if (format === "date-time" && Number.isNaN(Date.parse(value))) return [`${at}: not a date-time`];
  if (format === "uri" && !/^https?:\/\//.test(value)) return [`${at}: not a uri`];
  return [];
}

/** Errors of `value` against `schema`, empty when it conforms. */
export function validate(value: unknown, schema: Schema, at = "body"): string[] {
  if (value === null) return schema.nullable ? [] : [`${at}: null not allowed`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at}: ${String(value)} not in enum`];
  switch (schema.type) {
    case "string":
      return typeof value === "string" ? checkFormat(value, schema.format, at) : [`${at}: string expected`];
    case "integer":
      return Number.isInteger(value) ? [] : [`${at}: integer expected`];
    case "number":
      return typeof value === "number" ? [] : [`${at}: number expected`];
    case "boolean":
      return typeof value === "boolean" ? [] : [`${at}: boolean expected`];
    case "array":
      if (!Array.isArray(value)) return [`${at}: array expected`];
      return value.flatMap((v, i) => (schema.items ? validate(v, schema.items, `${at}.${i}`) : []));
    case "object": {
      if (typeof value !== "object" || Array.isArray(value)) return [`${at}: object expected`];
      const obj = value as Record<string, unknown>;
      const props = schema.properties ?? {};
      const errors = (schema.required ?? [])
        .filter((k) => !(k in obj))
        .map((k) => `${at}.${k}: required`);
      for (const [k, v] of Object.entries(obj)) {
        const prop = props[k];
        if (prop) errors.push(...validate(v, prop, `${at}.${k}`));
        else if (schema.additionalProperties === false) errors.push(`${at}.${k}: not in the contract`);
      }
      return errors;
    }
    default:
      return [];
  }
}

function matcher(template: string): RegExp {
  return new RegExp(`^${template.replace(/\{[^}]+\}/g, "([^/]+)")}$`);
}

const routes = Object.entries(contract.paths).flatMap(([template, item]) =>
  Object.entries(item).map(([method, op]) => ({
    template,
    method: method.toUpperCase(),
    re: matcher(template),
    op,
  })),
);

function firstSuccess(op: Operation): number {
  const code = Object.keys(op.responses).find((c) => c.startsWith("2"));
  return Number(code ?? 200);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export type MockServer = {
  url: string;
  calls: Recorded[];
  /** Contract violations seen so far; a passing test leaves it empty. */
  violations: string[];
  on(operationId: string, handler: Handler): void;
  close(): Promise<void>;
};

export async function startMockServer(): Promise<MockServer> {
  const calls: Recorded[] = [];
  const violations: string[] = [];
  const handlers = new Map<string, Handler>();

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://mock");
    const method = req.method ?? "GET";
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const reject = (message: string) => {
      violations.push(`${method} ${url.pathname}: ${message}`);
      send(400, { error: message });
    };

    const route = routes.find((r) => r.method === method && r.re.test(url.pathname));
    if (!route) {
      reject("operation not in the contract");
      return;
    }
    const { op } = route;
    if (req.headers.authorization !== "Bearer test-token") {
      send(401, { error: "unauthorized" });
      return;
    }

    const params = op.parameters ?? [];
    const pathValues = route.re.exec(url.pathname)?.slice(1) ?? [];
    const pathParams = params.filter((p) => p.in === "path");
    const errors: string[] = [];
    pathParams.forEach((p, i) => {
      errors.push(...validate(decodeURIComponent(pathValues[i] ?? ""), p.schema ?? {}, `path.${p.name}`));
    });

    const query: Record<string, string> = {};
    for (const [k, v] of url.searchParams) {
      query[k] = v;
      const declared = params.find((p) => p.in === "query" && p.name === k);
      if (!declared) {
        errors.push(`query.${k}: not in the contract`);
        continue;
      }
      const value = declared.schema?.type === "integer" ? Number(v) : v;
      errors.push(...validate(value, declared.schema ?? {}, `query.${k}`));
    }
    if (req.headers["idempotency-key"] !== undefined) {
      const declared = params.some((p) => p.in === "header" && p.name === "Idempotency-Key");
      if (!declared) errors.push("header Idempotency-Key: not in the contract");
    }

    const raw = await readBody(req);
    let body: unknown;
    if (raw.length > 0) {
      try {
        body = JSON.parse(raw);
      } catch {
        errors.push("body: not JSON");
      }
    }
    const schema = op.requestBody?.content["application/json"].schema;
    if (schema && body === undefined) errors.push("body: required");
    if (!schema && body !== undefined) errors.push("body: the operation takes none");
    if (schema && body !== undefined) errors.push(...validate(body, schema));

    if (errors.length > 0) {
      reject(errors.join("; "));
      return;
    }

    const call: Recorded = {
      operationId: op.operationId,
      method,
      path: url.pathname,
      query,
      headers: req.headers,
      body,
    };
    calls.push(call);
    const handler = handlers.get(op.operationId);
    const reply = handler ? handler(call) : {};
    send(reply.status ?? firstSuccess(op), reply.body ?? {});
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    violations,
    on(operationId, handler) {
      if (!operationIds().includes(operationId)) {
        throw new Error(`${operationId} is not in the contract`);
      }
      handlers.set(operationId, handler);
    },
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}
