# 01 — Domain Model

Build this before anything else. Every other tier is a projection of it, and three of its
concepts — provenance, handling, confidence — cannot be retrofitted once data is loaded.

## 1. The ontology is configuration, not code

The platform ships a default ontology and a loader. A deployment can replace it without a code
change. This is what makes the same product serve a prison intelligence unit, a financial crime
team and a counter-fraud unit, and it is the difference between an intelligence platform and a
bespoke application.

The ontology is a YAML document validated against a JSON Schema at startup:

```yaml
# ontology/default.yaml (abridged; version 18 is in force: the owner's ruling R48 of 3 December 2026)
version: 18
entity_types:
  - name: Person
    pole_class: person           # POLE upper class — see §1.1
    channel: indigo              # binds to a design-system data channel
    shape: circle
    identifiers: [nino, pnc_id, prison_number, passport_number]
    properties:
      - {name: family_name, type: string, indexed: true, required: true}
      - {name: given_names, type: string, indexed: true}
      - {name: date_of_birth, type: date, indexed: true, sensitivity: high}
      - {name: aliases, type: string[], indexed: true}
    resolution:
      blocking: [soundex(family_name), year(date_of_birth)]
      comparisons: [jaro_winkler(family_name), levenshtein(given_names), exact(date_of_birth)]

  - name: Endpoint                # a phone number, handle, email, account — anything addressable
    pole_class: object
    channel: cyan
    shape: hexagon
    identifiers: [e164, handle, email, imsi]
    properties:
      - {name: value_raw, type: string}
      - {name: value_normalised, type: string, indexed: true, required: true}
      - {name: endpoint_kind, type: enum, values: [msisdn, imsi, email, handle, iban, card, account, ip]}

  - name: Device                  # a physical handset — identified by IMEI, not an Endpoint kind
    pole_class: object
    channel: plum
    shape: square
    identifiers: [imei]
  - name: Location
    pole_class: location
    channel: ochre
    shape: pin
    properties:
      - {name: camera_kind, type: string, indexed: true}  # v18 (R48): a camera, and of which kind
  - name: Organisation
    pole_class: organisation
    channel: azure
    shape: square
  - name: Event
    pole_class: event
    channel: moss
    shape: diamond
  - name: Document
    pole_class: object
    channel: violet
    shape: page
    properties:
      - {name: title, type: string, indexed: true}
      - {name: sent_at, type: datetime}           # an email as a Document (ADR-092 Amendment 2)
      - {name: message_id, type: string, indexed: true}  # v17: a reference finds a report by it (ADR-127 Amendment 37)
      - {name: event_id, type: string}            # the analytics event it was made from
      - {name: media_kind, type: enum, values: [text, image, video]}   # ADR-094
      - {name: object_ref, type: string}          # its file in the object store, never the graph
      - {name: size_bytes, type: integer}         # a picture's file size, written at attach, so Admin › Datasets counts a layer's pictures in the store (ADR-143 Amendment 2 decision 2; the owner's ruling of 8 November 2026)
  - name: Vehicle
    pole_class: object
    channel: jade
    shape: triangle
    identifiers: [vrm]                            # v18 (R48): found by its registration mark
    properties:
      - {name: vrm, type: string, indexed: true}
      - {name: colour, type: string}
      - {name: body_type, type: string}
  - name: Asset
    pole_class: object
    channel: rose
    shape: diamond
  # v15, ADR-109 ruling 2: what a typology rule raised. Never loaded by a recipe; written
  # `inferred` by the rule at the highest handling of everything it references.
  - name: Alert
    pole_class: event
    channel: rose
    shape: triangle
    properties: [rule_id (required), typology, words, raised_at]

edge_types:
  - {name: COMMUNICATED_WITH, from: [Endpoint], to: [Endpoint], directed: true, temporal: true, basis: direct}
  - {name: USES,              from: [Person, Organisation], to: [Endpoint, Device], directed: true, basis: direct}  # Organisation from v16
  - {name: PRESENT_AT,        from: [Person, Device, Vehicle], to: [Location], temporal: true, basis: direct}  # v18 (R48): optional lat, lon (float), where it was seen
  - {name: KEEPER_OF,         from: [Person], to: [Vehicle], directed: true, basis: direct}  # v18 (R48): the keeper of a vehicle
  - {name: MENTIONED_IN,      from: ["*"], to: [Document], directed: true, basis: direct}
  - {name: VERIFIED_BY,       from: [Person, Organisation], to: [Document], directed: true, basis: direct}  # v16, ADR-109 phase F
  - {name: ALERTED_ON,        from: [Alert], to: ["*"], directed: true, basis: probabilistic, system: true}  # v15, ADR-109
  - {name: HOLDS,             from: [Device, Endpoint, Person, Organisation], to: [Document], directed: true, basis: direct}  # ADR-094
  - {name: DEPICTS,           from: [Document], to: [Person, Organisation, Vehicle, Device, Location, Asset], directed: true, basis: direct}  # ADR-105; property `shown` (boolean)
  - {name: ASSOCIATE_OF,      from: [Person], to: [Person], directed: false, basis: direct}
  - {name: FAMILY_OF,         from: [Person], to: [Person], directed: false, properties: [relation], basis: direct}
  - {name: MEMBER_OF,         from: [Person], to: [Organisation], basis: direct}
  - {name: TRANSACTED,        from: [Asset, Endpoint], to: [Asset, Endpoint], temporal: true, basis: direct}
  # By convention the source is an Endpoint of kind `imsi` only — see the
  # prose below. Not schema-enforced: `from`/`to` check entity type, not
  # `endpoint_kind`.
  - {name: PAIRED_WITH,       from: [Endpoint], to: [Device], directed: true, temporal: true, basis: direct}
  # `basis` is required on every authored type (ADR-081); `colour` (a data-channel name) and
  # `thickness` (1 to 5) are optional. The loader injects the two system types itself: `SAME_AS` is
  # `probabilistic`, `NOT_SAME_AS` has no basis.
  - {name: SAME_AS,           from: ["*"], to: ["*"], directed: false, system: true, basis: probabilistic}
```

### 1.1 POLE is the upper ontology, not the schema

`pole_class` puts every concrete entity type under a POLE upper class. Two layers, doing
different jobs:

- **POLE** — the shared vocabulary. Five classes: **Person**, **Object**, **Location**,
  **Event**, and Organisation where a deployment treats legal entities separately. Stable,
  small, recognisable to any UK policing analyst, and the level at which mapping, search
  facets and cross-force conversation happen.
- **The nine entity types** — the operational schema. Specific enough to validate against,
  index on, and resolve with.

A terminology note, since it matters for anything client-facing: POLE is **Person, Object,
Location, Event**. Organisation is not the O — it is usually folded into Object or carried as a
sixth class in the POLE+ variants some forces use. OspreyFlow takes the second route and gives
`organisation` its own `pole_class`, because an organisation behaves like a party in this domain
rather than like a thing, and collapsing it into Object makes network analysis over corporate
structures awkward. Flag the divergence in any client conversation rather than letting it be
discovered.

The reason to have both layers rather than one: POLE alone is too coarse to validate against — a
schema that says "this column is an Object" cannot tell you that an IMEI is not a vehicle
registration. The nine types alone are too fine for a mapping interface, where someone loading a
new source wants to say "this is a person" and then narrow. So the ingest studio in
`09_INGEST_STUDIO.md` works POLE-first and narrows to a concrete type, and search facets and
filter groupings roll back up to POLE.

A deployment may add entity types; it may not add POLE classes. That constraint keeps the
vocabulary shared.

