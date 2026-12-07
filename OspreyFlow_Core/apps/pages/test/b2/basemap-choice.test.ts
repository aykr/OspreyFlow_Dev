/**
 * B2 FE8: the map a person chose is theirs (`server/basemapChoice.ts`): read back only for the person who chose it.
 *
 * Which test fails if it is broken (rule 12):
 *  - another person signing in on the same browser given the last person's map                -> BC1
 *  - a cookie naming a map outside the four, or shaped otherwise, read as a choice              -> BC2
 *  - nobody signed in, yet a choice remembered                                                  -> BC3
 */
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";

import { BASEMAP_COOKIE, basemapFor, rememberBasemap } from "../../server/basemapChoice.js";

const req = (subject: string | undefined, cookie?: string): Request => ({ session: subject === undefined ? {} : { auth: { subject } }, headers: cookie === undefined ? {} : { cookie } }) as unknown as Request;

function remembered(subject: string, choice: "plain" | "contrast"): string {
  let set = "";
  const res = { cookie: (name: string, value: string) => void (set = `${name}=${value}`) } as unknown as Response;
  expect(rememberBasemap(req(subject), res, choice)).toBe(true);
  return set;
}

describe("the map a person chose (B2 FE8)", () => {
  it("BC1: the choice is read back for the person who made it, and not for anyone else on the same browser", () => {
    const cookie = remembered("subject-a", "contrast");
    expect(cookie.startsWith(`${BASEMAP_COOKIE}=contrast.`)).toBe(true);
    expect(cookie).not.toContain("subject-a");
    expect(basemapFor(req("subject-a", `other=1; ${cookie}`))).toBe("contrast");
    expect(basemapFor(req("subject-b", cookie))).toBe("streets");
  });

  it("BC2: a cookie naming no map of the four, or of another shape, is Streets", () => {
    const digest = remembered("subject-a", "plain").split(".")[1] ?? "";
    for (const value of [`aerial.${digest}`, `plain.${digest}.x`, "plain", `plain.${digest.slice(1)}`]) {
      expect(basemapFor(req("subject-a", `${BASEMAP_COOKIE}=${value}`)), value).toBe("streets");
    }
  });

  it("BC3: with no one signed in nothing is remembered, and the map is Streets", () => {
    const res = { cookie: () => { throw new Error("no cookie may be set"); } } as unknown as Response;
    expect(rememberBasemap(req(undefined), res, "plain")).toBe(false);
    expect(basemapFor(req(undefined, `${BASEMAP_COOKIE}=plain.0123456789abcdef`))).toBe("streets");
  });
});
