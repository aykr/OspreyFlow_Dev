/**
 * The Studio pages' test world (slice IS5a): the real app with the real page list, an in-memory store, a fake Conduit that
 * refuses what the real one refuses, and a sign-in whose bearer is the fake's person's. Synthetic throughout (rule 9).
 */
import { PAGES } from "../../server/pageList.js";
import type { IdentityProvider } from "../../server/identity.js";
import type { PagesTree } from "../../server/config.js";
import type { PageModule } from "../../server/pages.js";
import type { MemorySessionStore, SessionStore } from "../../server/sessionStore.js";
import { build } from "./build.js";
import type { Built } from "./build.js";
import { fakeConduit } from "./fakeConduit.js";
import type { CaseRow, FakeConduit, Person } from "./fakeConduit.js";
import { csrfFromPage, request, signIn } from "./http.js";
import { testClock } from "./clock.js";
import { generateSecret } from "./secret.js";
import type { Signed } from "./http.js";

export const DATASET = "harbour-extract";
export const DATASET_NAME = "Harbour prison extract (synthetic)";
export const CASE_ID = "case-harbour";
/**
 * What every Load data page answers, with status 404, for a dataset that is not one of the person's unit's (`GET /v1/datasets`):
 * the same words for another unit's dataset and one that does not exist, and nothing of it read (R102, FC14; rule 3).
 */
export const NOT_THE_UNITS = "You can't open that dataset, or it does not exist.";

export function caseRow(over: Partial<CaseRow> = {}): CaseRow {
  return {
    id: CASE_ID,
    name: "Wing review",
    level: "author",
    created_at: "2026-11-01T09:00:00Z",
    created_by: "analyst-1",
    domains: ["niem"],
    datasets: [DATASET_NAME],
    dataset_ids: [DATASET],
    ...over,
  };
}

/** Made now, at random, held in memory and written nowhere: a bearer for the fake Conduit to know. */
export function bearer(): string {
  return `eyJ${generateSecret(24)}.${generateSecret(40)}.${generateSecret(43)}`;
}

export const ALL_RIGHTS = ["edit_target_model", "publish_pipelines", "edit_pipelines", "accept_types", "run_pipelines", "add_ingest_files"];

export function person(over: Partial<Person> = {}): Person {
  return { token: bearer(), rights: ALL_RIGHTS, cases: [caseRow()], ...over };
}

export function providerFor(token: string, subject = "sub-studio-test"): IdentityProvider {
  return {
    async signIn() {
      return {
        subject,
        displayName: "Alex Example",
        accessToken: token,
        refreshToken: `refresh-${token}`,
        idpSessionExpiresAt: Date.now() + 10 * 3600 * 1000,
      };
    },
  };
}

export interface World extends Built {
  conduit: FakeConduit;
  me: Person;
  signed: Signed;
  logs: string[];
  /** A GET as the signed-in person. */
  get(url: string): ReturnType<ReturnType<typeof request>["get"]>;
  /**
   * A url-encoded POST of fields that may repeat (a group of tick boxes sends one `link` for each), as the signed-in person, with the
   * anti-forgery token unless `csrf` is `false` or text. The pairs are sent as they are, in order.
   */
  postPairs(url: string, pairs: [string, string][], csrf?: string | false): ReturnType<ReturnType<typeof request>["post"]>;
  /** A url-encoded POST as the signed-in person, with the anti-forgery token unless `csrf` is `false` or text. */
  post(url: string, fields: Record<string, string>, csrf?: string | false): ReturnType<ReturnType<typeof request>["post"]>;
  stop(): Promise<void>;
}

export interface WorldOptions {
  /** The tree the service serves (`OSPREY_PAGES_TREE`): the Default tree when left out (slices IS4a and GS0: a page of both trees). */
  tree?: PagesTree;
  /** How long the sign-in lasts by the app's own clock, in seconds, when a test wants the session's end to be near. */
  sessionSeconds?: number;
  /**
   * Keep the held folder apart from the session store, as a deployment does, and write down the key of every `set` the
   * session store is given into this list, so a test can show that no folder reaches it (the deployment's Valkey saves to disk).
   */
  sessionStoreWrites?: string[];
  /** The page list, when a test wants its own (a throw-away page beside the real ones): the real list when left out. */
  pages?: readonly PageModule[];
  /** Extra template folders, searched after the tree's. */
  viewDirs?: readonly string[];
  /**
   * The fake Conduit to start, when a test wants routes `fakeConduit.ts` does not answer (slice PV1: the pipeline editor's own
   * fake, `pipelineEditorConduit.ts`, which answers its routes and passes every other on to `fakeConduit`): `fakeConduit` when
   * left out.
   */
  conduit?: (people: Person[]) => Promise<FakeConduit>;
  /**
   * The built assets' folder and names, when a test reads which module a page loads (slice IS4g2a): none when left out, so a
   * page draws no module script, as on a service whose assets were never built.
   */
  assets?: { dir: string; manifest: Record<string, string> };
}