**A case's domain packs (ADR-126).** Every deployment composes the core with every pack, but a case
says which packs it is about: `Investigation.domains`, a sorted set of `fibo`, `niem` and `stix`.
- **Empty means the POLE core alone.** NULL means no one has chosen yet, and reads as empty.
- **Where it comes from (ADR-126 Amendments 2 and 3).** It is the packs of the case's dataset's
  live domain model (`TargetModel`, §2.2b; a composite's own), derived at every read through the
  case's level check, so every case reading a dataset carries the same packs. It changes only when
  that model is made live, on the Ingest Studio's Model tab. A change through the case (`PATCH`) is
  refused (409 `packs_from_the_model`), and the Glass shows it read-only. While the dataset has no
  model yet (one `scripts.seed_target_models` has not reached), the case's stored value stands.
  Every reader of the case may see it: it says what kind of case it is, never what it holds.
- **The stored column, `investigations.domains`, is deprecated.** It is kept as a record: what a
  case chose before models, read by `scripts.seed_target_models` to seed each dataset's first
  model, and written at creation as before. Dropping it is a later step's decision, with a
  migration of its own.
- **What follows from it.** It decides which Reports figures the case shows (KYC for `fibo`, a POLE
  summary otherwise) and which link types its Trends offer.
- **What does not.** It narrows nothing else: the canvas, patterns and Explore still offer every
  type.

Nine entity types, nine data channels. That is not a coincidence — the design system defines
exactly nine categorical channels, checked for protanopia and deuteranopia separation, and there
is no tenth to allocate.

The loader enforces two rules, and only two:

1. **A channel name must be one of the nine.** An unknown channel is a rejected configuration.
2. **No two entity types may share a channel *and* a shape.** Sharing a hue is permitted; being
   indistinguishable is not.

Rule 2 is deliberately narrower than "no reuse". Shape is always carried alongside hue precisely
so that hue never carries a distinction on its own, which is the recorded mitigation for
tritanopia, where nine hues cannot be separated. That mitigation is what makes channel sharing
safe: a deployment needing a tenth entity type gives it an existing channel and a distinct
shape, and nothing in the visual language breaks. A loader that rejected all reuse would forbid
the very escape hatch the design system provides, and would have to be reversed the first time a
deployment outgrew nine types.

The nine POLE types use nine distinct channels. The tenth shipped type, `Alert` (v15, ADR-109),
is the rule's first use: it shares Asset's rose channel with a triangle, not a diamond.

**An entity type may name an icon (ADR-079).** `icon` is optional and is one of twenty names (person,
people, building, bank, phone, mail, device, pin, calendar, document, vehicle, box, key, globe, card,
shield, flag, link, tag, camera) held as a closed list in `ontology.schema.json`; the loader refuses
any other. The Glass draws it inside the type's shape. It adds to shape and hue and never replaces
them, so the rule above is unchanged. The default ontology gives every type one. Adding the field did
not move the ontology version: nothing a recipe writes, an index or an adapter reads changed.
ADR-128 Decision 4 added six names (keypad, account, parcel-over-wall, clash, crowd, magnifier), so
the closed list now holds twenty-six.

**An entity type may choose its icon by a property's value (ADR-128 Decision 4).** `icon_by_value`
is optional: `property` names one of the type's own enum properties and `icons` maps some of that
property's values to names from the same closed list. The loader refuses a property the type lacks,
one that is not an enum, a key that is not among its values, or a name off the list. A node whose
value is unmapped, or that has no value, draws the type's `icon`. Like `icon`, it is presentation
only and did not move the ontology version.

### 1.1a Domain packs (ADR-108, ADR-117, ADR-120)

A deployment's ontology is the core composed with its domain packs (`packages/ontology/packs/`):
FIBO, NIEM and STIX 2.1. A pack only adds entity and edge types, or widens a core edge's ends;
a name that collides with the core is refused at load, and the loader's channel-and-shape rule
above runs over the core and every pack together. Each pack carries its own integer
`pack_version`, kept on the composed ontology, and a recipe pins the version of every pack its
pipeline names or that defines (not merely widens) a type its row template writes, so a pack bump
flags those recipes as a core bump flags every recipe (`09_INGEST_STUDIO.md` §1.1; ADR-120 D10 and
Amendment 1).

**NIEM, version 3 (ADR-120).** Version 2 (ADR-117) gave `Incident` and the custody links
(`SHARED_CELL_WITH`, `CO_DEFENDANT_OF`, `IN_CONFLICT_WITH`, `VISITED`) beside the role edges.
Version 3 adds, for prison intelligence: the entity `Establishment` (`pole_class: organisation`;
`establishment_ref`, `name`, `niu_area`, `soct_region`, `security_category`); the place links
`HELD_AT` (Person → Establishment, temporal), `PART_OF` (Location → Location or Establishment),
`ADJOINS` (Location — Location, undirected), `USED_BY` (Location → Location) and `OCCURRED_AT`
(Incident → Location, temporal; optional `lat` and `lon` (`float`), `yard` and `item_type` (`string`),
which an event placed by the link carries — ADR-120 Amendment 7); `PASSES_ITEMS_TO` (Person → Person, temporal), the pack's only
Probabilistic type, which a recipe can therefore never write; `throw_over` among
`Incident.category`'s values; and core `DEPICTS` widened to end at `Establishment`, so an
establishment can carry its own picture. The prison itself is an `Establishment`; its wings,
landings, cells, yards and visits halls are core `Location`s, so the map, hotspot cells and
boundary filter need nothing new. Version 3 is a strict superset of version 2,
which a test, not the loader, guarantees.

### 1.2 The loaded schema's own shape

The YAML above validates into a typed Python object, `OntologySchema` — what `GraphPort.
apply_schema` takes and what the schema/migration runner turns into vertex/edge types and the
indexes `04_VAULT_BACKEND.md` §1.4 describes:

```python
class PropertyDef(BaseModel):
    name: str
    type: PropertyType             # STRING, DATETIME, INTEGER, FLOAT, BOOLEAN, ENUM
    indexed: bool = False
    required: bool = False
    sensitivity: Literal["low", "medium", "high"] | None = None
    values: list[str] | None = None   # required when type is ENUM

class ResolutionConfig(BaseModel):
    blocking: list[str] = []
    comparisons: list[str] = []

class IconByValue(BaseModel):     # ADR-128 Decision 4
    property: str                  # an enum property of the type
    icons: dict[str, str]          # some of its values -> names from the closed icon list

class EntityTypeDef(BaseModel):
    name: str
    pole_class: PoleClass
    channel: str
    shape: str
    icon: str | None = None        # ADR-079: a name from the closed list in ontology.schema.json
    icon_by_value: IconByValue | None = None   # ADR-128 Decision 4
    identifiers: list[str] = []
    properties: list[PropertyDef] = []
    resolution: ResolutionConfig | None = None

class EdgeTypeDef(BaseModel):
    name: str
    from_types: list[str]          # `from` in YAML
    to_types: list[str]            # `to` in YAML
    directed: bool = True
    temporal: bool = False
    system: bool = False
    basis: Literal["direct", "probabilistic"] | None = None   # ADR-081; required in YAML, None only for NOT_SAME_AS
    colour: str | None = None      # one of the nine data-channel names; None keeps the ordinary line colour
    thickness: int | None = None   # 1 to 5; None keeps the weight-only width
    label: str | None = None       # ADR-091: display name in sentence case; None derives it from name
    aliases: list[str] = []        # ADR-090 Am2: other stored labels that read as this type
    direct_since: datetime | None = None   # ADR-090: promoted as Direct; links written before stay probabilistic
    analyst_defined: bool = False  # ADR-090: proposed by an analyst, never authored in YAML
    hidden: bool = False           # ADR-090: a proposal's own storage label; never offered or sent to the Glass
    properties: list[PropertyDef] = []

class OntologySchema(BaseModel):
    version: int
    entity_types: list[EntityTypeDef]
    edge_types: list[EdgeTypeDef]
    storage_aliases: dict[str, str] = {}   # ADR-090: a proposal's storage label -> the name its links read as
    overlay_revision: int = 0              # ADR-090: rises at each promotion and retirement; `version` does not
    packs: dict[str, int] = {}             # ADR-120 D10: each composed pack's name and pack_version; empty for the core
```

`PropertyDef` is one property line from the YAML above (`{name: family_name, type: string,
indexed: true, required: true}`) — an `enum`-typed property must declare `values`, enforced at
validation time rather than left to fail later against real data. `EntityTypeDef`/`EdgeTypeDef`
are one whole entry from `entity_types`/`edge_types`; `resolution` is `None` for an entity type
the ontology declares no blocking/comparison rules for (`Location`, `Device`, and every other type
with no `resolution:` block in the example above) rather than an empty `ResolutionConfig` standing
in for "not configured." `OntologySchema` is the whole loaded, validated document — the object
`apply_schema` and `revert_schema` (§2.4) both operate on.

**A relationship type says what stands behind a link of it, and how it is drawn (ADR-081).** `basis`
is `direct` (a loaded, established record stands behind the link: a device paired with a call
record, an ownership an evidential record states) or `probabilistic` (statistically derived, or an
analyst's declaration). It is required on every authored type: an ontology that omits it, or names
anything but those two, is refused at load, so there is no unclassified type. The loader injects
`SAME_AS` as `probabilistic`; `NOT_SAME_AS` is an analyst's judgement that two nodes are different,
not a claim that a link exists, so it sits outside the rule and has no basis (Amendment 1). The line
style is not authored: the Glass draws a Direct link solid and a Probabilistic one dotted
(`02_GLASS_FRONTEND.md` §4). A declaration may also carry a `colour`, one of the nine data-channel
names that an entity type's `channel` already uses, and a `thickness`, a whole number from 1 to 5;
the loader refuses anything else. A declaration may carry a `label` (ADR-091), the name a person
reads, in sentence case ("Communicated with"); `name` stays the key stored on every link, and a blank
label is refused. The test that would fail if any of this were broken is
`tests/ontology/test_relationship_basis.py`. A link may carry a basis of its own (`Edge.basis`, ADR-081 step B, Amendment 2): a link of a
Direct type marked `probabilistic`, statistically derived or declared by an analyst with a reason that
is kept in the link's change history. A link written without one takes its type's basis, which every
loader and the resolution engine write; `effective_basis` reads the two together, and a link of a
Probabilistic type is probabilistic whatever is stored on it. A person never promotes a link to Direct.
The Ingest Studio's refusal of a probabilistic type is built (ADR-081 step D, `recipe_rules.py`).

**Analysts may propose a relationship type (ADR-090 and its Amendments).** The ontology in force is
`default.yaml` plus every proposal, composed by one function (`services/api/link_types.py`'s
`compose_ontology`) at start-up and after each proposal and decision. The types are the one thing a
case reads beyond its datasets: they live in the OspreyFlow default dataset, which holds the types and
only the types (`default.yaml` and every promoted type), is read by every case and is changed only by
an administrator; it holds no nodes or links (ADR-099 Amendment 3 decision 1). A proposal belongs to
the source dataset of the case it was proposed in (never the case's analyst layer), and **is offered
in that case alone until it is decided** (ADR-143 decision 9, ADR-090 Amendment 4, built at L3.5: no
other case reading the same dataset is offered it, can withdraw it, or is told of it by a refused name
or by the promotion check, rule 3; `test_analyst_link_types.py`'s
`test_a_proposed_type_is_visible_only_in_its_own_case`). A holder of `accept_types` past the dataset's
own gate decides it on the Ingest Studio's *1 Model* tab, never its proposer: **accepted**, it is a
`link_type` extension of the dataset's draft domain model (`TargetModel`, §2.2b), with the basis the
data engineer chooses (Direct only from then, `direct_since`), and once that version is live it is
offered in every case reading the dataset; **declined** (`rejected`), it is offered no
more. **Its links can be promoted into the dataset only once it is accepted and its version live**
(`LinkTypeService.promotion_refusals`, which L3.4's promotion sheet calls; until then they stay in the
case's layer, and a declined type's stay there for good;
`test_a_proposed_types_links_are_refused_promotion_until_accepted_and_live`). ADR-090's deployment-wide
promotion by an administrator remains only for a proposal made before ADR-099 Amendment 3, which names
no dataset and keeps ADR-090's rule (its own case, and any case where one of its links is in view); one
that names a dataset is refused there. A pending proposal is probabilistic. Each proposal's links are stored under a label of their own,
`<name>__<proposal id>`, declared as a `hidden` type so the graph store accepts them, and
`storage_aliases` makes that label read as the name the links answer to: the proposal's own while
pending, rejected, withdrawn or retired, the promoted name once promoted, merged or renamed. So no
link is ever rewritten, restricted ones included: renaming, merging and retiring change one mapping.
A type promoted as Direct is Direct only for links written from `direct_since`. The tests that would
fail are `tests/services/api/test_link_type_overlay.py` (the composition),
`test_link_type_service.py` (who may do what, and what each case is offered),
`test_link_type_routes.py` (levels, roles, and that `/v1/ontology` never sends a storage label),
`test_link_type_store.py` (an administrator reads only their own unit's, on real Postgres) and
`tests/conformance/graph_port/test_type_aliases.py` (labels written and read on real ArcadeDB).

Applying a schema returns a report, not a bare success flag:

```python
class SchemaReport(BaseModel):
    migration_id: str
    applied_entity_types: list[str]
    applied_edge_types: list[str]
    indexes_created: list[str]
    reversible: bool = True
```

`migration_id` is the join key `revert_schema` takes back — the same "every write is addressable
and revertible" discipline the audit stub (§2.4) applies to element-level writes, applied here at
the schema level. `reversible` is `False` only for a migration the adapter cannot cleanly undo
(a destructive index change, say); the loader surfaces that before the migration runs, not after.

### Why `Endpoint` rather than `Phone`

The CoLP journey turns on the fact that a mobile number, a WhatsApp handle and an IMSI are the
same *kind* of thing analytically: an addressable point a person uses and that can be swapped.
Modelling phone numbers and handles as separate types makes that traversal a special case;
modelling them as one `Endpoint` type with an `endpoint_kind` makes it a single hop. Take the
generalisation.

An IMEI is not this — it identifies the handset itself, not an address a person is reached at, so
it lives on `Device`, not as an `endpoint_kind`. The journey's pivot, a suspect swapping SIMs
while keeping a handset, is one hop *for the SIM leg specifically*: an `Endpoint` of kind `imsi`
carries one `PAIRED_WITH` edge to the `Device` it was inserted in, so two swapped SIMs both
resolve to one handset node in one traversal rather than two. An `Endpoint` of kind `msisdn` never
carries `PAIRED_WITH` directly — an MSISDN and the IMSI it is dialled through are the same SIM
observed two ways, so they resolve like any other duplicate identity in this scenario, via a
`SAME_AS` edge, not a second `PAIRED_WITH`. Reaching a `Device` from the number an analyst lands
on (`08_ACCEPTANCE_SCENARIOS.md` B5/B7) is therefore `Endpoint(msisdn) --SAME_AS-->
Endpoint(imsi) --PAIRED_WITH--> Device`: two graph hops, collapsing to one at the resolution
projection the same way every other `SAME_AS` in this journey does (`06_DECISIONS.md` ADR-023).

## 2. The node record

Every node carries five blocks, and the datasets it belongs to. Only the first block is domain data.

```python
class Node(BaseModel):
    id: NodeId                       # ULID, assigned by the Conduit, never by a source system
    type: str                        # must exist in the active ontology
    properties: dict[str, Any]       # validated against the ontology's property definitions
    provenance: Provenance
    handling: Handling
    resolution: ResolutionState
    audit: AuditStub
    datasets: list[str]              # ADR-099, §2.2a
```

### 2.1 Provenance

```python
class Provenance(BaseModel):
    state: Literal["asserted", "inferred", "unresolved"]
    sources: list[SourceRef]         # never empty
    extracted_by: str | None         # "model:qwen2-vl:7b@2026-05-02" or "connector:cdr-o2"
    extraction_confidence: float | None   # 0..1, model-reported, null for asserted
    first_seen: datetime
    last_confirmed: datetime | None
    confirmed_by: PrincipalId | None

class SourceRef(BaseModel):
    document_id: DocumentId
    locator: str                     # page 7, char span 412-489, timestamp 00:14:22, row 1184
    excerpt_hash: str                # sha256 of the supporting span, for tamper evidence
```

A tabular source's `row N` counts the rows under the header from 0, so `row 0` is the first data
row. Wherever a row is shown to a person, it is counted from 1 (ADR-131).

The three provenance states map one-to-one onto the design system's provenance strokes:

| State | Meaning | Stroke |
| --- | --- | --- |
| `asserted` | Present in a source record as a fact | 1px solid, border-strong |
| `inferred` | Derived by a model or an algorithm | 1.5px dashed 4-2, channel colour |
| `unresolved` | Single uncorroborated source, or a resolution below threshold | 1.5px dotted, channel colour |

Provenance is carried by stroke, not by colour, precisely so that it composes with all nine
channels. This is the design system's rule and the ontology must not break it.

**Every node and edge created by a model is `inferred` until a human confirms it.** Confirmation
is an explicit analyst action that writes `confirmed_by` and `last_confirmed` and flips the state
to `asserted`. There is no automatic promotion, no confidence threshold above which the system
decides on the analyst's behalf. An intelligence product that cannot distinguish what a machine
guessed from what a document says is not usable as evidence.

**Nor is there automatic demotion.** A write that is not `asserted`, arriving for an element already
stored as `asserted` — a resolution run re-scoring a pair an analyst linked by hand, a model
re-extracting a link an analyst confirmed — merges its sources (and, for an edge, its occurrences
and interval), but the stored state, `confirmed_by`, `last_confirmed` and properties stay exactly as
they were; the model's write adds no property either, so a manual link's `model_version` stays
absent. Only an analyst's own action changes what an analyst decided. Between two writes of the
same state the latest write's properties still win (`schemas.merge.keeps_asserted`; failing tests:
`test_an_inferred_write_never_lowers_an_asserted_same_as_link` in the graph conformance suite, and
`test_an_inferred_write_never_lowers_an_asserted_pair_on_either_path` for the upsert and bulk paths
together).

### 2.2 Handling

```python
class Handling(BaseModel):
    classification: str              # from the deployment's classification scheme
    handling_code: str               # e.g. "P" — lawful sharing permitted
    action_code: str | None          # e.g. "A1" — covert development, no direct action
    sanitisation_code: str | None    # e.g. "S2" — consult originator before dissemination
    originator: OrgUnitId
    owning_unit: OrgUnitId
    review_date: date | None
    legal_basis: str | None          # the processing basis recorded at ingestion
```

**Which of these fields filters a read, and which gates an export.** They are not the same set,
and conflating them produces either a filter that leaks or an export gate that blocks everything.

| Field | Read-time visibility | Export gate |
| --- | --- | --- |
| `classification` | Yes — the primary axis, ordered, dominance rule | Yes |
| `handling_code` | Yes when `dissemination: restricted` — a recipient-restricted record is invisible outside its permitted set | Yes |
| `owning_unit`, `originator` | Yes, but only as the scope for a restricted `handling_code` | Yes, for the originator reference |
| `action_code` | **No.** It constrains what may be *done* with intelligence, not who may see it | No — it governs operational action |
| `sanitisation_code` | **No.** It is a dissemination control and is the export gate's entire reason for existing | Yes |

A `Principal` therefore carries the set of handling codes it may receive alongside its clearance
and unit, and the filter evaluates both axes. Filtering on classification alone is a partial
implementation: it will pass every existence-leak test written against classification and still
disclose a recipient-restricted record to the wrong unit.

The code *values* come from a scheme file, not from the codebase:

```yaml
# ontology/handling/uk-le.yaml
classification: [OFFICIAL, "OFFICIAL-SENSITIVE", SECRET]
handling_codes:
  P: {label: "Lawful sharing permitted", dissemination: permitted}
  C: {label: "Conditions apply", dissemination: conditional}
  R: {label: "Recipient restricted", dissemination: restricted}
action_codes:
  A1: {label: "Covert development", direct_action: false, originator_permission: true}
  A2: {label: "Action permitted", direct_action: true}
sanitisation_codes:
  S1: {label: "May be sanitised", consult_originator: false}
  S2: {label: "Consult originator", consult_originator: true}
```

Do not hardcode any national scheme. **Exactly one handling scheme is active at a time** — they
define competing classification orderings and merging two produces a lattice nobody can reason
about. What may be enabled alongside it is a *source-evaluation* scheme such as 5×5×5, which is a
second file of the same shape describing a different axis: how reliable the source is, not who
may see the record. One handling scheme, optionally one source-evaluation scheme. The enforcement logic reads
the booleans (`dissemination`, `direct_action`, `consult_originator`), never the code letters.

**Two schemes ship, for the two target jurisdictions.** `uk-le.yaml` as above. For the US,
`us-criminal-intelligence.yaml` models the controls that 28 CFR Part 23 imposes on criminal
intelligence systems — an entry standard, a periodic review and purge cycle, and dissemination
recording. Three fields already in the model carry it: `handling.review_date` is the review
cycle, `legal_basis` is the entry justification, and the audit stream in
`03_CONDUIT_MIDDLEWARE.md` §6 is the dissemination record. What is added is a scheme file plus
two behaviours: a review queue that surfaces records approaching their review date, and a purge
action that supersedes rather than deletes, leaving the audit trail intact.

Confirm the specifics with the client's own legal or compliance function before go-live rather
than treating the shipped file as authoritative. The point of the scheme format is that their
answer is a configuration change. It is worth raising early in a US engagement: a platform that
cannot evidence periodic review is difficult to operate under Part 23, and retrofitting review
dates onto data already loaded is painful.

The **export gate** is the point where this becomes load-bearing. Exporting a chart, a subgraph
or a report runs every node and edge in the selection through the handling evaluator. If any
carries `consult_originator: true`, the export is blocked with the specific items named, and
proceeds only with a recorded justification and an originator reference. This is the single
control that the HMP report's `S2` marking exists to impose.

**An unrecognised clearance is default-deny, not default-allow.** A `Principal.clearance` value
the active handling scheme does not know — a typo, a scheme mismatch after a deployment swaps
schemes, a principal resolved against the wrong scheme entirely — is treated as the most
restrictive possible principal: it matches no classification, not every classification. The
alternative (fail open) would make a configuration error into a silent over-disclosure, which is
the one failure mode this platform cannot recover from after the fact.

**A non-human `Principal` follows the same handling axes as any other — a decision, not an implied
exemption.** (The third axis, datasets, §2.2a, is the one place it differs: the service principal's
`datasets` is `None`, unlimited, and no request handler can make such a principal.) `06_DECISIONS.md` ADR-025's corpus-wide resolution trigger is the first caller in this
build that acts under a deployment-level service identity rather than an analyst's own — a real
question, since nothing above states what such an identity may see. Settled here: the service
principal carries the active scheme's *highest* classification but an **empty**
`receivable_handling_codes`. The reason is structural, not a cautious default chosen for its own
sake — `receivable_handling_codes` only ever matters for a `handling_code` whose scheme entry is
`dissemination: restricted`, and clearing one also requires `org_unit` to match the record's
`owning_unit` or `originator` (the table above). A single fixed `org_unit` cannot belong to every
unit a corpus spans, so a service principal with a *non-empty* `receivable_handling_codes` would
still fail the unit check for some records — an inconsistent, partially-working bypass rather than
a clean one. An empty list instead makes the outcome uniform and honest: the trigger resolves
every non-restricted record and **never** a restricted-`handling_code` record, corpus-wide, by
construction — the same `AccessFilter.gremlin_has_step` predicate every other principal is
compiled against, not a second, privileged path around it: access control lives in the adapter's
own traversal, never a bypass applied after retrieval. A future
deployment that needs restricted records resolved too needs per-unit service identities, a real,
separate design question this default does not answer.
`tests/resolve/test_trigger.py::test_service_principal_cannot_see_a_restricted_handling_code_record`
proves it against the real adapter: a `handling_code: R` `Person` is invisible to the service
principal and visible to an ordinarily-cleared-and-entitled one, in the same test.

**Writing an element again never lowers its handling (ADR-102).** A node or link written again,
through `upsert_nodes`, `upsert_edges` or within one bulk load, keeps the most restrictive of each
part of the two handlings (`ontology.handling.merge_handling`): the higher classification, the
handling code with the narrower dissemination, the stricter action and sanitisation codes (any over
none), the earlier review date, a legal basis once given; its owning unit and originator stay the
first write's. Lowering it is an analyst's explicit change to that element, never a merge
(`tests/ontology/test_merge_handling.py`; the conformance suite's ADR-102 section).

**A Document keeps the legal basis it was uploaded under (ADR-094 Amendment 2).** A file added to a
case, and an entity's own picture, write the upload's legal basis to the Document's
`handling.legal_basis`, exactly as sent.

- **Never changed after upload.** No route sets, edits or removes it, and a later revision of the
  Document carries it. The same file uploaded again is the same Document: it keeps the basis it
  holds (ADR-102's merge), and the later upload's own basis is on its audit entry alone.
- **Who may read it.** It is sent only as part of the Document, so only to a reader the adapter
  returns the Document to (rule 3). As with sources (ADR-130 Amendment 2), it is said only where
  every dataset of the element is one the reader's case reads. Otherwise `handling.legal_basis` is
  null and `provenance.sources_withheld` is set.
- **The Document alone.** Nothing else takes it from the Document: no link, no finding, nothing
  accepted or marked from the Document, and no marking combined from several elements.
- **A Document without one** reads as null: it holds none. That does not say that none was given
  (an upload made before this has it on its audit entry). Nothing is backfilled. Such a Document
  takes one only from a later write of the same Document that carries one, such as its file
  uploaded again.

### 2.2a Datasets (ADR-099)

Every node and link carries `datasets`, the bodies of data that wrote it (the Enron corpus, Fixture
Corp, a Studio load's dataset). A write names its own; writing the same node again adds to the list and
never removes from it (`upsert_nodes`, `schemas.merge.merge_datasets`). A link is different: the set of
datasets is part of a link's audience, so a write merges into a stored link only when its datasets are
the same, and a write from another dataset is a link of its own (ADR-102 Amendments 3 and 4). A case reads only elements of its datasets, enforced in the store
with the two handling axes above: a node, a link and a link's far end outside them are not returned,
counted, or found by any path, degree or bucket (`tests/conformance/graph_port/test_suite.py`, the
ADR-099 section; `test_bulk_loader.py`). `Principal.datasets` carries the case's; `None` is unlimited
and only the Conduit's own background work reads so; an empty list sees nothing.

- **A dataset** is a named body of data held by one unit, kept in Postgres (`datasets`,
  `investigation_datasets`, `composite_members`). It is of one of three kinds (`datasets.kind`;
  ADR-099 Amendments 12 and 13, ADR-143 decision 1):
  - **`source`**: loaded through the Studio or a seed;
  - **`composite`**: names two or more of its unit's source datasets (`members`) and holds none of
    their data; read at read time as its own id and its members. Read-only for now: nothing is
    written into it, and a case reading it writes only into its own layer (ADR-099 Amendment 15).
    Made by `POST /v1/datasets/composites`, or by the migration;
  - **Every dataset has a `highest_marking`** (ADR-145 decision 8; ADR-143 Amendment 2 decision 3):
    the highest marking it may hold. A drawn dataset's maker sets it at its making, within their
    own clearance; for every other it is the deployment's highest (stored as none). Admin ›
    Datasets shows it; L3.3 enforces it on what is written into the dataset and its cases' layers.
  - **`drawn`** (ADR-143 Amendment 2 decision 5, built in L3.1b): made from *New drawing board* with
    no case, in one step with its domain model, live at version 1 (the starter pack chosen, or the
    POLE core alone), and its home case, its maker the Author; the board is L3.3's. It is read
    through its home case alone, so its Author shares it by sharing that case: no other case may
    choose it (it is in no case's list of datasets to choose, and the store refuses it), no case
    is made reading it by an alert's jump (409 `drawn_not_copied`, refused before the case is
    made), no pipeline loads into it (409
    `drawn_not_loaded`), and no rule or monitor is made, changed or made live in its case until
    it is merged (409 `drawn_not_judged`). It is listed in the Studio and in Admin › Datasets
    with a *Drawn* badge;
  - **`analyst_layer`**: belongs to exactly one case (`layer_of`), made with the case, named for
    it, of its unit. Never offered: no dataset list, case listing, Admin list or Studio switcher
    returns one, it cannot be chosen for a case or as a member (refused exactly as a missing
    dataset), and its name takes no place in the unit's unique names. A layer is written only by
    its own case. No case is made from another (ADR-144 Amendment 1); a case made from another
    before L3.2, until the upgrade turns it into a view, holds none and reads its original case's
    layer, read-only, every write into it refused (decision 2), and only a reader holding a level
    on the original reads it there; a case
    opened from an alert has an empty layer of its own and never reads the original's, its maker
    holding no level on it perhaps (ADR-143 Amendment 1 item 3, with the exception there for
    cases made from another before L3.1, which each keep a layer of their own). A
    case with no layer yet (one the migration has not reached) is given one by the analyst's own
    writer, inside the route after its level check, never when a request is merely scoped; with
    no case's layer to go into, that write is refused, never written into the source. An alert
    resting on a case's layer (a referent or a cited link in it) is written into that layer, its
    node and `ALERTED_ON` too, so its words, which name a subject, reach no other case reading
    the source (ADR-143 Amendment 1 item 7). Its egress (ADR-136 Amendment 1) is the
    strictest of what its case otherwise reads, under that dataset's name (`datasets.as_its_case`),
    so it changes no verdict and its own name is in no refusal; an administrator cannot set it.
- **A case chooses exactly one dataset**, a source or a composite, of its own unit (Amendment 12
  decision 1); only the case's Author changes it, and each change is
  audited (decision 3). A new case names an existing dataset or a new one; the Conduit no longer
  makes one for a case that names none (Amendment 12 item 6).
- **A case's read set** (`Principal.datasets` for a request under it, `DatasetStore.ids_of_case`)
  is its chosen dataset (a composite as its own id, then its members) **plus** its analyst layer,
  and nothing else; a case that has chosen nothing reads nothing. Case views (ADR-144) will read
  the same set. A link drawn in one case's layer, even between two loaded nodes, is in no count,
  degree, bucket, neighbourhood or path read under another case of the same source
  (`tests/conformance/graph_port/test_analyst_layer.py`, shown red with the layer added to the other
  case's read set); the read set itself is `tests/services/api/test_analyst_layer.py`.
- **What a case writes joins its source** unless the write names another (decision 6): accepted
  question proposals, accepted extractions and loads. The Conduit's own writes for a case are
  stamped by `DatasetStampingGraph` (Amendment 1 decision 2), and an element's properties are the
  latest write's (decision 2).
- **A composite is read-only for now** (Amendments 14 and 15; the owner, 7 November 2026). A case
  reading a composite reads its members and keeps its own analyst layer, and writes nothing else:
  extraction and its accept and reject, a question's accepted proposal, a picture, confirming or
  retracting a node, changing a link, a close that would confirm anything outside the layer, a
  site's grid, held rows' release and rejection, and the Studio's loads, runs and schedules
  (scheduled runs refused at each slot, and in the Admin area) are refused in words (409
  `composite_read_only`, "do this in a case that reads that dataset"), before anything is
  written; so is any write into a composite's id. What the reader cannot see answers as not found
  first. Its own records that are not dataset content keep working: saved patterns, watches, and
  monitors, whose alerts are raised into the layer and may be closed as true positives there.
  Writing into a composite is its own later step.
- **The analyst's own assertions join the case's analyst layer** (ADR-143 Amendment 1): an entity
  marked by hand in the reader (the node and its `MENTIONED_IN` link) and a manual `SAME_AS` or
  `NOT_SAME_AS` (§4) name the layer, which the request holds beside its read set
  (`dataset_scope.analyst_layer`). A case with no layer yet is given one by the writer, inside the
  route after its level check, and they go there; with no case's layer to go into, the write is
  refused (409 `no_analyst_layer`) and nothing is written, never into the source (ADR-143
  Amendment 1 item 3). What was written before the amendment stays where it is. `tests/services/api/test_case_writes.py`
  drives each writer at its real call site.
- **Placing what exists:** `python -m scripts.migrate_cases_to_one_dataset` (`--dry-run` first)
  gives each case that names several datasets a composite of them (one composite per distinct set),
  gives every case its own layer (a case made from another included, named in its output: the
  exception in ADR-143 Amendment 1 item 3), reports a case it cannot place rather than
  guessing, and then builds
  the one-row index on `investigation_datasets`.
- **A correction keeps its datasets**: `supersede_node` and `supersede_edge` give the new revision
  every dataset of the old one (Amendment 2 decision 2).
- **A `SAME_AS` link written by resolution is in the datasets both its records share**, so a match
  across two datasets is in none and no case reads it (Amendment 2 decision 3, §4). A manual
  `SAME_AS` or `NOT_SAME_AS` is in the case's analyst layer (ADR-143 Amendment 1).
- **Events carry no dataset**: they stay keyed by case in the analytics store (decision 7).
- **A dataset is referred to by its id, and only when registered** (Amendment 6): a write naming a
  dataset the registry does not hold is refused whole. A unit's dataset names are unique, case and
  spacing aside, and the Glass shows each with its id.

### 2.2b A dataset's domain model, reference lists and home case (ADR-140, ADR-145 Amendment 4)

`packages/schemas/dataset_model.py`. Built in L3.1b; the stores and routes follow the schemas.

- **`TargetModel`**: one version of a dataset's model, called the *domain model* on every screen
  (ADR-140 Amendment 9 decision 1). Its fields:
  - `dataset_id` and `version`;
  - `state`, one of `draft | live | previous`. Exactly one version is `live` and at most one is a
    `draft` (N+1), enforced in the store. Every earlier version is `previous` and read-only;
  - `packs`, each starter pack at its pinned version (empty is the POLE core alone, which is always
    on);
  - `extensions`, each a **`ModelExtension`**: an entity type, a link type, or a property on a
    named type, with the version that added it and the one that retired it. An extension is
    retired, never deleted, and a rename is "add the new, retire the old";
  - `reference_lists`, by id;
  - who made it and who made it live, and when;
  - `reverted_from`: a revert makes a new draft copying an earlier version, never rewriting one.

  **`TargetModelDraftInput`** is what saving the draft sends. POLE core types cannot be removed or
  renamed, and a pack never collides with the core (ADR-140 decision 4).
- **`ReferenceList`**: a list the model refers to by key. Its fields are `dataset_id`, `name`,
  `kind` (`reference` or `screening`), `key_column`, `version` and `schedule`, an ADR-133
  Amendment 3 `ListSchedule`, which it absorbs. A `screening` list is imported once for the
  deployment and subscribed to per dataset (ADR-140 Amendment 9 decision 3). A licensed list's rows
  never travel in a release. A dataset's own `reference` list is named by its live domain model or created
  without a *Make live* (`DatasetOwnList`: its id, dataset, name and key column, kept with the
  dataset; ADR-152 X6, IS2c2); either way it is one of the dataset's own lists.
- **What the model's routes answer** (`/v1/datasets/{dataset_id}/model`, behind the dataset's gate and
  `edit_target_model`, ADR-112 Amendment 6):
  - **`DatasetModelView`**: the `live` version and the open `draft`, each `None` when there is
    none;
  - **`RevertModelInput`**: the earlier `version` a revert copies into a new draft;
  - **`ModelImpact`**: what making the draft live would change, read before anything does. It
    lists the packs added, removed and repinned; the extensions added, retired and restored; the
    `changed_types` they amount to; each **`ImpactedPipeline`** (a deployed pipeline of the
    dataset that writes a changed type, with the types it writes); each **`ImpactedCase`** reading
    the dataset that the reader may open, never one they may not, and never a count of those; and,
    of the composites that have the dataset as a member, only those the reader's own cases read;
  - **`MadeLive`**: the version now `live`, the one it replaced, and the pipelines marked as
    needing attention, each with its schedule paused and the reason.
- **The owners named at *Make live*** (ADR-145 Amendment 4 decision 4):
  - **`MakeLiveInput`** names the draft `version` being made live and, at the dataset's first
    *Make live* in the deployment, its `owners`;
  - **`DatasetOwners`** is people, a team (ADR-112 Amendment 5), or both, and is refused when it
    names no one;
  - a service account or a disabled account is refused where the owners are given (a person is
    an enabled account that is no service account), as is an owner kind Admin › System
    forbids: **`DatasetOwnerSetting`**, whose `owners_may_be` is `people_and_teams` (the default),
    `people_only` or `teams_only` (decision 7);
  - who is a person is the identity provider's directory's answer, and with no directory to ask,
    nothing goes live (fail closed): the owners cannot be checked;
  - until teams are built (ADR-112 Amendment 5, L2.5) a team is refused in words, so the owners
    are people, and `teams_only` lets no dataset go live;
  - only the first *Make live* in the deployment asks; a later one naming owners is refused, the
    owners being changed in Admin › Datasets' *Change owner…* (L2.4 part 2).
- **`HomeCase`**: a dataset's home case (ADR-145 Amendment 4 decision 2), holding its reports, its
  dataset-wide alerts and its promotion reviews. The owners named at *Make live* are its Authors,
  and it cannot be removed while its dataset exists.
  - Every source, composite and drawn dataset has one; an analyst layer never does.
  - It is **one per dataset per deployment** until releases bring a second environment: the reading
    of decision 5 settled with the orchestrator, 8 November 2026.
  - `scripts.make_home_cases` gives existing datasets theirs, the dataset's `created_by` as Author.
    Where that is a service account, a disabled account or a gone one, it gives none; the case is
    named "needs an owner" and is not given an Author by default.

### 2.2c Case views (ADR-144, ADR-144 Amendment 1)

A **dataset** holds data and has one domain model. A **case** reads one dataset (or one composite)
and holds its analyst layer (ADR-143 decision 1), its views and its boards. A **view** is a saved
lens on one case. There is nothing between a case and a view, and no case is made from another.

A view holds **no data**. The Conduit keeps it as `StoredCaseView` (`services/api/case_views.py`):
- `id`, `case_id`, `name`, `created_by` and `created_at`;
- `shared`: `false` until its creator chooses *Share with the case*;
- exactly one of `node_ids` (a chosen set) or `filter` (`ViewFilter`: entity types, a date window,
  or both);
- `layout`: node positions;
- `window`: a timeline range;
- `threshold`: *Match strictness*, 0 to 1;
- `drawing`: a board (§2.2d);
- `converted_from_case`: the retired case the upgrade converted it from (ADR-144 decision 6),
  whose audit stays readable from the view.

**What a reader is sent** is `CaseView` (`packages/schemas/case_views.py`): the same fields, but
with `chosen` (how many nodes were chosen) in place of `node_ids` and `layout`. A shared view's
selection is its creator's, so naming an id the reader may not see would tell them it exists
(rules 3 and 7). Opening a view (`CaseViewOpened`) gives:
- the items the reader may see now;
- the saved positions of those items alone;
- `missing`: **0 for every principal, the creator included, until the store records deletions.**
  The boards' rule (below) has two halves: `missing` counts only items lost after they were placed
  (deleted or removed), told to the creator who placed each seeing it, and anything hidden by a
  marking is counted nowhere. A board keeps both because each item's record carries a
  `withdrawn_at`. A view has no such record: the store keeps no time and no placing for a removed
  graph node (only an untimed `reverted` flag, which reads the same for a node the reader may not
  see, and which says nothing of whether the creator ever saw it). So a number of "lost" nodes can
  only be got as the chosen ids less the nodes shown, which counts every node above the reader's
  clearance or outside the case as well as the ones that are gone, or by an existence lookup
  (`existing_node_ids`, which no route may call), which is an oracle: a count that differs for an id
  that does not exist and for one that exists and is hidden lets anyone who can save a view probe
  the store for hidden nodes (rule 3). So a view reports what is visible and does not report what
  is gone, to anyone. The field stays on the wire as a number (the Glass reads it so and shows
  nothing for 0); it is the place a count of recorded deletions goes if the store ever keeps them.

`chosen`, on every answer that carries a `CaseView` (the list, save, share, open and a batch
expansion's status), is **how many of the chosen nodes this reader may see now**, never the count the
creator stored: a stored count tells a reader how many nodes a shared view holds above their
clearance (C045). It is counted in the store through the access step (`GraphPort.count_visible`,
rule 3), and a merged drawing's drawn nodes are not counted (L3.9).

`test_no_listing_names_a_chosen_node` checks that no answer names a chosen node.

The invariants, each with the test that fails if it is broken (rule 12):
- **Live, never a copy.** Opening a view re-reads the case under the reader's own principal.
  `CaseViewOpened` returns only what that reader may see, and `missing` is 0 for everyone (above).
  - `test_a_view_shows_the_rest_and_counts_the_missing` is red with the view returning its stored
    selection.
- **A view's count never includes what its asker may not see** (C045): `chosen` is the asker's
  visible count, and `missing` is nothing, for the creator as for a reader. A node re-marked above
  them after the save, one in a dataset the case does not read, one deleted, one reverted, and their
  own clearance lowered each leave no trace in a number; an id nobody holds and an id that exists
  and is hidden answer alike.
  - `test_the_list_counts_what_the_reader_may_see`,
    `test_open_save_and_share_count_what_the_reader_may_see`,
    `test_no_number_includes_what_the_asker_may_not_see` and
    `test_a_missing_id_and_a_hidden_one_answer_alike` (`test_case_view_counts.py`), each red with a
    planted fault at the real call site (the difference put back, an existence count);
    `test_count_visible_*` in the graph port's conformance suite for the store's count.
- **Private until shared.** Another member of the case is answered 404 for a private view, not
  403, and the case's view list never shows it to them. Once shared, it opens for every member at
  their own level.
  - `test_a_private_view_is_invisible_to_another_member`.
- **Only its creator deletes it, and deleting it deletes nothing else.**
  - `test_deleting_a_view_leaves_everything_drawn_in_place`.
- **A view never widens access.** Its case's level check comes first. A reader who holds no level
  on the case is refused every view route as the case's own routes refuse them.
  - `test_every_view_route_refuses_a_non_member` (rule 4).

**Until the upgrade converts it** (L3.2 item 3), a case made from another before L3.2 still
reads its original's dataset and, for a reader holding a level on the original, the original's
layer. A write there that names no dataset (an accepted proposal, an accepted extraction, a rule's
`ALERTED_ON`) is stamped into the source, which the original reads too. So no write there may link
to, or merge into, a node of the original's layer. The refusal is 409 `original_layer_read_only`
(its code before L3.2 named the retired kind of case), with words saying the case is waiting to
become a view.
- The stamping graph refuses it as its last word.
- The three accept paths whose acceptance writes in two steps (a question's, an email's, a held
  document's) ask the same helper first (`dataset_scope.refuse_touching_a_read_only_layer`), so
  nothing at all is written.
- It is decided only by what the writer reads, as their own scoped principal:
  - a node they read only through the original's layer is refused;
  - for a link, so is an end they cannot read at all, one the same transaction did not write.
  A member holding no level on the original reads none of its layer, so a refusal tells them
  nothing about it (rule 3).
- Proved by `tests/services/api/test_unconverted_case_writes.py`, red with the check removed and
  with the layer read whatever the writer holds.

**What a view does not hold yet.** ADR-144 decision 6 says a converted case's view keeps its
layout. The Conduit has never stored a canvas layout (the Glass keeps it in the browser), so a view
the upgrade makes holds none, and the migration's report says so. A view saved from the Glass after
L3.2b carries the layout the Glass sends.

### 2.2d Drawing boards and drawn items (ADR-143 decisions 4 to 7; Amendments 2 and 3; L3.3)

A **board** is a view with `drawing` on (`case_views.py`), private to its creator until shared, and
listed apart from the case's views. It holds no data of its own: its `node_ids` are the loaded
items it started from, as live references, and its `layout` is where its items sit. Only its
creator draws on it, moves its items or adds to it (the lane's decision of 8 November 2026, logged
for the owner); another member opens a shared board read-only, each item at their own level.

A **drawn item** is data: a node or a link written into the graph **into the case's analyst layer**,
or, in the home case of a drawn dataset, **into that dataset** (Amendment 3 decision 1), and never into
a source. It carries `provenance.drawn` (`DrawnAssertion`, `schemas/domain.py`), the provenance class
`analyst_drawn`, kept for good, promoted or not:
- `item_id`, the board's own id for it, kept when it is edited;
- `asserted_by`, `board_id` and `case_id`;
- `label`, what the analyst calls it (a type of the model may declare no name of its own, so the
  type's required properties are given beside it; the Glass fills a required name from the label
  until the analyst changes it);
- `grading` (`Grading`: the scheme, then the source's, the intelligence's and the handling grade,
  the grade always kept with its scheme), in the deployment's one scheme (`grading.scheme`, ADR-143
  decision 11: `5x5x5` by default, `3x5x2`, whose handling code P or C is part of the grade and
  never merged with the marking, or a scheme file's scheme, ADR-143 Amendment 6 decision 4; an unknown one
  stops the Conduit's start). `GET /v1/grading-scheme`
  answers `GradingSchemeAnswer`: the scheme and each part's grades, for Admin's read-only display. An opened board offers that scheme's grades, and a drawn node,
  link or edit graded in any other is refused (422 `grading_scheme`) before anything is written;
- `original_grading`, absent until the scheme is first changed, then the grade and scheme the item
  had before that change, kept for good through every later one;
- `source_note` (free text), to which `source_document`, a Document the case holds, may be added,
  never in its place (ADR-143 Amendment 8 item 7): declaring and linking refuse a body with no note
  (422, the body's own validation) and an edit that would leave none is refused (422 `no_source`), so
  an item drawn before that gains its note at its next edit. As read, both may be empty: an item drawn
  before may hold a document and no note, and a reader who may not read a cited document is sent the
  item without it (the first invariant below);
- `icon`, a display choice only (C17 c).

Its provenance is `asserted` (decision 4: rule 5's `inferred` is for the matches it raises), its
handling the marking the analyst chose, of their own unit. Absent `drawn`, a provenance is stored
exactly as before (`test_an_undrawn_provenance_is_stored_exactly_as_before`). It is drawn dashed in
amber wherever it appears, on a board and on the analysis canvas.

The board's registry (`board_items`, `services/api/board_store.py`) holds ids only: which element was
drawn on which board of which case, by whom, into which dataset, a link's ends, and whether it was
withdrawn. Every read of it names its case, but one: the grading command (below) reads every case's
live drawn nodes and links, as an operator outside the Conduit, answered to no reader (ADR-143 Amendment 6
decision 7).

The invariants, each with the test that fails if it is broken (rule 12):
- **A cited document is told only to a reader who may read it when it is sent** (rules 3 and 4;
  ADR-143 Amendment 8). The id is stored twice: `drawn.source_document` and the `document_id` of the
  source the board writes (its locator "a drawing board of the case"); an edit leaves that source as it
  was, so a stored source may name a document cited before. Every send goes through
  `ontology.handling.withhold_sources` with the result of **one batched read for the answer**,
  `readable_cited_documents`: of the cited ids, those the reader's own principal reads now through the
  adapter's access step that are a `Document`. A cited id not in it is sent as no document:
  `source_document` empty, and the withheld sources as one `drawn:<item_id>`, never repeated. Given no
  result, `withhold_sources` withholds every one; a read that fails keeps nothing. Nothing about the
  document is recorded on the item and nothing is swept, so a later re-marking is caught by the next
  send. It withholds fields of an element the reader already sees, and changes no traversal, degree,
  path or count. What the working set holds, and what is written back, keeps the stored ids
  (`cited_documents_kept`, or `sources_in_full`): the rule is applied at each send. A single stored
  element read for a check (`visible_node`, `visible_edge`) is read with no document read, so without
  any document.
  - `test_a_drawn_items_source_document_is_not_sent_to_a_reader_who_may_not_read_it`;
    `test_the_working_set_never_sends_a_drawn_items_source_document_its_reader_may_not_read`;
    `test_search_never_returns_a_drawn_items_source_document_its_reader_may_not_read`;
    `test_what_the_working_set_holds_and_publishes_keeps_the_document_whoever_added_it`;
    `test_changing_an_items_document_leaves_the_old_id_stored_and_each_is_judged_by_itself`;
    `test_every_answer_to_b_is_the_same_whether_or_not_the_document_exists`;
    `test_document_reads_do_not_grow_with_the_number_of_drawn_items`; against ArcadeDB,
    `tests/conformance/graph_port/test_drawn_documents.py` and `test_drawn_documents_read_paths.py`
    (its expansion within `02_GLASS_FRONTEND.md` §5's 800 ms), each shown red first (rule 15).
- **Never readable outside its case** (rule 3; ADR-143 decision 3). Another case reading the same
  source reads none of it, nor its link from a loaded node.
  - `test_a_drawn_item_is_never_readable_outside_its_case`, red with case K's layer in case B's read
    set; the graph port's own case is `test_a_link_in_case_as_layer_leaves_the_loaded_node_unchanged_under_case_b`.
- **In the layer, attributed and graded** (decision 4).
  - `test_a_drawn_item_is_attributed_graded_and_in_the_layer`, red with the writer aimed at the source.
- **Graded in the deployment's scheme, changed only by the command, the original kept** (decision
  11, C13; as built, ADR-143 Amendment 6). `ospreyflow grading change` changes every live drawn item's grade by
  a mapping, a dry run first and its token after, with the Conduit stopped, then the setting; each
  grade is changed in place (`GraphPort.regrade_drawn`), its original kept for good, nothing else of the
  item written. What it refuses, what it leaves alone and why are Amendment 6's.
  - `test_the_dry_run_writes_nothing_and_counts_each_mapping_line`,
    `test_the_change_is_refused_without_its_dry_runs_token_for_this_state`,
    `test_every_item_keeps_its_original_grade_and_scheme_through_two_changes`,
    `test_the_change_is_the_grade_alone_in_place` (`test_grading_change.py`); the port's
    `test_regrade_drawn_changes_the_grade_and_original_alone`; live, through the command,
    `test_the_command_changes_every_drawn_grade_in_the_real_stores`.
- **Within the case's ceiling** (Amendment 2 decision 3): nothing drawn above the strictest highest
  marking its datasets set, nor above the drawer's clearance, refused in words naming it as the
  drawer may be told it.
  - `test_an_item_above_the_ceiling_is_refused_in_words`, red with the ceiling bypassed.
- **The ceiling is never told to a reader below it** (rule 3; GG4j): such a reader is told the
  highest marking within both it and their clearance, in every field and refusal that carries it
  (spec 03, *A ceiling is told only as the reader may know it*).
  - `test_row_3_bs_answer_is_the_same_whatever_the_ceiling_above_b_is`,
    `test_row_5b_bs_refusal_names_only_the_ceiling_the_board_sent_b`.
- **A drawing with no case** (Amendment 2 decision 5) makes a drawn dataset, its home case and its
  board in one step; what is drawn there is written to the drawn dataset and to no layer.
  - `test_a_drawing_with_no_case_makes_its_dataset_case_and_board`, red with the writer aimed at a layer.
- **Merged into another dataset** (Amendment 2 decisions 6 and 7; Amendment 3 decision 2; Amendment 7;
  L3.9) by an Author of the target holding `merge_datasets`, as one load (trigger `drawn_merge`): each
  drawn type is mapped onto any type of the target's model (the owner's ruling), or left out; an item
  of a type mapped onto itself gains the target, the same element; one mapped onto another type is
  written as a new element of that type in the target, its properties as placed and its marking its
  original's (never lower), with an `inferred` `SAME_AS` back to the drawn original in no dataset (ADR-099: they share none), so no case reads or collapses it (an element keeps
  its type for good, and nothing is collapsed: rule 6); a chosen match is written as an `inferred`, scored `SAME_AS`, never collapsed; afterwards its case
  reads the target and the drawing read-only, and its boards are views with annotations. Spec 03,
  *Merging a drawn dataset*, has the routes.
  - `tests/services/api/test_drawn_merge.py`, each check red by its plant (ADR-143 Amendment 7 names
    the record).
- **Watched** (Amendment 2 decision 8): drawing an item sets one watch (`DrawnWatch`, kind
  `drawn_watch`) on the case's dataset, owned by its author; withdrawing it ends the watch; a watch on
  an item the reader may not see is withheld whole.
  - `test_drawing_sets_a_watch_and_withdrawing_ends_it`;
    `test_a_watch_on_an_item_the_reader_may_not_see_is_withheld_whole`, red with every watch listed.
- **A load meeting a drawn item** (Amendment 2 decision 8; ADR-146 decisions 1 and 4; L3.6). Every
  load (the Studio's *Run now*, a scheduled or watched run, a command-line load, a release of held
  rows, L3.H2) runs the live drawn
  watches on the dataset it wrote into, and on each composite of it. A watch is run only for an owner
  who resolves now and holds a level on the watch's case, reading what that case reads for them
  (`drawn_watches.case_read_set`, as `scope_to_case`), through the adapter. A loaded node matches by
  the board's own rule (`boards.resembles`: of the drawn item's type, the same identifier, or a name
  alike at `MATCH_AT`), never a drawn node, never a pair decided *Same* or *Not the same*. Each match
  is claimed once per (case, drawn element, loaded node), the claim given back if its alert cannot be
  saved, and raises one `drawn_watch` alert (`rule_id` `drawn_watch:<watch>`): **its owner's, in the
  watch's case alone, never shared** (`alerts.queue_scope`; the owner/team watch clause excludes the
  kind), citing the drawn item and the loaded node, so the queue withholds it whole from a reader who
  may not see either. It is kept out of alert trends, which count an owner's alerts in every case
  they open (fewer than the queue, never more). Its *what fired it* names the loaded node's file and
  row; *Open the board* opens the board the drawn item's own provenance names (`DrawnAssertion.
  board_id`), read as the reader with the rest of the evidence. A drawn link's watch never matches
  (only nodes are loaded as matches). The run is inside the load's request, best effort and audited
  (`watch_evaluation_failed`), as the other watches. The answer to the run's own request (its report as
  the route returns it) says how many alerts it raised for the run's own principal (`drawn_watch_alerts`,
  L3.H1), never another owner's, and the same whether or not another owner's watch failed (rules 3 and 7);
  none where its counts are withheld. The run ledger keeps no such count, so no other reader is told it.
  A home case keeps reading its dataset: choosing another for it is refused (`home_case_kept`), as removing it is.
  - `test_drawn_watch_alerts.py` (one per match per case, the owner's reach, composites, the claim
    given back), `test_drawn_watch_release.py` (a release runs them, its count the releaser's
    alone, a failure audited), `test_drawn_watch_queue.py` (withheld whole, red with the drawn item left out),
    `test_drawn_watch_queue_live.py` (the owner's in its case alone; never in a trend), each red by
    its plant (the lane's gate record).
- **Link types a drawing cannot satisfy** (L3.6; CARRIES): a link type whose model requires a
  property (ROLE_IN's `role`) is neither offered on a board nor drawn, since a drawn link carries no
  property; a merge may still map onto it.
  - `test_a_link_type_whose_model_requires_a_property_is_not_offered_nor_drawn`.
- **Matching never merges** (decision 6; rule 6): *Same* writes one `SAME_AS` (1.0) in the layer,
  *Not the same* one `NOT_SAME_AS`, marked as the stricter of the two ends; no node is written.
  - `test_same_writes_one_link_and_merges_nothing`, red with the writer merging.
- **Pictures in the layer** (decision 7; ADR-105 Amendment 3): an uploaded picture's Document (its id
  the layer's own) and its `DEPICTS`, each with the picture's marking and its own source note; a later
  picture supersedes the earlier, both audited before anything is written; a type that has no picture
  is refused before the file is kept; a picture the case holds is linked there, marked at least as the
  image is, and stays in its dataset.
  - `test_a_pictures_document_and_link_are_in_the_layer_with_its_marking`;
    `test_a_second_picture_supersedes_the_first_and_both_are_audited_first`;
    `test_a_picture_for_a_type_with_none_is_refused_before_the_file_is_kept`;
    `test_a_picture_the_case_holds_is_linked_in_the_layer_and_stays_in_its_dataset`.
- **A drawn link's marking is kept** by an edit (409 `link_marking_kept`): the store keeps one link
  per audience, so a changed marking would leave a second one.
  - `test_a_drawn_links_marking_is_kept_and_no_second_link_is_left`.
- **Changed only on its board** (decision 5; C15): on the analysis canvas a drawn item is read-only;
  ADR-105's picture route, a link's change and a retract refuse it (409 `drawn_on_its_board`).
  - `test_a_drawn_nodes_picture_is_neither_set_nor_removed_through_adr_105s_routes` (the real
    `PUT` and `DELETE`); `test_a_drawn_nodes_picture_is_refused_on_the_canvas_route`;
    `test_a_drawn_link_is_not_changed_from_the_canvas`.
- **Decisions only about this board's drawn items**: a match decision names a drawn item of this
  board and a loaded item the reader may see, within the ceiling.
  - `test_a_decision_reaches_only_this_boards_drawn_items`; `test_a_match_above_the_ceiling_is_refused`.
- **Withdrawn, never deleted** (decision 5): out of every read, kept in the store, with every drawn
  link and picture resting on it; refused while a promoted link rests on it (L3.4 reverts the
  promotion first); a marking is never lowered by an edit.
  - `test_withdrawing_a_node_takes_its_links_and_keeps_everything_in_the_store`;
    `test_withdrawing_with_a_promoted_link_resting_on_it_is_refused`;
    `test_a_withdrawal_names_its_picture_apart_from_its_links`;
- **A withdrawal tells nothing of what the withdrawer may not see** (rule 3): a link they may not
  see goes with the node, named in the audit, but is neither named nor counted to them, not even
  among the watches ended; one promoted into a dataset (the registry's `promoted_at`, set by L3.4)
  stays where it is.
  - `test_a_withdrawal_tells_nothing_of_a_link_the_withdrawer_may_not_see`;
    `test_an_unseen_promoted_link_stays_and_tells_the_withdrawer_nothing`.
- **An opened board counts only what was lost**: `missing` is the board's own references whose
  drawn item was withdrawn since, to its creator; never an item the reader was never allowed to
  see.
  - `test_missing_counts_what_was_lost_and_never_what_was_never_allowed`.
- **A match goes with its drawn node**: *Same* and *Not the same* are registered on the board.
  - `test_a_match_goes_with_its_withdrawn_drawn_node`.
- **A board's id is told to its creator alone**, in no locator, and in `drawn.board_id` only to the
  item's author (who made the board), on every read path (`withhold_sources`, which the adapter and
  the working set's projection both apply).
  - `test_a_private_boards_id_is_on_no_other_members_canvas` (the canvas's own `sync` and
    `visible_node`); `test_a_boards_start_and_its_items_boards_are_as_the_reader_may_know_them`.
- **Audited before written**: every picture, chosen or uploaded, and every withdrawal.
  - `test_every_picture_and_withdrawal_is_audited_before_anything_is_written`.
- **One ceiling for every path**: a declaration, a link, an edit, an upload, a choice and a match;
  in a case reading a composite, its members' highest markings set it.
  - `test_an_edit_an_upload_and_a_choice_above_the_ceiling_are_refused_in_words`;
    `test_the_ceiling_of_a_case_reading_a_composite_is_its_members`.
- **A board from a view** holds only what its maker may see of a view they may open.
  - `test_a_board_from_a_view_keeps_only_what_its_maker_may_see_of_a_view_they_may_open`.
    `test_only_the_author_edits_or_withdraws_and_never_lowers_a_marking`.
- **Restored in its own case's layer** (Amendment 2 decision 4).
  - `test_a_drawn_item_and_its_picture_come_back_in_their_cases_layer`, red with the layer lost.

### 2.2e Promotion, and a removed case's layer (ADR-143 decisions 8 and 10; Amendment 2 decision 1; Amendment 5; L3.4)

A **promotion** is a load (`load_id` `promotion-<id>`) that adds the case's source dataset to drawn
elements of its analyst layer: each element's `datasets` gains the dataset (ADR-099 decision 2's
union), as the same element, never a copy and never a merge (rule 6), stamped `promoted_by_load`. Its
trigger is `analyst_promotion` (from a board) or `layer_merge` (a removed case's layer). The element
stays `analyst_drawn`, keeping its marking and grading. Its record (`promotions`, the promotion's own
ledger) holds ids and words only: the case, the board (never shown in the Studio: a board's id is its
author's), the dataset and the layer, the proposer, its status (`awaiting_review`, `committed`,
`rejected`, `reverted`), the reviewer and reason, the element ids and board items it carries, what it
left out and why, its highest marking and the dataset's unit. The board's registry sets each item's
`promoted_at` when it commits (the withdrawal reads it, §2.2d).

A **merge read grant** (`promotion_layer_grants`) gives one of the dataset's Authors read access to
one removed case's layer, opened by the merge sheet, read through by the merge alone, and closed when
the merge is sent (committed at once, or sent for review: one grant, one merge), cancelled or refused;
it is never reopened. A reviewer never reads through it.

What holds, and the test that would fail if it did not (each red by a plant at its call site, kept
as a test of its own beside it):

- **One element, both datasets, one load, all or nothing** (decision 8; rule 6).
  - Conformance: `test_a_promotion_adds_the_dataset_to_the_drawn_elements_themselves` (red with a
    copy written), `test_a_promotion_with_a_withdrawn_element_writes_nothing` and
    `test_a_promotion_with_a_superseded_element_writes_nothing` (red with the all-live check
    removed).
  - Route: `test_author_promotes_commits_one_load_and_case_b_reads_the_same_element`,
    `test_a_promotion_with_an_item_changed_writes_nothing`.
- **A link only with both its ends** in the dataset (loaded there, going now, or promoted before);
  a picture and a match decision with their own drawn node going in this promotion, never with a
  later, unrelated one; everything else listed with its reason (rule 2).
  `test_a_link_whose_drawn_end_does_not_go_is_left_out_and_listed`,
  `test_a_picture_goes_with_its_own_node_and_never_with_another`,
  `test_a_picture_added_after_its_node_went_waits_for_its_own_promotion`,
  `test_a_same_decided_later_never_goes_with_an_unrelated_promotion`.
- **Nothing drawn goes into a gazetteer dataset** (ADR-147 Amendment 1 decision 2): no promotion
  into one, and a removed case's layer never merged into one, only deleted.
  `test_nothing_drawn_is_promoted_into_a_gazetteer_dataset`,
  `test_a_removed_cases_layer_is_never_merged_into_a_gazetteer_dataset`.
- **Within the dataset's highest allowed marking**, at the sheet and again at the route.
  `test_a_marking_above_the_datasets_highest_is_refused_at_the_sheet_and_at_the_route`.
- **A link of a type not yet live is not promoted** (decision 9; Amendment 4 decision 3, through
  `promotion_refusals`). `test_a_link_of_a_type_not_yet_live_is_refused_and_promotable_once_live`.
- **An ontology link type goes only when the dataset's live model holds it**, through case-b's real
  `LinkTypeService` (which answers `None` for every ontology type).
  `test_c14_holds_through_the_real_link_type_service`.
- **A rejection's words, its proposer and its case reach only who may know the case**; a check's
  rejection records fixed words. `test_a_rejections_words_and_proposer_reach_no_reader_who_may_not_know_the_case`,
  `test_a_rejection_by_a_check_records_fixed_words`.
- **A revert waits for the Conduit to stop** and reads its resting links inside its own transaction.
  `test_the_revert_is_refused_while_the_conduit_runs`; conformance
  `test_the_resting_link_read_inside_a_transaction_sees_what_it_wrote`.
- **An open case is no removed case to probe** (strict 404) and **an ambiguous id refuses the load**.
  `test_a_layer_merge_is_refused_to_a_non_author_and_for_an_open_case`,
  `test_a_promotion_with_an_ambiguous_link_id_writes_nothing`.
- **Nothing readable outside the case before review**, where the policy asks for a second person:
  nothing is written to the graph until the approval.
  `test_under_review_nothing_is_readable_outside_the_case_until_a_second_person_approves`.
- **The approver is one of the dataset's Authors holding `review_promotions`, never the proposer**,
  and reads exactly the promotion's elements through their own clearance; one who may not see every
  item may not approve. `test_the_proposer_cannot_approve_their_own_promotion`,
  `test_only_an_author_of_the_dataset_holding_review_promotions_decides`,
  `test_a_reviewer_who_may_not_see_every_item_may_not_approve`.
- **The merge's read grant ends with the merge**, however it ends, closes when the merge is sent
  (so one grant makes one merge), and is used for a removed case alone: one restored since is
  neither read nor merged nor approved.
  `test_an_author_merges_a_removed_cases_layer_through_a_grant_that_ends_with_the_merge`,
  `test_a_merge_waits_for_review_under_the_policy_and_its_grant_ends_when_it_is_sent`,
  `test_the_one_merge_check_fails_with_the_grant_kept_at_send`,
  `test_a_merge_rejected_by_the_approvals_recheck_closes_its_grant`,
  `test_a_merge_whose_load_is_refused_closes_its_grant`,
  `test_a_case_restored_since_its_sheet_was_opened_is_not_read_through_its_grant`,
  `test_a_merge_waiting_for_review_is_not_approved_once_its_case_is_restored`,
  `test_deleting_a_layer_rejects_what_still_waits_from_it`.
- **A composite case's layer is never merged, only deleted**, and **a delete never touches what was
  promoted**. `test_a_composite_cases_layer_is_never_merged_only_deleted`,
  `test_deleting_a_layer_leaves_what_was_promoted_from_it`; conformance
  `test_withdrawing_a_layer_leaves_what_was_promoted_from_it`.
- **A revert leaves the elements in the layer only**, by the operator command, whose dry run writes
  nothing. `test_reverting_a_promotion_leaves_the_elements_in_the_layer_only` (conformance),
  `test_the_commands_dry_run_writes_nothing_and_the_real_run_reverts`.
- **Every route refuses whom it is not for** (rule 4).
  `test_every_promotion_route_refuses_a_non_member_as_a_missing_case`,
  `test_every_layer_route_refuses_whom_it_is_not_for`.
- **Nothing reaches a reader their handling or case does not allow** (rules 3 and 7): what a
  promotion left out goes to its proposer alone; its case is named only to the dataset's Authors and
  its proposer; a list leaves out a promotion above the reader's clearance, in its query, the
  promotion's marking raised with an item edited while it waits; a withheld item is counted nowhere,
  in the list as in *Details*; a decided promotion's elements are read for no reviewer; the sheet
  lists only what its proposer may see now; a delete answers in words, with no count.
  `test_what_was_left_out_goes_to_its_proposer_alone_and_the_case_to_whom_may_know_it`,
  `test_the_boards_promotions_are_listed_only_as_the_reader_may_see_them`,
  `test_an_item_raised_while_waiting_takes_its_promotion_out_of_a_lower_reviewers_reach`,
  `test_a_reviewer_who_may_not_see_every_item_may_not_approve` (the counts),
  `test_a_decided_promotions_details_read_none_of_its_layer`,
  `test_the_sheet_lists_only_what_its_proposer_may_see_now`,
  `test_the_removed_cases_count_is_only_what_the_author_may_see`;
  `test_a_boards_list_is_filtered_by_clearance_in_the_query` (real Postgres).
- **An approval runs every check again**, on the items as they are now.
  `test_an_approval_runs_every_check_again_on_the_items_as_they_are_now`.
- **One item, one open promotion; one element, one promotion's stamp.**
  `test_an_item_waiting_for_review_is_in_no_second_promotion`; conformance
  `test_an_element_promoted_by_another_load_is_not_promoted_again`.
- **A revert leaves no link resting on a node gone from the dataset.**
  `test_a_revert_is_refused_while_another_link_rests_on_its_items`.
- **A waiting promotion is listed only to one who may review it** (ADR-145 Amendment 4 decision
  11: an Author of the dataset's home case holding `review_promotions`, or its unit's administrator,
  of the dataset's current unit and cleared to its current highest marking), the reviewable datasets
  and the markings the reader's clearance reaches (the items' own, which an unmarked or lowered
  dataset does not bound) both passed into the store's query (rule 3). `test_waiting_promotions_contract.py` (nine readers, the
  case store among its `STORES`); `test_the_waiting_read_is_filtered_by_the_readers_datasets_in_the_query`
  (real Postgres); `test_the_waiting_seam_reads_the_datasets_unit_as_it_is_now`.

### 2.3 Resolution state

```python
class ResolutionState(BaseModel):
    cluster_id: ClusterId | None     # the resolved-entity cluster this node belongs to
    cluster_score: float | None      # Fellegi-Sunter match probability
    resolution_run: str | None       # which resolution model version produced it
    manually_linked: list[NodeId]    # analyst-asserted same-as
    manually_split: list[NodeId]     # analyst-asserted not-same-as, never re-merged
```

See §4 — nodes are never destructively merged.

### 2.4 Audit stub

```python
class AuditStub(BaseModel):
    created_at: datetime
    created_by: PrincipalId          # a person, a connector, or an extraction worker
    revision: int = 1
    superseded_by: str | None = None  # a NodeId on a Node's audit, an EdgeId on an Edge's — §3
    load_id: str | None = None
    recipe_id: str | None = None
    recipe_version: int | None = None
    reverted: bool = False
    withdrawn_by_load: str | None = None  # the full-snapshot refresh that withdrew it, ADR-110 Amendment 6
```

Nodes are versioned, not overwritten. A correction writes a new revision and points the old one
forward. An intelligence assessment written last month must still be reconstructible against the
picture as it stood at the time.

**`load_id`/`recipe_id`/`recipe_version`** are what makes ADR-018's "every loaded element is
stamped with the recipe version that produced it" true at the element level, not only in a
side-table: `load_id` is the join key into the load ledger (`services/ingest`'s `LoadRecord`) for
full source/recipe detail, and `recipe_id`/`recipe_version` are denormalised onto every element
too, so "everything `cdr-carrier-a` version 4 produced" is a property filter on the graph itself
rather than a join through the ledger. `None` for anything written outside a recipe load — a
conformance fixture, a manual `SAME_AS`, a Splink write.

**`reverted`** is a universal axis, not principal-dependent: a reverted element is invisible to
every read, any clearance, the same way a classification a principal cannot see is invisible to
them — `services/ingest`'s `revert_load` writes it, via `GraphPort.revert_elements`, as does a drawn
merge's operator revert for its own copies and links (`scripts.revert_promotion`, ADR-143 Amendment 7). It
is never deleted, only flagged, so the audit trail stays intact and the same element ID can be
cited in an audit query after the fact.

**`withdrawn_by_load`** (ADR-110 Amendment 6 point 3) names the full-snapshot refresh that withdrew
the element, because the only source row that made it was dropped from the snapshot. It is written
only by `GraphPort.withdraw_elements`, which sets `reverted` with it, so every read already leaves
the element out for every reader. `restore_withdrawn`, called when that refresh's load is reverted,
clears both. The revert of the load that *made* the element clears `withdrawn_by_load` and leaves it
reverted, so no later restore brings it back; a fresh create over it clears it too. It is not
`superseded_by`: a withdrawn element has no successor.

**`superseded_by`** is written only by `GraphPort.supersede_node`/`supersede_edge` (§8.2). A
superseded element is excluded from ordinary reads by default, the same as a reverted one, and
retrievable only via `get_node(..., include_superseded=True)`.

**This absence of a hard-delete method is load-bearing for something outside `GraphPort` itself,
not only a design choice contained here — read this before adding one.** `06_DECISIONS.md`
ADR-037's own amendment (the corpus-wide change stream a saved-pattern monitor watches) proves
the stream misses no possible match — including one created by removing
something — on exactly two facts: this section's own "nodes are versioned, not overwritten"
(supersession is a *write*, which the change stream already captures) and `PatternQuery`'s own
absence of a negation/"must not exist" clause (`§8.1`, its own matching note). **If a real
hard-delete is ever added to `GraphPort`, that half of the argument breaks even if `PatternQuery`
still has no negation** — a hard-deleted element is not a write the change stream would see, so a
monitor watching for a pattern whose completion depended on that element's absence (once
`PatternQuery` can express that) would go silently incomplete: it would simply never fire, with
nothing failing to say so. **The test that would need to exist at that point:**
`test_change_stream_carries_an_entry_for_a_hard_delete`, asserting a consumer reading the stream
after a hard-delete sees an entry for it, the same proof `06_DECISIONS.md` ADR-037's own accepted
case already requires for resolution/manual-assertion writes. Until a hard-delete method exists,
this is a documented dependency, not a gap — recorded here as well as in `06_DECISIONS.md`
ADR-037 and `§8.1` below, so whoever adds one reads it at the point they'd otherwise miss it.

## 3. The edge record

Structurally identical, plus:

```python
class Edge(BaseModel):
    id: EdgeId
    type: str
    source: NodeId
    target: NodeId
    properties: dict[str, Any]
    interval: Interval | None        # valid_from / valid_to, for temporal edges
    occurrences: int                 # how many source events this edge summarises
    weight: float                    # derived; see §6
    weight_components: WeightComponents | None  # §6.1 — the raw counts behind `weight`
    provenance: Provenance
    handling: Handling
    audit: AuditStub                 # §2.4 — an edge is versioned the same way a node is
    basis: Literal["direct", "probabilistic"] | None  # ADR-081 Amendment 2; None takes its type's
    datasets: list[str]              # ADR-099, §2.2a
```

**An edge carries `AuditStub` too, including `superseded_by`.** Correcting an edge (a wrong
`duration_s`, a mistakenly-typed edge, evidence found to be unreliable) uses
`GraphPort.supersede_edge` (§8.2), not a mutation in place, for the same reason a `Person` is
never overwritten: `01_DOMAIN_MODEL.md` §5's `Judgement.supporting`/`contradicting` can cite an
`EdgeId` directly, and a correction must leave that citation resolvable to something rather than
silently rewriting what it pointed at.

### Temporal edges and the event table

An edge such as `COMMUNICATED_WITH` between two endpoints summarises many individual events.
Storing every call as its own edge makes the graph unusable; storing only a summary makes
temporal analysis impossible. Do both:

- The **graph store** holds one summarised edge per pair per type, with `occurrences`, an
  `interval` spanning first to last, and a `weight`. A superseded edge is no longer the pair's
  edge: a later write for the pair merges into its replacement, never into the superseded one,
  which every default read excludes
  (`test_a_write_after_supersede_merges_into_the_replacement_edge`).
- The **analytics store** holds the event rows: `(event_id, edge_id, source_id, target_id, ts,
  duration, cell_site, lat, lon, direction, properties)`, one row per call, message, transaction
  or sighting.

The timeline brush queries the analytics store for counts and drives the graph's edge weights
and visibility from the result. This is the mechanism behind the temporal slider highlighting
the graph, and it is why `AnalyticsPort` exists as a separate port rather than being folded into
`GraphPort`.

**`PRESENT_AT` carries two distinct meanings under one edge type**: a person's (or device's or
vehicle's) residency at a `Location` (e.g. a person's assigned cell), and their point-in-time
presence at a `Location` at a specific timestamp (e.g. an incident sighting in a yard). Both use
the same `PRESENT_AT` edge/event shape rather than a second edge type, so a caller must not assume
a given `Person` has exactly one `PRESENT_AT` edge — a subject under investigation may carry a
residency edge plus one or more incident-presence edges to other locations.

## 4. Entity resolution is a view, not a merge

**This overrides the Gemini specification, which states that records are "probabilistically
merged into golden records before insertion into the graph database."** That contradicts the
dynamic-threshold requirement in the same document: if you hard-merge at ingest you have fixed
the threshold at ingest time, and an analyst cannot loosen it to catch a fuzzy name match or
tighten it for a high-assurance financial investigation. You also cannot un-merge, which is the
more serious problem — a wrong merge in an intelligence system silently attributes one person's
activity to another, and there is no signal that it happened.

The design:

1. Ingest writes **source-fidelity nodes**. A `Person` extracted from a witness statement and a
   `Person` from a custody record are two nodes. Nothing is merged.
2. Splink runs over the source-fidelity nodes and writes `SAME_AS` edges carrying the
   Fellegi–Sunter match probability, the model version, and the comparison vector that produced
   the score. Resolution compares across the whole corpus, but a `SAME_AS` it writes is in only the
   datasets its two records share: a match across two datasets is in none, so no case reads it and
   neither case's records are joined to the other's (ADR-099 Amendment 2 decision 3).
3. At query time the Conduit applies a **resolution threshold** τ from the analyst's session and
   collapses `SAME_AS` components with score ≥ τ into a single displayed entity. Changing τ
   re-projects the view; it does not touch storage. The collapse is each reader's own (ADR-124
   Amendment 19). It is computed over the members and links that reader may see, and sent with
   their own reads: the nodes a seed or an expansion brings, their snapshot, and their own threshold
   move. Nothing shared carries a cluster id, so a member hidden from them neither joins a cluster
   nor gives one its id (rule 3).
4. Analyst decisions are edges too: a manual link is a `SAME_AS` with score 1.0 and
   `provenance.state = asserted`; a manual split is a `NOT_SAME_AS` edge that the projection
   always honours. Both are written in the case's analyst layer (ADR-143 Amendment 1, §2.2a), so
   another case reading the same source neither sees nor is collapsed by them. The corpus-wide
   resolution run therefore honours only a split in a dataset other than a layer (one written
   before the amendment, in the source): a split only in case A's layer does not stop the run
   writing a `SAME_AS` that case B reads, the conflict is recorded on A's split for A's review
   alone, and case A's own projection still keeps the pair apart (ADR-025 Amendment 1;
   `services/resolve/trigger.honoured_splits`; `tests/resolve/test_trigger_layers.py`).

The Glass surfaces τ as a slider with three labelled detents — **Strict (0.99)**, **Balanced
(0.95)**, **Broad (0.80)** — and shows the analyst who moved it what changed: "3 entities merged,
1 split, 47 nodes affected." Those figures are counted over the moving analyst's own view and go
only to them, in the route's response; the reproject delta every other reader receives carries no
figures (ADR-124 decision 1). Silent re-projection of a network under an analyst is disorienting and
dangerous; always show what changed.

### Splink configuration

Splink (MIT, UK public sector client) runs on DuckDB in the laptop profile and on Spark in the
cluster profile — the same model definition, the same comparison library, a different backend.
That maps exactly onto the transportability requirement, and it is the reason Splink is the
right choice over Dedupe or Zingg here.

Blocking rules and comparisons come from the ontology's `resolution` block per entity type, so
adding an entity type does not require touching the resolution service.

**`soundex(family_name)` normalises before blocking — a matching-semantics decision, not only the
crash fix it shipped alongside (`services/resolve/duckdb_setup.py::_soundex`).**
Before blocking two family names against each other, the value is Unicode-normalised (NFKD) and
folded to its base Latin letters — `Müller` and `Muller` now block together, `José` and `Jose` too
— rather than compared on the raw, accent-bearing string. This is a deliberate choice about what
"the same name" means for blocking purposes, not an incidental side effect of making the function
not crash: the alternative (strip accented characters outright rather than fold them to their base
letter) would not have crashed either, but would have silently stopped an accented and unaccented
spelling of the same surname from blocking together — the wrong trade for a blocking key whose
entire purpose is "probably the same person, worth a closer comparison," not an identity match.
Whoever next tunes resolution quality (a new comparison function, a change to blocking granularity)
should read this as the current behaviour, not assume the raw string is what's being compared.
**No existing test noticed this before it was made** — checked directly, not assumed: every
family-name fixture in `tests/resolve/` before this fix was plain ASCII (`"Mercer"`, `"Okafor"`,
`"Ahmed"`), so accent handling was previously untested in both directions, and the resolution
pipeline's own behaviour on an accented name was unspecified — an invariant stated in prose and
exercised by nothing, closed now by
`tests/resolve/test_duckdb_setup.py::test_an_accented_family_name_does_not_raise_and_folds_to_
its_base_letters` (`_soundex("müller") == _soundex("muller")` and `_soundex("josé") ==
_soundex("jose")`), the one test that would notice a future regression of this specific behaviour.

**A residual gap in the same fix, found and then fixed separately, 22 September 2026 — recorded
here as closed, not left reading as still open.** `_soundex` returns `None` when nothing
letter-shaped survives sanitisation — an entirely non-Latin-script family name (fully Chinese,
Cyrillic, Arabic, Devanagari, etc.) sanitises to nothing, same as an empty string. DuckDB's own
scalar-UDF registration defaulted to `null_handling=DEFAULT`, under which **a UDF is contractually
never allowed to return `NULL` for a non-`NULL` input** — confirmed directly, not assumed:
`resolve_entity_type` raised `SplinkException` (wrapping DuckDB's own `Invalid Input Error: ... The
UDF is not expected to return NULL values`) the moment even one `Person` in the population being
resolved had a family name that sanitised to nothing, exactly the same "Splink compiles blocking
into one SQL statement over the whole population" blast radius the original hyphen defect had —
not the "every non-Latin name silently blocks with every other one" false-positive risk that
seemed the more likely failure mode before this was checked.

**Fixed:** `services/resolve/duckdb_setup.py::new_connection` registers `soundex` with
`null_handling=duckdb.func.FunctionNullHandling.SPECIAL` — DuckDB now accepts the `NULL` this
function was already correctly returning, so a person with no letter-shaped soundex key simply
never blocks with anyone via that rule (standard SQL: `NULL` never equals `NULL`), the same
"no blocking key" outcome an empty `family_name` already produced, instead of crashing before that
behaviour is ever reached. Proven at the actual point of failure — a real, registered DuckDB
connection, not only the pure `_soundex` function, which never crashed —
`tests/resolve/test_duckdb_setup.py::test_a_fully_non_latin_family_name_does_not_crash_the_
registered_udf`, verified non-vacuous by reverting the fix, watching the real
`duckdb.InvalidInputException` this defect always raised, and restoring it. `tests/scenarios/
fixtures/fixture_corp.py` now carries a non-Latin-script resolution pair too, so this fix is
exercised by every run of Fixture Corp's own real resolution pass, not only by its own dedicated
unit test.

Deterministic identifiers short-circuit the probabilistic path entirely: two `Endpoint` nodes
with the same normalised E.164 value are the same endpoint, full stop. Only run Splink on types
where identity is genuinely uncertain.

## 5. Assessment objects

The HMP Hollywood report is not a graph. It is an *assessment*: a set of judgements, each with a
stated probability, each resting on named evidence, plus explicit intelligence gaps and
assumptions. The platform must produce that artefact, not just the picture behind it.

```python
class Judgement(BaseModel):
    id: JudgementId
    investigation_id: InvestigationId
    statement: str
    probability_band: str            # from the configured yardstick
    supporting: list[NodeId | EdgeId | DocumentId]
    contradicting: list[NodeId | EdgeId | DocumentId]
    author: PrincipalId
    created_at: datetime

class IntelligenceGap(BaseModel):
    id: GapId
    question: str
    raised_by: PrincipalId
    linked_entities: list[NodeId]
    status: Literal["open", "tasked", "answered", "closed"]

class Assumption(BaseModel):
    id: AssumptionId
    statement: str
    if_false_impact: str             # which judgements fall over
    linked_judgements: list[JudgementId]
```

Probability bands come from a configured yardstick file, not from the codebase:

```yaml
# ontology/yardstick/phia.yaml
name: "PHIA probabilistic yardstick"
bands:
  - {label: "remote chance",          lower: 0.00, upper: 0.05}
  - {label: "highly unlikely",        lower: 0.05, upper: 0.20}
  - {label: "unlikely",               lower: 0.20, upper: 0.35}
  - {label: "realistic possibility",  lower: 0.40, upper: 0.50}
  - {label: "likely",                 lower: 0.55, upper: 0.75}
  - {label: "highly likely",          lower: 0.80, upper: 0.90}
  - {label: "almost certain",         lower: 0.95, upper: 1.00}
```

Confirm the exact bands against the currently published yardstick your organisation uses before
go-live — they have been revised, and the file exists so that a revision is a config change.

The UI constraint that makes this worth building: **a judgement cannot be saved without at least
one supporting reference**, and the reference must be a node, edge or document in the
investigation. Selecting a judgement highlights its evidence on the canvas; selecting a node
lists the judgements that rest on it. When a supporting node is later split, corrected or
retracted, every judgement resting on it is flagged for review. That closed loop between the
picture and the assessment is the thing the commercial products do not give you, and it is
cheap to build once the provenance model above exists.

### Notes on links

An analyst can attach plain-text notes to a link (`06_DECISIONS.md` ADR-075). Notes are analytical
working, not graph content: they are kept in the investigation's control-plane store and never written to the
graph, so a note cannot change a link, its weight, its provenance or what resolution does.

```python
class LinkNote(BaseModel):
    id: str
    investigation_id: str
    edge_id: EdgeId
    author: PrincipalId
    body: str                     # plain text, 1 to 4,000 characters, never interpreted as markup
    created_at: datetime
    edited_at: datetime | None
    mine: bool                    # worked out per reader when served; never stored
```

A link has any number of notes, listed newest first. A note has no handling marking of its own: it is
shown to exactly the principals the link is shown to (the link's own marking and both of its ends clear
that principal's clearance, and the link is in the investigation's working set), so a link a principal
cannot see has no notes they can read, and asking for them answers as a link that does not exist.
Only a note's author edits or removes it.

## 6. Edge weight and the Clique Metric

### 6.1 Weight

`weight` is derived at load time and recomputed on the working set, never hand-set:

```
weight(e) = normalise( α·log1p(occurrences)/log1p(heavy(type)) + β·recency(interval.to) + γ·mutual_information(u,v) )
```

`heavy(type)` is the count that is heavy for the link's type (its weight rule, below), so every
type's count term is 1 at its own heavy count (ADR-120 D3). **From weights version 2, γ is 0**
(ADR-123): a link's weight comes from the link alone, its own count and recency, because the
mutual-information term is built from corpus-wide counts no access filter can apply to, and a
stored weight sent to the Glass must not move with links its viewer cannot see (rule 3; ADR-099
decision 4). Every later version keeps γ at 0. `mutual_information` remains defined, as the
**normalised** pointwise mutual information of the pair against the corpus (under version 1 it
suppressed high-volume, low-information relationships such as the broadcast sender and the service
number everyone calls; at γ 0 it suppresses nothing):

```
mutual_information(u,v) = clamp( pmi(u,v) / −ln p(u,v), −1, 1 )   # 1 when p(u,v) = 1; 0 where pmi is undefined; 0 for a self-loop (ADR-120 Amendment 4)
pmi(u,v)                = ln( p(u,v) / (p(u)·p(v)) )
```

Until ADR-120 the count term was `log1p(occurrences)` and the last term raw PMI, which is not
monotone in occurrences: a pair whose ends contact only each other weighed less at two occurrences
than at one, and its PMI swamped the count. The invariant now, exactly: **adding occurrences to one
pair, with the rest of the corpus and the pair's recency unchanged, never lowers its weight.** It
does not hold across different pairs, and is not meant to: a fresh, exclusive link can rightly draw
heavier than an old, busy one. `tests/adapters/graph_arcadedb/test_weight_rules.py` asserts it over
a wide grid.

**A structural link type has a fixed weight** (ADR-120 D3): co-defendant, family, membership and
custody links weigh 0.75 and a picture link (`DEPICTS`) 0.2, whatever their occurrences, recency or
mutual information; from weights version 3, so do `USES`, `PAIRED_WITH` and `OCCURRED_AT` (0.75), whose
count is the number of rows that carry them, not evidence of their own (ADR-120 Amendment 9). Under version 1 the formula's other exception was a self-loop, whose
mutual-information term is 0 (ADR-120 Amendment 4); at γ 0 the term weighs nothing for any link.

The two functions the formula leans on, which earlier drafts left undefined:

```
recency(t)   = 0.5 ^ ((now - t) / half_life)          # exponential decay
normalise(x) = 1 / (1 + e^(-(x - midpoint) / scale))  # logistic
```

The parameters live in a weights file, `packages/ontology/weights/default.yaml`, beside the
handling scheme and not in the ontology (ADR-120 D3): α = 0.5, β = 0.2, γ = 0 (0.3 in version 1;
ADR-123), `half_life` = 90 days, one `midpoint` and `scale` for every type, and one rule per link type naming what one
occurrence is and what count is heavy, with a default rule (heavy 10) for a type with none.
`midpoint` and `scale` are derived, never hand-tuned: at recency 1 and a mutual-information term of
0, a count term of 0 normalises to the logistic of −1 (≈ 0.27) and a count term of 1, the type's
heavy count, to the logistic of 2 (≈ 0.88), which with these α and β gives `scale` = 1/6 and
`midpoint` = 0.2 + 1/6. So a link that is heavy for its type draws about as thick as one heavy for
another type, and recency weighs the same for every type. What one occurrence is,
the writer decides: `occurrences` is set by whoever writes the link, so a cell-share source emits
one row per pair per week shared.

Record the parameter set alongside any stored weight components — a weight computed under one
calibration is not comparable with one computed under another, and a silent recalibration would
reorder every edge-strength filter in every saved investigation. The weights file is an
append-only list of versions, and `WeightComponents.parameter_set` names the version and the rule
a weight was computed under (`"<version>/<rule>"`: the link type's own rule, or `default` for a
type with none), so every value it used is recoverable; a
component with none was computed under the uncalibrated curve that preceded ADR-120. Weights stored
before then are not recomputed (`GraphPort` has no in-place edge update; a recompute is its own
record). The Glass draws the stored weight it is sent and recomputes none; it is never sent the
components, whose corpus-wide counts include links above its principal's clearance (ADR-122). From
version 2 those counts move no weight (ADR-123); a weight stored under version 1 or before ADR-120
still does until recomputed or reseeded. It exposes the normalised result as the edge-strength
filter slider; connection strength, the stored weight with its influencers, is §6.1a's.

**`WeightComponents` stores the raw counts, not just the derived float.** `mutual_information` is
corpus-wide — it depends on how the *whole* corpus looks, which changes as more data loads and
again when a caller scopes the formula to a working set rather than the full corpus. Under version 1
the weight depended on it, so `weight` on `Edge` was a load-time snapshot of the corpus as it stood
then; from version 2 (γ 0, ADR-123) no weight depends on the corpus, and the counts are kept for a
later scoped recompute.
`WeightComponents` (`occurrences`, `corpus_pair_count`, `corpus_source_degree`,
`corpus_target_degree`, `corpus_total_occurrences`, `computed_at`, and since ADR-120
`parameter_set`) persists exactly what the
formula needs, so a later, more scoped recompute — the working-set service — is arithmetic over
stored numbers, never a full corpus rescan.

> **PROPOSED, not yet the design (ADR-058 D4).** A bulk load would weigh every edge it writes against the corpus as it
> stands at the end of the load, with this formula and these `WeightComponents` unchanged and `computed_at` recording the
> end of the load, instead of against the corpus as it stood when each edge was written. A bulk-loaded edge and an
> upsert-loaded one would then differ in the weight value but not in the stored counts it is computed from.

### 6.1a Connection strength: influencers and rarity (ADR-139)

The stored weight above is the basis and is never changed. **A link's connection strength** is its
stored weight with the **influencers** that apply to it, worked out when the link is read, in the graph
adapter, as the reader (`GraphPort.connection_strengths`); it is never stored, so a change to an
influencer takes effect at once with no recompute.

**An influencer** (`packages/schemas/strength.py`, `StrengthInfluencer`) has a trigger (an evidencing
record's type, one of its declared properties, and values; or, ADR-139 Amendment 2, **a dataset**:
every link that belongs to it), the link types it influences (or `SHARED_VALUE`, a pair linked through
a shared value, which takes an `add` triggered by a dataset or by nothing), a change (`add`,
`multiply`, `floor`, `exclude`), a size and a legend label. **Direct links are an influencer with no
trigger**, applying to its named link types always. Applied to a stored weight `w`:

```
raw      = midpoint + scale · ln(w / (1 − w))          # the logistic's inverse; exact
strength = normalise( (raw + Σ add) · Π multiply )      # multiply ∈ [0.1, 5]
strength = max(strength, every floor)
strength = min(strength, w)   if any exclude            # last: "no stronger than the base" is absolute
```

Nothing applying leaves `w`. Every step is non-decreasing in `w`, so §6.1's invariant carries over:
**adding occurrences to one pair never lowers its connection strength, whatever influencers apply**
(`tests/ontology/test_influencers.py`, over every combination of the four changes).

**A triggered influencer applies only where an evidencing record the reader may see exists**: a node of
the trigger's type whose property holds one of its values, at one end of the link or linked to both of
its ends by links the reader may see. The access step is on every vertex and link stepped over, so a
hidden record changes nothing (rule 3): the strength is the strength in a world without it
(`test_unauthorised_connection_strength_matches_a_world_without_the_hidden_evidence`). **A
dataset-triggered influencer applies only where the link belongs to that dataset and the reader may
read it**, and the legend names it to a reader only by the datasets they may read
(`test_a_dataset_trigger_applies_only_to_links_in_a_dataset_the_reader_may_read`).

**Resolution order:** a case override (its Author's, audited), then the installation set (proposed and
approved by two holders of `manage_strength_influencers`; every version kept), then the weights file's
`influencers:` (the developer defaults). Influencers match by `id`; a later layer replaces an earlier
one, `enabled: false` switches it off, and a case may switch off any installation or shipped one. The
shipped defaults: **direct** (`COMMUNICATED_WITH`, `TRANSACTED`, `VISITED`, `SHARED_CELL_WITH`) and
**incident-source** (an `Incident` whose `category` is assault, disorder or find, on `ROLE_IN`,
`IN_CONFLICT_WITH`, `ASSOCIATE_OF` and `SHARED_CELL_WITH`), each an `add` of 0.1348, which is how far
doubling an ordinary link's count (the default rule's heavy 10 to 20) moves its pre-logistic score —
"to be confirmed with the client".

**Shared-attribute rarity** is its own measure beside strength, never folded into it under the standard
composition (`GraphPort.shared_attribute_rarity`). For two visible entities `u`, `v` of one type, an
attribute (a **shared value**) is a visible node (of a type not in the weights file's
`rarity.exclude_types`, `Alert`) linked to each of the two by a visible link. Two measures (ADR-139
Amendment 2), the first the default (`rarity.measure`, or an installation version's choice):

```
share:  rarity(a)    = 1 − C(k(a), 2) / Σ_b C(k(b), 2)     # the client's 1 − N/ΣN
        rarity(u, v) = max over shared values a of rarity(a)
idf:    rarity(u, v) = Σ over shared attributes a of ln( N_visible / df_visible(a) )
```

`k(a)`, like `df_visible(a)`, is the number of visible entities of the pair's type linked to `a` by a
visible link; `b` runs over every visible value of `a`'s type in scope; `N_visible` is the number of
visible entities of the pair's type in scope. A hidden holder is in no `k` and no sum
(`test_unauthorised_share_rarity_matches_a_world_without_the_hidden_holders`). **Scope**: per
dataset by default (in each dataset `u`, `v` and `a` all belong to; the highest kept and named; no
dataset in common, no score), or across every dataset the reader may read. Worked out at query time
over what the reader may see, never over the corpus and never stored; a hidden entity sharing `a` is
in no count (`test_unauthorised_rarity_matches_a_world_without_the_hidden_entity`). Two readers with
different access may therefore see different rarity for one pair. The Glass is sent the score and the
reader's visible shared attributes, never `N`, `df`, `k` or a sum (rule 7). More pairs to score, or
(`share`) holders to read for the sums, than the cap (2,000,000) is refused as `limit_exceeded` (rule 2).

**Two compositions** (ADR-139 Amendment 2; Amendment 3 records how they were read). The weights file's
`composition`, an installation version's (maker–checker), or a case override's (its Author's), resolved
case, installation, file, chooses how connection strength is made:

```
standard:       strength = the influencers applied to the stored weight (above)
client_parity:  raw_sum  = rarity term + Σ add                # no count, no recency, adds only
                strength = 1 / (1 + e^(−(raw_sum − 1) / 0.1))  # drawn on 0–1, order preserving
```

A stored link's rarity term is `1 − 1/n`, `n` the links of its type the reader may see in the dataset
(the link as a value of its own held by its two ends); a pair linked through a shared value takes that
value's `share` rarity. Each is worked out in each dataset the link (or pair) belongs to and the reader
may read, the highest kept and named. Client parity reads the `share` measure always. It is computed at
read time under access, like rarity: a hidden link is in no `n`
(`test_client_parity_is_the_links_own_rarity_plus_the_adds_with_no_count_or_recency`). The Glass draws
and filters on the 0–1 strength; the Inspector also shows `raw_sum`, the client's scale; a monitoring
condition names either scale (`StrengthReaches.scale`). It equals the client's own
`add_strength_column` on a link table holding one kind per call
(`test_client_parity_scores_equal_a_transcription_of_the_clients_r_function`); a table mixing kinds does
not map exactly (Amendment 3).

### 6.2 Clique Metric

Both the v2 spec and the Gemini spec require a "Clique Metric" and neither defines it. Here is
the definition to implement:

For node *v* with neighbourhood *N(v)*:

```
internal(v) = number of edges among N(v)
possible(v) = |N(v)| · (|N(v)| − 1) / 2
density(v)  = internal(v) / possible(v)                    # local clustering coefficient

external(v) = Σ over u ∈ N(v) of edges from u to nodes outside N(v) ∪ {v}
dispersion(v) = external(v) / Σ over u ∈ N(v) of degree(u)

clique(v) = density(v) · (1 − dispersion(v)) · saturate(|N(v)|, k_min, k_max)
```

`saturate` suppresses trivial cases: a node with two neighbours who know each other has
density 1.0 and is not interesting. Default `k_min = 4`, `k_max = 30`; below `k_min` the score
is zero, above `k_max` it plateaus.

The metric answers the question the input documents pose: it scores a node whose contacts all
know each other and talk to nobody else, and it scores a broad, well-connected hub near zero.
That is precisely the inverse of degree centrality, which is why it surfaces an insular
middle-management cluster while filtering out a chief executive who corresponds with everyone.

Implement it in `ComputePort` at all three tiers. The browser tier must produce identical
results to the rustworkx tier on the same input — assert this in the conformance suite with a
fixture graph, because a metric that changes value when the working set crosses a size threshold
will destroy analyst trust the first time someone notices.

### 6.3 Other required algorithms

| Algorithm | Use | Note |
| --- | --- | --- |
| Louvain | Community detection | Leiden is unavailable on either compute tier (no browser-ecosystem implementation, and the standard Python route is GPL); both tiers run Louvain with a connected-components split pass closing the one hazard Leiden would have avoided — `06_DECISIONS.md` ADR-029 |
| Betweenness centrality | Brokers and cut-outs | Approximate (Brandes with sampling) above 100k nodes |
| Eigenvector / PageRank | Influence | Report alongside clique score, never instead of it |
| k-shortest paths | Pathfinder between two entities | Must respect the access filter; a path through a node the principal cannot see is not returned |
| Temporal motifs | Convoy, relay, burst | See `02_GLASS_FRONTEND.md` §5 |

**`GraphPort.paths` implementation note.** The access predicate is compiled once per call and
applied at *every* step of the traversal — the source vertex, each candidate edge, and each
intermediate vertex (`otherV()`) before it is allowed onto the path — not only checked against
the two endpoints. A path that would have to pass through a node the principal cannot see is
never found at all, rather than found and then filtered, which is what "respect the access
filter" means concretely for a multi-hop traversal.

## 7. Identifier normalisation — the Knowledge Adapters

The CoLP deck is specific about this and it is the least glamorous, highest-value part of the
ingest path. A phone number arriving as `01621926368`, `+44(0)1621926368`, `441621926368` or
`#31#01621926368` must resolve to one `Endpoint`. Get this wrong and the graph silently
fragments; no amount of analytics recovers it.

**Where the canonical value is stored, and what `identifiers:` means — clarified after an
ambiguity in this document cost an analyst the ability to find what they had just ingested.**

For `Person`, `Device`, `Location` and `Organisation`, an `identifiers:` entry is a **property
name**: a `Person` carries `nino`, a `Device` carries `imei`, and search matches them directly.

For `Endpoint` it is not. `identifiers: [e164, handle, email, imsi]` names the **kinds** of
addressable thing an `Endpoint` can be; the canonical value always lives in the single
`value_normalised` property (`indexed: true, required: true`) and the kind in `endpoint_kind`.
The two lists deliberately do not match — `endpoint_kind`'s enum says `msisdn` where
`identifiers` says `e164`, and carries `iban` and `card`, which that list does not. **Nothing
writes an `e164` property, and nothing should:** duplicating the value into a kind-specific
property would be two statements of one fact, and the collapse this section exists to guarantee
("must resolve to one `Endpoint`") depends on there being exactly one canonical field.

**What went wrong before this was written down.** `GraphPort.search_nodes` read `identifiers:` as
property names for every type, so it looked for an `e164` property that no ingest, seeder or
fixture has ever written. Every ingested `Endpoint` was therefore invisible to search: measured
over the wire, `POST /v1/search` for a number a load had demonstrably just created returned **0
hits**. The graph conformance suite did not catch it because its own case constructed an
`Endpoint` *with* an `e164` property — a shape the engine never emits. Search now matches
declared identifiers **and** every property the ontology marks `indexed: true`, which is the
ontology's own statement of "a field you look things up by";
`test_search_nodes_finds_an_endpoint_in_the_shape_the_engine_actually_writes` is the case that
fails if it regresses.

Normalisers required at ingest, each a pure function with a golden test file:

| Adapter | Input variance | Canonical form |
| --- | --- | --- |
| `msisdn` | national, international, CLI-suppression prefixes, extensions; Ofcom's reserved drama ranges are numbers (ADR-103); a letter anywhere but an extension marker is refused, never read as a keypad digit | E.164, plus original retained in `value_raw` |
| `imei` | 14/15/16 digits, check digit, `/` separators | 14-digit TAC+serial, check digit dropped |
| `imsi` | with/without MCC-MNC separators | 15-digit |
| `email` | case, plus-addressing, unicode domains | lowercase local, punycode domain |
| `datetime` | mixed formats, local times, missing zones | UTC with recorded original offset. A missing offset is an error, not a guess — and so is an **ambiguous date order**: `03/04/2026` is April in the UK and March in the US, and with both in scope (ADR-017) there is no safe default. The connector profile declares `date_order: dmy` or `mdy`; a file with ambiguous dates and no declaration is rejected, named and counted, exactly like a missing offset |
| `person_name` | ordering, diacritics, honorifics, ALL-CAPS surnames | structured given/family, originals retained; a recipe binding takes one part, `person_name(part=family)` (ADR-104) |
| `postcode` | UK postcode, spacing and case variance | normalised outward and inward code |
| `grid_ref` | British National Grid reference, letter pair plus digits, or a bare easting/northing pair | EPSG:27700 easting and northing, then reprojected to WGS84 like any other coordinate |
| `coordinate_lon` / `coordinate_lat` | a declared-CRS easting/northing pair | WGS84 longitude/latitude, for an `EventRecord` or similar — never a `Location` node property (§7.1) |
| `geometry_ref` | the same pair, reprojected the same way | a deterministic reference into the analytics store's geometry partition — what a `Location` node actually binds (§7.1) |
| `address` | free text | structured, with a gazetteer identifier attached where one is configured — UPRN in the UK, a GNIS feature id, TIGER GEOID or county parcel id in the US. The identifier is an alias, never the key |
| `iban` / `card` | spacing, masking | normalised; card stored as last-four plus a hash, never in full |
| `account_ref` | a bank or private-cash account reference: case, internal spaces, surrounding whitespace | trimmed, internal whitespace (any Unicode space) removed, upper-cased; an empty value, or a character outside ASCII letters, digits, `-` and `/`, is refused with the rule named and never the value. No check digits and no country logic; an account is an `Endpoint` of kind `account`, not a FIBO `Account` (ADR-127 decision 4; `tests/knowledge_adapters/test_account_ref.py`) |

Three rules that are not optional:

1. **Never discard the original.** `value_raw` is retained on every normalised property. A
   normaliser bug discovered in month six must be correctable by re-running against the raw
   value, and the original is sometimes itself evidence — CLI suppression is a fact about the
   caller's behaviour, not noise.
2. **Canonicalise before hashing, always.** Every field in a deduplication key passes through
   its Knowledge Adapter first. `start_ts_to_second` means the normalised UTC instant truncated
   to the second, not the source string — two carriers writing `2026-03-10T10:00:00Z` and
   `2026-03-10 10:00:00+00:00` describe the same call, and a hash over raw strings will not say
   so. Hashing raw fields works on a fixture where duplicates are byte-identical and fails on
   real data, which is the worst order to discover it in.
3. **Deduplicate CDRs on a content hash, not on the whole row.** The CoLP deck asks about
   duplicate CDR lines directly. The same call appears twice with different sequence numbers or
   file-level metadata. Hash `(a_party, b_party, start_ts_to_second, duration, direction)` and
   deduplicate on that, retaining every source row reference on the surviving event so the
   provenance chain stays complete.

### 7.1 Coordinate reprojection

`00_ARCHITECTURE.md` §1.2.2 and ADR-017 require reprojection at ingest, never at query time, and
require the source CRS to be declared rather than guessed. `03_CONDUIT_MIDDLEWARE.md` §5.1
requires geometry to live in the analytics store, never on the graph node — a `Location` carries
`geometry_ref` (a plain string, optional), never `lon`/`lat`/`source_x`/`source_y` directly. An
earlier version of this section, and of `default.yaml`, put the coordinates on the node itself;
that was a real defect (geometry in the graph store makes spatial filtering a traversal, the
wrong shape of query), corrected in ontology v6, not patched in place — the CRS reprojection
fixtures were rebuilt against the corrected shape rather than adjusted.

Three Knowledge Adapters produce a `geometry_ref`:

- **`coordinate_lon`/`coordinate_lat`** reproject a source easting/northing pair to WGS84 via
  `pyproj.Transformer` and return a bare coordinate — for an `EventRecord.lat`/`lon` or any other
  property that genuinely wants one, not for a `Location` node.
- **`geometry_ref`** reprojects the same pair and returns a deterministic reference string — a
  hash of `(source_crs, x, y)`, so the same source coordinate always yields the same ref and a
  recipe re-run never mints a second geometry record for one point. This is what a `Location`
  binds.
- **`grid_ref`** parses a British National Grid reference — a single bare string
  (`"TQ 32106 81020"`), or the letter pair and the two numeric offsets already split across three
  columns — into the same kind of `geometry_ref`. No `source_crs` to declare: a grid reference is
  EPSG:27700 by construction, never ambiguous. UK source documents quote grid references directly
  (the HMP analysis is itself a grid), so this is not optional for the target geography.

**A coordinate pair is the first case in this build needing more than one source column for one
transform**, so `FieldBinding` gained `fields: list[str]`, an explicit named list of source
columns, alongside the existing single `field` — still not an expression
(`09_INGEST_STUDIO.md` §4), since nothing computes which columns to combine; the recipe states
them outright. How many columns a transform takes is that adapter's own declared arity
(`knowledge_adapters.ARITY`), not a fixed count: `coordinate_lon`/`coordinate_lat`/`geometry_ref`
take two, `grid_ref`'s split form takes three — a British National Grid reference split across a
letter pair and two numeric columns needs one more field than a plain easting/northing pair, and
nothing about `fields` assumes every multi-column transform needs the same count.

**The matching `GeometryRecord`** (`schemas/analytics.py`) — the reprojected WGS84 point plus the
retained original `source_crs`/`source_x`/`source_y`, the same `value_raw` discipline every other
Knowledge Adapter follows — is what a caller writes into the analytics store's geometry reference
partition under that ref. No Knowledge Adapter writes anywhere itself, and the recipe engine does
not yet write `GeometryRecord`s any more than it writes `EventRecord`s to the analytics store's
served dataset (`services/ingest/__main__.py`'s stated gap) — the correct storage tier and shape
are established; the reference partition's own versioning and access-controlled read path, plus
polygon storage for a boundary with no single point, are not yet implemented — they ship alongside
the geospatial connectors and the site grid this table also serves.

Tested against three real projections with real place coordinates, not arbitrary numbers, so a
wrong zone or a transposed axis shows up as a wrong place rather than a plausible wrong number:
EPSG:27700 (OSGB36 British National Grid, both as an easting/northing pair and as bare grid
references), and two NAD83 State Plane zones from different states — EPSG:32139 (Texas Central)
and EPSG:2227 (California Zone III) — proving the two US zones are not interchangeable
(`tests/knowledge_adapters/test_coordinates.py`, `test_grid_ref.py`,
`tests/ingest/test_crs_reprojection.py`).

## 8. `GraphPort` request and response shapes

`packages/ports/graph.py` is the source of truth; this section documents the request/response
shapes it builds on, the same way §9 documents `AnalyticsPort`'s. Port request and response
shapes belong in the domain model, not only in docstrings.

```python
class ExpandRequest(BaseModel):
    node_ids: list[NodeId]
    depth: int = 1                       # 1..4
    edge_types: list[str] | None = None
    direction: Literal["out", "in", "both"] = "both"
    temporal_window: Interval | None = None

class PathRequest(BaseModel):
    source: NodeId
    target: NodeId
    max_hops: int = 6                    # 1..8 — ADR-033: a disclosed,
                                          # reasoned-but-unmeasured ceiling, not a multiplier
    k: int = 1                           # k-shortest paths, 1..10
    edge_types: list[str] | None = None

class Path(BaseModel):
    nodes: list[Node]                    # hydrated — `06_DECISIONS.md` ADR-033
    edges: list[Edge]                    # (previously list[NodeId]/list[EdgeId])
    length: int

class NeighbourhoodStats(BaseModel):
    node_id: NodeId
    degree: int
    degree_by_type: dict[str, int]

class Subgraph(BaseModel):
    nodes: list[Node]
    edges: list[Edge]                    # no withheld count (ADR-124 Amendment 4, item 2)
```

### 8.1 Pattern matching

`match()` takes a bounded `PatternQuery`, never free-form Gremlin (ADR-003):

```python
class PatternNode(BaseModel):
    var: str
    entity_type: str | None = None
    node_id: str | None = None   # pins this variable to one already-known node — §8.1's own
                                  # widening, `06_DECISIONS.md` ADR-030

class PatternEdge(BaseModel):
    edge_type: str
    from_var: str
    to_var: str

class PatternQuery(BaseModel):
    nodes: list[PatternNode]
    edges: list[PatternEdge]
    limit: int = 1000
```

A fixed set of Conduit-side builders compiles a `PatternQuery` into Gremlin; the shape itself
cannot express an arbitrary traversal, which is what makes it safe to accept from above the Vault
boundary.

**A pattern may have more than one root, within a real, checked limit — widened
(`06_DECISIONS.md` ADR-030), replacing the single-chain-only restriction this section
previously left undocumented.** Before this widening, `MatchBuilder`'s own compiler could only
express a traversal linearised from one node (`nodes[0]`), walked forward via `.outE()` only — a
node reachable exclusively through a second, independent starting point (a diamond: two roots
converging on a shared node) could not be expressed at all. `08_ACCEPTANCE_SCENARIOS.md` B19
("expand to common contacts across the two principal endpoints") is exactly this shape and is
this build's own binding proof that the restriction had to be lifted, not merely documented.

**The real mechanism, checked against a live ArcadeDB instance rather than assumed from the
TinkerPop spec.** The natural general solution — Gremlin's own `match()` step, which finds every
consistent variable binding across independently-expressed traversal fragments — does not work on
this adapter: ArcadeDB's own Gremlin engine rejects a `match()` fragment that introduces a
genuinely independent second enumeration (a fragment starting its own fresh `V()`), confirmed
directly by testing the simplest possible case with no filters at all. The mechanism this build
uses instead is narrower and does not need `match()`: **every root beyond the first must be
pinned to an already-known `node_id`** — which is B19's own real shape (the analyst has already
selected both "principal endpoints"; the query discovers their common contacts, not the endpoints
themselves). The primary root's own chain is walked forward exactly as the single-chain compiler
already does; each pinned secondary root's own chain to the convergence point is reversed into a
`.where()` reachability check ending in `.has("id", <the known id>)` — proving "this known node
also reaches the same point," without ever needing to enumerate or bind a second, independent
root. **An open (unpinned) second root remains unsupported.** There is no general join to fall
back to on this adapter; a pattern needing one is rejected by the builder with a specific error
naming the unbound root, not silently mis-compiled.

**What this changes for a caller.** `PatternNode.node_id` is the only new surface: set it to pin
a variable to a specific, already-known node. A pattern where every node is either the first root
or reachable by a forward chain from it compiles exactly as before (byte-identical Gremlin,
proven by a dedicated no-regression test). A pattern with additional roots compiles only if every
one of them is pinned and its own chain converges on a variable the primary chain also reaches;
anything else — an unpinned second root, or a chain that never converges — is a compile-time
error, not a silent wrong answer.

**Widened again (`06_DECISIONS.md` ADR-100 Amendment 7).** The walk from `nodes[0]` takes, in
whatever order the links were drawn, the next link that touches a variable already reached: from
it (forward), back from it to a new unpinned variable (`inE`, so an open second root that shares a
contact is reached), or between two already reached (a join, `.where(...)`). Two variables never
bind the same node where their types could match, so "the same two contacts" are two, and nobody
shares a contact with themselves. A pinned variable binds its node wherever it stands; the compiler
once dropped every pin on this path. A pattern this walk cannot cover still falls to the
pinned-root path above. **What a match returns** is the nodes it binds, each once, up to `limit`:
the same set and bound `match_count` counts, so a dense pattern can no longer count 8 nodes and
return 7 (the rows of a binding were once what `limit` cut). The access step is on every link and
node each new step reads (`test_shared_contacts_never_rest_on_what_the_reader_cannot_see`). The
walk is not cheap for every shape: "two who share two contacts" over the whole Enron case ran for
minutes, which is why that question is asked of one node by its own read.

**`PatternQuery`'s own absence of a negation/"must not exist" clause is load-bearing for
something outside pattern matching itself, not only a scope limit contained here — read this
before adding one.** `06_DECISIONS.md` ADR-037's own amendment (the corpus-wide change stream a
saved-pattern monitor watches) proves the stream misses no possible match — including one created
by removing something — on exactly two facts: `GraphPort`'s own absence of
a hard-delete method (`§2.4`, above) and this schema's own absence of a negation clause, checked
directly against `PatternNode`/`PatternEdge` above rather than assumed. A pattern language with no
"must not exist" shape cannot have a match newly created by removing something, because removing
an edge or node can only shrink a match set under this schema, never grow it. **If negation is
ever added — an obvious future want, letting a pattern express "an `Endpoint` with no `SAME_AS`
edge to a hotlisted identifier," say — this argument breaks even if `GraphPort` still has no
hard-delete:** a superseded element is still a write the change stream captures, but the *effect*
of that write can now be "a previously-blocking match now completes because the blocking element
is gone" — a state change the corpus-wide change stream's own entry shape (source, node/edge ids
*touched*) does not obviously encode, since the newly-completed match's own nodes/edges were not
what was written. **The test that would need to exist at that point:**
`test_monitor_fires_on_a_match_completed_by_a_negated_clause_no_longer_blocking`, proving whatever
mechanism exists then (the change stream as built today, or a revised one) still lets a monitor
watching a negated pattern fire correctly once the blocking element is superseded — the same
proof `06_DECISIONS.md` ADR-037's own accepted case already requires for resolution/manual-
assertion writes, for the shape negation adds rather than the shape it replaces. Until negation
exists, this is a documented dependency, not a gap — recorded here as well as in `06_DECISIONS.md`
ADR-037 and `§2.4` above, so whoever adds it reads this at the point they'd otherwise miss it, and
`06_DECISIONS.md` ADR-030's own "revisit if" (a general multi-root join or negation added to the
pattern language) is exactly the trigger for re-checking this argument, not a coincidence.

### 8.2 Additions beyond the illustrative sketch

The illustrative sketch in `00_ARCHITECTURE.md` §2.1 covers `upsert_nodes`/`upsert_edges`/
`get_node`/`expand`/`paths`/`match`/`neighbourhood_stats`/`apply_schema`/`revert_schema`. More
methods were added later, without re-litigating the sketch first, the same way the original set
itself went beyond it for transaction management and schema application. Besides those below, the
search box's reads (`search_nodes`, `suggest_nodes`) and the query builder's count (`match_count`)
are on the port too, each taking the principal like every other read.

- **`find_node(entity_type, identifier_field, value, principal)`.** The recipe engine's
  `on_match: reference` (§7) needs to look an entity up by its declared identifier before
  deciding whether to create a new node, and `match()`'s `PatternQuery` has no property-value
  predicate — only an entity type.
- **`get_node(..., include_superseded=False)`.** The one way to retrieve a node
  `supersede_node` has replaced; otherwise excluded from every read by default. Lifts only the
  supersession exclusion — classification and `handling_code` still apply underneath.
- **`supersede_node(node_id, replacement, tx, *, on_link_cloned=None) -> NodeId`.** Writes `replacement` as a new node
  at `revision = node_id`'s current revision + 1, sets `node_id`'s own `AuditStub.superseded_by`
  to the new id, and returns it. The old node is never deleted; every prior revision and the full
  `superseded_by` chain stays individually retrievable. **Confirmed empirically that ArcadeDB (like
  TinkerPop generally) cannot relink an existing edge's endpoints** — `UPDATE E1 SET out = #rid`
  reports success but leaves `@out`/`@in` unchanged — so every edge incident to `node_id` is
  cloned onto the replacement (provenance, handling, interval, occurrences, basis and datasets preserved
  exactly; the replacement node keeps every dataset of the old one, ADR-099 Amendment 2)
  and each original is marked `reverted` and `superseded_by` its clone (as `supersede_edge` marks
  the link it replaces), rather than repointed in place; each `(old, clone, old type)` is reported
  to `on_link_cloned` inside the transaction, before its commit, so an alert citing the original
  follows it through the repoint journal (`06_DECISIONS.md` ADR-109 Amendment 11), and each
  journalled caller records the node itself with the id returned, before the commit, so an alert
  naming it among its referents follows it too (ADR-109 Amendment 12). The
  clone-and-revert, and the marking, are wrapped in the same transaction as the rest of the
  operation (a rolled-back correction leaves each original unmarked and no clone, a conformance
  case): a failure partway rolls back to
  zero trace of the partial write, proven by a conformance case that injects a failure after N
  clones and asserts the pre-operation graph is exactly restored. **Measured, not estimated:**
  superseding a node of degree 5,000 took 41 seconds against a single ArcadeDB instance — a real
  ceiling, not a projected one. Above some threshold below that, synchronous supersession inside
  one request is the wrong shape; making it a background job past a configured degree, rather than
  discovering the timeout in production, is planned but not yet implemented.
- **`supersede_edge(edge_id, replacement, tx) -> EdgeId`.** The same operation for an edge —
  simpler, since nothing references an edge by id except an assessment's evidence list (§5), which
  is expected to follow `superseded_by`, not be silently rewritten, so there is nothing to
  repoint. An analyst's correction of a link (ADR-080) is the one caller outside the loads and
  resolution. Link notes (ADR-075) are also kept against an edge id, so the service that supersedes a
  link for an analyst moves its notes to the new id in the same step; the old link and the change
  between them stay readable through the change history.
- **`revert_elements(node_ids, edge_ids, tx) -> None`.** Sets `AuditStub.reverted` on existing
  elements; `services/ingest`'s `revert_load` calls it, and so does a drawn merge's operator revert for
  its own writes (`scripts.revert_promotion`, ADR-143 Amendment 7). No `principal` argument, unlike
  every read method — this is a backend write attributed by the caller's own audit trail (the
  load ledger), not a principal-scoped read. A reverted element is invisible to every read
  afterwards, any clearance, and is never actually deleted. It also clears `withdrawn_by_load`.
- **`withdraw_elements(node_ids, edge_ids, load_id, tx) -> None`** and **`restore_withdrawn(load_id,
  tx) -> RestoredElements`** (ADR-110 Amendment 6 point 3). The first marks each *live* given
  element reverted and withdrawn by `load_id`; one already reverted is left alone. The second brings
  back exactly what `load_id` withdrew, except a link whose pair (type and ends) has a live link
  written since: each link is written once. No `principal`, as `revert_elements`. Conformance:
  `tests/conformance/graph_port/test_suite.py`'s withdrawal section, six cases, each path shown
  red by a plant. Since ADR-110 Amendment 15 no refresh withdraws a node or a link, so nothing calls
  `withdraw_elements`; `restore_withdrawn` stays for the revert (`services/ingest/load_revert.py`)
  of a refresh recorded before it, whose record lists withdrawn nodes and links.

These reads take a set of nodes or links, or the whole case, rather than one seed, each with the access step on
every node, every link and each link's other end, so a link counts only when both its ends can be
seen and reverted, superseded and other-dataset elements count nowhere:

- **`edges_among(node_ids, principal, edge_types=None) -> list[Edge]`** (ADR-098 decision 1). Every
  link with both ends in the set: the links among a selection, or among everything in view.
- **`get_nodes(node_ids, principal) -> list[Node]` and `get_edges(edge_ids, principal) -> list[Edge]`**
  (ADR-124 decision 6).
  - **What they read.** The given ids alone, with no traversal, each once and ordered by id.
    - **How.** Per 1,000 ids, the ids are resolved through each stored type's unique `id` index (the
      types read from the store), then read through the access step (ADR-124 Amendment 2).
    - **Access** is filtered in the adapter (rule 3).
  - **What they leave out.** A hidden, superseded, reverted or absent id is left out identically. A
    link comes back only when it and both its ends are readable.
  - **Who is to use them.** Restore and `/seed` (ADR-124 U6 and U7), so that what they store is
    judged against the current Vault, never against a body the caller sent or a step recorded.
- **`type_counts(principal) -> TypeCounts`** (ADR-100 Amendment 1). Nodes per entity type and links
  per link type the principal can see.
- **`most_connected(principal, *, entity_type=None, limit=10, offset=0) -> RankedNodes`** (ADR-100
  Amendment 1). Nodes by visible degree, most first, ties by id, of one type when named, with
  `total` (how many are ranked) and `offset`; a page past the end is empty, never a short page that
  passes for the whole. Both types are in `schemas/explore.py`.
- **`busiest_links(principal, *, edge_type=None, limit=10, offset=0) -> RankedLinks`** (ADR-100
  Amendment 4). Links by `occurrences`, most first, ties by id, each with both ends, with `total`.
- **`link_structure(principal, *, max_nodes, max_edges) -> LinkStructure`** (ADR-100 Amendment 5).
  Every visible node (id, type) and link (id, ends, weight), for the case's groups; over a cap,
  `SubgraphTooLarge` with the counts of what is seen.
- **`recent_loads(principal, *, limit=10) -> RecentLoads`** (ADR-100 Amendment 6). What the
  principal can see, grouped by the load that wrote it (`audit.load_id`; one entry for what no load
  wrote), with its visible nodes, visible links whose ends are visible, newest `created_at` and
  recipe, the newest first, with `total`.
- **`shared_contacts(node_id, principal, *, edge_type, min_shared=2, limit=10) -> SharedContacts`**
  (ADR-100 Amendment 8). The nodes linked by `edge_type` to at least `min_shared` of this node's
  contacts, the most shared first, with `total`; every link and node on the way passes the access
  step.
- **`recently_confirmed(principal, *, limit=10) -> RecentlyConfirmed`** (ADR-100 Amendment 6).
  Visible nodes whose provenance records a confirmation, the latest `last_confirmed` first, ties
  by id, each with who confirmed it, with `total`.

The first bulk read this port has ever had (`06_DECISIONS.md` ADR-025):

- **`list_nodes(entity_type, principal, cursor=None, limit=500) -> ListNodesPage`.** "Every
  `Person` node" — the corpus-wide resolution trigger's own population fetch — has no other route
  to it: `find_node`/`search_nodes` need an exact identifier value, `expand`/`paths` need a known
  seed, `match` needs a bounded pattern. Paginated, access-controlled exactly like every other
  read. `ListNodesPage = {nodes: list[Node], next_cursor: NodeId | None}`; `next_cursor is None` is
  the *only* correct exhaustion signal — a short page is not one, since a page can legitimately
  return zero visible nodes while more exist further on if that page's key range happens to be
  entirely hidden from `principal`. **Not `limit_exceeded`'s contract**: that typed error is
  analyst-facing (three interactive options a person chooses between); this method's only caller
  is a service principal that pages, with no one to offer a choice to. **Cursor: keyset on `id`
  (a ULID, lexicographically sortable and fixed at creation), not an offset** — a page selects
  `id > cursor`, ordered by `id`, so a node written after a scan starts is picked up by a later
  page in the ordinary case rather than skipped or duplicated. Not snapshot isolation: a node
  whose id happens to sort behind the current cursor at the moment it's written (only possible
  under ULID clock skew across writers) could be missed by that pass — acceptable given ADR-025's
  own "re-run whole, never resume from a checkpoint" recovery model, which corrects a missed node
  on the next triggered run rather than this method guaranteeing a perfect snapshot it cannot
  cheaply give. `services/resolve/trigger.py` is the only caller today.

