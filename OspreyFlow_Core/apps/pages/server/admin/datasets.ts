/**
 * Admin › Datasets, a section of the Admin page (slice AD3h; ADR-136 decision 2; ADR-145 decision 8 and Amendment 4 decision 6; ADR-152
 * decisions 5, 6 and 12; FUNCTIONS row `admin`; scenario DS):
 *
 *   GET   /admin?section=datasets                    every dataset as a table, each name a link to its own page
 *   GET   /admin?section=datasets&dataset=<id>       a dataset's own page: its egress and its promotion policy, who can approve, and
 *                                                    its Authors by name (slice AD3i)
 *   GET   /admin?section=datasets&dataset=<id>&owners=1   *Change owner…*: React's one field, account ids (slice AD3i)
 *   POST  /admin?section=datasets                    action=egress: one `PUT …/{id}/egress`; action=promotion-policy: one `PUT …/promotion-policy`;
 *                                                    action=owners (slice AD3i): one `PUT …/{id}/owners` with exactly `{"people"}`;
 *                                                    action=dry-run (slice AD3j): one `POST …/cases/{case}/{merge|delete}/dry-run`,
 *                                                    answered by its own result page; action=delete-layer: one `POST …/cases/{case}/delete`
 *
 * The linked cases (slice AD3j; ADR-143 Amendment 2 decisions 1 and 2, Amendment 5): the dataset's page reads `GET …/{id}/cases` after
 * its Authors and draws every case reading it, its state and its layer as counts, never its contents. A removed case read directly offers
 * its dry runs (a merge's only when the dataset is no composite), each a plain form.
 *
 * It reads as the person, through the same door a script's call takes (`conduit.ts`). The Conduit authorises every read and write behind
 * the right to administer the system and, on one dataset, the administrator's own unit (SE4c): this section checks no right itself and
 * adds no rule of its own (the owner's answer A-O-A4 (a)). Its own read decides first: the list (`GET /v1/admin/datasets`). A refusal of
 * it is the page of a path nothing serves and nothing more is asked; a dataset not in it is that same page. Only then a dataset's Authors
 * (`GET …/{id}/authors`), and then the frame's rights.
 *
 * Another unit's dataset. The list is every dataset of the deployment, whatever the administrator's unit, and every route on one dataset
 * answers another unit's (or any, to an administrator with no unit) as it answers no dataset: 404 `dataset_not_found`. For a dataset the
 * list holds, that refusal is drawn in words, from the name and unit the list gave (the owner's answer, 29 November 2026: "draw the
 * Conduit's refusal in words where it refuses"), with no form and no Author: it tells nothing the list did not.
 *
 * A write reads the list first, as the person, and sends exactly the route's model: `{"egress"}` or `{"promotion_policy"}`. A value
 * that is none of the model's is refused on the page and nothing is sent. A save is a `303` back to the dataset's page, which says once
 * what was saved (React's words); a refusal is that page again, the Conduit's words in an error summary, never its code. A composite is
 * offered no policy form (React's sentence instead); a policy posted for one by hand is the Conduit's 409, said in its words.
 */
import type { Request } from "express";

import { ConduitUnreachable, v1 } from "../conduit.js";
import type { Call, Conduit, Reply } from "../conduit.js";
import { doneWhere, sizeWords } from "@ospreyflow/glass-shared";
import { ADMIN_DATASETS_WORDS as W, EGRESS, POLICY, accountsOf, authorName, authorsOf, casesOf, datasetsOf, deletedOf, dryRunOf, sentence } from "../views/adminDatasetsWords.js";
import type { AdminDataset, Authors, LinkedCase } from "../views/adminDatasetsWords.js";
import { refusalWords } from "../views/studioWords.js";
import { placeNamesOnThePages } from "../views/adminWords.js";
import { ask, refused } from "./section.js";
import type { Access, AdminSection, SectionOutcome } from "./section.js";

declare module "express-session" {
  interface SessionData {
    /** What a dataset's page saved, said once by that dataset's page (slice AD3h). Words and the dataset's id only. */
    datasetSaid?: { id: string; words: string };
  }
}

export const DATASETS_HREF = "/admin?section=datasets";
export const datasetHref = (id: string): string => `${DATASETS_HREF}&dataset=${encodeURIComponent(id)}`;
/** A dataset's id as the query and the form carry it: what the store makes (`new_id()`), never a space or a slash. */
export const DATASET_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const QUERY_KEYS = new Set(["section", "dataset", "owners"]);

