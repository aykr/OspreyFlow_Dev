/**
 * What the compiled service's build is told `@ospreyflow/glass-shared` exports, for the two files that import it
 * (`server/views/helpWords.ts`, slice GR2a; `server/views/packTrendsWords.ts`, slice GR4a). `tsconfig.build.json` maps the package's name to this file, so that `tsc` checks the
 * server against these types and never reads the shared package's own source (its relative imports are written for a bundler, and
 * it uses the browser's types, which this service's build does not have). The package's real source is what runs: `apps/pages/scripts/build.mjs`
 * bundles each of the two with it after `tsc`, so the compiled service imports no workspace package at run time.
 *
 * Only what the service uses is declared. The root `npm run typecheck` reads the real package, not this file, and
 * `test/govuk/help.test.ts` and `test/govuk/pack-trends.test.ts` hold each declaration below to the package's own type (a type-level check that fails the
 * typecheck when `roles.ts` changes a shape this file still says is the old one).
 */
export type PlaceKey = "glass" | "ingest" | "rules" | "admin";

export const HELP_TITLE: string;
export const PLACE_WORDS: Readonly<Record<PlaceKey, { readonly name: string; readonly says: string }>>;
export const ROLE_WORDS: Readonly<Record<string, { name: string; says: string; places: PlaceKey[] }>>;
export const LEVEL_WORDS: Readonly<Record<"viewer" | "editor" | "author", { readonly name: string; readonly says: string }>>;
export const TEAM_WORDS: {
  readonly team: string;
  readonly lead: string;
  readonly authors: string;
  readonly through: (team: string) => string;
};
export const RIGHT_WORDS: Readonly<Partial<Record<string, string>>>;
export function rightName(right: string): string;
export function rightSays(right: string): string;

/** The shared package's words for a pack and a trend (`packages/glass-shared/src/reports/packText.ts`), for another server file
 * that imports the package (`server/views/packTrendsWords.ts`: trends shown together, slice GR4a), bundled with it as `helpWords.ts` is. */
// The generated `TrendFigures` (`packages/schemas/generated/TrendFigures.ts`), written out here rather than imported: an import would put
// that source file into this build's program and `tsc` would write it out beside itself. `test/govuk/pack-trends.test.ts` holds this
// shape to the package's own, both ways (but for the two lists the page never reads), so a field the schema adds, drops or changes fails
// `npm run typecheck`.
export type TrendFigures = {
  definition: {
    title: string;
    source?: "events" | "alerts";
    // The two bounded lists the page never reads, as the empty list each may be (their own types are tuples up to 12 and 5 long).
    event_types?: [];
    measure?: "count" | "sum";
    measure_field?: string | null;
    interval?: "week" | "month";
    weeks?: number;
    group_by?: string | null;
    filters?: [];
    [k: string]: unknown;
  };
  result: {
    interval: "week" | "month";
    measure: "count" | "sum";
    points: { period_start: string; series?: string | null; value: number; [k: string]: unknown }[];
    series?: string[];
    total: number;
    events: number;
    unvalued?: number;
    classifications?: string[];
    handlings?: { classification: string; handling_code: string; owning_unit: string; originator: string; [k: string]: unknown }[];
    [k: string]: unknown;
  };
  as_of: string;
  window_start: string;
  marking?: string | null;
  [k: string]: unknown;
};
export const WITHHELD_ITEMS_SENTENCE: string;

/*
 * The marking order (slice F2): `packages/glass-shared/src/marking/highestMarking.ts`, moved out of the React strip's file, for the
 * GOV.UK tree's marking strip (`tree-govuk/macros/marking.njk`; SB2 places it). `test/govuk/macros.test.ts` holds each to the package's
 * own type.
 */
export function highestMarking(classifications: readonly string[], order: readonly string[]): string;
export function screenMarking(classifications: readonly string[], order: readonly string[], floor: string | null): string;
export function formatDay(iso: string): string;
export function formatNumber(n: number): string;
export function periodKey(start: string): string;
export function periodsOf(figures: TrendFigures): string[];
export function trendSentence(figures: TrendFigures): string;

/*
 * For the cases page's words (`server/views/casesWords.ts`; slice GR1a): a level's name is `LEVEL_WORDS` above; a domain pack's label,
 * the core model's name and the case picker's untitled name are `packages/glass-shared/src/investigation/cases.ts`'s, and a moment is
 * written by `packages/glass-shared/src/time/utcStamp.ts`. `test/govuk/cases.test.ts` holds each to the package's own type.
 */
export type DomainPack = "fibo" | "niem" | "stix";
export const DOMAIN_PACKS: readonly { name: DomainPack; label: string }[];
export const POLE_LABEL: string;
export function domainLabels(domains: readonly DomainPack[]): string;
export function caseLabel(entry: { name: string; created_at: string }): string;
export function utcStampOf(iso: string): string;
// New case (slice GR1b): the untitled name the page sends in the route's place, and how a dataset is offered in a choice (its name
// alone; a composite says how many it joins). `test/govuk/cases-new.test.ts` holds both to the package's own types.
export const UNTITLED_CASE = "Untitled case";
export function datasetChoiceLabel(dataset: { id: string; name: string; owning_unit: string; kind?: "source" | "composite"; members?: string[] }): string;

