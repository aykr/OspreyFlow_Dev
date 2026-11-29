// Admin › People › People and roles (ADR-110 Amendment 1, ADR-112, ADR-114 Amendment 5; ADR-145
// decisions 5 and 6 and Amendment 5): each person's roles (built-in, the Super user preset, custom),
// the places they open, their case levels (R3), access and state; the cases with no Author and
// *Name an Author* (R1); *Disable…* with a transfer for everything they own (A4); inviting a person,
// and refused organisation sign-ins. Behind `manage_people` (`admin/sections.json`).
import { Fragment, useEffect, useRef, useState } from "react";

import type {
  AdminPeopleRows,
  CustomRole,
  DisablePlan,
  OrganisationArrival,
  PersonAccount,
  PersonCaseLevel,
  SignInDelivery,
} from "../../../../../packages/schemas/generated";
import {
  addPersonByObjectId,
  type AdminApi,
  currentBrand,
  disablePlan,
  enablePerson,
  givableCodes,
  givableLevels,
  guestSignIn,
  invitePerson,
  type Inviter,
  type InviterRead,
  linkOrganisation,
  listArrivals,
  listPeople,
  listRoles,
  nameAnAuthor,
  peopleRows,
  personOwnership,
  removePerson,
  resetSignIn,
  rightName,
  setAccess,
  setGuestSignIn,
  setRoles,
  signInKind,
  transferAndDisable,
} from "@ospreyflow/glass-shared";
import { PLACE_NAME, placesFor } from "../../shell/places";
import { LEVELS_TIP_ID, RoleAndLevelTips, grantWords, roleTip, roleTipId } from "../tips";
import { Button, Input, Select } from "../../design/primitives";
import { useInviter } from "../inviter";
import { KEPT_WORDS, noLongerOffered, useSeenNames, WithdrawnWords } from "../withdrawn";

const utc = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`;

/** The built-in roles, by the name the identity provider gives them: ADR-112's four and Amendment 5's
 * Rule author. */
export const ROLES: { id: string; label: string }[] = [
  { id: "analyst", label: "Analyst" },
  { id: "data_engineer", label: "Data Engineer" },
  { id: "osprey-admin", label: "Admin" },
  { id: "reports_viewer", label: "Reports Viewer" },
  { id: "rule_author", label: "Rule author" },
];
const ROLE_IDS = new Set(ROLES.map((r) => r.id));
/** Whether a catalogue's built-in list names every role the form offers, each with its rights (`list_roles_route` always
 * does). Anything less is not read in full: a role missing from it would be offered as if it gave nothing. */
function namesEveryRoleOffered(builtIn: unknown): builtIn is { id: string; rights: string[] }[] {
  if (!Array.isArray(builtIn)) return false;
  return ROLES.every((role) => {
    const named = builtIn.find((b) => b && typeof b === "object" && (b as { id?: unknown }).id === role.id) as { rights?: unknown } | undefined;
    return Array.isArray(named?.rights) && named.rights.length > 0 && named.rights.every((r) => typeof r === "string");
  });
}
/** The Super user preset (ADR-145 Amendment 5 point 2): three roles given together, never one. */
export const SUPER_USER = ["analyst", "data_engineer", "rule_author"];

/** The rights only their holder may give (`schemas.rights.ADMINISTRATION_RIGHTS`, ADR-145 Amendment 5;
 * `test_admin_giver_rights.py` holds this list to it). Every other right is given freely. */
export const ADMINISTRATION_RIGHTS = [
  "administer_system", "manage_people", "manage_dashboards", "operate_schedules", "manage_ontology",
  "manage_geospatial", "read_audit", "read_export_ledger", "manage_models",
] as const;  // prettier-ignore
const ADMINISTRATION = new Set<string>(ADMINISTRATION_RIGHTS);

/** What the People rows need besides the people: the custom roles, the built-in roles' rights,
 * the case levels, read once for the section, and the giver's own rights. */
interface Context {
  custom: CustomRole[];
  builtIn: Record<string, string[]>;
  rows: AdminPeopleRows | null;
  /** The signed-in giver's rights (`GET /v1/me/rights`); `null` while unknown. While they, or the roles' catalogue
   * (`builtIn`, `custom`), are not yet read, every role is offered and the Conduit refuses what it must. */
  giver?: ReadonlySet<string> | null;
}

/** The rights a set of roles confers, as the Conduit reads them (`rights_for`): a built-in role's, a single grant's
 * (`right:<name>`), and a custom role's current ones. */
export function rightsOf(roles: Iterable<string>, ctx: Context): Set<string> {
  const rights = new Set<string>();
  for (const role of roles) {
    for (const r of ctx.builtIn[role] ?? []) rights.add(r);
    if (role.startsWith("right:")) rights.add(role.slice("right:".length));
    const custom = ctx.custom.find((c) => `role:${c.id}` === role);
    for (const r of custom?.rights ?? []) rights.add(r);
  }
  return rights;
}

/** Route A2, the Conduit's own giver rule (`_may_give`, ADR-145 Amendment 5): the administration rights that
 * setting a person's roles to `roles` would newly give, over what their roles `held` give now, which the giver does
 * not hold. The Conduit refuses such a change, so the Glass does not offer it. Nothing is withheld while the giver's
 * rights or the roles' catalogue are not yet read: the Conduit refuses what it must. */
export function withheldRights(roles: Iterable<string>, held: Iterable<string>, ctx: Context): string[] {
  const giver = ctx.giver;
  if (!giver) return [];
  const before = rightsOf(held, ctx);
  return [...rightsOf(roles, ctx)].filter((r) => ADMINISTRATION.has(r) && !before.has(r) && !giver.has(r)).sort();
}

const listed = (words: string[]) =>
  words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/** Why a role is not offered, said on its own box, naming roles and rights, never people (Admin's words, ADR-145
 * Amendment 4 decision 12): "You cannot give Admin here: it would give Administer system and Read audit, which you
 * do not hold." */
export function withheldWords(label: string, rights: string[]): string {
  return `You cannot give ${label} here: it would give ${listed(rights.map(rightName))}, which you do not hold.`;
}

/** The one visible line saying the rule, when any role is not offered; each box not offered also says its own why. */
export const WITHHELD_ID = "people-withheld-roles";
export const WITHHELD_RULE =
  "A role that would give an administration right you do not hold is not offered: only someone who holds the right " +
  "can give it. Each such box says which.";

const describedBy = (...ids: (string | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;
const NOT_OFFERED_STYLE = { opacity: 0.45, cursor: "not-allowed" } as const;

/** "Author of Kestrel, Harrier; Editor of Heron through Intel" (R3). */
export function levelWords(levels: PersonCaseLevel[]): string {
  const order = ["author", "editor", "viewer"] as const;
  const said = order
    .map((level) => {
      const held = levels.filter((l) => l.level === level);
      if (!held.length) return null;
      const name = level.charAt(0).toUpperCase() + level.slice(1);
      return `${name} of ${held.map((l) => (l.through ? `${l.name} through ${l.through}` : l.name)).join(", ")}`;
    })
    .filter(Boolean);
  return said.length ? said.join("; ") : "No case levels";
}

/** The places a person's roles open (ADR-145 decision 1), from the roles' rights as the Conduit gives
 * them; a custom role by its current version. */
export function placesWords(roles: string[], ctx: Context): string {
  const rights = rightsOf(roles, ctx);
  const places = placesFor(rights);
  return places.length ? `Opens ${places.map((p) => PLACE_NAME[p]).join(", ")}` : "Opens no place";
}

/** The deployment's classifications and handling codes, for the access a person is given. */
interface Scheme {
  levels: string[];
  codes: string[];
}

/** What is known of the scheme. The invite form is drawn only once it is `ready` (AD2); the rows read the scheme as before
 * and see none of it until then. A later failure keeps the earlier answer. A scheme that names no classification at all is
 * not loaded (AD5): it is unavailable, `empty`, and said in its own words. */
type SchemeRead =
  | { state: "waiting" }
  | { state: "unavailable"; empty?: boolean }
  | { state: "ready"; scheme: Scheme };

/** One more thing the invite form reads, with no answer of its own to keep: not yet, could not be, or in (AD5). A later
 * failure keeps the earlier answer. */
type Arrival = "waiting" | "unavailable" | "ready";

const NO_SCHEME: Scheme = { levels: [], codes: [] };

function useSchemeRead(api: AdminApi): SchemeRead {
  const [read, setRead] = useState<SchemeRead>({ state: "waiting" });
  useEffect(() => {
    let current = true;
    const failed = (empty = false) => {
      if (current) setRead((before) => (before.state === "ready" ? before : { state: "unavailable", ...(empty ? { empty } : {}) }));
    };
    fetch(`${api.apiBaseUrl}/v1/handling-scheme`, { headers: { Authorization: `Bearer ${api.bearerToken}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { classification?: unknown; handling_codes?: Record<string, unknown> } | null) => {
        // An answer that names no classifications is not a scheme: nothing could be offered from it, and an empty list is the
        // same (AD5): a form drawn from it would state what the inviter can give on the strength of nothing.
        if (!body || !Array.isArray(body.classification)) return failed();
        if (body.classification.length === 0) return failed(true);
        if (current) setRead({ state: "ready", scheme: { levels: body.classification.map(String), codes: Object.keys(body.handling_codes ?? {}) } });
      })
      .catch(() => failed());
    return () => {
      current = false;
    };
  }, [api.apiBaseUrl, api.bearerToken]);
  return read;
}

