/**
 * One design system (0.7.5 foundation, slice D4; the owner's ruling F3 of 1 December 2026: "Delete … the default look"). The
 * page service has one tree, the GOV.UK tree: a service started with no tree setting serves it, a setting naming the Default
 * tree is refused at start in words, and the Default tree's folder and its tests are gone. `OSPREY_PAGES_TREE` stays as a
 * setting the harness may still render, but `govuk` is the only value it takes.
 *
 * Which test fails if it is broken: D4a (a service with no setting serving the Default tree's Home), D4b (`default`
 * accepted), D4c (the folder or the list of trees kept), D4d (a page left that only the Default tree served).
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { loadConfig, PAGES_TREES } from "../../server/config.js";
import { ALL_PAGES } from "../../server/allPages.js";
import { treesOf } from "../../server/pages.js";
import { MemorySessionStore } from "../../server/sessionStore.js";
import { main } from "../../server/start.js";
import type { Running } from "../../server/start.js";
import { captureOutput } from "../support/capture.js";
import { cookieFrom, request } from "../support/http.js";
import { generateSecret } from "../support/secret.js";
import { bearer, providerFor } from "../support/studioWorld.js";

const PAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const running: Running[] = [];
afterEach(async () => {
  while (running.length > 0) await running.pop()?.stop();
});

async function start(env: NodeJS.ProcessEnv) {
  const heard = { errors: [] as string[], exits: [] as number[] };
  const io = { log: () => undefined, error: (m: string) => void heard.errors.push(m), exit: (c: number) => void heard.exits.push(c) };
  const captured = captureOutput();
  let result: Running | undefined;
  try {
    result = await main(
      { OSPREY_PAGES_PORT: "0", OSPREY_PAGES_SESSION_SECRET: generateSecret(48), ...env },
      io,
      { store: new MemorySessionStore(), host: "127.0.0.1", assets: null, identityProvider: providerFor(bearer()) },
    );
  } finally {
    captured.restore();
  }
  if (result) running.push(result);
  return { result, heard };
}

describe("the page service has one tree, the GOV.UK tree", () => {
  it("D4a: started with no tree setting, it serves the GOV.UK Home and the GOV.UK Help page", async () => {
    const { result } = await start({});
    expect(result).toBeDefined();
    const server = (result as Running).server;
    const cookie = cookieFrom(await request(server).get("/session/sign-in"));
    const home = await request(server).get("/").set("Cookie", cookie);
    expect(home.status).toBe(200);
    expect(home.text).toContain('data-tree="govuk"');
    expect(home.text).toContain("<h1>Home</h1>");
    expect((await request(server).get("/help").set("Cookie", cookie)).status).toBe(200);
    expect(loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48) }).tree).toBe("govuk");
  });

  it("D4b: a setting naming the Default tree is refused at start, in words", async () => {
    const { result, heard } = await start({ OSPREY_PAGES_TREE: "default" });
    expect(result).toBeUndefined();
    expect(heard.exits).toEqual([1]);
    expect(heard.errors.join("\n")).toContain("OSPREY_PAGES_TREE");
    expect(() => loadConfig({ OSPREY_PAGES_SESSION_SECRET: generateSecret(48), OSPREY_PAGES_TREE: "default" })).toThrow(/OSPREY_PAGES_TREE/);
  });

  it("D4c: the Default tree's folder, its tests and its name in the list of trees are gone", () => {
    expect(existsSync(join(PAGES_DIR, "tree-default"))).toBe(false);
    expect(existsSync(join(PAGES_DIR, "test", "default"))).toBe(false);
    expect([...PAGES_TREES]).toEqual(["govuk"]);
  });

  it("D4d: every page in the table is a GOV.UK page", () => {
    const notGovuk = ALL_PAGES.filter((page) => treesOf(page).join() !== "govuk");
    expect(notGovuk.map((page) => `${page.id} ${page.path}`)).toEqual([]);
  });
});
