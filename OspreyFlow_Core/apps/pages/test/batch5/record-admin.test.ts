/**
 * Batch 5's capture of the Admin sections' Conduit answers for the test kit (0.7.5, batch 5). Skipped unless `RECORD_ADMIN=1`, so the
 * suite never writes a file: run it by hand when a section's reads change, then read the diff of `test/recorded/admin-*.json`.
 *
 *   RECORD_ADMIN=1 npx vitest run --root apps/pages test/batch5/record-admin.test.ts
 *
 * Each section is opened, signed in as an administrator holding every administration right, against the section's own fixture
 * Conduit (`test/govuk/admin*Conduit.ts`, which model what the real routes refuse: rule 15), through a proxy that writes down every
 * request the page made and what the fixture answered. Then every link in the page's main landmark to the same section is opened
 * too, one level deep, so that a section's sub-pages (a person, a role, a dataset, a new connection) are recorded with it. The
 * recording is `test/recorded/admin-<section>.json`, one answer for each distinct request (GETs only: the capture writes nothing).
 * Synthetic throughout (rule 9): the worlds below are the Admin tests' own made-up ones.
 */
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";
import { describe, it } from "vitest";

import { createApp } from "../../server/app.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { testClock } from "../support/clock.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { auditConduit } from "../govuk/adminAuditConduit.js";
import { connectionsConduit } from "../govuk/adminConnectionsConduit.js";
import type { ConnectionWorld } from "../govuk/adminConnectionsConduit.js";
import { dashboardsConduit } from "../govuk/adminDashboardsConduit.js";
import type { DashboardWorld } from "../govuk/adminDashboardsConduit.js";
import { datasetsConduit } from "../govuk/adminDatasetsConduit.js";
import type { DatasetWorld } from "../govuk/adminDatasetsConduit.js";
import { demoPacksConduit } from "../govuk/adminDemoPacksConduit.js";
import { gradingConduit } from "../govuk/adminGradingConduit.js";
import { mapsConduit } from "../govuk/adminMapsConduit.js";
import { modelsConduit } from "../govuk/adminModelsConduit.js";
import { operationsConduit } from "../govuk/adminOperationsConduit.js";
import { ADMINISTRATION, account, adminConduit } from "../govuk/adminPeopleConduit.js";
import { rolesConduit } from "../govuk/adminRolesConduit.js";
import { systemConduit } from "../govuk/adminSystemConduit.js";
import { themesConduit } from "../govuk/adminThemesConduit.js";

const RECORDED_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "recorded");
const EVERY_RIGHT = [...ADMINISTRATION, "manage_people"];

interface Fixture {
  url: string;
  stop?(): Promise<void>;
  close?(): Promise<void>;
}