/** How the person signs in next (ADR-114 Amendment 5): the identity provider's emailed link, or a
 * one-time code shown here once — never stored, changed by the person at first sign-in. */
function Delivered({ delivery }: { delivery: SignInDelivery }) {
  const who = delivery.person.name || delivery.person.username;
  if (delivery.delivery === "email") {
    return (
      <p role="status" style={{ margin: 0 }}>
        {`An email with a link to set a password went to ${delivery.person.email ?? who}. They choose their own password there.`}
      </p>
    );
  }
  return (
    <div role="status" style={{ border: "1px solid var(--warning)", padding: "var(--sp-8)", display: "grid", gap: "var(--sp-4)" }}>
      <p style={{ margin: 0 }}>
        {`Give this one-time code to ${who} in person. It is shown once, here; at first sign-in they choose their own password.`}
      </p>
      <code style={{ fontSize: "var(--fs-16)" }}>{delivery.one_time_code}</code>
    </div>
  );
}

function CodeChoices({
  codes,
  chosen,
  onChange,
  label,
  kept = [],
}: {
  codes: string[];
  chosen: Set<string>;
  onChange: (next: Set<string>) => void;
  label: (code: string) => string;
  /** Chosen codes no longer offered: each still shown, ticked and marked, since it is still sent (CO3f). */
  kept?: string[];
}) {
  return (
    <span style={{ display: "inline-flex", gap: "var(--sp-8)" }}>
      {[...codes, ...kept].map((code) => (
        <label key={code} className="label" style={{ display: "inline-flex", gap: "var(--sp-4)", alignItems: "center" }}>
          <input
            type="checkbox"
            aria-label={kept.includes(code) ? noLongerOffered(label(code)) : label(code)}
            checked={chosen.has(code)}
            onChange={(e) => {
              const next = new Set(chosen);
              if (e.target.checked) next.add(code);
              else next.delete(code);
              onChange(next);
            }}
          />
          {kept.includes(code) ? noLongerOffered(code) : code}
        </label>
      ))}
    </span>
  );
}

/** The three values Access sets. On Entra ID only those the deployment sets itself are offered
 * (ADR-148 Amendment 15); the others are Entra's, shown and sent back as they are. */
export type AccessField = "clearance" | "org_unit" | "handling_codes";
const EVERY_FIELD: readonly AccessField[] = ["clearance", "org_unit", "handling_codes"];

function AccessEditor({
  api,
  person,
  scheme,
  onSaved,
  fields = EVERY_FIELD,
}: {
  api: AdminApi;
  person: PersonAccount;
  scheme: Scheme;
  onSaved: (p: PersonAccount) => void;
  fields?: readonly AccessField[];
}) {
  const sets = (f: AccessField) => fields.includes(f);
  const [picked, setClearance] = useState(person.clearance ?? "");
  const clearance = picked || (scheme.levels[0] ?? "");
  const [unit, setUnit] = useState(person.org_unit ?? "");
  const [codes, setCodes] = useState(new Set(person.receivable_handling_codes ?? []));
  const [said, setSaid] = useState<string | null>(null);
  // A level or code chosen here that the scheme, once read, does not have stays on the screen and is said (CO3f).
  const schemeKnown = scheme.levels.length > 0;
  const levelWithdrawn = schemeKnown && sets("clearance") && clearance !== "" && !scheme.levels.includes(clearance);
  const keptCodes = schemeKnown && sets("handling_codes") ? [...codes].filter((c) => !scheme.codes.includes(c)) : [];
  const notInScheme = [...(levelWithdrawn ? [clearance] : []), ...keptCodes.map((c) => `handling code ${c}`)];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--sp-12)", alignItems: "center" }}>
      {sets("clearance") ? (
        <Select aria-label={`Clearance for ${person.username}`} value={clearance} onChange={(e) => setClearance(e.target.value)}>
          {scheme.levels.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
          {levelWithdrawn && <option value={clearance}>{noLongerOffered(clearance)}</option>}
        </Select>
      ) : (
        <span className="label">Clearance {person.clearance ?? "none"}, from Entra ID</span>
      )}
      {sets("org_unit") ? (
        <Input aria-label={`Unit for ${person.username}`} value={unit} onChange={(e) => setUnit(e.target.value)} />
      ) : (
        <span className="label">Unit {person.org_unit ?? "none"}, from Entra ID</span>
      )}
      {sets("handling_codes") ? (
        <CodeChoices codes={scheme.codes} kept={keptCodes} chosen={codes} onChange={setCodes} label={(c) => `Handling code ${c} for ${person.username}`} />
      ) : (
        <span className="label">Handling codes {(person.receivable_handling_codes ?? []).join(", ") || "none"}, from Entra ID</span>
      )}
      <Button
        aria-label={`Save access for ${person.username}`}
        disabled={(sets("clearance") && !clearance) || (sets("org_unit") && !unit.trim())}
        onClick={() =>
          // ADR-148 Amendment 15: only the values set here; Entra's are not given, so never changed or checked.
          void setAccess(api, person.id, {
            ...(sets("clearance") ? { clearance } : {}),
            ...(sets("org_unit") ? { org_unit: unit.trim() } : {}),
            ...(sets("handling_codes") ? { receivable_handling_codes: [...codes] } : {}),
          })
            .then((saved) => {
              setSaid("Saved.");
              onSaved(saved);
            })
            .catch((e: Error) => setSaid(e.message))
        }
      >
        Save access
      </Button>
      {said && <span role="status" className="label">{said}</span>}
      {notInScheme.length > 0 && (
        <WithdrawnWords>
          {`${notInScheme.join(" and ")} ${notInScheme.length === 1 ? "is" : "are"} no longer in this deployment's handling scheme. ${KEPT_WORDS}`}
        </WithdrawnWords>
      )}
    </div>
  );
}

/** ADR-112 Amendment 3: what removing a person does, said before it is done. */
export function removalWords(person: PersonAccount): string {
  const who = person.name && person.name !== person.username ? `${person.name} (${person.username})` : person.username;
  return (
    `Remove ${who}? Their account is deleted: they can no longer sign in, and their sign-in name and email address ` +
    "become free to use again. Cases, alerts and pipelines they made stay as they are and show their id in place of " +
    "their name. This cannot be undone. To keep the account but stop them signing in, disable it instead."
  );
}