type Errors = { field: string; words: string }[];

function page(status: number, title: string, view: Record<string, unknown>, frame: boolean): SectionOutcome {
  const context = { title, page: "admin-datasets", words: W, view, action: DATASETS_HREF, datasetsHref: DATASETS_HREF };
  return { kind: "page", status, template: "admin/datasets", context, frame };
}
const message = (status: number, words: string): SectionOutcome => page(status, W.title, { kind: "message", words }, false);
const unreadable = (status = 502): SectionOutcome => message(status, W.unreadable);
const notDone = (status = 502): SectionOutcome => message(status, W.notDone);
const ended = (): SectionOutcome => message(401, refusalWords(401, undefined, ""));
const stops = (r: unknown): r is SectionOutcome => typeof r === "object" && r !== null && "kind" in r && typeof (r as { kind: unknown }).kind === "string";

async function write(conduit: Conduit, call: Call): Promise<Reply | undefined> {
  try {
    return await conduit(call);
  } catch (error) {
    if (error instanceof ConduitUnreachable) return undefined;
    throw error;
  }
}

/** `GET /v1/admin/datasets`, as the person: the list, or the outcome that stops the page. */
export async function listFor(conduit: Conduit): Promise<SectionOutcome | { datasets: AdminDataset[] }> {
  const reply = await ask(conduit, v1("admin", "datasets"));
  if (reply === undefined) return unreadable();
  if (reply.status === 401) return ended();
  if (refused(reply)) return { kind: "not-found" };
  const datasets = reply.status === 200 ? datasetsOf(reply.json) : undefined;
  return datasets === undefined ? unreadable() : { datasets };
}

/** The Conduit's "no such dataset" for a dataset its own list holds: the unit's refusal (SE4c), said in words. */
export const isNoSuchDataset = (reply: Reply): boolean =>
  reply.status === 404 && typeof reply.json === "object" && reply.json !== null && (reply.json as { error?: unknown }).error === "dataset_not_found";

/** The page for another unit's dataset: the refusal in words, no form, no Author (the owner's answer to A-O-A4). */
export function otherUnitPage(dataset: AdminDataset, wrote: boolean): SectionOutcome {
  const words = W.otherUnit(dataset.name, dataset.unit);
  return page(403, W.datasetTitle(dataset.name), { kind: "refused", words, changed: wrote ? W.nothingChanged : null }, true);
}

// ------------------------------------------------------------------------------------------------ the table

function tableView(datasets: AdminDataset[]): SectionOutcome {
  const rows = datasets.map((d) => ({
    href: datasetHref(d.id),
    name: d.name,
    kind: W.kind(d.kind),
    unit: d.unit,
    marking: d.marking ?? W.deploymentHighest,
    egress: d.egress,
    policy: d.kind === "composite" ? W.compositePolicy : (POLICY.find((p) => p.value === d.policy)?.label ?? ""),
  }));
  return page(200, W.title, { kind: "table", rows }, true);
}

// ------------------------------------------------------------------------------------------------ a dataset's page

/** What a write kept of the form, drawn again with its refusal. */
interface Kept {
  egress?: string;
  policy?: string;
}

/** `GET …/{id}/authors`, as the person: the Authors, `"refused"` for the unit's refusal, or `"unread"`; another refusal stops the page. */
async function authorsFor(conduit: Conduit, id: string): Promise<SectionOutcome | { authors: Authors | "refused" | "unread" }> {
  const reply = await ask(conduit, v1("admin", "datasets", id, "authors"));
  if (reply === undefined) return { authors: "unread" };
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return { authors: "refused" };
  if (refused(reply)) return { kind: "not-found" };
  const authors = reply.status === 200 ? authorsOf(reply.json) : undefined;
  return { authors: authors ?? "unread" };
}

/** `GET …/{id}/cases` (slice AD3j), as the person: the linked cases, `"refused"` for the unit's refusal, or `"unread"`. */
async function casesFor(conduit: Conduit, id: string): Promise<SectionOutcome | { cases: LinkedCase[] | "refused" | "unread" }> {
  const reply = await ask(conduit, v1("admin", "datasets", id, "cases"));
  if (reply === undefined) return { cases: "unread" };
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return { cases: "refused" };
  if (refused(reply)) return { kind: "not-found" };
  const cases = reply.status === 200 ? casesOf(reply.json) : undefined;
  return { cases: cases ?? "unread" };
}