**No withheld count (ADR-124).**
- **What was here.** `Subgraph.filtered_count` and the port's `expand_candidate_count`, its
  handling-blind half, once reported how many nodes an expansion left out for access. A count tied
  to a seed and a link type points at what it withholds, so both are withdrawn (ADR-124 Amendment 4,
  item 2, and decision 10).
- **What the port offers now.** No read that ignores the principal and returns a figure about what
  the principal may not see.

### 8.3 Saved patterns

A `PatternQuery` (§8.1) becomes reusable once persisted:

```python
class SavedPattern(BaseModel):
    id: str
    pattern_id: str                # stable across saves; `id`/`version` identify one save
    version: int
    name: str
    owner_id: str
    created_at: datetime
    definition: PatternQuery
    dataset_id: str | None = None  # ADR-099 Amendment 3: the first dataset of the case it was saved in
```

`pattern_id` is stable across a pattern's own edit history; `id` and `version` identify one
specific saved revision, so "run the pattern I saved" and "run exactly what version 3 said" are
both addressable. Deliberately carries `owner_id` and nothing shaped like `Handling.owning_unit`
or a share target — a saved pattern is readable only by its own owner until pattern sharing is
built; there is no broader-audience field to widen by accident because none exists yet. It belongs
to the dataset of the case it was saved in and is listed, loaded and run only in cases reading that
dataset; a new version keeps its pattern's. One saved before ADR-099 Amendment 3 has no dataset
and stays readable in every case of its owner (Amendment 5). §11 covers
the watch this can be turned into.