/*
 * For the Ask & Chat page's words (`server/views/askWords.ts`; slice GA1a): a proposal's name and where it came from are
 * `packages/glass-shared/src/inspector/linkEventsApi.ts`'s, and a moment is `utcStampOf` above. `test/govuk/ask.test.ts` holds each to
 * the package's own type, both ways for the candidate.
 */
export interface EmailCandidate {
  id: string;
  document_id: string;
  entity_type: string;
  properties: Record<string, unknown>;
  confidence: number;
  status: "pending" | "accepted" | "rejected";
  model?: string;
  locator?: string;
  excerpt_hash?: string;
  node_id?: string | null;
}
export function candidateLabel(candidate: EmailCandidate): string;
export function candidateSource(candidate: EmailCandidate): string;

/*
 * The invite's offer (slice AD3d): `packages/glass-shared/src/admin/roleOffer.ts`, moved out of the React `admin/sections/People.tsx`,
 * and `admin/inviter.ts`'s two functions. `test/govuk/admin-people-invite.test.ts` holds each to the package's own type.
 */
export const ROLES: { id: string; label: string }[];
/** The Super user preset (slice AD3e1): three roles given together, never one. */
export const SUPER_USER: string[];
export const WITHHELD_RULE: string;
export interface RoleOfferContext {
  custom: readonly { id: string; rights: readonly string[] }[];
  builtIn: Record<string, readonly string[]>;
  giver?: ReadonlySet<string> | null;
}
export function withheldRights(roles: Iterable<string>, held: Iterable<string>, ctx: RoleOfferContext): string[];
export function withheldWords(label: string, rights: string[]): string;
export interface Inviter {
  clearance: string;
  codes: string[];
}
export function givableLevels(levels: string[], inviter: Inviter): string[];
export function givableCodes(codes: string[], inviter: Inviter): string[];

/*
 * A person's account in words (slice AD3e2): `packages/glass-shared/src/admin/personWords.ts`, moved out of the React
 * `admin/sections/People.tsx`. `test/govuk/admin-person-lifecycle.test.ts` holds each to the package's own type.
 */
export function removalWords(person: { name?: string | null; username: string }): string;
export function clearsMarking(levels: string[], clearance: string | null | undefined, marking: string): boolean;

/*
 * Admin › Roles (slice AD3f1): the administration rights only their holder may give (`admin/roleOffer.ts`) and the rights grouped by the
 * places they work in (`admin/roleGroups.ts`, moved out of the React `admin/sections/Roles.tsx`). `test/govuk/admin-roles.test.ts`
 * holds each to the package's own type.
 */
export const ADMINISTRATION_RIGHTS: readonly string[];
export function groupsFor(all: string[]): { label: string; rights: string[] }[];

/*
 * Admin › Datasets' layer words (slice AD3j): `packages/glass-shared/src/admin/layerWords.ts`, moved out of the React
 * `admin/sections/Datasets.tsx`. `test/govuk/admin-dataset-cases.test.ts` holds each to the package's own type.
 */
export function sizeWords(bytes: number): string;
export function doneWhere(action: "merge" | "delete"): string;

/*
 * Admin › Connections' words (slice AD3k1): `packages/glass-shared/src/admin/connectionWords.ts`, moved out of the React
 * `admin/sections/Connections.tsx`. The connection is `Connection`'s shape as far as these read it. `test/govuk/admin-connections.test.ts`
 * holds each to the package's own type.
 */
export type ConnectionKind = "files" | "sql" | "api" | "json" | "s3" | "athena";
export const CONNECTION_KINDS: { id: ConnectionKind; label: string }[];
export interface ConnectionShape {
  kind: ConnectionKind;
  settings?:
    | { kind: "sql"; host: string; port?: number; database: string; secret: string }
    | { kind: "api"; base_url: string; secret?: string | null }
    | { kind: "json" }
    | { kind: "s3"; region: string; bucket: string; prefix?: string }
    | { kind: "athena"; region: string; workgroup?: string; catalog?: string; databases: string[] }
    | null;
}
export function connectionWhere(c: ConnectionShape): string;
export function connectionSecretOf(c: ConnectionShape): string;

/*
 * Naming a connection (slice AD3k2): `packages/glass-shared/src/admin/connectionForm.ts`, moved out of the React
 * `admin/sections/Connections.tsx`. The body is `ConnectionInput`'s shape as far as the service sends it. `test/govuk/admin-connections-new.test.ts`
 * holds each to the package's own type.
 */
export const CLOUD_ROLE_TIP: string;
export const SECRET_NAME: RegExp;
export const SECRET_TIP: string;
export const REACH_TIP: string;
export interface ConnectionFields {
  host: string;
  port: string;
  database: string;
  user: string;
  secret: string;
  tls: "verify-full" | "require";
  schemas: string;
  ca: string;
  baseUrl: string;
  auth: "none" | "bearer";
  pagination: "none" | "page" | "next_link";
  pageParam: string;
  nextAt: string;
  region: string;
  bucket: string;
  prefix: string;
  workgroup: string;
  catalog: string;
  databases: string;
  resultsLocation: string;
}
export const EMPTY_CONNECTION_FIELDS: ConnectionFields;
export function connectionBody(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): { kind?: string; name: string; datasets?: string[]; settings?: unknown };
export function notYet(kind: ConnectionKind, name: string, datasets: string[], f: ConnectionFields): string | null;
