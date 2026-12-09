/**
 * What one request has already read of the person's own case list (0.7.5 group 4, FRAME; the owner's answer of 5 December 2026, 12:21,
 * S2 (ii)): the frame names the case on every case page from that list, and a page that has read it already must not have it read twice
 * in one render (each page's "each read once per render" rule).
 *
 * - **What is kept:** the answer to `GET /v1/investigations` with no query, as the person, made through `conduitFor` while this request
 *   is handled. Only that read: a filtered list (`?q=`) is not the whole list and is never kept. Nothing else, and never the token.
 * - **For how long:** the request alone. The store is opened for each request by `requestReads()` (an `AsyncLocalStorage`), so one
 *   person's answer is never another's, and nothing outlives the response.
 * - **Who reads it:** the frame's places (`places.ts`), which reads the list itself only where the page did not.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import type { RequestHandler } from "express";

import type { Reply } from "./conduit.js";

interface Reads {
  caseList?: Reply;
  /** The person's rights, as a page of this request read them (`GET /v1/me/rights`); the way back reuses them (`wayBack.ts`). */
  rights?: Reply;
}

const store = new AsyncLocalStorage<Reads>();

/** The path of the person's own case list, unfiltered. */
export const CASE_LIST_PATH = "/v1/investigations";

/** Opens this request's store: every call made while the request is handled is noted in it. */
export function requestReads(): RequestHandler {
  return (_req, _res, next) => store.run({}, next);
}

/** Notes a call's answer when it is the person's own unfiltered case list, read with GET (`conduitFor` calls this for each answer). */
export function noteRead(method: string, url: URL, reply: Reply): void {
  if (method === "GET" && url.pathname === "/v1/me/rights" && reply.status === 200) {
    const own = store.getStore();
    if (own !== undefined) own.rights = reply;
  }
  // The bare path with or without its trailing slash (the frame review's nit): the same list.
  if (method !== "GET" || url.pathname.replace(/\/$/, "") !== CASE_LIST_PATH || url.search !== "") return;
  const reads = store.getStore();
  if (reads !== undefined) reads.caseList = reply;
}

/** The person's own case list as this request has already read it, or undefined when it has not. */
export function caseListRead(): Reply | undefined {
  return store.getStore()?.caseList;
}

/** The person's rights as this request has already read them (a 200), or undefined when it has not. */
export function rightsReadAlready(): Reply | undefined {
  return store.getStore()?.rights;
}
