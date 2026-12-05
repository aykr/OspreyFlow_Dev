/**
 * What one request keeps of the person's own case list (`server/requestReads.ts`; the owner's answer S2 (ii)): the unfiltered list read
 * with GET, the bare path with or without its trailing slash (the frame review's nit), and nothing else.
 * Which test fails (rule 12): the list read at `/v1/investigations/` read again by the frame -> RR1; a filtered list, another path, a
 * write, or a read outside a request kept as the list -> RR2.
 */
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";

import type { Reply } from "../../server/conduit.js";
import { caseListRead, noteRead, requestReads } from "../../server/requestReads.js";

const reply: Reply = { status: 200, json: [], text: "[]" };
const inRequest = (body: () => void): void => {
  requestReads()({} as Request, {} as Response, body);
};

describe("the request's own case-list read", () => {
  it("RR1: the bare list read is kept with or without its trailing slash", () => {
    for (const path of ["/v1/investigations", "/v1/investigations/"]) {
      inRequest(() => {
        noteRead("GET", new URL(`http://conduit${path}`), reply);
        expect(caseListRead(), path).toBe(reply);
      });
    }
  });

  it("RR2: a filtered list, another path, a write and a read outside a request are not kept", () => {
    for (const [method, path] of [["GET", "/v1/investigations?q=quay"], ["GET", "/v1/investigations/c-quay"], ["POST", "/v1/investigations"]] as const) {
      inRequest(() => {
        noteRead(method, new URL(`http://conduit${path}`), reply);
        expect(caseListRead(), `${method} ${path}`).toBeUndefined();
      });
    }
    noteRead("GET", new URL("http://conduit/v1/investigations"), reply);
    expect(caseListRead()).toBeUndefined();
  });
});