/** A linked case as the table draws it: its name, its state, its counts, and what may be done to its layer, as React offers it. */
function caseRow(dataset: AdminDataset, c: LinkedCase): Record<string, unknown> {
  const direct = c.state === "removed" && c.through === null;
  return {
    id: c.id,
    name: c.name,
    notes: [...(c.homeCase ? [W.homeCase] : []), ...(c.through !== null ? [W.through(c.through)] : [])],
    state: c.state === "removed" ? W.removed : W.open,
    items: c.items,
    links: c.links,
    size: sizeWords(c.size),
    dry: direct ? [...(dataset.kind !== "composite" ? [{ which: "merge", words: W.mergeDry(c.name) }] : []), { which: "delete", words: W.deleteDry(c.name) }] : [],
    says: c.state === "removed" && c.through !== null ? W.readThrough(c.through) : direct && dataset.kind === "composite" ? W.compositeCase : null,
  };
}

function datasetPage(req: Request, status: number, dataset: AdminDataset, authors: Authors | "unread", cases: LinkedCase[] | "unread", kept: Kept, errors: Errors): SectionOutcome {
  let said: string | null = null;
  if (req.session.datasetSaid?.id === dataset.id) {
    said = req.session.datasetSaid.words;
    delete req.session.datasetSaid;
  }
  const approvers = authors === "unread" ? [] : authors.people.filter((p) => p.approves);
  const egress = kept.egress ?? dataset.egress;
  const policy = kept.policy ?? dataset.policy;
  const view = {
    kind: "dataset",
    said,
    id: dataset.id,
    facts: W.facts(W.kind(dataset.kind), dataset.unit, dataset.marking ?? W.deploymentHighest),
    egress: { legend: W.egressLegend(dataset.name), options: EGRESS.map((o) => ({ ...o, checked: o.value === egress })) },
    policy:
      dataset.kind === "composite"
        ? null
        : {
            legend: W.policyLegend(dataset.name),
            options: POLICY.map((o) => ({ ...o, checked: o.value === policy })),
            approvers: authors === "unread" ? W.authorsUnread : approvers.length === 0 ? W.noApprover : W.approvers(approvers.map(authorName)),
            // React's rule, as React draws it: the warning under the policy the dataset holds, below two approvers.
            fewer: authors !== "unread" && dataset.policy === "second_person_reviews" && approvers.length < 2 ? W.fewer(dataset.name) : null,
          },
    // Who answers for it (slice AD3i): its Authors by name, and *Change owner…* once it is live.
    authors:
      authors === "unread"
        ? { kind: "unread", words: W.authorsUnread }
        : !authors.hasHomeCase
          ? { kind: "not-live", words: W.notLive }
          : {
              kind: "list",
              label: W.authorsList(dataset.name),
              people: authors.people.map((p) => `${authorName(p)}${p.approves ? W.canApprove : ""}`),
              team: authors.team === null ? null : W.team(authors.team),
              change: { href: `${datasetHref(dataset.id)}&owners=1`, words: W.changeOwner(dataset.name) },
            },
    // The linked cases (slice AD3j): their layers as counts, never their contents.
    cases: cases === "unread" ? { kind: "unread", words: W.casesUnread } : { kind: "list", caption: W.casesCaption(dataset.name), rows: cases.map((c) => caseRow(dataset, c)) },
    errors,
    errorOn: Object.fromEntries(errors.map((e) => [e.field, e.words])),
  };
  return page(status, W.datasetTitle(dataset.name), view, true);
}

async function datasetGet(req: Request, conduit: Conduit, id: string): Promise<SectionOutcome> {
  const read = await listFor(conduit);
  if (stops(read)) return read;
  const dataset = read.datasets.find((d) => d.id === id);
  if (!dataset) return { kind: "not-found" };
  return drawn(req, conduit, 200, dataset, {}, [], false);
}

/**
 * The dataset's page, its own reads in order after the list: the Authors, then the linked cases (slice AD3j). The unit's refusal of
 * either is the refusal in words, and nothing more is asked; `wrote` adds that nothing was changed, after a refused write.
 */
async function drawn(req: Request, conduit: Conduit, status: number, dataset: AdminDataset, kept: Kept, errors: Errors, wrote: boolean): Promise<SectionOutcome> {
  const authors = await authorsFor(conduit, dataset.id);
  if (stops(authors)) return authors;
  if (authors.authors === "refused") return otherUnitPage(dataset, wrote);
  const cases = await casesFor(conduit, dataset.id);
  if (stops(cases)) return cases;
  if (cases.cases === "refused") return otherUnitPage(dataset, wrote);
  return datasetPage(req, status, dataset, authors.authors, cases.cases, kept, errors);
}