export async function world(me: Person = person(), others: Person[] = [], options: WorldOptions = {}): Promise<World> {
  const conduit = await (options.conduit ?? fakeConduit)([me, ...others]);
  const logs: string[] = [];
  const clock = testClock();
  const base = providerFor(me.token);
  const identityProvider: IdentityProvider =
    options.sessionSeconds === undefined
      ? base
      : {
          async signIn(...args) {
            const session = await base.signIn(...args);
            return { ...session, idpSessionExpiresAt: clock() + (options.sessionSeconds as number) * 1000 };
          },
        };
  const built = build({
    clock,
    pages: options.pages ?? PAGES,
    ...(options.tree ? { tree: options.tree } : {}),
    ...(options.viewDirs ? { viewDirs: options.viewDirs } : {}),
    ...(options.assets ? { assets: options.assets } : {}),
    ...(options.sessionStoreWrites
      ? {
          stagedApart: true,
          wrapStore: (inner: MemorySessionStore): SessionStore => {
            const writes = options.sessionStoreWrites as string[];
            return {
              get: (key) => inner.get(key),
              set: (key, value, ttl) => {
                writes.push(key);
                return inner.set(key, value, ttl);
              },
              expire: (key, ttl) => inner.expire(key, ttl),
              del: (key) => inner.del(key),
              take: (key) => inner.take(key),
              listKeys: (prefix) => inner.listKeys(prefix),
              claim: (key, value, ttl) => inner.claim(key, value, ttl),
            };
          },
        }
      : {}),
    identityProvider,
    forward: { conduitUrl: conduit.url, bodyMaxBytes: 1024 * 1024, uploadMaxBytes: 8 * 1024 * 1024, upstreamTimeoutSeconds: 5 },
    log: (message) => logs.push(message),
  });
  const signed = await signIn(built.app);
  // The sign-in's own Home render (FRM1: HM1 and the frame) is not a page's: its reads are no case's calls.
  conduit.calls.splice(0);
  const api = request(built.app);
  return {
    ...built,
    conduit,
    me,
    signed,
    logs,
    get: (url) => api.get(url).set("Cookie", signed.cookie),
    postPairs: (url, pairs, csrf) => {
      const token = csrf === false ? undefined : (csrf ?? signed.csrf);
      const all: [string, string][] = token === undefined ? pairs : [["_csrf", token], ...pairs];
      return api.post(url).set("Cookie", signed.cookie).type("form").send(new URLSearchParams(all).toString());
    },
    post: (url, fields, csrf) => {
      const token = csrf === false ? undefined : (csrf ?? signed.csrf);
      const body = token === undefined ? fields : { _csrf: token, ...fields };
      return api.post(url).set("Cookie", signed.cookie).type("form").send(body);
    },
    stop: () => conduit.stop(),
  };
}

export { csrfFromPage };

/** What a page says in its text: tags dropped, entities for the five characters undone, runs of space made one. */
export function textOf(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything a person's browser, a proxy, a log or the store's key names could carry. */
export interface Observations {
  /** Each response's text and headers, in full. */
  responses: { text: string; headers: Record<string, unknown> }[];
  /** Every log line and everything written to the console. */
  logs: string[];
  /** The store's key names (never values: the staged bundle is the store's to hold). */
  keys: string[];
  /** Every address the browser was sent to or asked for. */
  urls: string[];
}

/** Where a planted marker is found, by place; empty when it is nowhere it must not be. */
export function findLeaks(marker: string, seen: Observations): string[] {
  const found: string[] = [];
  const has = (text: string): boolean => [marker, encodeURIComponent(marker), Buffer.from(marker).toString("base64")].some((form) => text.includes(form));
  seen.responses.forEach((r, i) => {
    if (has(r.text)) found.push(`response ${i} body`);
    if (has(JSON.stringify(r.headers))) found.push(`response ${i} headers`);
  });
  seen.logs.forEach((line, i) => has(line) && found.push(`log line ${i}`));
  seen.keys.forEach((key) => has(key) && found.push(`store key ${key}`));
  seen.urls.forEach((url) => has(url) && found.push(`address ${url}`));
  return found;
}