const DATASETS: DatasetWorld[] = [
  { id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit", egress: "none", highest_marking: "OFFICIAL", kind: "source", promotion_policy: "author_promotes", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }, { id: "acct-bo", name: "Bo Sample", approves: true }] },
  { id: "ds-orders", name: "Orders", owning_unit: "North unit", egress: "contracted", highest_marking: null, kind: "drawn", promotion_policy: "second_person_reviews", authors: [{ id: "acct-ash", name: "Ash Example", approves: true }] },
  { id: "ds-joined", name: "Joined orders", owning_unit: "North unit", egress: "any", kind: "composite" },
] as DatasetWorld[];
const CONNECTIONS: ConnectionWorld[] = [
  { id: "conn-files", kind: "files", name: "Files", created_by: "system" },
  {
    id: "conn-sql", kind: "sql", name: "Supplier database", datasets: ["ds-suppliers"],
    settings: { kind: "sql", host: "db.example.org", port: 5432, database: "suppliers", user: "reader", secret: "READER_PASSWORD", tls: "verify-full", ca_certificate: "-----BEGIN CERTIFICATE-----SYNTHETIC", schemas: ["public"] },
    test: { ok: true, words: "Signed in over TLS; the login is read-only." },
  },
] as ConnectionWorld[];
const DASHBOARDS: DashboardWorld[] = [
  { client_id: "osprey-dashboard-orders", account_id: "svc-orders-0001", name: "orders", clearance: "OFFICIAL", org_unit: "North unit", last_pulled: "2026-11-28T09:15:00Z", cases_pulled: 2 },
] as DashboardWorld[];
const PEOPLE = [
  account({ id: "p-alex", username: "alex.example", name: "Alex Example", roles: ["analyst"] }),
  account({ id: "p-blake", username: "blake.sample", name: "Blake Sample", roles: ["osprey-admin"] }),
  account({ id: "p-drew", username: "drew.placeholder", name: "Drew Placeholder", enabled: false, roles: ["data_engineer"] }),
];

/** Each section, and how to start its fixture for `token`. */
const SECTIONS: Record<string, (token: string) => Promise<Fixture>> = {
  people: (token) => adminConduit({ readers: [{ token, rights: EVERY_RIGHT }], people: PEOPLE, units: ["unit-north", "unit-south"] }),
  roles: (token) => rolesConduit({ readers: [{ token, rights: EVERY_RIGHT }], custom: [{ id: "role-north", name: "Northern desk", rights: ["create_case", "read_reports"], holders: 3 }] } as Parameters<typeof rolesConduit>[0]),
  datasets: (token) => datasetsConduit({ readers: [{ token, rights: EVERY_RIGHT, unit: "North unit" }], datasets: DATASETS }),
  connections: (token) => connectionsConduit({ readers: [{ token, rights: EVERY_RIGHT }], connections: CONNECTIONS, datasets: [{ id: "ds-suppliers", name: "Suppliers", owning_unit: "North unit" }] } as Parameters<typeof connectionsConduit>[0]),
  operations: (token) => operationsConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  system: (token) => systemConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  models: (token) => modelsConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  maps: (token) => mapsConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  "grading-scheme": (token) => gradingConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  audit: (token) => auditConduit({ readers: [{ token, rights: EVERY_RIGHT, admin: true }] }),
  "demo-packs": (token) => demoPacksConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
  dashboards: (token) => dashboardsConduit({ readers: [{ token, rights: EVERY_RIGHT, clearance: "SECRET" }], dashboards: DASHBOARDS }),
  themes: (token) => themesConduit({ readers: [{ token, rights: EVERY_RIGHT }] }),
};

interface Answer {
  request: string;
  status: number;
  body?: unknown;
}

/** A proxy in front of `target` that writes down each request and the answer it was given. */
async function recordingProxy(target: string): Promise<{ url: string; answers: Map<string, Answer>; close(): Promise<void> }> {
  const answers = new Map<string, Answer>();
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      void (async () => {
        const url = new URL(req.url ?? "/", "http://recorded");
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string" && k !== "host" && k !== "content-length") headers[k] = v;
        const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
        const reply = await fetch(`${target}${url.pathname}${url.search}`, { method: req.method ?? "GET", headers, ...(body ? { body } : {}) });
        const text = await reply.text();
        const key = `${req.method} ${url.pathname}${url.search}`;
        if (req.method === "GET" || (req.method === "POST" && url.pathname === "/v1/session-events")) {
          if (url.pathname !== "/v1/session-events") answers.set(key, { request: key, status: reply.status, ...(text === "" ? {} : { body: JSON.parse(text) as unknown }) });
        }
        res.writeHead(reply.status, { "content-type": reply.headers.get("content-type") ?? "application/json" });
        res.end(text);
      })();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, answers, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

function sameSectionLinks(html: string, section: string): string[] {
  const doc = new JSDOM(html).window.document;
  const hrefs = Array.from(doc.querySelectorAll("main a[href]")).map((a) => a.getAttribute("href") ?? "");
  return [...new Set(hrefs.filter((h) => h.startsWith(`/admin?section=${section}&`)))];
}

describe.skipIf(process.env["RECORD_ADMIN"] !== "1")("capture: the Admin sections' recorded answers", () => {
  for (const [section, start] of Object.entries(SECTIONS)) {
    it(`records ${section}`, async () => {
      const token = bearer();
      const fixture = await start(token);
      const proxy = await recordingProxy(fixture.url);
      try {
        const app = createApp({
          store: new MemorySessionStore({ clock: testClock() }),
          identityProvider: providerFor(token),
          sessionSecret: generateSecret(48),
          pages: ALL_PAGES,
          tree: "govuk",
          forward: { conduitUrl: proxy.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 1024 * 1024, upstreamTimeoutSeconds: 2 },
        });
        const cookie = cookieFrom(await request(app).get("/session/sign-in"));
        const opened: string[] = [];
        let level = [`/admin?section=${section}`];
        for (let depth = 0; depth < 2 && level.length > 0; depth++) {
          const next: string[] = [];
          for (const href of level) {
            if (opened.includes(href)) continue;
            opened.push(href);
            const page = await request(app).get(href).set("Cookie", cookie);
            next.push(...sameSectionLinks(page.text, section).filter((h) => !opened.includes(h)));
          }
          level = [...new Set(next)];
        }
        for (const href of level) {
          if (opened.includes(href)) continue;
          opened.push(href);
          await request(app).get(href).set("Cookie", cookie);
        }
        const recording = {
          about: `Admin › ${section}, captured by test/batch5/record-admin.test.ts from test/govuk/ fixture Conduit for the section, as an administrator holding every administration right. Pages opened: ${opened.join(" ")}`,
          answers: [...proxy.answers.values()].sort((a, b) => a.request.localeCompare(b.request)),
        };
        writeFileSync(join(RECORDED_DIR, `admin-${section}.json`), `${JSON.stringify(recording, null, 2)}\n`);
      } finally {
        await proxy.close();
        await (fixture.stop ?? fixture.close)?.call(fixture);
      }
    }, 60_000);
  }
});