/** The dataset's page drawn again after a refused write: its reads asked again, as the person. */
const again = (req: Request, conduit: Conduit, status: number, dataset: AdminDataset, kept: Kept, errors: Errors): Promise<SectionOutcome> =>
  drawn(req, conduit, status, dataset, kept, errors, true);

const field = (body: Record<string, unknown>, name: string): string => (typeof body[name] === "string" ? (body[name] as string).trim() : "");

async function settingPost(req: Request, conduit: Conduit, body: Record<string, unknown>, action: "egress" | "promotion-policy"): Promise<SectionOutcome> {
  const id = body["dataset"];
  if (typeof id !== "string" || !DATASET_ID.test(id)) return { kind: "not-found" };
  // The list first, as the person: a refusal, or a dataset it does not hold, writes nothing.
  const read = await listFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const dataset = read.datasets.find((d) => d.id === id);
  if (!dataset) return { kind: "not-found" };
  let call: Call;
  let kept: Kept;
  if (action === "egress") {
    const egress = field(body, "egress");
    kept = { egress };
    const chosen = EGRESS.find((o) => o.value === egress);
    if (!chosen) return again(req, conduit, 422, dataset, kept, [{ field: "egress", words: W.egressMissing }]);
    // `DatasetEgressInput`, exactly.
    call = { method: "PUT", path: v1("admin", "datasets", dataset.id, "egress"), json: { egress: chosen.value } };
  } else {
    const policy = field(body, "promotion_policy");
    kept = { policy };
    const chosen = POLICY.find((o) => o.value === policy);
    if (!chosen) return again(req, conduit, 422, dataset, kept, [{ field: "promotion_policy", words: W.policyMissing }]);
    // `DatasetPromotionPolicyInput` (`extra="forbid"`), exactly.
    call = { method: "PUT", path: v1("admin", "datasets", dataset.id, "promotion-policy"), json: { promotion_policy: chosen.value } };
  }
  const reply = await write(conduit, call);
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return otherUnitPage(dataset, true);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    const saved = datasetsOf([reply.json])?.[0];
    if (saved === undefined) return notDone();
    const words = action === "egress" ? W.egressSaved(saved.name, saved.egress) : W.policySaved(saved.name, POLICY.find((p) => p.value === saved.policy)?.label ?? "");
    req.session.datasetSaid = { id: dataset.id, words };
    return { kind: "see-other", location: datasetHref(dataset.id) };
  }
  const detail = (reply.json as { detail?: unknown } | null)?.detail;
  if (reply.status === 409 && typeof detail === "string" && detail.trim() !== "") return again(req, conduit, 409, dataset, kept, [{ field: "form", words: sentence(detail) }]);
  return notDone();
}

// ------------------------------------------------------------------------------------------------ who answers for it (slice AD3i)

function ownersPage(status: number, dataset: AdminDataset, typed: string, errors: Errors): SectionOutcome {
  const view = {
    kind: "owners",
    id: dataset.id,
    legend: W.ownersLegend(dataset.name),
    label: W.ownersLabel(dataset.name),
    typed,
    cancelHref: datasetHref(dataset.id),
    errors,
    errorOn: Object.fromEntries(errors.map((e) => [e.field, e.words])),
  };
  return page(status, W.ownersTitle(dataset.name), view, true);
}

/**
 * The owners' form: the list, then the Authors, as the dataset's page reads them; nothing else. No list of people or roles is read, so
 * the form widens no read (the brief's question 1 (a)): the field is React's, account ids separated by commas, filled with the present
 * Authors' accounts as React fills it. A dataset that is not live has no home case and no form: the page of a path nothing serves.
 */
async function ownersGet(conduit: Conduit, id: string): Promise<SectionOutcome> {
  const read = await listFor(conduit);
  if (stops(read)) return read;
  const dataset = read.datasets.find((d) => d.id === id);
  if (!dataset) return { kind: "not-found" };
  const authors = await authorsFor(conduit, dataset.id);
  if (stops(authors)) return authors;
  if (authors.authors === "refused") return otherUnitPage(dataset, false);
  if (authors.authors === "unread") return message(502, W.authorsUnread);
  if (!authors.authors.hasHomeCase) return { kind: "not-found" };
  return ownersPage(200, dataset, authors.authors.people.map((p) => p.id).join(", "), []);
}