### 8.4 Connections between two nodes (ADR-116)

"Find connections" asks how two nodes the reader chose are joined, by degrees of separation
(`POST /v1/investigations/{investigation_id}/connections`, `03_CONDUIT_MIDDLEWARE.md`).

```python
class ConnectionsRequest(BaseModel):
    source: NodeId
    target: NodeId                    # must differ from source
    degree: int | None = None         # 1..CONNECTIONS_CEILING (8)
    edge_types: list[str] | None = None

class RoutesAtLength(BaseModel):      # the simple routes of exactly `length` links
    length: int
    paths: list[Path]                 # at most CONNECTIONS_SHOWN (10)
    more: bool                        # others exist beyond those shown

class Connections(BaseModel):         # the answer
    degree: int | None                # None: no route up to searched_to
    paths: list[Path]
    more: bool
    searched_to: int
```

With no `degree`, the answer is the fewest degrees that connect the two, looked for up to
`CONNECTIONS_DEFAULT_REACH` (6); with one, it is the routes at exactly that degree. A route is
traversed as the reader (rule 3): no route passes through a node the reader cannot see, and a hidden
end answers exactly as an unknown one does — "no route found" — so the answer cannot reveal that a
filtered node exists. Past `CONNECTIONS_SHOWN` routes at one degree, `more` says so (rule 2: never
cut silently).