function RemoveConfirmation({
  api,
  person,
  onRemoved,
  onCancel,
}: {
  api: AdminApi;
  person: PersonAccount;
  onRemoved: (p: PersonAccount) => void;
  onCancel: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div
      role="group"
      aria-label={`Remove ${person.username}`}
      style={{ border: "1px solid var(--warning)", padding: "var(--sp-8)", display: "grid", gap: "var(--sp-8)" }}
    >
      <p style={{ margin: 0 }}>{removalWords(person)}</p>
      {problem && <p role="alert" style={{ margin: 0 }}>{problem}</p>}
      <div style={{ display: "flex", gap: "var(--sp-8)" }}>
        <Button
          aria-label={`Confirm removing ${person.username}`}
          onClick={() =>
            void removePerson(api, person.id)
              .then(onRemoved)
              .catch((e: Error) => setProblem(e.message))
          }
        >
          Remove the account
        </Button>
        <Button aria-label={`Keep ${person.username}`} onClick={onCancel}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** *Disable…* (ADR-145 decision 6, A4): everything the person owns, each with *Transfer to…*;
 * *Transfer and disable* is the Conduit's to refuse, in its words, while any item has no recipient. */
/** Whether a clearance clears a marking, by the scheme's order; an unknown one clears nothing. */
export function clearsMarking(levels: string[], clearance: string | null | undefined, marking: string): boolean {
  const held = clearance ? levels.indexOf(clearance) : -1;
  const needed = levels.indexOf(marking);
  return held >= 0 && needed >= 0 && held >= needed;
}

function DisablePanel({
  api,
  person,
  people,
  levels,
  onDone,
  onCancel,
}: {
  api: AdminApi;
  person: PersonAccount;
  people: PersonAccount[];
  levels: string[];
  onDone: (p: PersonAccount) => void;
  onCancel: () => void;
}) {
  const [plan, setPlan] = useState<DisablePlan | null>(null);
  const [to, setTo] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  // ADR-145 Amendment 8: L3.8's ownership read says whether anything is withheld from this
  // administrator, never what; the plan already offers every item they may see.
  // `null` when the read failed: the screen says it could not check, never that nothing blocks.
  const [withheld, setWithheld] = useState<boolean | null>(false);
  const read = () => {
    disablePlan(api, person.id).then(setPlan).catch((e: Error) => setProblem(e.message));
    personOwnership(api, person.id)
      .then((o) => setWithheld(o.withheld ?? false))
      .catch(() => setWithheld(null));
  };
  useEffect(read, [api, person.id]);
  const who = person.username;
  const others = people.filter((p) => p.id !== person.id && p.enabled && !p.system_account);
  const key = (kind: string, id: string) => `${kind}:${id}`;
  const personName = useSeenNames(people.map((p) => ({ value: p.id, label: `${p.name} (${p.username})` })));
  return (
    <div role="group" aria-label={`Disable ${who}`} style={{ display: "grid", gap: "var(--sp-8)", border: "1px solid var(--line)", padding: "var(--sp-8)" }}>
      {problem && (
        <div role="alert" style={{ border: "2px solid var(--danger)", padding: "var(--sp-8)" }}>
          <p style={{ margin: 0 }}>{`There is a problem: ${problem}`}</p>
        </div>
      )}
      {!plan ? (
        problem ? (
          <Button aria-label={`Cancel disabling ${who}`} onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <p className="label">Reading what they own…</p>
        )
      ) : (
        <>
          <p style={{ margin: 0 }}>
            {plan.items.length
              ? `${who} answers for ${plan.items.length} ${plan.items.length === 1 ? "thing" : "things"}. Choose who takes each one: nothing is deleted, and every transfer is audited.`
              : `${who} answers for nothing listed here.`}
          </p>
          {plan.items.map((item) => {
            // ADR-145 Amendment 9: only someone cleared to what the item needs is offered; the Conduit refuses
            // anyone else in the same words, naming nothing. A choice a later read no longer offers is kept (CO3f).
            const offered = others.filter(
              (p) => !item.needs_clearance || clearsMarking(levels, p.clearance, item.needs_clearance),
            );
            const chosen = to[key(item.kind, item.id)] ?? "";
            const withdrawn = chosen !== "" && !offered.some((p) => p.id === chosen);
            return (
              <div key={key(item.kind, item.id)} style={{ display: "grid", gap: "var(--sp-4)" }}>
                <label className="label" style={{ display: "grid", gap: "var(--sp-4)" }}>
                  {item.label}
                  <Select
                    aria-label={`Transfer to, for ${item.label}`}
                    value={chosen}
                    onChange={(e) => setTo({ ...to, [key(item.kind, item.id)]: e.target.value })}
                  >
                    <option value="">Transfer to…</option>
                    {offered.map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.name} (${p.username})`}
                      </option>
                    ))}
                    {withdrawn && <option value={chosen}>{noLongerOffered(personName(chosen))}</option>}
                  </Select>
                </label>
                {withdrawn && (
                  <WithdrawnWords>{`${personName(chosen)} is no longer offered for ${item.label}. ${KEPT_WORDS}`}</WithdrawnWords>
                )}
              </div>
            );
          })}
          {withheld === null ? (
            <p role="note" aria-label={`Items of ${who} you may not see`} style={{ margin: 0 }}>
              {`Could not check whether ${who} owns items you may not see. If they do, the disable is refused once the transfers you choose here are made.`}
            </p>
          ) : null}
          {withheld ? (
            <p role="note" aria-label={`Items of ${who} you may not see`} style={{ margin: 0 }}>
              {`${who} also owns items you may not see. The transfers you choose here go through, but ${who} stays enabled until an administrator who may see those items, or an Author of their case, transfers them.`}
            </p>
          ) : null}
          {plan.not_yet_listed?.length ? (
            <p className="label" style={{ margin: 0 }}>{`Not listed here yet: ${plan.not_yet_listed.join(", ")}.`}</p>
          ) : null}
          <div style={{ display: "flex", gap: "var(--sp-8)" }}>
            <Button
              aria-label={plan.items.length ? `Transfer and disable ${who}` : `Confirm disabling ${who}`}
              onClick={() => {
                setProblem(null);
                const transfers = plan.items
                  .filter((i) => to[key(i.kind, i.id)])
                  .map((i) => ({ kind: i.kind, id: i.id, to: to[key(i.kind, i.id)] ?? "" }));
                void transferAndDisable(api, person.id, transfers)
                  .then(onDone)
                  .catch((e: Error) => {
                    setProblem(e.message);
                    // A refusal after the transfers (another unit's items, or withheld ones) leaves
                    // those transfers standing: read the plan again, so they are not offered twice.
                    setTo({});
                    read();
                  });
              }}
            >
              {plan.items.length ? "Transfer and disable" : "Confirm disabling"}
            </Button>
            <Button aria-label={`Cancel disabling ${who}`} onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function PersonRow({
  api,
  person,
  people,
  scheme,
  ctx,
  onSaved,
  onDelivered,
  onRemoved,
  entra = false,
  administratorSets = [],
}: {
  api: AdminApi;
  person: PersonAccount;
  people: PersonAccount[];
  scheme: Scheme;
  ctx: Context;
  onSaved: (p: PersonAccount) => void;
  onDelivered: (d: SignInDelivery) => void;
  onRemoved: (p: PersonAccount) => void;
  /** Entra ID holds the account: access, sign-in and removal are Entra's, not offered here. */
  entra?: boolean;
  /** On Entra ID, the values this deployment sets itself (ADR-148 Amendment 15): Access offers those. */
  administratorSets?: readonly AccessField[];
}) {
  const customIds = new Set(ctx.custom.map((c) => `role:${c.id}`));
  // Only the boxes the administrator has changed are held here; every other box shows what the person holds as last
  // read (CO3f). So a custom role read after the person is ticked when it lands, and Save never takes it away.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const offered = [...ROLES.map((r) => r.id), ...customIds];
  const chosen = new Set(offered.filter((id) => toggled[id] ?? (person.roles ?? []).includes(id)));
  const [said, setSaid] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const others = (person.roles ?? []).filter((r) => !ROLE_IDS.has(r) && !customIds.has(r));
  // Route A2: a box is decided as the Conduit decides the change it makes, over what the person holds now (their
  // single grants and older roles too). A box already ticked adds nothing, so it is always offered: unticking gives
  // nothing.
  const held = person.roles ?? [];
  const now = [...chosen, ...others];
  const withheld = (role: string) =>
    withheldRights([...now, role], held, ctx).filter((r) => !withheldRights(now, held, ctx).includes(r));
  const reasonId = (role: string) => `withheld-${person.id}-${role}`;
  const presetRoles = [...[...chosen].filter((r) => !ROLE_IDS.has(r)), ...SUPER_USER];
  const presetWithheld = withheldRights([...presetRoles, ...others], held, ctx);
  const changed = offered.some((id) => chosen.has(id) !== (person.roles ?? []).includes(id));
  const levels = ctx.rows?.rows.find((r) => r.id === person.id)?.levels ?? [];
  const status = !person.enabled ? "Disabled" : person.must_set_password ? "Invited — must set a password" : null;
  const joined = person.organisation_linked ? "Signs in through the organisation" : null;
  const act = (done: Promise<PersonAccount>) =>
    void done
      .then((saved) => {
        setSaid(null);
        onSaved(saved);
      })
      .catch((e: Error) => setSaid(e.message));
  return (
    <>
      <tr>
        <td>
          <span className="admin-person__name" data-person-name>{person.name}</span>
          <br />
          <span className="label">{`${person.username} · ${person.clearance ?? "no clearance"} · ${person.org_unit ?? "no unit"}`}</span>
          {status && (
            <>
              <br />
              <span className="label" style={!person.enabled ? { color: "var(--warning)" } : undefined}>{status}</span>
            </>
          )}
          {joined && (
            <>
              <br />
              <span className="label">{joined}</span>
            </>
          )}
          {person.guest && (
            <>
              <br />
              <span className="label">{GUEST_WORDS}</span>
            </>
          )}
          {!person.system_account && (
            <>
              <br />
              <span className="label">{placesWords(person.roles ?? [], ctx)}</span>
              <br />
              <span className="label" aria-describedby={LEVELS_TIP_ID}>{levelWords(levels)}</span>
            </>
          )}
        </td>
        {ROLES.map((role) => (
          <td key={role.id} style={{ textAlign: "center" }}>
            <input
              type="checkbox"
              aria-label={`${role.label} for ${person.username}`}
              aria-describedby={describedBy(roleTip(role.id) ? roleTipId(role.id) : undefined,
                withheld(role.id).length ? reasonId(role.id) : undefined)}
              aria-disabled={withheld(role.id).length ? true : undefined}
              style={withheld(role.id).length ? NOT_OFFERED_STYLE : undefined}
              checked={chosen.has(role.id)}
              onChange={(e) => {
                if (withheld(role.id).length) return;
                setToggled({ ...toggled, [role.id]: e.target.checked });
              }}
            />
            {withheld(role.id).length > 0 && (
              <span id={reasonId(role.id)} className="visually-hidden">
                {withheldWords(role.label, withheld(role.id))}
              </span>
            )}
          </td>
        ))}
        <td className="label">
          {ctx.custom.map((c) => (
            <Fragment key={c.id}>
            <label style={{ display: "block" }}>
              <input
                type="checkbox"
                aria-label={`${c.name} for ${person.username}`}
                aria-describedby={withheld(`role:${c.id}`).length ? reasonId(`role:${c.id}`) : undefined}
                aria-disabled={withheld(`role:${c.id}`).length ? true : undefined}
                style={withheld(`role:${c.id}`).length ? NOT_OFFERED_STYLE : undefined}
                checked={chosen.has(`role:${c.id}`)}
                onChange={(e) => {
                  if (withheld(`role:${c.id}`).length) return;
                  setToggled({ ...toggled, [`role:${c.id}`]: e.target.checked });
                }}
              />{" "}
              {c.team ? `${c.name} (team)` : c.name}
            </label>
            {withheld(`role:${c.id}`).length > 0 && (
              // Outside the label: a reason is the box's description, never part of its name (WCAG 2.5.3).
              <span id={reasonId(`role:${c.id}`)} className="visually-hidden">
                {withheldWords(c.name, withheld(`role:${c.id}`))}
              </span>
            )}
            </Fragment>
          ))}
          {others.length ? others.map(grantWords).join(", ") : ctx.custom.length ? null : "—"}
        </td>
      </tr>
      <tr className="admin-row-actions-row">
        <td className="admin-row-actions" colSpan={ROLES.length + 2}>
          {/* The row's actions beneath it, the full width: one primary, then the rest as links (the
              GOV.UK pass, 14 Nov). */}
          <div className="admin-row-actions__line">
            <Button
              className="admin-row-actions__primary"
              disabled={!changed}
              aria-label={`Save roles for ${person.username}`}
              onClick={() =>
                void setRoles(api, person.id, [...offered.filter((id) => chosen.has(id)), ...others])
                  .then((saved) => {
                    setSaid("Saved.");
                    onSaved(saved);
                  })
                  .catch((e: Error) => setSaid(e.message))
              }
            >
              Save
            </Button>
            <div className="admin-row-actions__more">
              <button
                type="button"
                className={rowLinkClass()}
                aria-label={`Super user preset for ${person.username}`}
                aria-describedby={presetWithheld.length ? reasonId("super-user") : undefined}
                aria-disabled={presetWithheld.length ? true : undefined}
                style={presetWithheld.length ? NOT_OFFERED_STYLE : undefined}
                onClick={() => {
                  if (presetWithheld.length) return;
                  // The built-in boxes become the preset's; custom roles stay as they are.
                  setToggled({ ...toggled, ...Object.fromEntries([...ROLE_IDS].map((id) => [id, SUPER_USER.includes(id)])) });
                }}
              >
                Super user
              </button>
              {presetWithheld.length > 0 && (
                <span id={reasonId("super-user")} className="visually-hidden">
                  {withheldWords("the Super user preset", presetWithheld)}
                </span>
              )}
              {(!entra || administratorSets.length > 0) && (
                <button type="button" className={rowLinkClass()} aria-label={`Edit access for ${person.username}`} aria-expanded={editing} onClick={() => setEditing(!editing)}>
                  Access
                </button>
              )}
              {person.enabled ? (
                <button type="button" className={rowLinkClass()} aria-label={`Disable ${person.username}`} aria-expanded={confirming} onClick={() => setConfirming(!confirming)}>
                  Disable…
                </button>
              ) : (
                <button type="button" className={rowLinkClass()} aria-label={`Enable ${person.username}`} onClick={() => act(enablePerson(api, person.id))}>
                  Enable
                </button>
              )}
              {!entra && (
                <button
                  type="button"
                  className={rowLinkClass()}
                  aria-label={`Reset sign-in for ${person.username}`}
                  onClick={() =>
                    void resetSignIn(api, person.id)
                      .then((delivery) => {
                        onSaved(delivery.person);
                        onDelivered(delivery);
                      })
                      .catch((e: Error) => setSaid(e.message))
                  }
                >
                  Reset sign-in
                </button>
              )}
              {!entra && !person.system_account && (
                <button type="button" className={rowLinkClass()} aria-label={`Remove ${person.username}`} aria-expanded={removing} onClick={() => setRemoving(!removing)}>
                  Remove
                </button>
              )}
            </div>
            {said && <span role="status" className="label">{` ${said}`}</span>}
          </div>
        </td>
      </tr>
      {editing && (
        <tr>
          <td colSpan={ROLES.length + 2}>
            <AccessEditor
              api={api}
              person={person}
              scheme={scheme}
              onSaved={onSaved}
              fields={entra ? administratorSets : EVERY_FIELD}
            />
          </td>
        </tr>
      )}
      {confirming && person.enabled && (
        <tr>
          <td colSpan={ROLES.length + 2}>
            <DisablePanel
              api={api}
              person={person}
              people={people}
              levels={scheme.levels}
              onCancel={() => setConfirming(false)}
              onDone={(saved) => {
                setConfirming(false);
                setSaid(null);
                onSaved(saved);
              }}
            />
          </td>
        </tr>
      )}
      {removing && (
        <tr>
          <td colSpan={ROLES.length + 2}>
            <RemoveConfirmation api={api} person={person} onRemoved={onRemoved} onCancel={() => setRemoving(false)} />
          </td>
        </tr>
      )}
    </>
  );
}

/** ADR-112 Amendment 3 (b): what joining does, said before it is done. */
export function joinWords(arrival: OrganisationArrival, person: PersonAccount): string {
  const them = arrival.provider_username || "this organisation account";
  const who = person.name && person.name !== person.username ? `${person.name} (${person.username})` : person.username;
  return (
    `Join ${them} to ${who}? From their next sign-in through the organisation they land in ${person.username}'s ` +
    "account, with its roles, clearance and cases. Do this only if you are sure they are the same person: the " +
    "organisation said only that its account carries the same email address."
  );
}

function ArrivalRow({
  api,
  arrival,
  people,
  onJoined,
}: {
  api: AdminApi;
  arrival: OrganisationArrival;
  people: PersonAccount[];
  onJoined: (arrival: OrganisationArrival, person: PersonAccount) => void;
}) {
  const them = arrival.provider_username || "(no name given)";
  const eligible = people.filter((p) => !p.system_account && !p.organisation_linked);
  const [target, setTarget] = useState(eligible[0]?.id ?? "");
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = eligible.find((p) => p.id === target);
  // An account a later list no longer offers stays chosen on the screen and is said; Join is not offered for it (CO3f).
  const personName = useSeenNames(people.map((p) => ({ value: p.id, label: `${p.name} (${p.username})` })));
  const withdrawn = target !== "" && !chosen;
  return (
    <tr>
      <td>
        <span className="admin-words">{them}</span>
        <br />
        <span className="label">
          {`Refused ${arrival.attempts} ${arrival.attempts === 1 ? "time" : "times"}, last at ${utc(arrival.last_refused)}`}
        </span>
      </td>
      <td>
        <div style={{ display: "grid", gap: "var(--sp-8)" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--sp-8)", alignItems: "center" }}>
            <Select aria-label={`Account to join ${them} to`} value={target} onChange={(e) => setTarget(e.target.value)}>
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>{`${p.name} (${p.username})`}</option>
              ))}
              {withdrawn && <option value={target}>{noLongerOffered(personName(target))}</option>}
            </Select>
            <Button
              aria-label={`Join ${them}`}
              aria-expanded={confirming}
              disabled={!chosen}
              onClick={() => setConfirming(!confirming)}
            >
              Join
            </Button>
          </div>
          {withdrawn && (
            <WithdrawnWords>{`${personName(target)} is no longer offered to join. Choose another account to join.`}</WithdrawnWords>
          )}
          {confirming && chosen && (
            <div
              role="group"
              aria-label={`Join ${them}`}
              style={{ border: "1px solid var(--warning)", padding: "var(--sp-8)", display: "grid", gap: "var(--sp-8)" }}
            >
              <p style={{ margin: 0 }}>{joinWords(arrival, chosen)}</p>
              {problem && <p role="alert" style={{ margin: 0 }}>{problem}</p>}
              <div style={{ display: "flex", gap: "var(--sp-8)" }}>
                <Button
                  aria-label={`Confirm joining ${them}`}
                  onClick={() =>
                    void linkOrganisation(api, chosen.id, arrival.subject)
                      .then((person) => onJoined(arrival, person))
                      .catch((e: Error) => setProblem(e.message))
                  }
                >
                  Join the accounts
                </Button>
                <Button aria-label={`Do not join ${them}`} onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}

/** ADR-112 Amendment 3 (b): people the organisation's sign-in refused because an OspreyFlow
 * account holds their email address, each offered for joining to an account. */
function Arrivals({
  api,
  arrivals,
  people,
  onJoined,
}: {
  api: AdminApi;
  arrivals: OrganisationArrival[];
  people: PersonAccount[];
  onJoined: (arrival: OrganisationArrival, person: PersonAccount) => void;
}) {
  if (!arrivals.length) return null;
  return (
    <section aria-label="Refused organisation sign-ins" style={{ display: "grid", gap: "var(--sp-8)" }}>
      <h2 className="value" style={{ margin: 0 }}>Refused organisation sign-ins</h2>
      <p className="label" style={{ margin: 0 }}>
        These people signed in through the organisation and were refused, because an OspreyFlow account already holds
        their email address. Join one to the account that is theirs, or remove that account so they arrive afresh.
        The identity provider keeps this list for seven days.
      </p>
      <table className="table" aria-label="Refused organisation sign-ins">
        <thead>
          <tr>
            <th>Organisation account</th>
            <th>Join to</th>
          </tr>
        </thead>
        <tbody>
          {arrivals.map((a) => (
            <ArrivalRow key={a.subject} api={api} arrival={a} people={people} onJoined={onJoined} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** A person's row links: link-styled buttons, with GOV.UK's own link class (and so its focus) under that brand
 * (ADR-145 Amendment 16). */
function rowLinkClass(): string {
  return currentBrand() === "govuk" ? "admin-row-actions__link govuk-link" : "admin-row-actions__link";
}

/** ADR-148 Amendment 8: Entra ID holds the accounts. */
export const ENTRA_PEOPLE_WORDS =
  "People sign in with their organisation's Entra ID account; their clearance, unit and handling codes come " +
  "from Entra. Here you give them roles, add them by object id before they first sign in, and disable them.";

const FIELD_WORDS: Record<AccessField, string> = { clearance: "clearance", org_unit: "unit", handling_codes: "handling codes" };

/** "clearance", "clearance and unit", "clearance, unit and handling codes", in `EVERY_FIELD`'s order whatever order
 * the Conduit serves them in. */
function fieldList(fields: readonly AccessField[]): string {
  const ws = EVERY_FIELD.filter((f) => fields.includes(f)).map((f) => FIELD_WORDS[f]);
  return ws.length > 1 ? `${ws.slice(0, -1).join(", ")} and ${ws[ws.length - 1]}` : (ws[0] ?? "");
}

/** Whether the listed values take a plural verb: more than one, or handling codes alone (a plural noun). */
function plural(fields: readonly AccessField[]): boolean {
  return fields.length > 1 || fields[0] === "handling_codes";
}

/** ADR-148 Amendment 15: on the proof of concept, the values this deployment sets itself, said in words; a person
 * with none set cannot sign in until it is. */
export function entraPeopleWords(administratorSets: readonly AccessField[]): string {
  if (administratorSets.length === 0) return ENTRA_PEOPLE_WORDS;
  const many = plural(administratorSets);
  return (
    `People sign in with their organisation's Entra ID account. Their ${fieldList(administratorSets)} ` +
    `${many ? "are" : "is"} set here, with Access (none above your own), and they cannot sign in until ` +
    `${many ? "those are" : "it is"} set; anything else comes from Entra. Here you also give them roles, add them by ` +
    "object id before they first sign in, and disable them."
  );
}

/** ADR-148 Amendment 17, with Amendment 15: what an admitted guest's values come from. A guest signs in as anyone
 * does, so a value this deployment sets itself comes from People, with Access, and the rest from their token. */
export function guestAdmissionWords(administratorSets: readonly AccessField[]): string {
  const here = EVERY_FIELD.filter((f) => administratorSets.includes(f));
  const token = EVERY_FIELD.filter((f) => !administratorSets.includes(f));
  const many = plural(here);
  const parts = [
    ...(here.length
      ? [`their ${fieldList(here)} set here with Access, as anyone's ${many ? "are" : "is"}, and they cannot sign in ` +
          `until ${many ? "those are" : "it is"} set`]
      : []),
    ...(token.length ? [`${here.length ? "their" : "the same"} ${fieldList(token)} from their token`] : []),
  ];
  return (
    "A guest account is homed outside your organisation's Entra ID (another organisation's, or another identity " +
    `provider) and invited into yours. Admitted, a guest signs in as anyone does: ${parts.join("; ")}` +
    `${here.length ? ";" : ","} and the roles you give them here.`
  );
}

/** ADR-148 Amendment 17: how a guest (B2B) account is marked in the list. */
export const GUEST_WORDS = "Guest: homed outside this organisation's Entra ID; signs in only while guest accounts are admitted";

/** ADR-148 Amendment 17: whether guest (B2B) accounts may sign in, off until an administrator of people turns it on.
 * Admitted, a guest signs in as anyone does (`guestAdmissionWords`); turned off, a guest already here is refused at
 * their next request. */
function GuestsForm({ api, administratorSets }: { api: AdminApi; administratorSets: readonly AccessField[] }) {
  const [admitted, setAdmitted] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The changes answered so far. A read asked before a change was answered, and answered after it, is late and is
  // dropped, so the box never goes back over what the administrator has saved (CO3f).
  const changed = useRef(0);
  useEffect(() => {
    const asked = changed.current;
    void guestSignIn(api)
      .then((g) => {
        if (asked === changed.current) setAdmitted(g.admitted);
      })
      .catch((e: Error) => setProblem(e.message));
  }, [api]);
  return (
    <form aria-label="Guests" style={{ display: "grid", gap: "var(--sp-8)", maxWidth: "32rem" }} onSubmit={(e) => e.preventDefault()}>
      <h2 className="value" style={{ margin: 0 }}>Guests</h2>
      <p className="label" style={{ margin: 0 }}>
        {guestAdmissionWords(administratorSets)}
      </p>
      <label className="label" style={{ display: "inline-flex", gap: "var(--sp-4)", alignItems: "center" }}>
        <input
          type="checkbox"
          aria-label="Admit guest accounts"
          checked={admitted === true}
          disabled={admitted === null}
          onChange={(e) => {
            const next = e.target.checked;
            void setGuestSignIn(api, next)
              .then((g) => {
                changed.current += 1;
                setProblem(null);
                setAdmitted(g.admitted);
              })
              .catch((err: Error) => setProblem(err.message));
          }}
        />
        Admit guest accounts
      </label>
      {problem && <p role="alert" style={{ margin: 0 }}>{problem}</p>}
    </form>
  );
}

/** A person added by their Entra object id (the Entra admin centre shows it) ahead of their first sign-in, with no roles.
 * The Conduit checks the id and refuses one already here. */
function AddByObjectIdForm({ api, onAdded }: { api: AdminApi; onAdded: (p: PersonAccount) => void }) {
  const [objectId, setObjectId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      aria-label="Add a person by object id"
      style={{ display: "grid", gap: "var(--sp-8)", maxWidth: "32rem" }}
      onSubmit={(event) => {
        event.preventDefault();
        void addPersonByObjectId(api, objectId.trim())
          .then((added) => {
            setProblem(null);
            setObjectId("");
            onAdded(added);
          })
          .catch((e: Error) => setProblem(e.message));
      }}
    >
      <h2 className="value" style={{ margin: 0 }}>Add a person by object id</h2>
      <p className="label" style={{ margin: 0 }}>
        Their Entra object id, from the Entra admin centre. They are added with no roles; give them roles below,
        and they hold them from their first sign-in.
      </p>
      <Input aria-label="Entra object id" value={objectId} onChange={(event) => setObjectId(event.target.value)} />
      <div>
        <Button type="submit" disabled={!objectId.trim()}>
          Add
        </Button>
      </div>
      {problem && <p role="alert" style={{ margin: 0 }}>{problem}</p>}
    </form>
  );
}

/** AD2 draws a fresh form when what it was drawn from changes; this says so (CO3f). */
export const REDRAWN_WORDS =
  "What you can give has changed, so this form was cleared. Check every field again before you invite.";

/** The invite form is drawn only when everything it reads has loaded (AD2; one loader in AD5): the inviter's own details,
 * the handling scheme, the roles' catalogue (which decides the role boxes offered), how people sign in (which decides
 * whether this form is drawn at all, or Entra's instead; one that cannot be read is Keycloak's, as before) and the giver's own rights. Until then it says it is reading; for each read that could
 * not be had it says so in its own words, never hiding one failure behind another; it never shows a choice, nor a
 * statement of what the inviter can give. A change in what it was drawn from (a new key) draws a fresh form, never a choice
 * quietly altered; the same answers read again (a new token) keep the form, and a later failure does not replace it. */
function InviteGate({
  read,
  schemeRead,
  roles,
  signIn,
  ...rest
}: {
  read: InviterRead;
  schemeRead: SchemeRead;
  roles: Arrival;
  signIn: Arrival;
  api: AdminApi;
  ctx: Context;
  onInvited: (d: SignInDelivery) => void;
}) {
  const giverKnown = Boolean(rest.ctx.giver);
  // What the drawn form was drawn from, and whether it has been drawn afresh since: a form cleared by a later read is
  // said to have been, never cleared silently (CO3f).
  const drawnFrom = useRef<string | null>(null);
  const redrawn = useRef(false);
  if (read.state === "ready" && schemeRead.state === "ready" && roles === "ready" && signIn === "ready" && giverKnown) {
    const { inviter } = read;
    const { scheme } = schemeRead;
    const key = [inviter.clearance, inviter.codes.join(","), scheme.levels.join(","), scheme.codes.join(",")].join("|");
    if (drawnFrom.current !== null && drawnFrom.current !== key) redrawn.current = true;
    drawnFrom.current = key;
    return <InviteForm key={key} redrawn={redrawn.current} inviter={inviter} scheme={scheme} {...rest} />;
  }
  const unavailable = [
    read.state === "unavailable" ? "Your own clearance and handling codes could not be read" : null,
    schemeRead.state === "unavailable"
      ? schemeRead.empty
        ? "This deployment's handling scheme has no classification levels"
        : "This deployment's classifications and handling codes could not be read"
      : null,
    roles === "unavailable" ? "The roles this deployment offers could not be read" : null,
  ].filter((words): words is string => words !== null);
  return (
    <section aria-label="Invite a person" style={{ display: "grid", gap: "var(--sp-8)", maxWidth: 520, border: "1px solid var(--border-subtle)", padding: "var(--sp-12)" }}>
      <h2 className="value" style={{ margin: 0 }}>Invite a person</h2>
      {unavailable.length === 0 ? (
        <p role="status" className="label" style={{ margin: 0 }}>Reading what you can give. The form appears when that is known.</p>
      ) : (
        <div role="alert" className="label" style={{ display: "grid", gap: "var(--sp-4)" }}>
          {unavailable.map((words) => (
            <p key={words} style={{ margin: 0 }}>{`${words}, so nobody can be invited from here now.`}</p>
          ))}
          <p style={{ margin: 0 }}>Reload the page to try again.</p>
        </div>
      )}
    </section>
  );
}

function InviteForm({
  api,
  scheme,
  inviter,
  ctx,
  onInvited,
  redrawn,
}: {
  api: AdminApi;
  scheme: Scheme;
  inviter: Inviter;
  ctx: Context;
  onInvited: (d: SignInDelivery) => void;
  /** Drawn afresh because what the inviter can give changed (AD2). */
  redrawn: boolean;
}) {
  const [username, setUsername] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [clearance, setClearance] = useState("");
  const [unit, setUnit] = useState("");
  const [codes, setCodes] = useState(new Set<string>());
  const [roles, setRolesChosen] = useState(new Set<string>());
  // Route A2: an invitation gives every role it names; a box is decided over the roles already chosen.
  const inviteWithheld = (role: string) =>
    roles.has(role) ? [] : withheldRights([...roles, role], [], ctx).filter((r) => !withheldRights(roles, [], ctx).includes(r));
  const [problem, setProblem] = useState<string | null>(null);
  // Only what the inviter can give is offered (AD2); the Conduit still refuses what is beyond them.
  const levels = givableLevels(scheme.levels, inviter);
  const offeredCodes = givableCodes(scheme.codes, inviter);
  // Nothing is chosen until the select is used, and it holds only what is offered, so the level is the one chosen, else the
  // first offered (what the select shows is what is sent).
  const level = clearance || (levels[0] ?? "");
  // A refusal is an error summary by the button, and focus goes to it (GOV.UK forms; `02_GLASS_FRONTEND.md`).
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problem) summary.current?.focus();
  }, [problem]);
  const govuk = currentBrand() === "govuk";
  const field = { display: "grid", gap: "var(--sp-4)" } as const;
  return (
    <form
      aria-label="Invite a person"
      onSubmit={(e) => {
        e.preventDefault();
        setProblem(null);
        void invitePerson(api, {
          username: username.trim(),
          first_name: first.trim(),
          last_name: last.trim(),
          email: email.trim() || null,
          clearance: level,
          org_unit: unit.trim(),
          receivable_handling_codes: [...codes],
          roles: ROLES.map((r) => r.id).filter((id) => roles.has(id)),
        })
          .then((delivery) => {
            onInvited(delivery);
            setUsername("");
            setFirst("");
            setLast("");
            setEmail("");
          })
          .catch((err: Error) => setProblem(err.message));
      }}
      style={{ display: "grid", gap: "var(--sp-8)", maxWidth: 520, border: "1px solid var(--border-subtle)", padding: "var(--sp-12)" }}
    >
      <h2 className="value" style={{ margin: 0 }}>Invite a person</h2>
      {redrawn && <WithdrawnWords>{REDRAWN_WORDS}</WithdrawnWords>}
      <p className="label" style={{ margin: 0 }}>
        They are signed in by an emailed link when this deployment has a mail server and you give an address; otherwise you
        are shown a one-time code to give them in person. Nobody can be given more than you hold.
      </p>
      <p className="label" style={{ margin: 0 }}>
        {scheme.levels.length > 0 && levels.length === 0
          ? `You hold ${inviter.clearance}, which is not one of this deployment's classifications, so you cannot give any clearance and nobody can be invited by you.`
          : `You hold ${inviter.clearance}, so you can give that clearance or lower, and ${
              offeredCodes.length ? `the handling codes ${offeredCodes.join(", ")}` : "no handling code"
            }.`}
      </p>
      <label className="label" style={field}>
        Sign-in name
        <Input aria-label="Sign-in name" value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <div style={{ display: "flex", gap: "var(--sp-8)" }}>
        <label className="label" style={{ ...field, flex: 1 }}>
          First name
          <Input aria-label="First name" value={first} onChange={(e) => setFirst(e.target.value)} />
        </label>
        <label className="label" style={{ ...field, flex: 1 }}>
          Last name
          <Input aria-label="Last name" value={last} onChange={(e) => setLast(e.target.value)} />
        </label>
      </div>
      <label className="label" style={field}>
        Email (optional)
        <Input aria-label="Email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <div style={{ display: "flex", gap: "var(--sp-8)" }}>
        <label className="label" style={{ ...field, flex: 1 }}>
          Clearance
          <Select aria-label="Invite clearance" value={level} onChange={(e) => setClearance(e.target.value)}>
            {levels.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </Select>
        </label>
        <label className="label" style={{ ...field, flex: 1 }}>
          Unit
          <Input aria-label="Invite unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
        </label>
      </div>
      <div className="label" style={field}>
        Handling codes they may receive
        <CodeChoices codes={offeredCodes} chosen={codes} onChange={setCodes} label={(c) => `Invite with handling code ${c}`} />
      </div>
      <div className="label" style={field}>
        Roles
        <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "var(--sp-8)" }}>
          {ROLES.map((role) => (
            <Fragment key={role.id}>
            <label style={{ display: "inline-flex", gap: "var(--sp-4)", alignItems: "center" }}>
              <input
                type="checkbox"
                aria-label={`Invite as ${role.label}`}
                aria-describedby={inviteWithheld(role.id).length ? `withheld-invite-${role.id}` : undefined}
                aria-disabled={inviteWithheld(role.id).length ? true : undefined}
                style={inviteWithheld(role.id).length ? NOT_OFFERED_STYLE : undefined}
                checked={roles.has(role.id)}
                onChange={(e) => {
                  if (inviteWithheld(role.id).length) return;
                  const next = new Set(roles);
                  if (e.target.checked) next.add(role.id);
                  else next.delete(role.id);
                  setRolesChosen(next);
                }}
              />
              {role.label}
            </label>
            {inviteWithheld(role.id).length > 0 && (
              // Outside the label: a reason is the box's description, never part of its name (WCAG 2.5.3).
              <span id={`withheld-invite-${role.id}`} className="visually-hidden">
                {withheldWords(role.label, inviteWithheld(role.id))}
              </span>
            )}
            </Fragment>
          ))}
        </span>
      </div>
      {problem && (
        // The refusal, said by the button it is about: a focusable error summary (the pattern of the board editor's).
        <div
          ref={summary}
          role="alert"
          tabIndex={-1}
          aria-labelledby="people-invite-problem-title"
          className={govuk ? "govuk-error-summary" : undefined}
          style={govuk ? undefined : { border: "2px solid var(--error)", padding: "var(--sp-8)", display: "grid", gap: "var(--sp-4)" }}
        >
          <h3 id="people-invite-problem-title" className={govuk ? "govuk-error-summary__title" : "value"} style={govuk ? undefined : { margin: 0 }}>
            There is a problem
          </h3>
          <p className={govuk ? "govuk-error-summary__body" : undefined} style={{ margin: 0 }}>{problem}</p>
        </div>
      )}
      <Button type="submit" variant="primary" disabled={!username.trim() || !level || !unit.trim()}>
        Invite
      </Button>
    </form>
  );
}

/** R1: the cases of your unit no enabled person is Author of, each with *Name an Author*
 * (`PUT /v1/admin/cases/{id}/authors/{account}`), which refuses a case that has an Author. */
function WithoutAuthor({
  api,
  rows,
  people,
  onNamed,
}: {
  api: AdminApi;
  rows: AdminPeopleRows;
  people: PersonAccount[];
  onNamed: () => void;
}) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<string | null>(null);
  const personName = useSeenNames(people.map((p) => ({ value: p.id, label: `${p.name} (${p.username})` })));
  if (!rows.without_author.length) return null;
  const candidates = people.filter((p) => p.enabled && !p.system_account);
  return (
    <section aria-label="Cases with no Author" role="note" style={{ border: "1px solid var(--warning)", padding: "var(--sp-8)", display: "grid", gap: "var(--sp-8)" }}>
      <p style={{ margin: 0 }}>
        {`${rows.without_author.length === 1 ? "A case" : `${rows.without_author.length} cases`} of your unit ${rows.without_author.length === 1 ? "has" : "have"} no Author: nobody can share ${rows.without_author.length === 1 ? "it" : "them"}, or answer for ${rows.without_author.length === 1 ? "it" : "them"}.`}
      </p>
      {rows.without_author.map((c) => {
        // A person chosen here whom a later list no longer offers stays chosen and is said (CO3f).
        const picked = chosen[c.investigation_id] ?? "";
        const withdrawn = picked !== "" && !candidates.some((p) => p.id === picked);
        return (
          <div key={c.investigation_id} style={{ display: "flex", flexWrap: "wrap", gap: "var(--sp-8)", alignItems: "end" }}>
            <span className="admin-case__name" data-case-name>{c.name}</span>
            <Select
              aria-label={`Author for ${c.name}`}
              value={picked}
              onChange={(e) => setChosen({ ...chosen, [c.investigation_id]: e.target.value })}
            >
              <option value="">Choose a person</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {`${p.name} (${p.username})`}
                </option>
              ))}
              {withdrawn && <option value={picked}>{noLongerOffered(personName(picked))}</option>}
            </Select>
            <Button
              aria-label={`Name an Author of ${c.name}`}
              disabled={!picked}
              onClick={() =>
                void nameAnAuthor(api, c.investigation_id, picked)
                  .then(() => {
                    setSaid(`${people.find((p) => p.id === picked)?.name ?? "They"} is now an Author of ${c.name}.`);
                    onNamed();
                  })
                  .catch((e: Error) => setSaid(e.message))
              }
            >
              Name an Author
            </Button>
            {withdrawn && <WithdrawnWords>{`${personName(picked)} is no longer offered for ${c.name}. ${KEPT_WORDS}`}</WithdrawnWords>}
          </div>
        );
      })}
      {said && (
        <p role="status" className="label" style={{ margin: 0 }}>
          {said}
        </p>
      )}
    </section>
  );
}

export function People({ api, rights = null }: { api: AdminApi; rights?: ReadonlySet<string> | null }) {
  const [people, setPeople] = useState<PersonAccount[] | null>(null);
  const [ctx, setCtx] = useState<Context>({ custom: [], builtIn: {}, rows: null, giver: rights });
  // The giver's rights are read again at each new token (App's /v1/me/rights): the offer follows them.
  useEffect(() => setCtx((x) => (x.giver === rights ? x : { ...x, giver: rights })), [rights]);
  const [problem, setProblem] = useState<string | null>(null);
  const [delivered, setDelivered] = useState<SignInDelivery | null>(null);
  const [removed, setRemoved] = useState<PersonAccount | null>(null);
  const [arrivals, setArrivals] = useState<OrganisationArrival[]>([]);
  const [arrivalsProblem, setArrivalsProblem] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  const [added, setAdded] = useState<PersonAccount | null>(null);
  // ADR-148 Amendment 8: Entra ID's words and form only when the Conduit says so; otherwise today's (an
  // invite refused on Entra is the Conduit's refusal, in its words).
  const [entra, setEntra] = useState(false);
  const [administratorSets, setAdministratorSets] = useState<AccessField[]>([]);
  const schemeRead = useSchemeRead(api);
  const scheme = schemeRead.state === "ready" ? schemeRead.scheme : NO_SCHEME;
  const inviter = useInviter();
  // The invite form's other reads (AD5): the roles' catalogue and how people sign in. Neither holds an answer of its own here
  // (the catalogue is in `ctx`, the sign-in kind in `entra`); each says only whether it has come, so the form waits for it.
  const [rolesRead, setRolesRead] = useState<Arrival>("waiting");
  const [signInRead, setSignInRead] = useState<Arrival>("waiting");
  const unavailableUnlessRead = (before: Arrival): Arrival => (before === "ready" ? before : "unavailable");
  // The roles and the case levels are the row's context; either failing leaves the rest working. The roles' catalogue is
  // also read by the invite form, which waits for it.
  const readContext = () => {
    listRoles(api)
      .then((c) => {
        // An answer that is not a catalogue in full is not one: a form drawn from it would offer every role, Admin included,
        // to a giver who does not hold its rights (`rightsOf` reads a role the catalogue lacks as giving nothing). The real
        // route always names every built-in role with its rights (AD5).
        if (!c || !Array.isArray(c.custom) || !namesEveryRoleOffered(c.built_in)) return setRolesRead(unavailableUnlessRead);
        setCtx((x) => ({
          ...x,
          custom: c.custom,
          builtIn: Object.fromEntries(c.built_in.map((b) => [b.id, b.rights as string[]])),
        }));
        setRolesRead("ready");
      })
      .catch(() => setRolesRead(unavailableUnlessRead));
    peopleRows(api)
      .then((rows) => setCtx((x) => ({ ...x, rows: rows && Array.isArray(rows.rows) ? rows : null })))
      .catch(() => undefined);
  };
  useEffect(() => {
    listPeople(api)
      .then((found) => {
        setPeople(found);
        setProblem(null);
      })
      .catch((e: Error) => setProblem(e.message));
    listArrivals(api).then(setArrivals).catch((e: Error) => setArrivalsProblem(e.message));
    signInKind(api)
      .then((k) => {
        setEntra(k?.kind === "entra");
        setAdministratorSets((k?.administrator_sets ?? []).filter((f): f is AccessField => EVERY_FIELD.includes(f as AccessField)));
        setSignInRead("ready");
      })
      .catch(() => {
        // This is the one read that does not hold the invite form when it fails, and ADR-148 Amendment 8 is why: a sign-in
        // kind that cannot be read keeps Keycloak's People, with its invite form (`PeopleEntra.test.tsx`, "keeps Keycloak's
        // People when the sign-in kind cannot be read"). No access-control harm follows: on an Entra deployment the Conduit
        // still refuses the invite, in its own words, and the form's offer (roles, clearance, handling codes) is drawn from
        // the other reads, all of which must have arrived. While the read is late the form still waits (it has not answered);
        // once it has failed it has answered, so the form no longer waits for it.
        setEntra(false);
        setSignInRead("ready");
      });
    readContext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.apiBaseUrl, api.bearerToken]);
  // A later read that fails is said above what was already read, which stays with what is typed in it (CO3f).
  if (!people) return problem ? <p role="alert">{problem}</p> : <p className="label">Reading the people…</p>;
  const saved = (p: PersonAccount) => setPeople((current) => (current ?? []).map((x) => (x.id === p.id ? p : x)));
  return (
    <>
      <p className="label" style={{ margin: 0 }}>
        A role grants what a person may do, never what they may see: that stays their clearance and the cases they are given.
        Other grants (single rights, older roles) are kept as they are.
      </p>
      {problem && <p role="alert">{problem}</p>}
      {entra && (
        <p className="label" style={{ margin: 0 }}>
          {entraPeopleWords(administratorSets)}
        </p>
      )}
      {added && (
        <p role="status" style={{ margin: 0 }}>
          {`${added.id} was added with no roles. Give them roles below; they hold them from their first sign-in.`}
        </p>
      )}
      {delivered && <Delivered delivery={delivered} />}
      {joined && (
        <p role="status" style={{ margin: 0 }}>
          {joined}
        </p>
      )}
      {arrivalsProblem && <p role="alert" style={{ margin: 0 }}>{`Refused organisation sign-ins could not be read: ${arrivalsProblem}`}</p>}
      <Arrivals
        api={api}
        arrivals={arrivals}
        people={people}
        onJoined={(arrival, person) => {
          saved(person);
          setArrivals((current) => current.filter((a) => a.subject !== arrival.subject));
          setJoined(
            `${arrival.provider_username || "The organisation account"} is joined to ${person.username}. Their next sign-in ` +
              "through the organisation lands in that account, with its roles.",
          );
        }}
      />
      {removed && (
        <p role="status" style={{ margin: 0 }}>
          {`${removed.name || removed.username} (${removed.username}) was removed. What they made now shows their id in place of their name.`}
        </p>
      )}
      {ctx.rows && <WithoutAuthor api={api} rows={ctx.rows} people={people} onNamed={readContext} />}
      <RoleAndLevelTips roles={ROLES} />
      <WithheldRoles ctx={ctx} />
      <table className="table" aria-label="People and their roles">
        <thead>
          <tr>
            <th>Person</th>
            {ROLES.map((r) => (
              <th key={r.id} style={{ textAlign: "center" }}>{r.label}</th>
            ))}
            <th>
              Other grants<span className="visually-hidden">: custom roles, single rights and older roles</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <PersonRow
              key={p.id}
              api={api}
              person={p}
              people={people}
              scheme={scheme}
              ctx={ctx}
              onSaved={saved}
              onDelivered={setDelivered}
              entra={entra}
              administratorSets={administratorSets}
              onRemoved={(gone) => {
                setRemoved(gone);
                setPeople((current) => (current ?? []).filter((x) => x.id !== gone.id));
              }}
            />
          ))}
        </tbody>
      </table>
      {entra ? (
        <>
          <AddByObjectIdForm
            api={api}
            onAdded={(person) => {
              setAdded(person);
              setPeople((current) => [...(current ?? []), person]);
            }}
          />
          <GuestsForm api={api} administratorSets={administratorSets} />
        </>
      ) : (
        <InviteGate
          api={api}
          schemeRead={schemeRead}
          roles={rolesRead}
          signIn={signInRead}
          read={inviter}
          ctx={ctx}
          onInvited={(delivery) => {
            setDelivered(delivery);
            setPeople((current) => [...(current ?? []), delivery.person]);
          }}
        />
      )}
    </>
  );
}

/** The rule, said once above the table when any role is not offered to this giver for someone holding none of its
 * rights (route A2); each box not offered says its own why. */
function WithheldRoles({ ctx }: { ctx: Context }) {
  const any = [...ROLES.map((r) => r.id), ...ctx.custom.map((c) => `role:${c.id}`)].some(
    (role) => withheldRights([role], [], ctx).length > 0,
  );
  if (!any) return null;
  return (
    <p className="label" id={WITHHELD_ID} style={{ margin: 0 }}>
      {WITHHELD_RULE}
    </p>
  );
}