async function ownersPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const id = body["dataset"];
  if (typeof id !== "string" || !DATASET_ID.test(id)) return { kind: "not-found" };
  // The list first, as the person: a refusal, or a dataset it does not hold, writes nothing.
  const read = await listFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const dataset = read.datasets.find((d) => d.id === id);
  if (!dataset) return { kind: "not-found" };
  const typed = typeof body["people"] === "string" ? body["people"] : "";
  const people = accountsOf(typed);
  if (people.length === 0) return ownersPage(422, dataset, typed, [{ field: "people", words: W.ownersMissing }]);
  // `DatasetOwners` (`extra="forbid"`), exactly: people only, as React sends it.
  const reply = await write(conduit, { method: "PUT", path: v1("admin", "datasets", dataset.id, "owners"), json: { people } });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return otherUnitPage(dataset, true);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  if (reply.status === 200) {
    const saved = authorsOf(reply.json);
    if (saved === undefined) return notDone();
    req.session.datasetSaid = { id: dataset.id, words: W.ownersSaved(dataset.name, saved.people.map(authorName)) };
    return { kind: "see-other", location: datasetHref(dataset.id) };
  }
  const detail = (reply.json as { detail?: unknown } | null)?.detail;
  if (reply.status === 409 && typeof detail === "string" && detail.trim() !== "") return ownersPage(409, dataset, typed, [{ field: "form", words: sentence(detail) }]);
  return notDone();
}

// ------------------------------------------------------------------------------------------------ a removed case's layer (slice AD3j)

/** A refusal the Conduit made in words (`LayerActionRefused`: `{"error", "detail"}`), as a sentence; `undefined` for any other answer. */
function layerRefusal(reply: Reply): string | undefined {
  const body = reply.json as { error?: unknown; detail?: unknown } | null;
  if (typeof body !== "object" || body === null || typeof body.error !== "string" || typeof body.detail !== "string" || body.detail.trim() === "") return undefined;
  return sentence(body.detail);
}

/**
 * The list, then the dataset's cases, as the person, for a dry run or a delete: the case by id, read directly or not, from the cases the
 * Conduit lists; a case it does not list is the page of a path nothing serves, and nothing is sent. Its name is the Conduit's, never the
 * form's. The unit's refusal (SE4c) is its words, and nothing is sent.
 */
async function caseFor(conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome | { dataset: AdminDataset; kase: LinkedCase }> {
  const id = body["dataset"];
  const caseId = body["case"];
  if (typeof id !== "string" || !DATASET_ID.test(id) || typeof caseId !== "string" || !DATASET_ID.test(caseId)) return { kind: "not-found" };
  const read = await listFor(conduit);
  if (stops(read)) return read.kind === "page" ? notDone() : read;
  const dataset = read.datasets.find((d) => d.id === id);
  if (!dataset) return { kind: "not-found" };
  const cases = await casesFor(conduit, dataset.id);
  if (stops(cases)) return cases.kind === "page" ? notDone() : cases;
  if (cases.cases === "refused") return otherUnitPage(dataset, true);
  if (cases.cases === "unread") return notDone();
  const kase = cases.cases.find((c) => c.id === caseId);
  return kase ? { dataset, kase } : { kind: "not-found" };
}

/**
 * A dry run: one `POST …/cases/{case}/{merge|delete}/dry-run` with no body, answered by its own result page (a 200; the brief's question
 * 1 (a)): it writes no data, so the result is never held in the session. A delete dry run's page is the delete's confirmation (question
 * 2 (a)): the route's words, then the one *Delete {case}'s layer now*. A merge is never offered here: it is the promotion's (L3.4).
 */
async function dryRunPost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const which = body["which"];
  if (which !== "merge" && which !== "delete") return { kind: "not-found" };
  const found = await caseFor(conduit, body);
  if (stops(found)) return found;
  const { dataset, kase } = found;
  const reply = await write(conduit, { method: "POST", path: v1("admin", "datasets", dataset.id, "cases", kase.id, which, "dry-run") });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return otherUnitPage(dataset, true);
  if (reply.status === 200) {
    const result = dryRunOf(reply.json);
    if (result === undefined || result.action !== which) return notDone();
    const view = {
      kind: "dry-run",
      id: dataset.id,
      case: kase.id,
      said: `${result.would} ${placeNamesOnThePages(doneWhere(result.action))}`,
      deleteNow: result.action === "delete" && result.confirm !== null ? W.deleteNow(kase.name) : null,
      // AD3j: what the delete names, the dry run's own, carried on its one form.
      confirm: result.confirm,
      back: { href: datasetHref(dataset.id), words: W.backToDataset(dataset.name) },
    };
    return page(200, W.dryTitle(result.action, kase.name), view, true);
  }
  // `case_open`, `composite_read_only` (409) and `not_an_author` (403) are said; `case_not_linked`, `no_such_action` and the right's 403
  // are the page of a path nothing serves.
  const words = reply.status === 409 || (reply.status === 403 && (reply.json as { error?: unknown } | null)?.error === "not_an_author") ? layerRefusal(reply) : undefined;
  if (words !== undefined) return again(req, conduit, reply.status, dataset, {}, [{ field: "form", words }]);
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  return notDone();
}