## 9. `AnalyticsPort` request and response shapes

`packages/schemas/analytics.py` is the source of truth. Columnar aggregation over the event table
§3 describes. Every read method takes an `EventFilter` the adapter injects into its own `WHERE`
clause before aggregating — there is no `raw_sql` escape hatch, deliberately
(`00_ARCHITECTURE.md` §2.2): an arbitrary SQL string cannot be access-filtered, the same reason
`GraphPort` never accepts free-form Gremlin.

```python
class EventRecord(BaseModel):
    event_id: str
    edge_id: EdgeId                  # the graph edge this row is one occurrence of
    edge_type: str
    source_id: NodeId
    target_id: NodeId
    occurred_at: datetime
    duration_s: float | None = None
    cell_site: str | None = None
    lat: float | None = None         # -90..90
    lon: float | None = None         # -180..180, travels with lat or not at all
    direction: str | None = None
    properties: dict[str, Any] = {}
    investigation_scope: str
    handling: Handling               # carried per row, so a filtered query never joins back
                                      # to the graph store to know what it may not show

class EventFilter(BaseModel):
    investigation_scope: str         # required — the event tables partition on it
    window: Interval | None = None
    node_ids: list[NodeId] = []
    edge_types: list[str] = []
    edge_ids: list[EdgeId] = []      # ADR-089: one link's events
    event_ids: list[str] = []        # ADR-089 Amendment 1: these events exactly
    value_filters: dict[str, list[str]] = {}   # equality facets, compiled into the WHERE clause
    inherited: InheritedEvents | None = None   # ADR-084 Amendment 2; set only by the Conduit

class InheritedEvents(BaseModel):    # other cases' events; since L3.2 always None (ADR-144 Amendment 1)
    scopes: list[str] = []
    edge_ids: list[EdgeId] = []

class FirstSeenRequest(BaseModel):   # ADR-087: when each node and link first appears in the window
    filter: EventFilter
class FirstSeenResult(BaseModel):
    nodes: dict[NodeId, datetime] = {}
    edges: dict[EdgeId, datetime] = {}

class EventListRequest(BaseModel):   # ADR-089: the events themselves, paged
    filter: EventFilter
    offset: int = 0                  # >= 0
    limit: int = 50                  # 1 to 200
class EventListResult(BaseModel):
    total: int                       # how many match, so a page never passes for the whole
    events: list[EventRecord] = []
```

