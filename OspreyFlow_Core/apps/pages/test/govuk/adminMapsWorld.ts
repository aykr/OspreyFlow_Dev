/**
 * The world an Admin › Maps write test runs in (slice AD3s; the same as `adminModelsWorld.ts`'s, over the Maps fixture Conduit,
 * `adminMapsConduit.ts`): with a session store whose every write is kept (a Valkey double), every log line and console line
 * caught, and every answer the browser was given kept, so that a test can say where a synthetic key was found, if anywhere.
 */
import type { Express } from "express";
import { vi } from "vitest";

import { createApp } from "../../server/app.js";
import { PAGES } from "../../server/pageList.js";
import { ValkeySessionStore } from "../../server/sessionStore.js";
import type { ValkeyClient } from "../../server/sessionStore.js";
import { cookieFrom, csrfFromPage, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";
import { MANAGE_GEOSPATIAL, mapsConduit } from "./adminMapsConduit.js";
import type { Call, MapsConduit, MapsConduitOptions } from "./adminMapsConduit.js";

/** Synthetic and plainly fake: no provider issues a key of this shape. */
export const KEY = "sk-test-0000-synthetic";
export const SECTION = "/admin?section=maps";
export const NOWHERE = "/nothing-is-served-here";

/** A Valkey double that keeps every value ever written, not only the last, so that a key held for one request is still found. */
function valkeyDouble(): ValkeyClient & { written: string[] } {
  const data = new Map<string, string>();
  const written: string[] = [];
  const client = {
    written,
    async set(key: string, value: string): Promise<"OK" | null> {
      written.push(`${key} ${value}`);
      data.set(key, value);
      return "OK";
    },
    async get(key: string): Promise<string | null> {
      return data.get(key) ?? null;
    },
    async expire(key: string): Promise<number> {
      return data.has(key) ? 1 : 0;
    },
    async del(...keys: string[]): Promise<number> {
      let n = 0;
      for (const key of keys) if (data.delete(key)) n += 1;
      return n;
    },
    async getdel(key: string): Promise<string | null> {
      const value = data.get(key) ?? null;
      data.delete(key);
      return value;
    },
  };
  return client as ValkeyClient & { written: string[] };
}

export interface Answer {
  status: number;
  headers: Record<string, unknown>;
  text: string;
}

export interface World {
  app: Express;
  conduit: MapsConduit;
  /** The signed-in person's bearer at the fixture, for a test that asks the fixture itself (rule 15). */
  token: string;
  cookie: string;
  csrf: string;
  valkey: ValkeyClient & { written: string[] };
  logged: string[];
  consoled: string[];
  answers: Answer[];
}

/** Catches every console line from here on; `vi.restoreAllMocks()` in the test's `afterEach` puts the console back. */
export function catchConsole(into: string[]): void {
  for (const method of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void into.push(args.map(String).join(" ")));
  }
}

export async function mapsWorld(conduits: MapsConduit[], options: Partial<MapsConduitOptions> & { rights?: string[] } = {}): Promise<World> {
  const token = bearer();
  const { rights, ...rest } = options;
  const conduit = await mapsConduit({ readers: [{ token, rights: rights ?? [MANAGE_GEOSPATIAL] }], ...rest });
  conduits.push(conduit);
  const valkey = valkeyDouble();
  const logged: string[] = [];
  const consoled: string[] = [];
  catchConsole(consoled);
  const app = createApp({
    store: new ValkeySessionStore(valkey),
    identityProvider: providerFor(token),
    sessionSecret: generateSecret(48),
    pages: PAGES,
    tree: "govuk",
    log: (message: string) => void logged.push(message),
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024, uploadMaxBytes: 1024, upstreamTimeoutSeconds: 2 },
  });
  const cookie = cookieFrom(await request(app).get("/session/sign-in"));
  const home = await request(app).get("/").set("Cookie", cookie);
  conduit.calls.splice(0);
  return { app, conduit, token, cookie, csrf: csrfFromPage(home.text), valkey, logged, consoled, answers: [] };
}

export const kept = <T extends Answer>(w: World, res: T): T => {
  w.answers.push({ status: res.status, headers: res.headers, text: res.text ?? "" });
  return res;
};
export const getAs = async (w: World, path: string) => kept(w, await request(w.app).get(path).set("Cookie", w.cookie));
/** A form posted as the browser posts it; `csrf: null` leaves the anti-forgery token out. */
export const postAs = async (w: World, path: string, fields: Record<string, string>, csrf: string | null = w.csrf) =>
  kept(w, await request(w.app).post(path).set("Cookie", w.cookie).type("form").send(csrf === null ? fields : { _csrf: csrf, ...fields }));
export const calls = (c: MapsConduit): string[] => c.calls.map((call) => `${call.method} ${call.url}`);
export const writes = (c: MapsConduit): string[] => c.calls.filter((call) => call.method !== "GET").map((call) => `${call.method} ${call.url} ${call.body}`);
export const strip = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "");
export const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(strip(html))?.[1] ?? "";
const steady = (html: string): string => html.replace(/nonce="[^"]*"/g, 'nonce="N"').replace(/(name="csrf-token" content=|name="_csrf" value=)"[^"]*"/g, '$1"T"');
export const notFoundProblems = (a: { status: number; text: string }, b: { status: number; text: string }): string[] =>
  a.status === 404 && b.status === 404 && steady(a.text) === steady(b.text) ? [] : [`the answer (${a.status}) is not the page of a path nothing serves`];

export interface Form {
  method: string;
  action: string;
  fields: string[];
  inputs: string[];
}
/** Every form in the main landmark: its method, its action, its fields' names and its inputs' own tags. */
export const formsOf = (html: string): Form[] =>
  [...mainOf(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)].map((f) => ({
    method: /method="([^"]*)"/.exec(f[1] as string)?.[1] ?? "",
    action: (/action="([^"]*)"/.exec(f[1] as string)?.[1] ?? "").replace(/&amp;/g, "&"),
    fields: [...(f[2] as string).matchAll(/\bname="([^"]*)"/g)].map((m) => m[1] as string),
    inputs: [...(f[2] as string).matchAll(/<input\b[^>]*>/g)].map((m) => m[0]),
  }));
export const inputNamed = (html: string, name: string): string | undefined => formsOf(html).flatMap((f) => f.inputs).find((i) => new RegExp(`\\bname="${name}"`).test(i));

/**
 * Where the key was found, if anywhere but the body of the one call allowed to carry it (`carries`): every answer the browser was given
 * (body and headers), every session record ever written, every log line (the service's and the console's), and every other call to
 * the Conduit (address, headers, body). More than one carrying call is itself a finding: a key is sent once.
 */
export function keyFoundIn(w: World, carries: (call: Call) => boolean, key: string = KEY): string[] {
  const found: string[] = [];
  w.answers.forEach((a, i) => {
    if (a.text.includes(key)) found.push(`answer ${i}'s body`);
    if (JSON.stringify(a.headers).includes(key)) found.push(`answer ${i}'s headers`);
  });
  if (w.valkey.written.some((v) => v.includes(key))) found.push("a session record");
  if ([...w.logged, ...w.consoled].some((line) => line.includes(key))) found.push("a log line");
  const carriers = w.conduit.calls.filter((c) => carries(c) && c.body.includes(key));
  w.conduit.calls.forEach((c, i) => {
    if (c.url.includes(key) || JSON.stringify(c.headers).includes(key)) found.push(`call ${i}'s address or headers`);
    if (c.body.includes(key) && !(carriers.length === 1 && c === carriers[0])) found.push(`call ${i}'s body (${c.method} ${c.url})`);
  });
  return found;
}