/**
 * *Delete {case}'s layer now*: one `POST …/cases/{case}/delete` naming the delete dry run's `confirm` (the security batch's S8, AD3j: the
 * Conduit refuses a delete without it, 409 `dry_run_first`, said in words), then a `303` to the dataset's page and the route's words.
 */
async function deletePost(req: Request, conduit: Conduit, body: Record<string, unknown>): Promise<SectionOutcome> {
  const found = await caseFor(conduit, body);
  if (stops(found)) return found;
  const { dataset, kase } = found;
  const confirm = typeof body["confirm"] === "string" ? body["confirm"] : "";
  const reply = await write(conduit, { method: "POST", path: v1("admin", "datasets", dataset.id, "cases", kase.id, "delete"), json: { confirm } });
  if (reply === undefined) return notDone();
  if (reply.status === 401) return ended();
  if (isNoSuchDataset(reply)) return otherUnitPage(dataset, true);
  if (reply.status === 200) {
    const words = deletedOf(reply.json);
    if (words === undefined) return notDone();
    req.session.datasetSaid = { id: dataset.id, words: W.deleted(kase.name, words) };
    return { kind: "see-other", location: datasetHref(dataset.id) };
  }
  // `case_not_linked` and `no_layer` (404), and the right's 403, are the page of a path nothing serves.
  if (reply.status === 403 || reply.status === 404) return { kind: "not-found" };
  const words = reply.status === 409 ? layerRefusal(reply) : undefined;
  if (words !== undefined) return again(req, conduit, 409, dataset, {}, [{ field: "form", words }]);
  return notDone();
}

// ------------------------------------------------------------------------------------------------ the section

async function datasetsGet(req: Request, access: Access): Promise<SectionOutcome> {
  const keys = Object.keys(req.query);
  if (keys.some((k) => !QUERY_KEYS.has(k)) || keys.some((k) => typeof req.query[k] !== "string")) return { kind: "not-found" };
  const id = req.query["dataset"] as string | undefined;
  const owners = req.query["owners"] as string | undefined;
  if (id !== undefined && !DATASET_ID.test(id)) return { kind: "not-found" };
  if (owners !== undefined && (id === undefined || owners !== "1")) return { kind: "not-found" };
  if ("failed" in access) return unreadable(access.failed);
  if (id !== undefined && owners === "1") return ownersGet(access.conduit, id);
  if (id !== undefined) return datasetGet(req, access.conduit, id);
  const read = await listFor(access.conduit);
  return stops(read) ? read : tableView(read.datasets);
}

async function datasetsPost(req: Request, access: Access): Promise<SectionOutcome> {
  if (Object.keys(req.query).some((k) => k !== "section")) return { kind: "not-found" };
  const body = (typeof req.body === "object" && req.body !== null ? req.body : {}) as Record<string, unknown>;
  const action = body["action"];
  if (action !== "egress" && action !== "promotion-policy" && action !== "owners" && action !== "dry-run" && action !== "delete-layer") return { kind: "not-found" };
  if ("failed" in access) return notDone(access.failed);
  if (action === "owners") return ownersPost(req, access.conduit, body);
  if (action === "dry-run") return dryRunPost(req, access.conduit, body);
  if (action === "delete-layer") return deletePost(req, access.conduit, body);
  return settingPost(req, access.conduit, body, action);
}

export const datasets: AdminSection = {
  id: "datasets",
  label: "Datasets",
  group: "Data",
  order: 0,
  right: "administer_system",
  get: datasetsGet,
  post: datasetsPost,
};