**`properties.site_cell` — an incident geocoded into a site-grid cell (owner rulings R9, R10).**
The grid route calls `AnalyticsPort.geocode_events` at draw time, and each event
whose point a cell's polygon covers carries `site_cell` = the cell `Location`'s node id. For a
`PRESENT_AT` incident, the graph also gains a `PRESENT_AT` edge from the incident's subject to
that cell, carrying the incident's own handling. No ontology change: `PRESENT_AT` already runs
`Person|Device|Vehicle → Location`, and event `properties` are undeclared by design.
`08_ACCEPTANCE_SCENARIOS.md`'s A1 note has the full contract.

**A site plan's marking, and what its grid writes (ADR-010 Amendment 2).** A site record
(`services/api/sites.py`) carries `marking`, one classification of the handling scheme, given at
upload and never changed; the store holds it in its own `WHERE` (`03_CONDUIT_MIDDLEWARE.md` §3.9).
The grid is the plan again (its cells give the grid's shape, their polygons its footprint, their
`site_ref` and sources the site's id), so:
- each cell `Location` and its polygon's `GeometryRecord` are marked at the higher of the site's
  marking and the site-grid recipe's own (where the scheme does not define the recipe's word, at
  the site's), from their first write; their handling code and units are the recipe's, as before;
- a cell's polygon of a site marked above the recipe's own has a `geometry_ref` that no other
  site's polygon can have, so it never shares a row of the partition with another site's;
- `GeocodeRequest.at_least` names a classification: only an event marked at or above it is
  geocoded. The condition is in `geocode_events`' own query, in every adapter. The grid route
  asks for its cells' marking. An event below it is not returned, written or cleared, and gains no
  `PRESENT_AT` edge: `site_cell` is read at the event's marking, so on a lower event it would give
  a hidden cell's id, and a bucket for it, to a reader who cannot see the cell (rule 3).

**`GeometryRecord`** — the analytics store's geometry reference partition, §7.1's
`geometry_ref`/`grid_ref` Knowledge Adapters produce the reference a `Location` node points at:

**Owner ruling R9, 28 September 2026 — a site-grid cell is a `POLYGON` here**, not the `POINT` at
its centroid that the grid route writes today. The cell keeps its `Location` identity, its
`geometry_ref` moves to the polygon, and the centroid becomes a derived value. Point-in-cell
containment is one `AnalyticsPort` method (DuckDB adapter, held to by the conformance suite).
`08_ACCEPTANCE_SCENARIOS.md`'s A1 note has the full ruling.

```python
class GeometryKind(StrEnum):
    POINT = "point"
    POLYGON = "polygon"              # a jurisdiction/boundary with no single point

class GeometryRecord(BaseModel):
    geometry_ref: str
    version: int                     # the reference partition's own version, not per-investigation
    kind: GeometryKind = GeometryKind.POINT
    lon: float | None = None         # -180..180, WGS84 — POINT only
    lat: float | None = None         # -90..90, WGS84 — POINT only
    source_crs: str | None = None
    source_x: float | None = None    # retained original, never discarded — POINT only
    source_y: float | None = None
    geometry_wkb: bytes | None = None  # POLYGON only
    handling: Handling
```

No `investigation_scope` here, unlike `EventRecord` — reference data is versioned as a whole
rather than scoped per investigation (`version` above), not per document. `handling` **is** carried
per row: a site's own control-point/grid geometry is exactly as sensitive as the `Location`
entities it backs, so it gets the same per-row access-control discipline `EventRecord` already has,
via the same `AccessFilter`. This partition's versioning/access-controlled read path
(`AnalyticsPort.get_geometry`/`get_geometries`/`list_boundaries`) and polygon storage (`kind`/
`geometry_wkb`) are both shipped.

```python
class HistogramBucketing(StrEnum):
    FIXED_INTERVAL = "fixed_interval"
    WEEKDAY_HOUR = "weekday_hour"
    CATEGORICAL = "categorical"       # buckets by an EventRecord/properties field

class HistogramRequest(BaseModel):
    filter: EventFilter
    bucketing: HistogramBucketing = HistogramBucketing.FIXED_INTERVAL
    interval_seconds: int | None = None   # required for FIXED_INTERVAL
    field: str | None = None              # required for CATEGORICAL

class HistogramBucket(BaseModel):
    start: datetime | None = None     # fixed_interval
    end: datetime | None = None       # fixed_interval
    weekday: int | None = None        # weekday_hour — 0 = Monday
    hour: int | None = None           # weekday_hour
    label: str | None = None          # categorical
    count: int

class Histogram(BaseModel):
    bucketing: HistogramBucketing
    buckets: list[HistogramBucket]
    total: int
```

```python
class GeoBinRequest(BaseModel):
    filter: EventFilter
    precision: int                    # 1..12 — higher is finer

class GeoBin(BaseModel):
    cell_id: str
    centroid_lon: float
    centroid_lat: float
    count: int
```

**`geo_bins` is not a geohash.** No base-32 cell-id encoding, and bins are equal-*area* via a
sinusoidal projection (`x = lon / cos(lat)`, gridded uniformly), not equal-*degree* — a degree of
longitude at 55°N is about 57% the width, on the ground, of one at the equator, so an
equal-degree grid gives the UK materially narrower bins than the US at the same precision and a
cross-region density comparison reads wrong. Each row's own latitude sets its longitude bin
width; there is no single global one.

```python
# Who was near, and seen together (0.7.5 piece 6; the owner's rulings R30 and R33, 3 December 2026)
class BoundaryCorner(BaseModel):
    lat: float                        # WGS84, as the map's typed form takes a corner
    lon: float

class NearIncidentsRequest(BaseModel):
    incidents: EventFilter            # each event admitted is one incident, at its occurred_at
    sightings: EventFilter            # each event admitted with a position is one read; its
                                      # source end is the subject ("present at", vehicle to camera)
    boundary: list[BoundaryCorner]    # 3..500 corners; a read inside or on the edge counts; a
                                      # closing or doubled corner is dropped, three different
                                      # corners must remain; one across the 180th meridian refused
    tolerance_minutes: int = 15       # 1..1440, the person's (R33)
    min_incidents: int = 1            # "more than once" is 2: asked of the store, never the page
    offset: int = 0
    limit: int = 50                   # 1..200
    # both filters name one case

class NearMatch(BaseModel):
    incident_event_id: str
    incident_node_id: NodeId          # the incident event's source end
    incident_at: datetime
    read_at: datetime                 # the subject's read nearest in time (the earlier on a tie)
    lat: float
    lon: float

class NearSubject(BaseModel):
    node_id: NodeId
    incidents: int                    # distinct incidents it was read near
    days: int                         # the UTC dates those incidents fell on
    matches: list[NearMatch]          # one per incident, in incident time order

class NearIncidentsResult(BaseModel):
    state: Literal["inferred"] = "inferred"
    tolerance_minutes: int            # the one used, echoed for the page to show
    incidents: int                    # the incidents the reader may see
    total: int                        # subjects near at least min_incidents
    subjects: list[NearSubject]       # most incidents, then most days, then node_id

class SeenTogetherRequest(BaseModel):
    sightings: EventFilter            # node_ids empty: the subjects are named below
    subjects: list[NodeId]            # exactly two, different
    tolerance_minutes: int = 15
    offset: int = 0
    limit: int = 50

class TogetherSighting(BaseModel):
    first_at: datetime
    second_at: datetime
    lat: float                        # the first subject's read position; no camera id is sent
    lon: float

class SeenTogetherResult(BaseModel):
    state: Literal["inferred"] = "inferred"
    tolerance_minutes: int
    subjects: list[NodeId]
    total: int
    together: list[TogetherSighting]  # earliest first
```

**Near is inferred and read as the reader.** A subject is near an incident when one of its reads
lies inside the boundary or on its edge, within the tolerance of the incident's time, before or
after, ends included; "seen together" is two reads at the same target (the camera) within the
tolerance of each other. `AnalyticsPort.near_incidents` and `seen_together` read the incidents and
the reads through the adapter's own event filter and access predicate, so a read or an incident the
reader may not see is never matched, counted or used to rank, and the answer equals the one over a
store without it. The exact shape, the pairing and the ranking are one module both adapters share
(`adapters/analytics_duckdb/proximity.py`). Past 10,000 incidents or 200,000 reads the reader may
see, or 100,000 pairs seen together, `ProximityLimitExceeded`: refused, never cut, a 409 whose
`options` are only those that would answer it (seen together has no boundary and no incidents). A vehicle, person,
camera or incident item hidden as an item, reached through a read or an incident the reader may see, is
never matched, counted, timed, paired or counted toward the bound: each read and each incident is read
only if the reader may read its own marking and both its ends' (security fix A1, ADR-010 Amendment 3),
and an end whose marking is not known is read by no one. Tests:
`tests/conformance/analytics_port/test_suite_proximity.py` and `test_route_proximity.py` (its hidden-end
cases asked of the routes as they ship), over both adapters.

**On since A1** (the owner's ruling R47, 3 December 2026). The routes answered 501 `not_available_yet`
until security fix A1 landed; A1 turned them on (S2) in the change that holds the hidden-end cases
above. `ProximityNotAvailableBody` stays in the schemas, answered by no route, until the page that may
name it (batch 7) has landed; it is then removed.

```python
class BaselineRequest(BaseModel):
    filter: EventFilter
    baseline_window: Interval
    comparison_window: Interval
    bucketing: HistogramBucketing = HistogramBucketing.FIXED_INTERVAL
    interval_seconds: int | None = None
    field: str | None = None

class BaselineResult(BaseModel):
    baseline_count: int
    comparison_count: int
    baseline_rate_per_bucket: float
    comparison_rate_per_bucket: float
    ratio: float | None               # null when baseline_count is 0 — never divide to guess

class CrossFilterDimension(BaseModel):
    name: str
    bucketing: HistogramBucketing
    interval_seconds: int | None = None
    field: str | None = None

class CrossFilterRequest(BaseModel):
    filter: EventFilter
    dimensions: list[CrossFilterDimension]   # at least one
```

`cross_filter` runs every dimension against the same `EventFilter`, so the timeline, the map and
the histogram panel restrict in lockstep (`08_ACCEPTANCE_SCENARIOS.md` A3) — one request, one
compiled access predicate, rather than one call per panel that could disagree with itself under
concurrent writes.

## 10. `ComputePort` request and response shapes

`packages/schemas/compute.py` is the source of truth, ahead of any adapter (standing rule 1).
Graph algorithms: centrality, community detection, the Clique Metric, temporal
motifs (`00_ARCHITECTURE.md` §2.3).

```python
CentralityMetric = Literal[
    "degree", "weighted_degree", "betweenness", "eigenvector", "pagerank", "clustering_coefficient",
]

class CentralityRequest(BaseModel):
    subgraph: Subgraph
    metric: CentralityMetric

class CommunityRequest(BaseModel):
    subgraph: Subgraph                # Louvain, connected-components split — ADR-029:
                                       # Leiden is unavailable on either compute tier

class CliqueMetricRequest(BaseModel):
    subgraph: Subgraph
    k_min: int = 4                    # §6.2's own defaults, deployment-overridable like the
    k_max: int = 30                   # edge-weight formula's α/β/γ, never hardcoded

MotifType = Literal["convoy", "relay", "burst"]

class MotifRequest(BaseModel):
    subgraph: Subgraph
    motif_type: MotifType
    distance_tolerance: float | None = None       # named from 02_GLASS_FRONTEND.md's own
    time_tolerance_seconds: float | None = None   # Convoy analysis line

class MotifMatch(BaseModel):
    motif_type: MotifType
    node_ids: list[NodeId]
    interval: Interval | None = None

# ADR-109 phase C: cumulative ownership (`ComputePort.ownership`).
class OwnershipLink(BaseModel):
    id: EdgeId
    source: NodeId                    # the owner
    target: NodeId                    # the owned
    kind: Literal["owns", "controls"]
    percent: float | None = None      # 0–100; None when the record states none

class OwnershipRequest(BaseModel):
    target: NodeId
    nodes: list[StructureNode]        # each party's type: a Person is told apart
    links: list[OwnershipLink]
    threshold: float = 25.0           # a natural person at or above it is a beneficial owner
    max_depth: int = 10               # a longer chain is refused (OwnershipTooComplex), never cut

class OwnershipPath(BaseModel):       # one chain, owner first
    link_ids: list[EdgeId]
    kind: Literal["ownership", "unknown", "control"]
    share: float | None = None        # product of the percentages, for `ownership` only

class OwnerTrace(BaseModel):
    node_id: NodeId
    node_type: str
    cumulative_percent: float         # sum of the known shares — a lower bound if share_unknown
    share_unknown: bool = False
    controls: bool = False
    paths: list[OwnershipPath]
    beneficial_owner: bool = False    # Person, and at/over the threshold or holding control
    possible_beneficial_owner: bool = False   # Person, under it, with a share partly unknown

class OwnershipTrace(BaseModel):
    target: NodeId
    threshold: float
    owners: list[OwnerTrace]          # largest known share first, ties by id
    cycles: list[list[NodeId]]        # each circle of cross-holdings, traced once, flagged
```

```python
# ADR-109 phase E: risk propagation (`ComputePort.propagate`).
class PropagationRequest(BaseModel):
    target: NodeId
    nodes: list[StructureNode]
    edges: list[StructureEdge]        # undirected for distance
    seeds: dict[NodeId, float]        # each alerted entity's weight (its alerts)
    max_hops: int = 2
    decay: float = 0.5

class PropagationContribution(BaseModel):
    node_id: NodeId; hops: int; seed: float; contribution: float   # seed × decay^hops

class PropagationResult(BaseModel):
    target: NodeId; score: float
    contributions: list[PropagationContribution]   # largest first; summed in that order
```

Each seed counts once, at its shortest distance; the decay factor is built by repeated
multiplication and the contributions summed in sorted order, so both tiers agree exactly.

**Ownership's semantics (ADR-109 ruling 9).** Every *simple* chain of links reaching the target is
counted (a party is never revisited, so a circle is traced once); a chain's share is the product of
its percentages, an owner's the sum over its chains, computed in one fixed order on both tiers so
they agree exactly (the suite's cross-tier case). A link stating no percentage makes its chain's
share **unknown** — never assumed to be 100% or 0%; a chain through `controls` confers **control,
not a share**. The caller (`services/api/ownership.py`) reads the structure through
`GraphPort.expand` as the reader — one layer past `max_depth`, so a longer chain reaches the port
and is refused whole — and that access-filtered read is what the reader's trace rests on
(`tests/ingest/test_ownership.py`: a hidden owner leaves the trace as if absent).

**No `Principal` on any `ComputePort` method, deliberately — unlike `GraphPort`/`AnalyticsPort`,
which carry one everywhere.** Every population-carrying request above embeds `Subgraph` — the same
type `GraphPort.expand`/`match` already return, already access-filtered — rather than an implicit
"compute over the whole graph." This is not an oversight in `00_ARCHITECTURE.md` §2.3's own
illustrative sketch (which never had one either); it is the same shape `services/resolve/
projection.py`'s `compute_clusters` already uses successfully: a pure function over whatever
population it is handed, correct because its caller fetches through an access-filtered path first,
never because the function checks anything itself. The alternative — threading a `Principal`
through every tier — would need a browser Web Worker with no server-side session, an in-process
`rustworkx` call with no store handle, and a Spark/Vault batch job to each independently compile an
access predicate, which only `GraphPort` adapters do today and which Tier 1/2 cannot do at all:
they never hold a store connection, so a `Subgraph` is structurally the only population they can
ever reach.

**What this makes true by construction, and what it does not.** A `ComputePort` adapter cannot leak
a node it was never given — `tests/conformance/compute_port/test_suite.py`'s
`test_centrality_never_returns_a_node_outside_the_requested_subgraph` proves this structurally,
for every registered tier. It does **not** prove that a real caller always assembles that
`Subgraph` through an access-filtered fetch first — the same residual `compute_clusters` has, which
`tests/resolve/test_projection_access_control.py` closes for it directly (real `GraphPort` adapter,
two principals, one hidden node, fed into the pure function). `ComputePort`'s own first real caller
(the metrics panel) owes the equivalent test the moment it exists — named here so
it is not assumed to happen automatically once the route is built.

**`temporal_motifs` is real as a type, not as a claimed capability.** `MotifRequest`/`MotifMatch`
exist because `_pending_port_placeholders.py`'s retirement needed real content for every one of
`ComputePort`'s five names, not because any commitment has claimed the convoy/relay/burst
algorithms themselves — only "Degree, betweenness, eigenvector, clustering coefficient, Louvain,
Clique Metric" were ever committed to. Recorded as a known gap from the outset, not discovered
only at the exit gate.

## 11. Watches: hotlists, monitors and alerts

A hotlist watches a value, matched exactly, by its start, by containing it or by a pattern (R53, ADR-038 Amendment 1); a
monitor watches a saved pattern (§8.3); both produce alerts when new data matches.

```python
WatchStatus = Literal["active", "stopped"]

class Hotlist(BaseModel):
    id: str
    identifier: str                # a normalised value string — the same shape
                                    # Endpoint's own identifiers use, not a node id
    owner_id: str
    review_date: date
    status: WatchStatus = "active"
    created_at: datetime
    dataset_id: str | None = None   # ADR-099 Amendment 3: the first dataset of the case it was made in
    match: Literal["exact", "starts_with", "contains", "pattern"] = "exact"   # ADR-038 Amendment 1 (R53)
    look_in: str = "any"            # any identifier, or one kind of item by the domain model's name

class Monitor(BaseModel):
    id: str
    pattern_id: str                 # references a SavedPattern; never copies its definition
    owner_id: str
    status: WatchStatus = "active"
    created_at: datetime
    dataset_id: str | None = None   # its saved pattern's dataset (ADR-099 Amendment 4 decision 1)
```

**A watch belongs to a dataset (ADR-099 Amendments 3 and 4).** A hotlist belongs to the first dataset
of the case it was made in, a monitor to its saved pattern's; each is listed only in cases reading
that dataset and raises an alert only on data of it. A hotlist's match in another dataset writes
nothing at all, not even the `notify` stub below: the stub would say that something matched there.
A watch made before Amendment 3 has no dataset and stays readable in every case of its owner
(Amendment 5).

A `Hotlist` is deliberately bare: an identifier, an owner, a review date, no handling ceiling — an
analyst can hotlist a bare phone number read off a warrant before it resolves to anything they can
see. A `Monitor` references a `SavedPattern` by `pattern_id` and never copies its own definition,
so an edited-then-resaved pattern is evaluated as it now reads, not as it read when the monitor was
turned on; its query is resolved fresh against the owner's own access on every evaluation, never
cached. `owner_id` on `Monitor` is redundant with the referenced `SavedPattern.owner_id` (a monitor
cannot be turned on for a pattern its own creator does not own) but stored directly so a monitor
row is self-describing without a join for the common "list my own monitors" case.

**`status` surfaces a stopped watch, rather than a silent skip with no visible state change.** Both
row types stop being evaluated once their owner becomes unresolvable (the same failure mode); a
stopped watch is shown as stopped in the monitor list or the alert inbox, not simply absent from
future results with nothing explaining why.

```python
class AlertMode(StrEnum):
    FULL = "full"           # referents re-checked against the reading principal at read time
    NOTIFY_STUB = "notify_stub"   # the triggering referent was outside the recipient's access
                                   # at write time; carries no referent of any kind

class AlertCitation(BaseModel):     # ADR-146 Amendment 7: one thing an alert cites that a reader
    words: str                      # is cleared for or not, apart from the rest of it (a screening
    node_ids: list[NodeId]          # match on one list: the listed party and its SAME_AS); shown
    edge_ids: list[EdgeId]          # only to a reader who may read every node and link it names
    # The owner's ruling of 12 November 2026 (~15:30): each citation is decided on its own, by a
    # closer who may read it; the alert closes once every citation is closed.
    status: Literal["open", "closing", "closed"] = "open"
    disposition: AlertDisposition | None = None
    disposition_reason: str | None = None
    decided_by: str | None = None
    decided_at: datetime | None = None
    close_proposed_by: str | None = None

class Alert(BaseModel):
    id: str
    rule_id: str                    # the Hotlist or Monitor that fired
    owner_id: str
    mode: AlertMode
    referent_node_ids: list[NodeId] = []
    investigation_id: str | None = None
    created_at: datetime
    dataset_id: str | None = None   # the dataset of the watch that raised it (ADR-099 Amendment 3)
    # ADR-109: a typology rule's alert carries what makes it explainable, and its triage.
    typology: str | None = None
    words: str | None = None
    edge_ids: list[EdgeId] = []
    event_ids: list[str] = []       # each transaction cited (an analytics event)
    window: Interval | None = None
    trigger: RuleTrigger | None = None
    alert_node_id: NodeId | None = None   # the `Alert` graph node; None where withheld
    status: AlertStatus = "open"    # open | claimed | closed
    assignee: str | None = None
    disposition: AlertDisposition | None = None   # true_positive | false_positive
    disposition_reason: str | None = None
    decided_by: str | None = None
    decided_at: datetime | None = None
    citations: list[AlertCitation] = []   # ADR-146 Amendment 7; empty for every alert but a screening match
```

An `Alert` stores references to evidence, never copies — access is re-checked at read time against
`referent_node_ids`, not trusted from whatever was true when the row was written. A `NOTIFY_STUB`
row never carries a referent at all: the triggering match was outside the recipient's own access
when it fired, so nothing about it — not even the identifier that matched — is disclosed to a
principal who could not see it anyway. An alert with `citations` (a screening match on more than one list,
ADR-146 Amendment 7) is shown to a reader who may read everything it rests on outside them and at least
one of them. Each citation is shown only to a reader who may read every node and link it names. A hidden
one is left out of what is served (its words, its ids, and how many there are), so the alert never says
which lists, or how many, the reader cannot see (rule 3). The stored words name no list. A close decides
only the citations its closer may read, and the alert is shown to each reader as their citations stand:
closed when every one they may read is closed, open on one still open (`alerts.served_triage`). `investigation_id` is a best-effort audit-shaped hint, not
an access-control scope, threaded from whichever producer route was investigation-scoped at the
point the triggering write happened; `None` for a producer with no single investigation in scope
(a corpus-wide resolution trigger, say). Jumping from an alert makes a case of its own, never one
made from the case in this field (ADR-144 Amendment 1), and carries no link to it (Amendment 2). An alert's
entities are read as the case it arose in reads, and one with no case reads nothing of them
(ADR-099 Amendment 1 decision 4). The case a jump opens reads the alert's dataset, else what the
alert's case reads, else a dataset of its own (Amendment 4 decision 3).

### 11.1 Typology rules, held rows and the alert queue (ADR-109)

```python
class StructuringParams(BaseModel):     # typology "structuring"
    threshold: float; window_days: int; minimum_count: int
class RapidMovementParams(BaseModel):   # typology "rapid_movement"
    within_hours: float; keep_fraction: float
class CircularFlowParams(BaseModel):    # typology "circular_flow"
    max_hops: int; window_days: int

class TypologyRuleInput(BaseModel):     # what a case Author deploys (ruling 4)
    name: str
    params: StructuringParams | RapidMovementParams | CircularFlowParams   # by `typology`
    trigger: Literal["pre_commit", "post_commit"] = "post_commit"
    budget_ms: int = 5000               # a pre-commit rule over budget holds its rows

class TypologyRule(TypologyRuleInput):
    id: str; investigation_id: str; owner_id: str
    status: Literal["pending", "active", "retired"] = "active"   # pending: ADR-133 decision 7
    created_at: datetime; retired_at: datetime | None = None; dataset_id: str | None = None
    version: int = 1                    # ADR-133 stage (d): each change is a RuleVersion (§11.1a)
    pending_action: Literal["deploy", "change", "retire"] | None = None   # waiting for a second person
    pending_by: str | None = None; pending_version: int | None = None

class HeldRow(BaseModel):               # a row a failing pre-commit rule could not judge
    id: str; investigation_id: str; recipe_id: str; recipe_version: int; load_id: str
    source: str; row_index: int; row: dict[str, str]   # as read, with its original number
    rule_id: str; reason: str; handling: Handling      # the marking the recipe would give it
    status: Literal["held", "released", "rejected"] = "held"
    held_at: datetime; decided_by: str | None; decided_at: datetime | None
    decision_reason: str | None; dataset_id: str | None

class HeldRowDecision(BaseModel):       # enumerated ids, never a filter
    ids: list[str]; reason: str | None = None

class RuleAuditEntry(BaseModel):
    recorded_at: datetime; principal_id: str; action: str
    detail: dict[str, Any]; result_cardinality: int
class RuleAuditPage(BaseModel):
    entries: list[RuleAuditEntry]; total: int   # of what the reader may see

class QueuedAlert(BaseModel):           # one row of the case team's queue
    alert: Alert; summary: str          # entities named as the reader sees them
class ExplainedTransaction(BaseModel):
    event_id: str; edge_id: EdgeId; source_id: NodeId; target_id: NodeId
    occurred_at: datetime; amount: float | None
class AlertExplanation(BaseModel):      # what fired it, all visible to the reader or not shown
    alert: Alert; summary: str; nodes: list[Node]; edges: list[Edge]
    transactions: list[ExplainedTransaction]
    graph_withheld: AlertGraphWithheld | None = None   # the owner's ruling of 9 December 2026: set for
                                        # a reader without `investigate`, who is given the alert, its
                                        # rule and these counts, with `nodes`, `edges` and
                                        # `transactions` empty and the alert's own references, words,
                                        # citations, window, `fired_on` and `hotlist` cleared
                                        # (`alert_queue.without_its_graph`); None for a holder of
                                        # `investigate`, who is given the lists
class AlertGraphWithheld(BaseModel):    # what an alert rests on, as counts alone (explain_alert and
    entities: int                       # GET /v1/alerts/{id}); each is the length of the list the
    links: int                          # same explanation gives a holder of `investigate`, read as
    transactions: int                   # this reader, so nothing hidden from them is counted
                                        # (rule 3): entities without the alert's own node, links
                                        # (its `edges`), transactions (its `transactions`)
class AlertAtAddress(BaseModel):        # ADR-146 decision 6: GET /v1/alerts/{id}, an alert at its own address
    investigation_id: str               # the case it is worked in; the reader is scoped to it
    explanation: AlertExplanation       # as explain_alert gives it there; an alert the reader may
                                        # not see is 404, exactly as a missing one (rule 3)
class AlertQueueCounts(BaseModel):      # ADR-146 Amendment 2 point 3: GET …/alert-queue/counts, the queue
    open: int; claimed: int; closing: int   # as counts alone, for a reader of it R&M is not offered to;
                                        # counted as the queue is, so hidden evidence is not counted
class AlertDispositionInput(BaseModel):
    disposition: Literal["true_positive", "false_positive"]; reason: str   # required

# ADR-109 phase F: the KYC gate's typologies (judged over the customers a load creates).
class KycScreeningParams(BaseModel):    # typology "kyc_screening"
    min_score: float = 0.9; screen_owners: bool = True; owner_threshold: float = 25.0
class SharedAttributesParams(BaseModel):  # typology "shared_attributes"
    min_others: int = 3; kinds: list[Literal["msisdn", "email", "ip", "handle"]]
class DocumentVerificationParams(BaseModel):  # typology "document_verification"
    pass
# ADR-109 phase D: the no-code typology builder — a pattern drawn and saved in the query builder.
class PatternRuleParams(BaseModel):     # typology "pattern"; runs after commit only
    pattern_id: str                     # a SavedPattern the deployer owns, read afresh each time
    max_matches: int = 200              # a larger match is refused, never alerted on in part
# ADR-133 decision 2, stage (c): the AML templates' typologies. Each raises medium severity; the
# last two run after commit only, whatever the rule asks (Amendment 3, as built 5).
class HighRiskJurisdictionParams(BaseModel):  # typology "high_risk_jurisdiction"
    jurisdictions: list[str]            # 1..250 ISO 3166-1 alpha-2 codes, the Author's own list,
                                        # upper-cased and de-duplicated; an account's jurisdiction
                                        # is its IBAN's country code (ISO 13616)
class LargeCashParams(BaseModel):       # typology "large_cash": a cash movement at or over it
    threshold: float                    # > 0
    cash_types: list[Literal["CASH_IN", "CASH_OUT"]] = ["CASH_IN", "CASH_OUT"]
class DormantReactivatedParams(BaseModel):  # typology "dormant_reactivated"
    dormant_days: int = 180             # 30..3650 days without a movement; no movement before is
                                        # a new account, not a dormant one
class VelocityRiseParams(BaseModel):    # typology "velocity_rise"
    recent_days: int = 7                # 1..90
    baseline_days: int = 90             # 7..366, the days before the recent ones
    factor: float = 3.0                 # > 1, ≤ 100: the recent daily rate over the baseline's
    min_recent: int = 5                 # movements at least, in the recent days
    measure: Literal["count", "amount"] = "count"   # an account with no baseline is not judged

class KycDocument(BaseModel):
    node_id: NodeId; title: str | None; document_kind: str | None; expires_on: date | None
    state: Literal["valid", "expired", "fraudulent"]
class RiskFactor(BaseModel):
    factor: str; weight: int; words: str
class KycStatus(BaseModel):             # computed at each read, as the reader; never stored
    node_id: NodeId; name: str; status: Literal["verified", "unverified"]
    documents: list[KycDocument]; risk_score: int; risk_band: Literal["low", "medium", "high"]
    factors: list[RiskFactor]; assessed_on: date
```

```python
class RiskContribution(BaseModel):      # ADR-109 phase E
    node_id: NodeId; name: str; hops: int; alert_ids: list[str]; summaries: list[str]
    contribution: float
class NeighbourhoodRisk(BaseModel):     # computed at read, as the reader; never stored
    node_id: NodeId; score: float; max_hops: int; decay: float; window_days: int; as_of: date
    contributions: list[RiskContribution]
```

**KYC (ontology v16; the addendum's Components 6 and 7).** A customer — a `Person` or an
`Organisation` — is verified while at least one Document it is `VERIFIED_BY` is valid: not marked
`fraudulent`, not past `expires_on`. That is computed at each read, never stored, so a document's
lapse or fraud mark downgrades the customer the moment it applies. A screening-list match writes the
listed party (asserted, carrying `listing` and `list_name`) and a scored `SAME_AS` from the customer
(or its beneficial owner) to it — `inferred` (rule 5), never a merge (rule 6). The baseline risk is
the sum of weighted factors (`services/api/kyc_risk_factors.yaml`: country, industry, a listed
match, a listed beneficial owner, a shared contact detail, an unverified status), each named.

A rule's parameters are a closed set per typology (rule 8). A typology reads money movements from
the analytics store's `TRANSACTED` events — one per transaction, since same-pair links merge in the
graph — with the access step in the query; one transaction loaded twice is read once. A rule
evaluates as its deployer (ADR-036); its alerts are the case team's (ADR-109 ruling 3), each shown
only to a reader who can see all of it. A true positive confirms the alert's `Alert` node
(asserted, rule 5); a false positive leaves it `inferred`. `03_CONDUIT_MIDDLEWARE.md` §3.8a has the
routes and the trigger points; the tests that pin each invariant are named in ADR-109's amendments.

### 11.1a Monitoring, stage (d): schedules, checks on load, maker–checker (ADR-133)

```python
# packages/schemas/sentences.py — a sentence may run on a schedule instead of as data loads.
class RuleSchedule(BaseModel):          # sentence.runs == "schedule"; never a whole-deployment rule
    every: Literal["daily", "weekly"] = "daily"; hour: int = 6   # whole hours, Europe/London
    weekday: int | None = None          # 1 (Monday) to 7; a weekly schedule names one, a daily none

# packages/schemas/monitoring.py
class RuleVersion(BaseModel):           # one change to one rule, kept whole (decision 7)
    rule_id: str; version: int; action: Literal["deploy", "change", "retire"]
    name: str; params: TypologyParams; trigger: RuleTrigger; budget_ms: int
    proposed_by: str; proposed_at: datetime
    status: Literal["pending", "approved", "rejected", "applied"]   # applied: needed no approval
    decided_by: str | None; decided_at: datetime | None; words: str | None   # a rejection's reason
    proposed_by_name: str | None; decided_by_name: str | None      # resolved when read (ADR-106)
class RuleChangeRejection(BaseModel):   # rejecting, or withdrawing, a waiting change
    reason: str
class RuleRun(BaseModel):               # one scheduled slot of one rule
    id: str; rule_id: str; rule_version: int; slot: datetime; ran_at: datetime
    run_as: str                         # the rule's author, resolved afresh — never the system
    outcome: Literal["ran", "refused", "missed", "failed"]; alerts: int; words: str
class RuleScheduleView(BaseModel):      # the schedule in words, its next run, or why it will not run
    rule_id: str; schedule: str; state: Literal["scheduled", "stopped", "waiting_for_approval"]
    words: str | None; next_run: datetime | None; runs: list[RuleRun]
class ListSchedule(BaseModel):          # a screening list's refresh schedule (Amendment 3 item 4)
    every: Literal["daily", "weekly"] = "daily"; hour: int = 5; weekday: int | None = None
class ListScheduleInput(BaseModel):     # `None` stops it
    schedule: ListSchedule | None = None
class LoadCheck(BaseModel):             # a rule attached to a pipeline, by id; never a rule itself
    rule_id: str; on_hit: Literal["alert", "hold"] = "alert"   # hold: before commit only
class LoadChecksInput(BaseModel):       # the pipeline's checks, replaced whole
    checks: list[LoadCheck]
class LoadCheckRule(BaseModel):         # a load-time rule the engineer may attach
    rule_id: str; name: str; words: str; scope: Literal["this_case", "deployment"]
    trigger: RuleTrigger; severity: AlertSeverity; status: Literal["pending", "active"]
    can_hold: bool; always_applies: bool; authors_on_hit: Literal["alert", "hold"]
class LoadChecksView(BaseModel):        # chosen: false until an engineer has chosen
    recipe_id: str; chosen: bool; checks: list[LoadCheck]; available: list[LoadCheckRule]
    set_by: str | None; set_at: datetime | None
class WouldRaise(BaseModel):            # an alert Verify's sample would raise, writing nothing
    rule_id: str; rule_name: str; severity: AlertSeverity; on_hit: Literal["alert", "hold"]
    entity_id: str; entity_type: str; entity_name: str   # as the person verifying reads it
class CheckNotJudged(BaseModel):        # a check a dry run cannot judge, and why
    rule_id: str; rule_name: str; why: str
```

**Maker–checker (decision 7).** A whole-deployment rule is `pending` until a second person with the
right approves its deployment; a change to it, or its retirement, waits as a pending `RuleVersion`
while the rule runs as it stood. The person who proposed a change can never approve it. A case
rule's change applies at once. Every change to every rule is kept, with who proposed it and who
decided it, and a changed rule runs as the person who wrote the new version (ADR-036). An `Alert`
gains `status: "closing"` and `close_proposed_by`/`close_proposed_at`: closing a high-severity alert a
second person may read is proposed, then approved by another member; the alert keeps who proposed it
beside who decided it. An alert its owner alone may read has no second reader, and its owner closes it.

**A scheduled rule** runs each slot as its author resolved afresh, over the last day or week of
stored data, as the author may see it (rule 3); a refused slot is said in words, and three in a row
stop the schedule until the rule changes. **Checks on load** are kept per pipeline (by recipe id);
until chosen, every case rule judges a pipeline's loads. A whole-deployment rule and a rule just for
its author judge every load whatever a pipeline chose. The tests that pin each invariant:
`tests/services/api/test_rule_maker_checker_store.py`, `test_rule_maker_checker_routes.py`,
`test_alert_close_approval.py`, `test_rule_schedule.py`, `test_list_refresh_schedule.py` and
`test_load_checks.py`.

### 11.2 A case's report (ADR-111)

The Reports view and the dashboards' feed (`/v1/investigations/{investigation_id}/reports` and
`…/reports/feed`) are both one `ReportFigures`, from one computation, so they cannot disagree.

```python
class ReportCount(BaseModel):         # a fixed label and a count, never free text
    label: str; value: int
class WeekCount(BaseModel):           # alerts raised in one Monday-to-Sunday week, by typology
    week_start: date; typology: str; count: int
class OutcomeCount(BaseModel):        # where one typology's alerts of the period stand
    typology: str; open: int; claimed: int; true_positive: int; false_positive: int
class HeldFigures(BaseModel):         # held rows by what became of them; Editors and above only
    held: int; released: int; rejected: int
class KycFigures(BaseModel):          # customers by KYC status and risk band
    customers: int; verified: int; unverified: int; by_band: list[ReportCount]
class PoleTypeCount(BaseModel):       # one entity type's records, for the reader (ADR-126)
    entity_type: str; count: int
class PoleClassCount(BaseModel):      # one POLE class: its total and its types, largest first
    pole_class: PoleClass; total: int; types: list[PoleTypeCount]
class PoleFigures(BaseModel):         # the case's records by POLE class, before resolution
    classes: list[PoleClassCount]     # always five: person, object, location, event, organisation
    other: list[PoleTypeCount]        # stored types the current ontology does not know
    links: int                        # links of every type that is not `system`
    counted_at: datetime              # when the kept Explore counts were computed
class LabelledWeekCount(BaseModel):   # ADR-134 decision 2: a count in one week, under a fixed label
    week_start: date
    label: str                        # a rule group (`typology`, `hotlists`, `monitors`), an
                                      # outcome, or `hotlists` for matches; never a rule's own name
    typology: str = ""                # the typology, for the `typology` group alone
    count: int                        # ≥ 0
class MonitoringFigures(BaseModel):   # ADR-134 decision 2: every kind of alert the one queue holds
    raised_by_rule: list[LabelledWeekCount]       # for the reader, counted as them
    closed_by_outcome: list[LabelledWeekCount]
    time_to_close: list[ReportCount]  # alerts closed in the period, in the `open_by_age` bands
    hotlist_matches: list[LabelledWeekCount]
    open_by_source: list[AgeCount]    # ADR-146 decision 9: the Alerts panel's open (open, claimed,
                                      # closing) by rule group and age band
    team: list[TeamCount]             # ADR-145 Am. 4 decision 9: the Alert monitoring board's team view
AgeBand = Literal["under a day", "1 to 7 days", "7 to 30 days", "over 30 days"]  # closed: the feed
class AgeCount(BaseModel):            #   carries no other words in its place
    label: str; typology: str = ""    # as LabelledWeekCount's
    age: AgeBand; count: int
class TeamCount(BaseModel):           # one rule group, counted as the reader
    label: str; typology: str = ""
    unassigned: int; mine: int        # in the queue with no one on it; claimed by the reader
    older_than_week: int              # in the queue, raised more than seven days ago
    closed: int; not_of_interest: int # closed in the period; of which False positive or No further action
class DrawingFigures(BaseModel):      # ADR-145 Am. 4 decision 8: drawn, promoted, awaiting review,
    drawn: int; promoted: int         #   withdrawn — served once promotions exist (L3.4)
    awaiting_review: int; withdrawn: int
class ReportFigures(BaseModel):
    period_weeks: int                 # 1..52
    as_of: date; generated_at: datetime
    alerts_total: int
    alerts_by_week: list[WeekCount]; open_by_age: list[ReportCount]
    outcomes: list[OutcomeCount]
    monitoring: MonitoringFigures     # from the same one read of the queue as the typology figures
    held: HeldFigures | None          # None for a reader below Editor
    kyc: KycFigures | None            # only when `fibo` is among the case's packs (ADR-126)
    pole: PoleFigures | None          # whenever the packs are not exactly [fibo] (ADR-126)
    drawing: DrawingFigures | None    # None until L3.4; the Figures tab then draws no Drawing panel
class ReportLimitExceeded(BaseModel): # the report past its bound
    error: Literal["limit_exceeded"]
    cap_kind: Literal["alerts", "customers"]   # bounds: 10,000 alerts, 2,000 customers (KYC only)
    cap: int; would_be: int
    options: list[Literal["shorter_period", "fewer_typologies"]]
```

Figures only: labels, dates and numbers — never a name, an identifier or an alert's words. Every
figure is counted as its reader (rule 3): an alert the reader cannot see whole is in no total and
no bucket, and a customer's KYC status is assessed as the reader at the moment of reading (§11.1).
Past either bound the report answers `ReportLimitExceeded`, never a partial figure presented as
whole (rule 2); `would_be` counts only what the reader can see, so the refusal itself discloses
nothing.

The monitoring figures are counted from the same single read of the reader's queue as the typology
figures, so the two cannot disagree about which alerts the reader may see: an alert of any kind the
reader cannot see whole is in none of them, and a hotlist kept "only me" is in its owner's figures
alone (the queue's own scope).

### 11.3 The one queue: assignment, audience and rules as sentences (ADR-133)

```python
class AlertAssignInput(BaseModel):     # stage (a): give an open or claimed alert to one member
    assignee: str                      # 1..200; a principal id among the case's Editors and Authors
class AlertAssignee(BaseModel):        # one member an alert may be given to, by name
    id: str; name: str | None = None   # read at Editor, by those who triage; never by a Viewer
class HotlistAudienceInput(BaseModel): # ruling 3: the hotlist owner's choice, the owner's alone
    audience: Literal["only_me", "team"]
class CompiledSentence(BaseModel):     # decision 1: a sentence's drawn pattern and its words
    pattern: PatternQuery              # the subject (variable `subject`), its equality conditions
                                       # (ADR-121) and the link the sentence names
    words: str                         # the sentence; the rest of it is the rule's typed parameters
class SentenceReadRequest(BaseModel):  # read a drawn (or edited) pattern back as a sentence
    pattern: PatternQuery; sentence: RuleSentence   # the sentence whose other blanks it keeps
```

A typology alert is given only to a member who holds Editor or Author on the case; anyone else is
refused in words, and an alert shared with a team is claimed, not given. A hotlist's audience decides who its alerts reach — its owner alone, or the owner's team —
and a hotlist turned back to "only me" withdraws its alerts from the team. A sentence is compiled to
a pattern (its advanced view) and read back from one; neither writes anything, and deploying a
sentence is a route of its own. `03_CONDUIT_MIDDLEWARE.md` has the routes: the audience in §3.8,
assignment and sentences in §3.8a.

### 11.2 One queue, teams, raised alerts and what raises them (ADR-146 Amendment 4, L2.10)

```python
# On Alert: routed_team (a team's role id: its members and the home case's Authors alone read it,
# in the queue's query); suppressed_until, suppress_reason, suppressed_by (Suppress until…).
# AlertKind gains "analyst": rule_id analyst:case:<case> or analyst:dataset:<dataset>.
class AlertHotlist(BaseModel):       # what fired it: the hotlist's entry, to its owner alone
    identifier: str; kept_as_written: bool; review_date: date
class FiredFile(BaseModel):          # one source file of a matched node, its row or counts
    name: str; row: int | None; rows: int | None; records: int | None
class FiredOn(BaseModel):            # a matched node, its files (at most five) or sources withheld
    type: str; label: str; files: list[FiredFile]; more_files: int; sources_withheld: bool
class AlertSuppressInput(BaseModel): # the lead's or cover's: a day at most 90 days ahead, a reason
    until: date; reason: str
class RaiseAlertInput(BaseModel):    # Raise an alert…: to the case, or the case's dataset
    title: str; severity: AlertSeverity; reason: str; to: Literal["case", "dataset"]
    dataset_id: str | None; node_ids: list[NodeId]; edge_ids: list[EdgeId]; found_by: str | None
class AlertTeam(BaseModel):          # a team a rule may route to; its members to its lead alone
    role_id: str; display_name: str; lead: bool; members: list[str]
    member_names: dict[str, str]   # ADR-106: the members served, by name, at read time
class SuppressedAlert(BaseModel):    # beside its rule or watch in What raises alerts
    alert_id: str; until: date; reason: str; by: str; by_name: str | None   # ADR-106, read time
class AlertSource(BaseModel):        # one row of What raises alerts, counted from the reader's queue
    id: str; rule_id: str; name: str; source: Literal["rule", "watch"]; kind: AlertSourceKind
    maker: str; maker_name: str | None; dataset_id: str | None
    owner: str; owner_name: str | None   # a person's id or a team's; by name at read time (ADR-106)
    state: Literal["draft", "live", "stopped"]; expires_on: date | None
    last_fired_at: datetime | None; alerts_30_days: int; not_of_interest: float | None
    suppressed: list[SuppressedAlert]
class AlertSources(BaseModel):
    sources: list[AlertSource]
class MonitorScheduleInput(BaseModel):  # a watched pattern's own schedule (G16); Monitor carries it
    every: Literal["daily", "weekly", "never"]; hour: int; weekday: int | None
```

A routed alert writes no `Alert` node: the node would carry its words to every member who may read
its markings. A suppressed alert stays open and is counted open; its suppression ends by itself after
its day. A dataset alert is raised into the dataset's home case, in the queue of every case reading the
dataset, and closed by the home case's Authors alone. `03_CONDUIT_MIDDLEWARE.md` §3.8 has the routes.

## 12. Connections and registered sources (ADR-140 decision 7, Amendment 4)

A **connection** is where sources are read from, owned by the deployment's administrators
(`ingest_connections`; Admin area, `administer_system`). One kind today, `files`: the ingest root. Every
deployment has the built-in one, `files` ("Files: the ingest root"); SQL, API and JSON-schema
connections are not built yet (ADR-140's connectors).

A **source** (`SourceTable`, `ingest_sources`; `packages/schemas/sources.py`) is one file, table or
endpoint on a connection, registered **once per dataset and location**, and carries what every pipeline
reading it inherits:

```python
class SourceTable(BaseModel):
    id: str
    dataset_id: str            # the dataset it belongs to; every read is keyed by it (rule 3)
    connection_id: str
    name: str
    location: str              # a Files source: a file the dataset's ingest-root listing offers
    connector_profile: str     # e.g. generic-csv
    handling: dict             # marking, units, the columns a row's marking is read from (ADR-127 decision 3)
    legal_basis: str | None
    refresh: SourceRefresh     # trigger manual | watch (+ pattern); mode snapshot (dropped rows keep |
                               # withdraw) | incremental (+ watermark_column); owner, paused (+ reason)
    version: int               # each governance edit is a new version, audited
    created_by: str; created_at: datetime
    updated_by: str | None; updated_at: datetime | None
```

- **Its profile is never stored.** The profiler masks sample values by the reader's clearance, so a
  stored profile would show one reader what was masked for another; it is computed for whoever asks.
- **A governance edit** (marking, units, legal basis, refresh) is a new version. Every **deployed**
  pipeline of the dataset reading it is flagged *needs attention* (`studio_recipes.flagged_reason`,
  its scheduled and watched runs blocked) until deployed again; every **draft** reading it takes the
  new handling and legal basis at once and must pass Test again. A deployed recipe's committed
  governance is never rewritten.
- **The refresh policy** (ADR-110 Amendment 6). A folder watch needs a pattern, and an incremental
  mode needs its watermark column; an incomplete policy is refused in words. The policy's `owner`
  is whoever set or last changed it, and a refresh runs as that person. It is stamped by the
  Conduit, never taken from the body; an edit that leaves the policy as it was keeps its owner.
  `paused` and its reason are changed only by pausing and resuming, never by an edit.
- **A refresh never runs a keyless pipeline** (Amendment 6 point 2). A policy other than by hand is
  refused (`refresh_needs_a_key`) on a source that a *deployed* pipeline with no `deduplicate`
  reads; a draft does not refuse it. Deploy refuses such a pipeline over a source with such a policy,
  in the same words (`test_dataset_sources.py`, `test_studio_recipe_routes.py`).
- A recipe reads a source by its location, which the source node writes to the draft.
- Existing recipes' files became sources by `python -m scripts.migrate_sources` (dry run first); files
  read under different governance by different recipes are left for a person.
