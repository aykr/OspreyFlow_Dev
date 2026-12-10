# 03 — The Conduit (Middleware)

## 1. What the Conduit is and is not

It is a stateless orchestration layer: FastAPI on Python 3.12, uvicorn workers, async
throughout. It translates analyst intent into port calls, enforces access control, and manages
the working set.

It is **not** a place where data lives. Any Conduit instance can serve any request for any
session; kill one mid-investigation and the analyst notices nothing. Session and working-set
state live in Valkey; durable state lives in the Vault. This is the property that lets the
Conduit scale horizontally to a large concurrent user base independently of the Vault, which is
the whole point of the tier.

It is also **not** a pass-through to Gremlin. The Conduit owns query construction. An analyst
never submits a traversal and the Glass never contains one. That is both an access-control
boundary (a hand-written traversal cannot be filtered reliably) and the reason a future move
from Gremlin to SQL/PGQ is an adapter change.

## 2. Service decomposition

One deployable API process plus three worker pools. Workers share the codebase and the ports;
they differ in what queue they consume.

| Service | Scales on | Consumes |
| --- | --- | --- |
| `api` | Concurrent analysts | HTTP / WebSocket |
| `worker-ingest` | Data volume | `ingest` queue |
| `worker-extract` | Unstructured volume, GPU availability | `extract` queue |
| `worker-compute` | Working-set size and metric complexity | `compute` queue |

Queue is Valkey Streams in `local-lite`, NATS JetStream (Apache-2.0) in `cluster`. Both behind
a `QueuePort` so the swap is a config value. Job state, progress and failure are first-class:
every job is addressable, has a progress stream, and reports partial results where partial
results are meaningful.

## 3. API surface

REST for request/response, Server-Sent Events for job progress, WebSocket for working-set
deltas. Not GraphQL: the response shapes here are few and large, the clients are one, and the
cost of a flexible query layer on top of an access-filtered graph is not worth paying.

### 3.0 Liveness

```
GET    /healthz                                is this process up
GET    /v1/readiness                           whether the deployment's models are present (signed in; ADR-095 Amendment 2)
```

**Owner's decision, 24 September 2026.** One unauthenticated route, outside `/v1` because it is
not part of the API surface a client uses — it exists so an orchestrator can tell a started process
from a healthy one. `docker compose up --wait` has nothing to wait on without it, which is what
made the scripted deploy unable to reach its own exit criterion.

**Its body is fixed and says nothing else.** `{"status":"ok"}`, byte for byte, always. No version,
no build, no uptime, no component status, no counts. The reasoning is this document's own §6: an
unauthenticated endpoint that reports which stores are reachable tells an unauthenticated caller
about the deployment's internal topology, and one that reports counts is a count leak with a
friendly name. **It touches no store**, so it stays true when every store is down, which is exactly
when an orchestrator most needs to distinguish "the process is up but its dependencies are not"
from "the process is gone".

**Readiness stays authenticated and is a separate question.** "Can this process serve a request"
and "is this deployment ready to be used" are different, and only the second needs to talk to the
stores it depends on — which is why only the second can be allowed to describe them.

**The test that holds this, per the standing access-control rule:** the anonymous response and the
authenticated response are compared byte for byte and must be identical. A liveness route that
quietly said more to an authenticated caller would be a route with two behaviours, and the
unauthenticated one is the one an attacker gets.

### 3.0a The OpenAPI document (the owner's answer of 1 November 2026)

```
GET    /v1/openapi.json                        the API's OpenAPI document, its info.version the release (signed in)
```

**Published at the deployment's address, behind sign-in, versioned with the release.** The document
is served under `/v1/`, so the workspace's proxy carries it to the deployment's address with every
other route (`05_DEPLOYMENT.md` §2.6.1), and it takes a signed-in principal as every other `/v1`
route does; any signed-in person may read it. FastAPI's own unauthenticated copies (`/openapi.json`,
`/docs`, `/redoc`) are switched off: no page of this API answers without sign-in except `/healthz` and
`GET /v1/appearance` with `GET /v1/appearance/logo` (ADR-152 X8 and Amendment 6 points 5 and 7: how every
page is drawn, the sign-in page's included, told to everyone; the presentational keys only, and the logo
with `nosniff` and its own policy). `test_principal_free_routes.py` pins the three.

**Its `info.version` is the release, from one source.** The deployment's version is the code's own
(ADR-114 Amendment 47): its `VERSION` file when that names a release; else, where `.git`'s tree is the
code's, the release tag its checkout sits on or `dev-<short commit>` (Amendment 8); else `VERSION`'s
`-dev` text, never an older `.git`'s commit. It is rendered into
`deployment.env` as `OSPREY_RELEASE_VERSION` by `harness.render.release_version`. The Conduit reads
it in one place (`services/api/release_version.py`), and both Admin → System and the OpenAPI document
say that value; neither keeps a version of its own, and neither says FastAPI's default `0.1.0`. A
process started with no rendered version says `dev-unknown`. The packages' own `version` fields in
`pyproject.toml` and `package.json` are not the release and are not read.

**Tests:** `tests/services/api/test_openapi_published.py` — refused without sign-in; FastAPI's
unauthenticated copies gone; the version rendered from a checkout tagged `v0.4.1` read back through
the route; the workspace proxy's `/v1/` location carries it. It closes the GDS baseline audit's
open-standards item O1.

### 3.1 Investigations

```
POST   /v1/investigations                      create; optional `domains`, the case's domain packs (ADR-126); NULL until chosen; optional `purpose` and `questions` (R97, FS5), checked whole before the case is made (each limit refused by name, no case made) and written with it, every question open
GET    /v1/investigations/{id}                 metadata, not the working set
PUT    /v1/investigations/{id}/tab             open or close this case's tab, for the caller only
GET    /v1/investigations/{id}/history         addressable step history
POST   /v1/investigations/{id}/history/{step}  restore to a step; a step marked `restorable: false` (a case-brief edit) is refused 409 `step_not_restorable` (ADR-128 Amendment 1)
GET    /v1/investigations                      the cases the caller holds a level on
PATCH  /v1/investigations/{id}                 rename and/or set the case's domain packs, atomically and audited (Author; ADR-126)
DELETE /v1/investigations/{id}                 remove, softly (Author, or the unit's osprey-admin)
GET    /v1/investigations/{id}/access          anyone who opens the case: their level, the case's unit and Author by name; to its Author holding work_cases, the dashboards granted it (ADR-052 Amendment 13); audited as get_investigation_access, naming no account or level
GET    /v1/investigations/{id}/access/history  who made, renamed, handed over and removed the case, and when (Viewer)
GET    /v1/investigations/{id}/author-candidates  Hand over's choice: who may be the case's Author besides its Author, as {id, name} sorted by name (enabled, not a system account, of the case's unit, holding work_cases; the same list the PUT checks); to its Author holding work_cases
PUT    /v1/investigations/{id}/author/{account}  Hand over: another Analyst of the case's unit who can sign in (work_cases) becomes its one Author (Author, work_cases); 409 cannot_be_the_author, 409 home_case_kept; audited as hand_over_case (ADR-052 Amendment 13)
```

**Case views (ADR-144; `01_DOMAIN_MODEL.md` §2.2c).** A view holds no data, and every route below
stands behind the case's own level check first: a reader with no level on the case is refused each
one exactly as for a case that does not exist. Saving, sharing and deleting need `investigate`;
listing and opening need only a level. Each answer is a `CaseView`, which counts a view's chosen
nodes and never names them or their positions (rules 3 and 7).

```
GET    /v1/investigations/{id}/views                  the case's views the caller may see: their own, and those shared
POST   /v1/investigations/{id}/views                  save a view, private to the caller (`CaseViewInput`: a name, exactly one of `node_ids` or `filter`, a layout, a window, a threshold)
GET    /v1/investigations/{id}/views/{view}           open it now (`CaseViewOpened`): what the caller may see, the saved positions of those alone, and `missing`, which is 0 for everyone until the store records deletions; `chosen` on every `CaseView` is how many the caller may see (C045)
POST   /v1/investigations/{id}/views/{view}/share     share it with the case's members, at their own levels (its creator only; 403 `not_the_views_creator` for a member who can see it)
DELETE /v1/investigations/{id}/views/{view}           delete it, and nothing else (its creator only, as above)
```

Someone else's private view, another case's view and no view at all answer alike: 404
`view_not_found`. A view's `window` and `threshold` are returned on the view. The window is the
timeline's range, which the Glass applies to the timeline as it does for the case. The threshold is
the Conduit's (ADR-144 Amendment 2 decision 3): opening a view returns each node it shows with the
cluster it falls in at the view's `threshold`, or the case's when the view has none, worked out from
the `SAME_AS` and `NOT_SAME_AS` links among the shown nodes alone, read with the caller's principal.
A link the caller may not see joins nothing, and a manual split holds however loose the view
(`test_a_view_opens_collapsed_at_its_threshold`,
`test_a_match_the_reader_may_not_see_does_not_collapse_what_they_see`).

**Drawing boards (ADR-143 decisions 4 to 7; Amendments 2 and 3; `01_DOMAIN_MODEL.md` §2.2d; L3.3).**
A board is a view with `drawing` on, kept by the views store and never listed among the case's
views. What is drawn on it is written into the graph: into the case's analyst layer, or, in the home
case of a drawn dataset, into that dataset (Amendment 3 decision 1); never into a source. Each drawn
node and link carries `provenance.drawn` (`DrawnAssertion`: its board's item id, who asserted it, the
board and the case, the analyst's label, a grading in the deployment's scheme, a source note, to
which a document of the case may be added, never in its place: ADR-143 Amendment 8). The board's registry (`board_items`) holds ids and a link's ends
only; every element is read through the caller's principal, scoped to the case's read set and
filtered in the adapter (rule 3). Every route stands behind the case's level check first. Reading
needs `investigate`; drawing needs Editor, `submit_data` and `investigate` too (a role with
`submit_data` alone would make a board it could not open; each item drawn is submitted data, the
owner's R94 and R127 Q3), and only a board's creator draws on
it, moves its items or adds to it (403 `not_the_boards_creator` for a member who can see it). A
board's id is told to its creator alone, so another member's private board is in nothing anyone
else reads (rule 3): a drawn element's source locator names no board, and every read path (the
adapter's serialisation and the working set's projection, through `withhold_sources`) gives its
`provenance.drawn.board_id` empty to anyone but its author, who made the board. A shared board is
found by the board routes, not by its items
(`test_a_private_boards_id_is_on_no_other_members_canvas`, through the canvas's own `sync`). By the
same function, a drawn element's cited document is sent only to a reader who may read it when it is
sent (ADR-143 Amendment 8; `01_DOMAIN_MODEL.md` §2.2d): the adapter makes one batched read for each
read it answers, and the working set one for each frame, delta, catch-up, view and writer's answer,
with the reader's own principal; given no result, every cited document is withheld. The working set
stores and publishes the cited documents as stored, and each socket's projection decides for its own
reader. Declaring and linking refuse a body with no source note (422); the check at promotion asks for
a note, whoever asks. A *Same* or *Not
the same* is registered on its board (`board_items` kind `match`), so it goes with its drawn node.

```
GET    /v1/investigations/{id}/boards                         the case's boards the caller may see (`Board`: name, creator, shared, how many drawn nodes the caller may see; `start` is `selection` when the caller may see one of the nodes it started from, `blank` otherwise, a view's start reading as `selection` since the store keeps only the nodes)
POST   /v1/investigations/{id}/boards                         a board (`BoardInput`: blank, from a view, or from a selection; only the loaded nodes the caller may see are kept, as live references)
GET    /v1/investigations/{id}/boards/{board}                 open it now (`BoardOpened`): its drawn items and references the caller may see, `drawn` naming which are drawn, `missing` the count of the board's own references whose drawn item has been withdrawn since, given to the board's creator alone and never counting what the caller was never allowed to see (rule 3; `test_missing_counts_what_was_lost_and_never_what_was_never_allowed`), the case's node and link types, the markings up to the case's ceiling and the caller's clearance, `ceiling` (the case's own to a caller cleared for it; to anyone else the highest marking within both it and their clearance: see *A ceiling is told only as the reader may know it*, below), the grading scheme, `may_draw`
POST   /v1/investigations/{id}/boards/{board}/share           share it with the case (its creator only)
DELETE /v1/investigations/{id}/boards/{board}                 delete it; what was drawn on it stays in the layer, with its watches
POST   /v1/investigations/{id}/boards/{board}/items           declare a node (`DrawnItemInput`), with its watch; audited as draw_item
POST   /v1/investigations/{id}/boards/{board}/links           draw a link between two items on the board, drawn or loaded (`DrawnLinkInput`); a loaded end is untouched; audited as draw_link
PUT    /v1/investigations/{id}/boards/{board}/layout          move items (`BoardMove`): the board's own layout, not data
PATCH  /v1/investigations/{id}/board-items/{item}             the author edits their own item (`DrawnItemEdit`), in place; a marking is never lowered (409 `marking_never_lowered`); an item *Verified* (R94), one a *Verified* link or "same as" rests on, or a *Verified* node's picture (R127 Q4), is not changed until it is sent back (409 `sent_back_first`, in words), and one verified between the check and the write is sent back to *Added* by the edit, said in its history, and an edit that would leave the item with no source note is refused (422 `no_source`)
POST   /v1/investigations/{id}/board-items/{item}/withdraw    the author withdraws their own item (`Withdrawn`): out of every read, never deleted; each drawn link and picture resting on it goes with it, those the caller may see named (`links`, `pictures`), one they may not see named only in the audit and counted nowhere, not even in `watches_ended`; audited before it is written; refused as an edit is while what the verifier saw would change (R94; R127 Q4's review, M2): a *Verified* item, one a *Verified* link or "same as" rests on, or a *Verified* node's picture, until it is sent back (409 `sent_back_first`, in words)
GET    /v1/investigations/{id}/boards/{board}/matches         *Looks like a loaded item* (`MatchSuggestions`): `inferred`, acting on nothing
POST   /v1/investigations/{id}/boards/{board}/matches         *Same* (one `SAME_AS`, score 1.0) or *Not the same* (one `NOT_SAME_AS`) in the layer (`MatchDecision`); no node is written
POST   /v1/investigations/{id}/boards/{board}/references      *Add to the board* (`BoardReference`: exactly one of `node_id` or `edge_id`; FC9, R94 (2)): an existing item, or a link's two ends, right-clicked on the graph or the map, placed on the person's own board as live references (`BoardPlaced.added`: what was newly placed). Read as the caller first (rule 3: an item or link not seen, or a link with an end not seen, is the board's one 404 `item_not_found`, and nothing is placed); what is already on the board is not placed again; no data is written (rule 6); `submit_data` at Editor, the board's creator alone
POST   /v1/investigations/{id}/boards/{board}/analysis-links  *Submit a direct link* from an analysis (FC5, R96; C-0853; `AnalysisLinkInput`: the two ends, a kind the case offers between them or `SAME_AS`, the marking, the grade, and the path's `nodes` and `edges` as *How are these two connected?* found them). Every item and link of the path is read again as the submitter (rule 3: one not seen is the board's one 404 `item_not_found`, byte for byte), and each link must join its two steps in order (422 `not_a_path`); the link's handling is the strictest of the path's every element, a floor the analyst may raise (422 `below_the_path`), within the ceiling; its source is said in its drawn note, and the path's ids are in the audit `analysis_link` alone. The ends are placed on the board; the link is a drawn link, submitted data *Added*; `SAME_AS` is written as the board's *Same as…* (rule 6). `submit_data` at Editor, the board's creator alone
POST   /v1/investigations/{id}/boards/{board}/evidence        *Attach evidence* (FC9, R94 (2); C-0525 as revised): the file as the body, `node`, `name`, `marking`, `shows` (what it shows, required) and the three `grading_*` parts in the query (`EvidenceAttached`). The refusals come in this order, every one before anything is kept: at the route, before the board is read, the declared size (413), the name and the file type (the case's uploads' own, 415) and the grade in the deployment's scheme (422); then, in the service, what the file shows (422 `no_shows`), the media store (503 `no_media_store`) and the file type again (415 `not_evidence`), all before the item is read; then the item, read as the caller (rule 3: a missing one, 404 `item_not_found`); then the marking against the ceiling (409); the audit `attach_evidence` before the file. The file is drawn into the case's layer as a Document at the drawer's marking, the item `MENTIONED_IN` it, both board items and so submitted data *Added*; the item is placed on the board. Items only in 0.7.5; `submit_data` at Editor, the board's creator alone
POST   /v1/investigations/{id}/boards/{board}/same-as         *Same as…* (`SameAsInput` `{a, b}`, two different items; FC8 part 2, R94; C-2309): any two items on the board, drawn on it and live or placed on it, read as the caller (rule 3: off the board or unseen, 404 `item_not_found`); one confirmed `SAME_AS` (score 1.0) into the layer at the stricter end's marking, within the case's ceiling, registered as the board's own and so submitted data, *Added*; no node is written (rule 6); no watch is evaluated when it is drawn: watches see it once it is merged into the dataset, as every submitted item (C-0044); `submit_data` and `investigate`, Editor, the board's creator
PUT    /v1/investigations/{id}/boards/{board}/nodes/{node}/picture   upload a picture of a drawn node (`?name`, `?marking`, `?source_note`, all required): an image Document and its DEPICTS in the layer; a later picture supersedes it; audited before the file or the graph is written; a drawn node *Verified* (R94; R127 Q4: its picture is verified with it) takes no picture, new or replacing, until it is sent back (409 `sent_back_first`, in words, before the file is kept)
POST   /v1/investigations/{id}/boards/{board}/nodes/{node}/picture   link a picture the case holds (`PictureChoice`: an image Document the caller may see) by a DEPICTS in the layer, marked at least as the image is; the image stays in its dataset; audited, with that marking, before the link is written; a drawn node *Verified* (R94; R127 Q4: its picture is verified with it) takes no picture, new or replacing, until it is sent back (409 `sent_back_first`, in words, before the file is kept)
GET    /v1/investigations/{id}/boards/{board}/pictures        each drawn node's picture the caller may see
GET    /v1/investigations/{id}/boards/{board}/nodes/{node}/picture   that picture's file
GET    /v1/investigations/{id}/drawn-watches                  the watches drawing set in the case (`DrawnWatch`), each withheld whole from a caller who may not see its item
GET    /v1/investigations/{id}/submissions                    R94: the case's submitted items and each one's state, with a `content` token of its element as read, a link's or "same as"'s folding in each end's as read, a fixed marker for an end the reader may not read, and a drawn node's folding in each of its live pictures the reader may read (the owner's R127, Q4, 6 December 2026: a picture is part of its node, verified and merged with it, and no submitted item of its own: it is never listed, and *Verify* or *Reject* of its id is the missing item's 404) (`SubmissionView`: Added, Verified or Merged, who and when, the verifier's comment, the last rejection's reason; and, for the Submitted data tab (FC11 step 3a), `label` and `type` as the board names them read as the reader, a pending new type's name without its proposal id, and the people by name, `added_by_name`, `verified_by_name`, `rejected_by_name`, `merged_by_name`: the directory's, or the account's own where none answers), only those whose drawn element the caller may read, read as the board reads it (rule 3); investigate alone, as the board's promotions list (part of how additions reach a dataset, so read_cases does not open it), Viewer
POST   /v1/investigations/{id}/submissions/{item}/verify      *Verify* another person's Added item, with a comment and the item's `content` token as the verifier read it (`VerifySubmissionBody`; 409 `changed_since_read`, in words, when the item has changed since: what is verified is what its verifier saw); verify_submitted and investigate, Editor; the store refuses one's own item and any state but Added (409, in words), a missing comment or one too long (422); an item the caller may not read is missing (404); audited as submission_verified; a drawn node is not verified by whoever added any of its live pictures (409 `own_item`, in words), and *Verify* records which of its pictures the verifier read (never sent to any reader), so only those ride into its merge and one the verifier could not read stays on the board, unmerged (R127 Q4's review, M1; the merge's own check is `Boards.merge_pictures`, for FC11)
POST   /v1/investigations/{id}/submissions/{item}/reject      *Reject* an item back to Added with its reason (`RejectSubmissionBody`), by anyone but its adder; verify_submitted and investigate, Editor; refusals as *Verify*; audited as submission_rejected
GET    /v1/submissions/queue                                  Load data's *Review submitted data*: the Verified items of the cases the caller's own case list holds, each read through the graph as the caller scoped to that case's datasets (rule 3); merge_submitted. Each row is a `SubmissionView` said as the page says it, read as the merger (FC11 step 4a): `label` and `type` as the board names them, `case_name`, the people by name (`added_by_name`, `verified_by_name`), `own` (the merger added or verified it, so it is not theirs to merge) and `waits_for` (a link's end not yet verified, as the board names it; an end hidden from the merger keeps the link out of their queue altogether; an end whose element they read but whose submission row is held above them leaves the link in the queue with `waits_for` null, the end named nowhere: `test_submission_routes.py`, `test_the_queue_never_names_an_end_whose_submission_the_merger_may_not_view`). No identifier is the page's to show.
POST   /v1/submissions/{item}/reject                          a merger's *Reject* from that queue, back to Added with its reason; an item not in the caller's queue is missing (404); merge_submitted; audited as submission_rejected
POST   /v1/submissions/merge                                  FC11's *Merge* (R94; ADR-143 Am. 10 decision 7; C-0520, C-0919): `{case_id, items: [{item_id, content}], confirm}` (1 to 500 items, 422 past that; Review submitted data names the limit and sends nothing for more, RV16), one case's Verified items as the merger's queue showed them; merge_submitted. `confirm: false` is the dry run (nodes, links, pictures, new types, and "domain model version N to N+1"), nothing written; `confirm: true` is one load into the case's dataset through the promotions registry (trigger `submitted_merge`: in Runs, reverted as one), each item Merged by the merger and no longer editable. Answered as a missing item (404, rule 3): a case the merger does not work, an item not Verified, hidden by the store's query or by the graph read as the merger. Refused in words: own_item (never the adder or verifier), not_an_author (the dataset's Authors alone), changed_since_read (409), link_waits and type_waits (each refuses the whole call, dry run too, naming the first item that waits; an end or a new type is named only when the merger may view its submission row, as the queue names it, else no item is named: R154, `test_submitted_merge.py`), check_failed (the promotion's own checks), and for a new type right_required (accept_types and edit_target_model, named), no_live_model, draft_open. A new type is accepted into a draft the merge opens itself (basis Direct, the verifier's comment its reason) and that version made live by Make live's own steps before the items load. All or nothing: a merge that fails leaves the model as it found it, each undo step decided by the state and logged if it fails, the original error raised: its load's record closed if still awaiting review; its own draft discarded if still open; if its own version is live, the version it found made live again by Make live's own path, a copy, audited `restored_after: a failed merge` (the restored version's history keeps the merge's type as retired in it, so the model in force is the one found); its own types (and the same-name proposals merged into them) pending again while the model in force no longer holds them; every claim given back. A load that committed keeps its claims. Known limit (C-0956, to 0.7.6: a holder-aware hold): a version or a draft someone else makes or opens while a merge runs is never undone by it; if that keeps the merge's own version from being restored, the undo is logged for a person, the merge's types stay merged and accepted, and only its items wait, Verified, for another merge. A revert of a merge that succeeded takes back the load, not the type.
POST   /v1/drawings                                           *New drawing board* with no case (`DrawingInput`; create_case and submit_data): a drawn dataset, its home case and its board (`NewDrawing`)
```

Someone else's private board, another case's board and no board at all answer alike: 404
`board_not_found`; an item of another case, one the caller may not see and none answer 404
`item_not_found`. Each refusal of a drawing is said in words before anything is written:
`above_the_ceiling` (409, judged against the case's highest allowed marking: the strictest its datasets
set, a composite's members' among them, the deployment's highest where none is set; its words name
that ceiling only as the caller may be told it, below; Amendment 2
decision 3; `test_the_ceiling_of_a_case_reading_a_composite_is_its_members`),
`above_the_deployments_highest_marking` (422, the documents' own refusal: a drawn item, link, edit,
match decision or picture, uploaded or chosen, marked above the deployment's highest marking is
refused before anything is kept, in words that name the deployment's limit and never the item's
marking or content; ADR-148 decision 10, SE1; `test_deployment_ceiling_drawn_items.py`),
`above_your_clearance` (409), `not_in_the_model` (422: a node type of the case's model only, C14, never `Alert` or
`Document`; a link type of the model only, never a resolution, picture or alert link),
`not_a_property` (422: a type's required property missing, or one it does not declare),
`ends_not_on_the_board` (422), `wrong_ends` (422), `already_drawn` (409: the same link already
drawn between the two), `not_your_item` (403), `promoted` (409: changed only by reverting its
promotion, L3.4; a withdrawal is refused the same way while a promoted link rests on the item),
`not_a_marking` (422), `no_source` (422: an edit, or a picture, with no source left). A promoted
link the withdrawer may not see is left in place and tells them nothing: their answer is the one
they get with no such link (the orchestrator's ruling, 8 November 2026). The registry's
`promoted_at`, which L3.4 sets, says it was promoted, so the element is never read for it
(`test_an_unseen_promoted_link_stays_and_tells_the_withdrawer_nothing`). Further refusals:
`marking_never_lowered` (409), `link_marking_kept` (409: a drawn link's marking is not changed by
an edit, since the store would leave a second link for the other audience), `no_such_document`
(422), `not_a_picture` (422), `no_picture_for_this_type` (422, before the file is kept). Edits,
pictures and match decisions are judged against the ceiling as the merged handling of what they
touch, and every refusal is judged before the layer is made. A withdrawal is `withdraw_drawn` under
`board-withdrawal:<item>`: the element and what rests on it are reverted for every reader and kept
in the store. A drawn item is changed only on its board: the canvas routes that would change one
(ADR-105's entity picture, a link's change, a retract) answer 409 `drawn_on_its_board` in words
(`test_a_drawn_nodes_picture_is_refused_on_the_canvas_route`, `test_a_drawn_link_is_not_changed_from_the_canvas`).

**A ceiling is told only as the reader may know it** (rule 3; GG4j; the owner's rulings of 26
November 2026). A case's ceiling is sent as it is only to a caller cleared for it; to anyone else
it is the highest marking both under it and within their clearance, and no marking where there is
none (a clearance the scheme does not know). One function says it (`Boards.ceiling_told`). It
binds the opened board's `ceiling`; the words of `above_the_ceiling`, which name what the opened
board sent that caller; the words of the board's own `above_the_deployments_highest_marking`, for
the deployment's highest; the `highest_marking` of the promotion sheet, the layer merge sheet,
the drawn merge sheet and each merge target (a dataset's highest allowed marking is the ceiling of
every case reading it); and those sheets' marking check in words. **Every write is still judged
against the real ceiling.** A sheet's words about one item name the real one: they are said only
of an item the caller sees that is above it, so it is within their clearance.
(`test_board_ceiling_for_the_reader.py`: `test_row_1_a_reader_below_the_ceiling_is_told_their_own_highest`,
`test_row_3_bs_answer_is_the_same_whatever_the_ceiling_above_b_is`,
`test_row_5_a_drawing_above_the_cases_real_ceiling_is_refused_as_before`,
`test_row_5b_bs_refusal_names_only_the_ceiling_the_board_sent_b`,
`test_the_boards_deployment_refusal_names_no_marking_above_the_reader`,
`test_row_6_the_promotion_sheet_tells_a_reader_below_the_ceiling_only_their_own`,
`test_row_6_the_layer_merge_sheet_opened_and_read_again`,
`test_row_6_the_merge_targets_and_the_drawn_merge_sheet`.)

**Promotion** (ADR-143 decisions 8 and 10; Amendment 2 decision 1; ADR-145 decision 8; L3.4). The board's *Promote…* sheet
(`GET …/boards/{board}/promotion-sheet`) and its post (`POST …/boards/{board}/promotions`) went with `promote_to_dataset`
(FC8; the owner's R94 and R127 Q3): each item drawn is submitted data. A promotion already in flight is still listed on its
board and decided in the Studio (R127 Q2):

```
GET    /v1/investigations/{id}/boards/{board}/promotions        *Promotions from this board* (`Promotions`), for a reader who may see the board, one marked above their clearance left out in the store's query, each with the counts of what this reader is shown; what a promotion left out and why to its proposer alone
GET    /v1/datasets/{dataset}/promotions                        the Ingest Studio's *Analyst promotions* (`Promotions`): every promotion into the dataset as counts and words, without its board's id and without what it left out, its case named only to the dataset's Authors and its proposer ("a case reading this dataset" otherwise), `may_review` and `why_not` for the reader, `revert_command` for a holder of revert_loads; one marked above the reader's clearance is left out in the store's query (its marking raised with an item edited while it waits); to the dataset's Authors, the counts *Details* would show them; behind the dataset's gate, review_promotions
GET    /v1/datasets/{dataset}/promotions/{promotion}            *Details* (`PromotionDetails`): the promotion's own elements, read by id through the reviewer's own handling, from its layer and the dataset while it waits, from the dataset alone once committed, and none for a rejected or reverted one; `withheld` when one is not shown, the counts then those of what is shown; one of the dataset's Authors only; audited as read_promotion
POST   /v1/datasets/{dataset}/promotions/{promotion}/decision   *Approve and commit* or *Reject with a reason* (`PromotionDecision`), by one of the dataset's Authors holding review_promotions, never the proposer; an approval runs every check again on the items as they are now, and a `layer_merge` whose case has been restored is rejected (409 `case_open`); audited as approve_promotion or reject_promotion, and a promotion rejected by anything but a reviewer's own *Reject* as promotion_rejected
GET    /v1/datasets/{dataset}/removed-cases                     the removed cases reading the dataset directly (`RemovedCaseLayers`): counts only, `mergeable` false for a composite's and for any case of a gazetteer dataset; the dataset's Authors; audited as list_removed_case_layers
POST   /v1/datasets/{dataset}/removed-cases/{case}/merge-sheet  *Merge into the dataset* (investigate, beside the Author check): opens a read grant to that one layer for this Author and this merge alone, audited as open_layer_merge before anything is read, and answers the sheet (`LayerMergeSheet`, with its `grant_id`)
GET    /v1/datasets/{dataset}/layer-merges/{grant}              the merge sheet again, through its open grant, the case checked again (one restored since: 404 `case_not_linked`, the grant closed); audited as read_layer_merge
POST   /v1/datasets/{dataset}/layer-merges/{grant}              merge the ticked items (investigate) (`LayerMergeInput`): the case checked again (one restored since is refused, 404 `case_not_linked`, and the grant closed); one promotion, trigger layer_merge, under the dataset's policy; the grant closes when the merge is sent (committed at once or sent for review: one grant, one merge; a second through it is 403 `no_open_grant`) or refused, and lasts eight hours at most; audited as merge_layer. Since the owner's R127 (Q2, 6 December 2026; `submissions.NEW_ITEMS_MAY_BE_PROMOTED` closed), an item drawn after submitted data began is refused (409 `submit_instead`, in words), nothing recorded, the grant left open; an item held before (the migration's) still goes.
DELETE /v1/datasets/{dataset}/layer-merges/{grant}              *Cancel* (investigate): the grant closes, nothing merged
POST   /v1/datasets/{dataset}/removed-cases/{case}/delete/dry-run   *Delete*'s dry run for one of the dataset's Authors (investigate) (`LayerDryRun`): the layer's counts as their own handling takes them, promoted items included, and that deleting withdraws those not promoted, in words, nothing written but its audit entry (dry_run_layer_delete)
DELETE /v1/datasets/{dataset}/removed-cases/{case}/layer        *Delete* by one of the dataset's Authors (investigate) (`LayerDeleted`, in words, with no count: it would include what the deleter may not see): every element wholly the layer's withdrawn under `layer-delete:<case>`, never deleted; a promoted element is never touched; the layer's open merges closed and its waiting promotions rejected; audited as delete_layer before it is written
POST   /v1/admin/datasets/{dataset}/cases/{case}/delete         the same *Delete* by an administrator of the dataset's current unit, its dry run shown first by Admin; administer_system; another unit's administrator is answered 404, as a dataset that does not exist (the owner's ruling of 9 November 2026, ADR-143 Amendment 5; `test_admin_delete_is_scoped_to_the_datasets_unit`); it takes exactly `{"confirm"}`, the delete dry run's (made for this dataset, case, layer, its counts and the person), or is refused 409 `dry_run_first` with nothing deleted (the security batch's S8, AD3j: a hand-made POST deleted unseen)
```

A promotion adds the dataset to the drawn elements themselves (`GraphPort.promote_elements`,
ADR-099 decision 2's union; rule 6), in one graph transaction: an element not live when it is
written refuses the whole load, the promotion is recorded `rejected` saying nothing was written,
and the answer is 409 `items_changed` (`test_a_promotion_with_an_item_changed_writes_nothing`); a load refused for any
other reason is recorded rejected too, never left waiting. An element already promoted by another
load is not live for this purpose, and an item an open promotion carries is offered in no other
(`test_an_item_waiting_for_review_is_in_no_second_promotion`). An approval runs every check again on the
items as they are now: an item edited since it was sent, or the dataset's highest lowered, refuses
the load and rejects the promotion
(`test_an_approval_runs_every_check_again_on_the_items_as_they_are_now`). The
elements stay `analyst_drawn` and keep their markings and gradings; the board's registry sets each
item's `promoted_at` (which the withdrawal reads, above). A link goes only when both its ends will be
in the dataset (loaded there, going now, or promoted before), read through the proposer's own
handling; a picture and a match decision go with their drawn node; everything else is listed in
`left_out` (rule 2), given back to the proposer alone. A link's type is checked against the dataset's
live model, its packs, as a node's is (C14), whatever `promotion_refusals` answers for it (it
answers `None` for every ontology type: `Promotions.model_check_applies`); a case's own proposed
type is decided by `promotion_refusals` alone. Refusals, each in words before anything is written: `check_failed` (422: a
ticked item failing a check, at the route whatever the sheet said: a marking above the dataset's
highest allowed, a type outside its model, a link type not yet live through case-b's
`promotion_refusals`, no grading or source), `nothing_goes` (422), `nothing_to_promote_into` (409),
`own_promotion` (403: the proposer, ADR-133 Amendment 8), `not_an_author` (403), `not_all_seen`
(403: a reviewer who may not see every item does not approve it, rule 3), `already_decided` (409:
of two decisions at once one is written), `no_open_grant` (403: a merge's sheet after the merge has
closed), `composite_never_merged` (409: a composite case's layer is only deleted, the
orchestrator's settlement), `gazetteer_never_merged` (409: nothing drawn goes into a gazetteer
dataset, ADR-143 Amendment 5 decision 7), `ambiguous_item` (409: an id two stored elements hold,
the load refused whole), `case_open` (409: an approval of a waiting merge whose case has been
restored) and `case_not_linked` (404, strict: an open case reading the dataset answers exactly as an
id no case reading it has, on every removed-case route). A promotion rejected by a check records
fixed words (no label, count or check's words); the reviewer is told which item and why. To a
reader who may not know the case (`show_case`), a promotion is its status and counts alone: no
proposer, no reviewer's reason. A
promotion of another dataset, and none, answer 404 `promotion_not_found`; the dataset's gate answers
404 to anyone it is not for. Under *Second person reviews* nothing is written to the graph until the
approval, so no other case reads a promoted item before it
(`test_under_review_nothing_is_readable_outside_the_case_until_a_second_person_approves`).

A promotion is reverted like any load, with the Conduit stopped: `python -m scripts.revert_promotion
<load_id>` (`--dry-run` says what would go; the command does not require it first), which takes the dataset back from exactly its elements
(`GraphPort.revert_promotion`), clears their `promoted_at` and records the promotion `reverted`. It is
refused while a live link other than its own and the case's own unpromoted drawing rests on one of its
nodes (`test_a_revert_is_refused_while_another_link_rests_on_its_items`); a promotion from a layer
deleted since takes its elements out with the layer. It goes on only when it can tell the Conduit is
stopped: the Conduit's address (`OSPREY_CONDUIT_URL`, default `http://api:8000`) resolves and refuses
the connection; an answer, a name that does not resolve or a timeout refuses
(`test_the_revert_is_refused_unless_the_conduit_is_known_stopped`). Its resting links are read inside
its own transaction. There is no online revert: the owner ruled (a) on ADR-143 open question 2.

**Merging a drawn dataset** (ADR-143 Amendment 2 decisions 6 and 7; Amendment 3 decision 2; Amendment
7; L3.9),
from the Ingest Studio opened on the drawing (its Runs tab, *Merge into a dataset…*), behind the
dataset's gate (the merger reads the drawing through its home case, shared with them) and
merge_datasets on every route:

```
GET    /v1/datasets/{drawn}/merge-targets              the datasets this reader may merge the drawing into (`MergeTargets`): each a source dataset of the drawing's unit that they are an Author of (its home case's), never a composite, a gazetteer, a drawn dataset or a layer
GET    /v1/datasets/{drawn}/merge-sheet                 map and match for `?target=`, under the mapping chosen so far in `?mapping=` (`DrawnMergeSheet`): each drawn type, the target type proposed for it (the same name when the target's model holds it, else none, saying why) and every type of the target's live model it may be mapped onto (`choices`, `target_types` with their properties); the *Looks like a loaded item* pairs read through the merger scoped to the target alone; the drawn items with every check each fails against the target (its highest marking, its model, a grading and source); audited as read_drawn_merge_sheet
POST   /v1/datasets/{drawn}/merges/dry-run              the dry run (`DrawnMergeInput` → `DrawnMergeDryRun`): every check, what would be added and matched counting only what the merger may see, nothing written but its audit entry (dry_run_drawn_merge)
POST   /v1/datasets/{drawn}/merges                      the merge (`DrawnMergeInput` → `Promotion`): one promotion (`promotion-<id>`, trigger drawn_merge) into the target under its policy, reviewed in the target's *Analyst promotions*; audited as merge_drawn_dataset. Since the owner's R127 (Q2, 6 December 2026; `submissions.NEW_ITEMS_MAY_BE_PROMOTED` closed), an item drawn after submitted data began is refused (409 `submit_instead`, in words), nothing recorded; an item held before (the migration's) still goes.
```

A target not offered to this reader (none of that id, another unit's, one they are no Author of, a
composite, a gazetteer) answers 404 `not_a_target`, the same for each, so neither its existence nor
its kind is told (`test_a_composite_a_gazetteer_and_another_units_dataset_are_answered_as_for_none`).
**Map** (the owner's ruling, Amendment 7): each drawn type is mapped onto any type of the target's
live model of its kind, as a Studio load's Map step maps onto the domain model, or onto none (left
out), and `DrawnMergeInput.mapping` says so; a type not listed takes the sheet's proposal. A type
mapped onto its own name goes as L3.4's promotion: the same element gains the target (rule 6). An
item mapped onto another type is written by the load as a **new element** of that type in the
target (an element keeps its type, the store's class, for good): its properties as each was placed
(`PropertyMapping`; one not placed is not carried and stays on the drawing), its handling its
original's (never lower), its drawn provenance, grading and source kept whole (read as written
back, `sources_in_full`), and, for a node, an `inferred` `SAME_AS` back to its drawn original
(`model_version` drawn_merge_retype) in no dataset (ADR-099 Amendment 2 decision 3: the copy and its
original share none), so no case reads it and nothing is joined at query time (rules 5 and 6). A link
that is retyped, or touches a retyped
node, is written new with its ends resolved to the copies. Only what the merger reads is copied:
every copy is built from an element read through them. A type outside the target's model, or a
property outside the chosen type, refuses the merge (422 `not_a_type`, `not_a_property`, the same
for two drawn properties placed in one; `mapping_repeated` for a type or property chosen twice); the
dry run says each property a retyped type does not carry (`not_carried`); the sheet takes the mapping
chosen so far (`?mapping=`, JSON, 422 `not_a_mapping` when unreadable) so that Match offers what the
merge accepts; a copy that breaks its new type's rules (a required
property missing, a link whose type does not join its ends' types) is a problem of its item (422
`check_failed` when ticked); an item of a type mapped onto none is left out, saying so, never
refused for it; a picture or a board's *Same* or *Not the same* on a retyped node is left out with
its reason (made again on the copy). A retyped node's matches are looked for as its new type and
written from its copy. A chosen match must be one the
sheet offers now, of a drawn node that goes (422 `not_a_match`, the same for a node the merger may
not see, another dataset's and none); it is written with the load, in the same transaction, as a
`SAME_AS` that is `inferred` and scored (`model_version` drawn_merge), in the target alone, marked as
the stricter of its ends and within the target's highest (rule 5: a person confirms it later; rule 6:
both nodes stay). An item above the target's highest marking refuses the merge, 422 `check_failed`,
nothing written. A drawing with a merge waiting is refused another (409 `merge_waiting`). A
reviewer's *Details* list the merge's matches as they read them, and each retyped item (while it
waits, its original with `goes_in_as`; once committed, its copy), and an approval checks each again:
one changed since (an end withdrawn or raised, the target's highest lowered, an original's marking,
properties or drawn assertion edited, a mapped type gone from the target's model, a copy the adapter
refuses, a target no longer a source dataset of the drawing's unit) rejects the merge, never leaves
it waiting. A link retyped between two items going in as themselves is refused (it could join a
loaded link the revert would then revert). The sheet and the merge audit the mapping chosen; the
merge, its approval and its revert audit the copies. The revert takes its reverted copies out of
every case's working set; the grading change regrades the copies too. Before the graph commits, the matches' link ids are kept and the drawing's one merge
claimed (`DatasetStore.merge_drawn`, moving the case onto the target in the same Postgres
transaction): of two merges at once one commits and the other is refused 409 `already_merged` with
nothing written; a graph commit that fails after it undoes the claim. Once committed (decision 7) the
drawing's home case reads the target, and the drawn dataset read-only, so the Studio reaches the
drawing no more and an unmerged item is edited or withdrawn by no one (409 `drawing_merged`); its
boards become views (drawing off, layout and sharing kept, the drawn nodes added to the selection but
never counted in `chosen` or `missing`, so nothing above a reader is told); drawing again is a new
board from the view, into the case's layer;
and opening such a view answers `annotations` beside its items (`ViewAnnotation`: the label, the
marking and grading as drawn, the source note, and "Drawn by …, merged as load …" or "not merged"),
read through the reader's own principal, so an item they may not see has none. The revert is the
promotion's (`scripts.revert_promotion`), which also withdraws the merge's matches, and its copies
with their links and `SAME_AS` back, in its transaction (refused while a link written since rests on
a copy, as on a promoted node), and then puts the case back on the drawing and its views back to
boards; without those stores it refuses a drawn merge (`no_merge`).

A deleted view's conversation stays in the store, read by no route: the questions are listed only
through a view the reader may open, so they go with the view. Its pending proposals stay pending
and read by no route either, since each candidate store read leaves out one kept with a view the
request was not let into (`test_a_deleted_views_conversation_and_proposals_are_read_by_no_one`). A view of chosen nodes reads them by id from the graph under the caller's scoped
principal, with the links among those it may show. A filtered view narrows the caller's own
projection of the case's working set. Either way, a result past the working set's cap is the typed
`limit_exceeded` (§4).

**Authorization.** Every route above an investigation id checks the calling
`Principal.org_unit` against that investigation's own `owning_unit` — set once at creation from
the acting principal's own unit, the same shape as `Handling.owning_unit`
(`01_DOMAIN_MODEL.md` §2.2), not a new concept. This is deliberately *not* `clearance`-gated: a
shared, unit-wide investigation with analysts at different clearances is the ordinary case, not
an edge case, and clearance still gates individual node/edge visibility separately (§4's read-time
handling filter). A principal in the wrong unit gets the same 404 an unknown investigation id
would — never a 403 — extending the existence-leak discipline `00_ARCHITECTURE.md` §5 already
requires at node/edge level up to the investigation id itself.

**Access by level (ADR-052; by unit and role since Amendment 13, R90).** The unit check above stays
(the case's unit among the person's units, ADR-145 Amendment 21's one helper, in the query). On top
of it a principal must hold a level on the case, which comes from their role: a holder of
`work_cases` (Analyst, Data engineer) is an Editor of every case of their unit, a holder of
`read_cases` (Reports viewer) a Viewer, and the case's Author grant gives Author. A Viewer's level opens only the routes whose right the person also holds: the case's graph, documents, links, boards, sites, events, Explore and its live stream ask `investigate`, which a Reports viewer does not hold (R100: viewers see published reports only; ADR-112 Amendment 10, held by `tests/services/api/test_case_route_rights_sweep.py`). The case routes left open to a Reports viewer are named there with their reasons; the case's saved views, its working set's members, its batch expansions, its live stream and its site plans ask `investigate` too (the owner's ruling R103 of 6 December 2026; Amendment 10 point 4). Person and team
grants at Editor or Viewer and the unit-wide level are no longer read; a dashboard identity takes no
level from its role, only the cases Admin › Dashboards chose for it (ADR-052 Amendment 14). A person
whose unit is not on the declared list opens nothing. Each route declares the level it needs
(`_authorized_at` in `services/api/app.py`), and `tests/services/api/test_investigation_levels.py`
holds the table below and fails any route that is missing from it or declares a different level. No
level at all is the same 404 as an unknown case; a level that is too low is a 403. A grant never
widens what the unit, clearance and handling rules allow. Cases have a name; the creator is the one
Author, who hands the case over (`PUT …/author/{account}`), and Admin › Cases changes it (ADR-052
Amendment 13); every Analyst and Reports viewer of the unit reaches a new case at once, with no
sharing to set up. A Reports viewer opens the case reads whose right they hold, or that name none,
and no write (ADR-112 Amendment 10; `test_reports_viewer_case_reads.py` classes and calls every case
route).

| Level | Routes under `/v1/investigations/{id}` |
|---|---|
| Viewer | `GET` the case; `access` and `access/history` (GET: the reader's level, the case's unit and Author, its history; ADR-052 Amendment 13); `tab` (PUT: the caller's own flag, ADR-084); `working-set/members` (GET; the owner's ruling R68: the level alone, no right), `views` (GET, POST), `views/{view}` (GET, DELETE), `views/{view}/share` (POST; ADR-144: saving, sharing and deleting also need `investigate`, and only a view's creator shares or deletes it); `batch-expansions/{job}` (GET; ADR-151: the requester's own job alone, any other not found); `boards` (GET), `boards/{board}` (GET), its `matches` and `pictures` (GET), a node's `picture` (GET), `drawn-watches` (GET) (ADR-143: also `investigate`); `datasets` (GET, ADR-099); `search`, `suggest`, `paths` (POST, ADR-099); `explore/counts`, `explore/most-connected`, `explore/busiest-links`, `explore/busiest-days`, `explore/groups`, `explore/whats-new`, `explore/starter-questions`, `nodes/{node}/shared-contacts` (GET, ADR-100); `expand/preview`; `patterns/preview`, `patterns/run`, `patterns/ask` (POST), `patterns`, `patterns/{pattern}` (GET); `compute/{metric}`; `connection-strength`, `rarity` (POST) and `strength-influencers` (GET; ADR-139); `resolution/threshold` (GET); `resolution/explain/{cluster}`; `hotlists`, `monitors`, `alerts`, `alerts/{alert}` (GET, ADR-099 Amendment 3); `rules`, `alert-queue`, `alert-queue/counts`, `alert-queue/{alert}`, `ownership/{node}`, `kyc/{node}`, `risk/{node}` (GET, ADR-109); `questions` (GET, ADR-098); `ingest/candidates` (GET); `dossier/documents/{doc}`; `documents/{doc}/reader`, `documents/{doc}/file` (GET); `history` (GET); `brief` (GET, ADR-128); `judgements`, `gaps`, `assumptions` (GET); `links/{edge}/notes`, `links/{edge}/history`, `links/{edge}/events` (GET); `link-types` (GET, ADR-090) and `link-types/promotable` (POST, ADR-143 decision 9); `sites/{site}` and its `image` (GET); `events/holders` (GET, ADR-099 Amendment 9); `trends`, `trends/options`, `trends/{trend}/figures` (GET) and `trends/preview` (POST); `published/dossiers`, `published/dossiers/{dossier}`, `published/reports`, `published/reports/{report}` (GET; also `read_reports`, below) (the routes under `packs`, their `history` and `published` and the case's `published`, which this row once held, were removed by R124: ADR-113 Amendment 6); the delta stream |
| Editor | `boards` (POST), `boards/{board}` (DELETE), its `share`, `items`, `links`, `matches` (POST), `layout` (PUT), a node's `picture` (PUT, POST), `board-items/{item}` (PATCH) and its `withdraw` (ADR-143: also `submit_data`, since FC8, and the board's creator alone); `seed`; `expand`; `batch-expansions` (POST; ADR-151: also `investigate`, re-checked when the job runs); `working-set/add-by-identifiers` (ADR-128); `working-set/add-by-ids` (v0.6.0 #5); `nodes` (DELETE); `nodes/{node}/confirm`, `retract`, `suppression-mark` (POST, DELETE; ADR-099 Amendment 1); `links-among` (ADR-098); `explore/starter-questions/{question}/run`, `nodes/{node}/shared-contacts/{other}/canvas` (ADR-100); `resolution/threshold` (PUT), `link`, `split`; `patterns/save`; `hotlists`, `monitors` (POST); `hotlists/{hotlist}/audience` (PUT, ADR-133); `alert-queue/{alert}/claim`, `release`, `disposition`, `canvas`, `assign`, `alert-assignees` (GET, ADR-133), `ownership/{node}/canvas` (ADR-109); `questions` and `questions/will-read` (POST) and `questions/candidates/{candidate}/accept`, `reject` (ADR-098); `documents` (POST), `documents/{doc}/extract`, `designations`, and its candidate `accept`, `reject`; `ingest/extract`, its candidate `accept` and `reject`; `links/{edge}/events/documents`, `links/{edge}/events/{event}/extract` and its candidate `accept`, `reject`; `history/{step}` (restore); `judgements`, `gaps`, `assumptions` (POST); `links/{edge}/notes` (POST), `links/{edge}/notes/{note}` (PUT, DELETE), `links/{edge}/change` (POST); `link-types` (POST), `link-types/{proposal}/withdraw` (the proposer or an Author, ADR-090); `export`; `sites` (POST), `control-points`, `grid`; `trends` (POST), `trends/{trend}` (DELETE) (the routes under `packs`, which this row once held, were removed by R124: ADR-113 Amendment 6) |
| Author | `PATCH` the case (rename); `DELETE` the case (a soft remove: it then reads as not found to everyone, nothing is deleted, ADR-052 Amendment 7; the unit's `osprey-admin` may too, through the same safety net); `datasets` (PUT: what the case reads, ADR-099 decision 3); `author/{account}` (PUT: Hand over, `work_cases`); the case brief's writes (`brief/priority`, `brief/requirements` and each requirement's text, `status`, removal and `attachments`, ADR-128; also `investigate`, as the brief's read); `rules` (POST), `rules/{rule}/retire`, `rules/audit` (GET; the admin's safety net reaches this one too) (ADR-109); `strength-influencers` (PUT: the case's own influencers, ADR-139). An `osprey-admin` in the case's own unit may also use these without holding a level (the safety net, audited as `access_admin_override`); that gives no other access. |
**A right is an action; `investigate` is the right to read the case** (the F2/C4 sweep of 8 December 2026; R162(3); rules 3 and 4). A case route whose answer, refusals or computation rest on what `investigate` guards (the graph, its documents and e-mails, its assessments, its analytics events, its link-type proposals and notes, its site plans) asks `investigate` after its own right, so a custom role holding the action without it reads nothing through the action; no built-in role is touched, as each that holds these rights holds `investigate`. Beside the rows below that say so, this holds for `documents` (POST), `documents/{doc}/designations`, `documents/{doc}/extract` and its candidates' `accept` and `reject`; `links/{edge}/events/documents`, `links/{edge}/events/{event}/extract` and its candidates' `accept` and `reject`; `questions` and `questions/will-read` (POST) and `questions/candidates/{candidate}/accept`, `reject`; `link-types` (POST) and `link-types/{proposal}/withdraw`; and a node's `picture` (PUT, DELETE). A case route left without it either is in a place a built-in role reaches without it by design (Rules and alerts, Reports, the feeds, the rule audit, removing a case) or rests on nothing it guards (the case's own record, settings and datasets, the person's own hotlists and watches, the rules' place, trend definitions); `tests/services/api/test_case_writes_ask_investigate.py` lists each, with its reason, and fails for a new case route without `investigate` that is in neither list.

`GET /v1/investigations` lists the cases the caller holds a level on (id, name, their level, created,
created by, whether the caller has closed the case's tab, and the names of the
dataset it chose, never its analyst layer). `GET /v1/investigations?q=<words>` narrows that list to the cases whose
name holds the words, letter case aside (0.7.5 group 4, the owner's ruling of 5 December 2026: the frame's context bar searches the
person's own cases outside a case, `FRAME_SKETCH_v3` layer 5). It narrows the caller's own list and never widens it: the list is the
adapter's (`list_for`), so a case the caller holds no level on changes nothing, whatever its name, and no count moves (rule 3;
`tests/services/api/test_investigation_list_search.py`). `q` is named once, 1 to 200 characters once trimmed, else 422 `q_refused`.
`POST /v1/investigations` takes `dataset_ids`, exactly
one existing source or composite dataset of the caller's unit; none, two, another unit's, or a
`new_dataset_name` is 422 `dataset_refused` and nothing is made (ADR-099 Amendment 12 item 6 and
Amendment 17, R86: a new case never makes a dataset; datasets are made only through Load data). The case's analyst layer
is made with it (ADR-143 decision 1; `01_DOMAIN_MODEL.md` §2.2a). No case is made from another
since L3.2; one made so since L3.1, until the upgrade turns it into a view, reads its original's chosen
dataset and layer, read-only, holding none of its own: a mark or link made in it is 409
`original_layer_read_only` (ADR-144 Amendment 1 decision 2; its code before L3.2 named the retired
kind of case, renamed by Amendment 2). A case opened from an alert reads the
dataset and gets an empty layer of its own (ADR-143 Amendment 1 item 3). Under a case, what is written joins its source; an entity marked
by hand and a manual link or split join its layer (ADR-143 Amendment 1). A case reading a composite
writes nothing but into its layer: every other write is 409 `composite_read_only` ("do this in a
case that reads that dataset"), and so is any write into a composite's id (ADR-099 Amendments 14
and 15; the Studio's routes of a composite too). Its monitors keep working, their alerts raised into
its layer, and its scheduled loads are refused, each slot in words. No case is made from another
(ADR-144 Amendment 1): a smaller part of a case is a case view (above). `GET .../access` shows anyone
who opens the case their own level, the case's unit and its Author, with display names (`names`,
ADR-106: only ids the answer carries), and to its Author holding `work_cases` the dashboard
identities chosen to pull it (ADR-052 Amendments 13 and 14). The one grant left to give is a dashboard identity's,
named by account id, at Viewer; anyone else is 409 `not_shared_one_at_a_time`.

`POST /v1/investigations` needs no grant. The Glass's case picker and the demo seeds' grants
(`scripts/case_seed.py`) are built; a Share panel in the Glass is not, so a grant is made through the
routes above. The listing has no counts yet; they need the working set read under the caller's handling filter.

### 3.2 Working set

```
WS     /v1/investigations/{id}/stream          bidirectional delta channel
POST   /v1/ws-ticket                           short-lived single-use ticket for the stream above
POST   /v1/investigations/{id}/seed            seed from a search result or saved subgraph
POST   /v1/investigations/{id}/expand          apply an expansion
POST   /v1/investigations/{id}/expand/preview  cardinality only, no mutation; and link_count, the asked type's links at the node the reader may see (ADR-098 Am 8)
POST   /v1/investigations/{id}/batch-expansions          the cap's promote_to_batch: the refused expansion queued for the worker, 202 (ADR-151)
GET    /v1/investigations/{id}/batch-expansions/{job}    the job in words: queued, running, done (what it found, its kept ids counted again as the reader is now; no view, R146), refused with figures, or failed; the requester's alone (ADR-151, Amendment 1)
DELETE /v1/investigations/{id}/nodes           remove from the working set (not from the Vault)
GET    /v1/investigations/{id}/working-set/members  the working set as the reader may see it, `{nodes, edges}` (R68)
POST   /v1/investigations/{id}/working-set/add-by-identifiers  count, then add, a list of identifiers (ADR-128 decision 1)
POST   /v1/investigations/{id}/working-set/add-by-ids  an Ask & Chat answer's items, and a page's *Add to the case's graph*, put on the canvas by id (v0.6.0 #5; GG2f1b):
                                                `{node_ids, link_ids}` read as `seed` reads them (each through the
                                                Vault for the case's reader, a link kept only where both its ends are
                                                readable and on the canvas or in the add; rule 3), the cap counted as
                                                any add's and refused with `limit_exceeded` (rule 2); answers the add
                                                and `not_shown`, how many asked for are not on the canvas, never which
```

**`working-set/members`, the owner's ruling R68 (4 December 2026, option (b)).** A plain read of the case's working set, for the
case map's "the graph now" mode (`/cases/map?case=<id>&graph=now`) and the pages' Graph | Map switch. Behind the case's level alone,
as the stream and the views are, so every reader of the case's graph reads it, with `investigate` or without. It writes no item; like
the stream, it first clears the stored copies a settle re-marked (ADR-109 Amendment 10). A shared case's stored set may hold more than
the cap (ADR-124 decision 2), so the route first counts the reader's own projected view, as `sync` does before a snapshot
(`WorkingSetService.view_breach`): past a cap it answers rule 2's typed `limit_exceeded`, a 409 with the reader's own figures and the
two options, and no item. Within the caps it answers `WorkingSetService.visible_membership`, the projection the stream's snapshot
runs for the same reader (`_project`): an item the reader may not see, an item of a dataset the case does not read, and a link to
either are left out, and the answer is a `Subgraph`, `{nodes, edges}` sorted by id, with no count of what was left out, so a working
set that held a hidden item answers byte for byte as one that never did (rule 3). Unlike the snapshot, it carries no reader's clusters
(step 3h): the map lists the items uncollapsed. A reader with no level on the case
is the same 404 as a case that does not exist. Its access-control test is at the route, offline and on Postgres and ArcadeDB
(`tests/services/api/test_working_set_members_route.py`, `test_working_set_members_route_store.py`; rule 4, R16), shown red with the
projection handed a SECRET-cleared reader.

**`/v1/ws-ticket`, ADR-050 objection 8.** A browser's native `WebSocket` cannot set an
`Authorization` header, so the stream above is opened with `?ticket=<value>` rather than a bearer
token in the URL. This route is the only way to obtain one: authenticated the ordinary way, it
mints a random, single-use value — bound to the calling principal, redeemable exactly once, and
expiring in 30 seconds — and returns it. A bearer token placed in the stream's own URL instead of a
ticket is refused outright, not merely accepted as a fallback. The ticket binds the identity only:
the stream scopes it to its case's datasets when it is redeemed (ADR-099 Amendment 7), as every
case route's principal is, and everything it sends is projected for that reader.

The delta protocol, client-bound:

```json
{"seq": 412, "op": "add",     "nodes": [...], "edges": [...]}
{"seq": 414, "op": "remove",  "node_ids": ["..."], "edge_ids": ["..."]}
{"seq": 415, "op": "reproject", "reason": "resolution_threshold"}
{"seq": 417, "op": "snapshot", "nodes": [...], "edges": [...], "withheld": true}
{"seq": 418, "op": "replace_edge", "old_edge_id": "...", "edge": {...}}
{"seq": 419, "op": "view_over_cap", "would_be": {...}}
```

Every delta is projected for its reader before it is sent (ADR-124 decision 4). A delta names only
what that reader may see: a removal names only ids they may read, a reproject carries no figures
and no cluster ids (a marker: each reader's own clusters come with their own seed, expansion,
snapshot and threshold answers, ADR-124 Amendment 19),
and a replacement that would name a hidden link is sent as a removal, an addition, or nothing,
by ADR-124's four-row table. The stored form of a removal or a replacement carries a record of what
it removed; the record is never sent. There is no `update` operation and no `notice` operation
(ADR-124 Amendments 4 and 6).

`replace_edge` (ADR-080) is sent when an analyst changes a link the reader may see on both sides:
the client takes the old link out and puts the new one in at the same step, so no screen shows both
or neither.

Sequence numbers are monotonic per investigation. A client that misses a sequence reconnects and
requests a full snapshot rather than attempting to patch — silent divergence between the
server's picture and the analyst's is the failure this protocol exists to prevent. `snapshot` is
that full-state response. Only the full snapshot `sync` returns carries `withheld`: true when the
case holds any node or link whose own handling the reader may not view, judged without datasets;
every other snapshot and delta carries none (ADR-124 decision 5). The Glass shows it as the one
standing sentence, "This case holds material you are not cleared to see.", with no number.

`view_over_cap` is sent instead of a snapshot or a delta when the reader's own projected view has
passed the working-set cap, with the reader's own figure only; the stream then sends nothing more on
that connection until the reader tries again (ADR-124 decision 2, Amendment 9).

Withheld means withheld from this reader by handling, and nothing else. No delta, snapshot or
response carries a count of what is withheld from the reader (ADR-124 decision 1). What may still
vary with it is limited to the existence signals ADR-124 decision 12 accepts (the standing sentence
among them) and the residuals its amendments record. A link whose end has left the working set (removing a node leaves its links
in the store) is left out of every read.

### 3.3 Query and analytics

```
POST   /v1/investigations/{id}/search      federated search across graph, documents, index, within the case's datasets (ADR-099)
GET    /v1/datasets                     the source and composite datasets of the caller's unit, for a new case to name (ADR-099); never an analyst layer, for any role (ADR-143 decision 1); none to a caller holding no right (Amendment 11)
POST   /v1/datasets                     a new, empty source dataset of the caller's unit (`{"name": ...}`), audited (ADR-099); Load data's alone, `edit_pipelines` (C2, R101, R86); 422 unit_not_on_the_list for an undeclared unit
POST   /v1/datasets/composites          a composite of two or more of the caller's unit's source datasets (`{"name", "member_ids"}`), audited; a member of another unit, a missing one, a composite or an analyst layer is 422 `dataset_refused`, one answer for all (ADR-099 Amendment 12 item 2); `edit_pipelines` (C2)
POST   /v1/datasets/drawn              *New drawing board* with no case (`{"name", "pack", "highest_marking"}`, create_case): a drawn dataset, its domain model live at version 1 and its home case, the maker its Author, audited; a highest marking above the maker's clearance is 409 `above_your_clearance`, one not of the scheme 422 (ADR-143 Amendment 2 decisions 3 and 5)
POST   /v1/investigations/{id}/suggest     type-ahead: nodes whose identifiers start with what is typed (ADR-059), within the case's datasets (ADR-099)
GET    /v1/investigations/{id}/explore/counts          nodes per entity type and links per link type the analyst can see, within the case's datasets (ADR-100)
GET    /v1/investigations/{id}/explore/most-connected  nodes by visible degree, most first, with the total ranked; ?entity_type, ?limit (1-50), ?offset (ADR-100)
GET    /v1/investigations/{id}/explore/busiest-links   links by the records each stands for, most first, each with both ends; ?edge_type, ?limit, ?offset (ADR-100)
GET    /v1/investigations/{id}/explore/busiest-days    the case's days by events, most first, from its daily histogram; ?limit, ?offset (ADR-100)
GET    /v1/investigations/{id}/explore/groups          the case's largest groups and the nodes bridging them, from its link structure; over the working set's caps, limit_exceeded (ADR-100)
GET    /v1/investigations/{id}/explore/whats-new       the latest loads into the case's datasets, and the nodes colleagues confirmed or marked for suppression there, each named only where the reader sees it (ADR-100)
GET    /v1/investigations/{id}/explore/starter-questions    query-builder chains that suit the types the case's datasets hold, as the reader sees them (ADR-100)
POST   /v1/investigations/{id}/explore/starter-questions/{question}/run    an offered question's matches and the links among them onto the canvas; counted first, too_many_matches at the query builder's limit (ADR-100)
GET    /v1/investigations/{id}/nodes/{node}/shared-contacts    who shares (`edge_type` required) at least two of this node's contacts by the link type, most first, counted as the reader (ADR-100)
POST   /v1/investigations/{id}/nodes/{node}/shared-contacts/{other}/canvas    the two (`edge_type` required), their shared contacts and the links among them onto the canvas, all or limit_exceeded, Editor (ADR-100)
POST   /v1/investigations/{id}/paths       k-shortest paths between two entities, within the case's datasets (ADR-099)
POST   /v1/investigations/{id}/connections the fewest degrees connecting two nodes and the routes there, or the routes at a degree asked for (ADR-116)
POST   /v1/investigations/{id}/patterns/preview   cardinality estimate for a visual query, within the case's datasets (ADR-099)
POST   /v1/investigations/{id}/patterns/ask   a question to the model, given only the case's vocabulary and the question; the proposed pattern is validated against the ontology and ADR-121 and returned with a one-line explanation and the preview's count, nothing run; `$selected_n` resolves only to selected nodes the reader may see; 422 `could_not_express`, Viewer with the `ask_model` right (ADR-129). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/patterns/run   execute; large results return a job id, which keeps the case's datasets (ADR-099)
POST   /v1/investigations/{id}/patterns/save   persist the calling principal's own pattern, in the case's first dataset (a version bump if it exists, in its own dataset), Editor (ADR-099 Amendment 3)
GET    /v1/investigations/{id}/patterns   the calling principal's own saved patterns of the case's datasets (and any saved before ADR-099 Amendment 3, until placed), Viewer
GET    /v1/investigations/{id}/patterns/{pattern_id}   load one of them (?version= for an older one); another dataset's is 404, as a missing one, Viewer
POST   /v1/analytics/histogram          cross-filter histogram set
POST   /v1/analytics/events             the case's events the reader may see (`EventListRequest` → `CaseEventPage`: the total, and each event's `event_id`, `edge_type`, `occurred_at` and its `source` and `target` as `{id, label}`, each end named as the reader reads it from one `get_nodes` per page, and nothing else of the store's row), newest first, a page (`offset`, `limit` at most 200) with the total, for the Timeline's list and its week (FC6, R100; ADR-089's `list_events`): gated at the case's Viewer and read as its own events, as every body-scoped analytics read; an event with an end the reader may not see is neither listed nor counted, in the adapter's query (rule 3), so every end is the reader's to read; one the graph does not give them fails the page closed, a 500 in the service's own words, logged, naming nothing and never a partial row; investigate; audited as analytics_events
POST   /v1/analytics/cross-filter       the same cross-filter, one histogram per requested dimension
POST   /v1/analytics/first-seen         when each node and link first appears in the window, for the timeline's playback (ADR-087)
GET    /v1/investigations/{investigation_id}/links/{edge_id}/events   the events behind one link (the emails between two addresses), newest first, paged, Viewer (ADR-089)
POST   /v1/investigations/{investigation_id}/links/{edge_id}/events/documents   the emails on the link inside a window written as Documents and put on the canvas, or limit_exceeded, or not_documents (422) when no event carries text, Editor (ADR-092)
GET    /v1/investigations/{investigation_id}/documents/{document_id}/reader   a Document's full text with its accepted entities marked, for the full-screen reader, Viewer (ADR-092)
POST   /v1/investigations/{investigation_id}/documents   a file (image, video, text) added to the case as a Document, held by a node if one is named, with a marking and a legal basis, which the Document stores and keeps; the answer gives the stored one only as the uploader's own read of the Document would, else none (ADR-094 Amendment 2); a marking above the deployment's highest is refused before the body is read, 422 `above_the_deployments_highest_marking` (ADR-148 decision 10), Editor (ADR-094)
GET    /v1/investigations/{investigation_id}/documents/{document_id}/file   a held Document's file (image, video, kept text) from the media store, Viewer (ADR-094); a PDF is sent as a download, never shown in a page: `application/pdf` with `Content-Disposition: attachment; filename="document.pdf"`, the route's own name, never one a loader gave (the owner, 26 November 2026)
PUT    /v1/investigations/{investigation_id}/nodes/{node_id}/picture        one entity's own picture, an image Document that DEPICTS it, replacing the one seen before (kept); marking and legal basis required, the basis stored and kept on the image Document, not on the `DEPICTS` link, and answered as the documents route answers it (ADR-094 Amendment 2); a marking above the deployment's highest refused before the body is read, 422 `above_the_deployments_highest_marking` (ADR-148 decision 10); 409 `composite_read_only` in a case reading a composite ("do this in a case that reads that dataset"), nothing written (ADR-099 Amendment 15), before any file is stored, Editor (ADR-105)
DELETE /v1/investigations/{investigation_id}/nodes/{node_id}/picture        back to its type's picture; its own is kept, no longer shown; 409 `composite_read_only` in a case reading a composite ("do this in a case that reads that dataset"), nothing written (ADR-099 Amendment 15), Editor (ADR-105)
GET    /v1/investigations/{investigation_id}/nodes/{node_id}/picture        the entity's picture's file, to someone who may see it; one they may not answers as none, Viewer (ADR-105)
POST   /v1/investigations/{investigation_id}/pictures                       which of these entities have a picture of their own the caller may see, Viewer (ADR-105)
POST   /v1/investigations/{investigation_id}/documents/{document_id}/extract   entities from a held Document by kind: text, an image described and read, a video transcribed; `using`: `recogniser` (the default, ADR-098) or `model`, Editor (ADR-094)
POST   /v1/investigations/{investigation_id}/documents/{document_id}/designations   words in a Document marked as an entity by the analyst: kept as the person's own suggestion among the document's findings (`{suggestion_id}`), in the case's analyst layer (ADR-143 Amendment 1; 409 `no_analyst_layer` when the case reads nothing, and nothing is kept); never a node or a link, nothing published to the case's graph (R94, FC10: a suggestion becomes data only when a person places it on the board), Editor (ADR-098)
POST   /v1/investigations/{investigation_id}/links-among   the links among nodes already in the view (all, or the named ones), all or `limit_exceeded`, Editor (ADR-098); with `degree` 2–6 and 2–8 named nodes, also the routes between them within it (Amendment 4)
GET    /v1/investigations/{investigation_id}/datasets   the dataset the case chose (a source or a composite; never its analyst layer), Viewer (ADR-099, ADR-143); audited as get_investigation_datasets, as GET the case is (no dataset or count in the row), a refusal as access_denied
PUT    /v1/investigations/{investigation_id}/datasets   what the case reads (`{"dataset_ids": [one]}`, a source or composite of the Author's unit; else 422 `dataset_refused`, one answer for two ids, another unit's, a missing one and an analyst layer), audited before and after, Author (ADR-099 Amendment 12)
POST   /v1/investigations/{investigation_id}/questions   a question to the model about what the analyst reads from (`read_from`: `selection`, the selection, its links and their Documents; `graph`, every item, link and Document in their view; `case`, *Whole case*, refused 422 `read_from_unavailable` in words until the case's search is called; none is the selection when there is one, else the graph), every Document with text read whole and the graph facts of the same scope, within the timeline window when one is set; the answer cites Documents and `[G-n]` facts, carries the `read` summary (documents, documents with no text, items, links, events, selected, the first selected, as the asker may see them) and its proposals are pending findings; with no Document to read it answers from the links and events and the `read` summary says so (no refusal for want of documents); nothing in scope 422 `nothing_to_read` in words; documents and facts together past the budget refused 409 `limit_exceeded` with its two options, never trimmed (ADR-129 decision 1, Amendment 1); the answer's `in_dataset` as the conversation's, for the asker, Editor (ADR-098 decision 4, Amendment 7)
POST   /v1/investigations/{investigation_id}/questions/will-read   what the same body would read, as the `read` summary, and the engine and model that would answer it as the routing decides, with each engine that cannot and its reason (no model for questions, the case's data, the material's handling) or the routing's refusal in words; nothing is sent; the same refusals as asking, Editor and `ask_model` (ADR-098 Amendment 7, ADR-135 Amendment 12)
GET    /v1/investigations/{investigation_id}/questions   the case's questions and answers: citations of Documents the reader can see, proposals of their unit in their present state; FC10, the owner's ruling of 9 December 2026: `in_dataset` names the answer's pending proposals already in the case's datasets, read as the reader exactly as the findings list reads its suggestions (`_already_in_dataset`; rule 3: never an item they may not read), so the page says "already in the dataset" and offers no review on them; never stored, Viewer (ADR-098 decision 4)
POST   /v1/investigations/{investigation_id}/questions/candidates/{candidate_id}/accept   one proposal accepted: an inferred node and its `MENTIONED_IN` link onto the canvas, Editor (ADR-098 decision 4)
POST   /v1/investigations/{investigation_id}/questions/candidates/{candidate_id}/reject   one proposal rejected; nothing is written, Editor (ADR-098 decision 4)
POST   /v1/investigations/{investigation_id}/documents/{document_id}/candidates/{candidate_id}/reject   *Dismiss* one finding from a held Document, with the person's reason if given (`{reason}`, at most 500 characters, optional; FC10): kept with who dismissed it and why; nothing is written; 409 `candidate_not_pending` once placed or dismissed; a finding of another Document is answered as one not there, as Place answers it. Editor (6 October 2026)
POST   /v1/investigations/{investigation_id}/documents/{document_id}/candidates/{candidate_id}/place   FC10 (R94; C-0529), *Place on the board*: `{board_id, marking, grading}`. The finding drawn on the placer's own board through the board's own `declare`, exactly as `boards/{board_id}/items` draws an item: Added, asserted by the placer (rule 5: never a model's act, confirmed only by another's Verify and a third's Merge), the Document its `source_document`, a source note quoting the finding's words and saying who found them; the finding is then `placed`, with the board and the item. The item holds the Document's words, so the Document's handling is its floor (rule 3): a marking below the Document's is refused, 422 `below_the_document`, before anything is written, and the item carries the Document's handling, action and sanitisation codes, never its legal basis. In order: the Document as the caller (the 404 of one not there), the finding (the missing finding's 404 for one of another unit, out of reach, or of another Document), 409 `candidate_not_pending` once placed or dismissed, the board as the items route asks it, the grade; then one claim (two at once: one places, the other 409), the drawing, and a drawing refused (the board's own words, as its items route) gives the claim back, so the finding is a suggestion again; one that fails after the item's node is written keeps the claim and records the item, so the finding is never placed twice. 201 `DrawnItemMade`; audited `place_document_finding`. `submit_data` and `investigate`, Editor (`test_document_findings_placed.py`; the store's claim, `test_review_store.py`)
POST   /v1/investigations/{investigation_id}/links/{edge_id}/events/{event_id}/extract   entities from one email, pending for a person to accept; `using`: `recogniser` (the default, ADR-098) or `model`, Editor (ADR-089)
POST   /v1/investigations/{investigation_id}/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/accept   accept one of an email's findings as an inferred node, Editor (ADR-089)
POST   /v1/investigations/{investigation_id}/links/{edge_id}/events/{event_id}/candidates/{candidate_id}/reject   reject one of an email's findings; nothing is written, Editor (6 October 2026)
POST   /v1/analytics/geobins            server-side spatial binning
POST   /v1/analytics/sightings          the "snail trail" — device/location sightings over time (B18)
POST   /v1/analytics/near-incidents     who was read inside a boundary within the person's tolerance (15 minutes by default, echoed) of an incident, most incidents first, then most days, those near fewer than `min_incidents` left out by the Conduit; `state: "inferred"`; past 10,000 incidents or 200,000 reads 409 `limit_exceeded` with the options that would answer it, never cut; investigate, Viewer on the case (0.7.5 piece 6; the owner's rulings R30 and R33, 3 December 2026). An event with an end the person cannot see is never matched, counted, timed or paired (security fix A1, ADR-010 Amendment 3; on since A1, R47)
POST   /v1/analytics/seen-together      when two subjects were read at the same place within the person's tolerance of each other; `state: "inferred"`; past 200,000 reads or 100,000 pairs 409 `limit_exceeded`; investigate, Viewer on the case (as above). The same end rule as near-incidents (A1; R47)
POST   /v1/analytics/geometries         batched geometry lookup — a Location's geometry_ref resolved to WGS84, one round trip for a whole working set
POST   /v1/investigations/{id}/compute/{metric}   submit a metric job over that investigation's own working set. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/connection-strength   each working-set link's connection strength as the reader may see it, with what changed it, and the legend (ADR-139), investigate, Viewer
POST   /v1/investigations/{id}/rarity   shared-attribute rarity over the working set: each entity's highest, and the pairs asked for with their shared attributes ranked; past its cap `limit_exceeded` (ADR-139), investigate, Viewer
GET    /v1/investigations/{id}/strength-influencers   the case's legend (the influencers in force, a case override marked) and its override, investigate, Viewer
PUT    /v1/investigations/{id}/strength-influencers   the case's own influencers and those switched off in it, by its Author; no second person; every version kept and audited, investigate, Author
GET    /v1/strength-influencers   every installation-wide influencer version, newest first, and the weights file's defaults, manage_strength_influencers
POST   /v1/strength-influencers   propose a new installation-wide version, pending until a second person approves it, manage_strength_influencers
POST   /v1/strength-influencers/{version}/approve   a second holder puts the waiting version in force, never its proposer (`403 own_change`), manage_strength_influencers
POST   /v1/strength-influencers/{version}/send-back   send the waiting version back with words (or withdraw one's own), manage_strength_influencers
GET    /v1/jobs/{id}/events             SSE progress stream
```

**Connection strength and rarity (ADR-139).** Both reads start from the working set's membership
narrowed to what the reader may see (as `compute/{metric}` does) and ask the graph adapter as the
reader: strength is each link's stored weight with the influencers in force in the case (case
override, then the installation's approved set, then the weights file's), an influencer applying only
where a record the reader may see evidences the link (or, ADR-139 Amendment 2, the link belongs to a
dataset the influencer names and the reader may read); rarity is the client's share measure (or
`Σ ln(N_visible / df_visible)`, the IDF measure, by the installation's choice) over shared attribute
nodes, per dataset by default (`01_DOMAIN_MODEL.md` §6.1a). Both read the case's composition and
measure, resolved case override, installation version, weights file: under client parity a link's
strength is its rarity term plus the adds (`raw_sum` beside the drawn 0–1 strength), and each pair
asked for carries its parity sum. An installation version (`POST /v1/strength-influencers`) may name
`composition` and `rarity_measure`, in force only once approved; the case's `PUT` may name
`composition`. A dataset-triggered influencer is named to a reader only by the datasets they may read,
in the legend and in the case's override. Neither is stored. The
response carries scores, the influencers' definitions and the reader's own visible attributes, never
`N`, `df`, a corpus count or the weight components (rule 7). An influencer naming a type, property,
value or link type the ontology does not declare is refused `422 influencer_refused`, in words. A
pending version changes nothing; one waits at a time (`409 influencer_change_refused`).

**The analytics reads are case reads (ADR-084 Amendment 2).** `histogram`, `cross-filter`,
`first-seen`, `geobins` and `sightings` carry their case in the body (`EventFilter.investigation_scope`)
and take the same gate as every case route, at Viewer: a case the account holds no level on answers
404 and reads nothing, and the refusal is audited. A case reads its own events alone (ADR-144
Amendment 1 ended ADR-084 Amendment 2's widening to the case another was made from), and so do the
events behind one link and an email extracted from one. `EventFilter.inherited` is always set by the
Conduit, to nothing; a value sent by a caller is discarded.
`geometries` is reference data, not case data, and is unchanged.

**Saved patterns are private to the principal who saved them.** `GET /v1/investigations/{id}/patterns` lists only
the calling principal's own — `PatternStore.list_authorized` filters by owner in the query itself, not
after fetching everything, and `GET /v1/investigations/{id}/patterns/{pattern_id}` applies the same authorization to a single
load. Since ADR-099 Amendment 3 a saved pattern belongs to the dataset of the case it was saved in
and is found only in a case reading that dataset, the dataset clause in the same query. `POST /v1/investigations/{id}/patterns/save` raises the identical
`PatternNotFoundError` (404) when `pattern_id` names a pattern the caller does not own — the same
existence-leak collapse every other route in this surface uses, enforced inside the save itself
rather than a separate ownership check beforehand.

**`POST .../compute/{metric}` is nested under an investigation** — a metric job runs over one
investigation's own working set, never a principal-wide one, so the investigation id is part of
the path, not a body field. Submits a `ComputePort` job (Tier 1 in-process for `local-lite`, a
queued worker for `cluster`) and returns immediately with a job id; `GET /v1/jobs/{id}/events`
streams its progress.

### 3.4 Ingest, extraction, assessment

```
POST   /v1/ingest/upload                multipart; returns a document id and a job id
POST   /v1/ingest/schedule-preview      a schedule in words and its next five runs, or refused in words (ADR-110)
POST   /v1/datasets/{dataset_id}/ingest/recipes/{rid}/schedule/pause    pause the schedule — schedule_pipelines
POST   /v1/datasets/{dataset_id}/ingest/recipes/{rid}/schedule/resume   resume it — schedule_pipelines
GET    /v1/datasets/{dataset_id}/ingest/recipes/{rid}/runs   the recipe's run ledger; counts withheld above the reader
GET    /v1/datasets/{dataset_id}/held-rows   the dataset's rows a check held on a run, or a "use it only" item not found held (IS4f), at or below the reader's marking and none of another dataset (WP-DS item 3 and Q1: Load data > the dataset > Runs > the run); the dataset's gate (another unit's answered as a missing one), read_held_rows, no case level
POST   /v1/datasets/{dataset_id}/held-rows/reject   reject named held rows of the dataset, with a reason, all or none (a row of another dataset, or above the reader, answered as one that does not exist); 409 `composite_read_only` for a composite (`refuse_loading_a_composite`); the dataset's gate, decide_held_rows, no case level
POST   /v1/datasets/{dataset_id}/ingest/recipes/{rid}/held-rows/release   load named held rows of one load into the dataset (a "use it only" row run again as its held run's principal); the dataset's gate, decide_held_rows and the Loader's role, no case level; 409 `composite_read_only` for a composite
GET    /v1/datasets/{dataset_id}/ingest/recipes/{rid}/quota   the Runs tab's quota bar: the recipe's dataset's quota of runs a day and today's runs into it (ADR-141 decision 6); run_pipelines, Viewer
GET    /v1/datasets/{dataset_id}/ingest/recipes/{rid}/owned-externally   the client a deployed pipeline is owned externally by, or null, never who marked it (ADR-141 decision 11, Amendment 1); schedule_pipelines, Viewer
PUT    /v1/datasets/{dataset_id}/ingest/recipes/{rid}/owned-externally   mark it owned externally by one client (`{"client_id"}`), each external run acting as the marker in the pipeline's dataset, no case kept (WP-DS item 3); 409 in words for a pipeline not deployed or with a schedule of its own; schedule_pipelines, Editor; audited as mark_pipeline_owned_externally
DELETE /v1/datasets/{dataset_id}/ingest/recipes/{rid}/owned-externally   take it back (204); schedule_pipelines, Editor; audited as clear_pipeline_owned_externally
POST   /v1/runs                         the run API (ADR-141 decision 10): a service identity's client-credentials token only (a person's is 403), triggering a pipeline owned externally by that client as its owner (`dataset_id`, `pipeline_id`, `version` latest or a number, `external_run_id`); 202 with the run; 404 in words for a pipeline not owned externally by the client, 409 for a stale pin, 429 past a quota
GET    /v1/runs/{run_id}                one external run's status, read back only by the client that triggered it; counts withheld unless the owner may view every marking, a failure in fixed words
GET    /v1/admin/operations/runs        Operations' figures (`?days=`, ADR-141 decisions 7-8): runs, refusals and metering by day and unit, scheduler health, external triggers, quotas and budget alerts, each read in its store's WHERE by the reader's units; counts withheld above the reader; no account id; operate_schedules
PUT    /v1/admin/operations/quotas/{scope}/{key}   set a dataset's or unit's quota of runs a day and its alert share (ADR-141 decision 6); administer_system; audited as set_run_quota
GET    /v1/datasets/{dataset_id}/release   a dataset's release (`?name=&version=`, ADR-140 Amendment 9 decision 4): the `DatasetRelease` manifest and its files, never a credential, owner, membership, folder path or licensed row; edit_target_model and publish_pipelines; audited as export_dataset_release; `{files}` alone: a pipeline marked above the caller is left out and nothing in the answer counts it (the security batch's S9; the page and the command say so in words that are the same whatever was left out)
POST   /v1/datasets/{dataset_id}/release/import   a release's files judged as Connect, Map, dedupe and the canvas judge a draft (`?dry_run=true` writes nothing), landed as drafts only; refused whole in words; an in-progress model draft of another person refused, naming them, and the importer's own replaced only with `?replace_own_draft=<the draft's version>`, as the dry run names it (CARRIES row 90); edit_target_model and edit_pipelines; audited as plan_dataset_release_import or import_dataset_release
GET    /v1/datasets/{dataset_id}/run-order   the dataset's stored run order (slice IS6a; ADR-141 Amendment 2 point 6; the owner's rulings of 24 November 2026), as "runs after" links: `{dataset_id, version, saved_by, saved_at, entries: [{pipeline_id, runs_after}]}`, version 0 with no person or time when none is saved. Behind the dataset's own gate (404, as for a dataset that does not exist, for anyone whose cases do not read it) and `edit_pipelines`, the right the dataset map needs to read the pipelines at all. **Only the links among the pipelines the reader may see** (read through their own listing of the dataset's pipelines): a link naming one they may not see is not shown, a pipeline left with no link is not shown at all, and no count of what was left out is anywhere in the answer (rules 3 and 7)
PUT    /v1/datasets/{dataset_id}/run-order   saves the order as the person now has it (`{expected_version, entries}`), a new version with who saved it and when; same gate and right. **`expected_version` is required** (0 when none is saved; a body with none, or one that is not a whole number of 0 or more, is 422), and an order that has moved on is 409 `run_order_refused` in the store's words ("you meant version N ... it is now version M ... read it again"), nothing changed. **A cycle among the pipelines the saver sees is 422 `run_order_cycle`**, in words naming the pipelines in it; a cycle that closes only through a pipeline they cannot see is stored, and they are told nothing of it, since refusing it would tell them a path exists through one (rule 3; the owner's ruling of 25 November 2026, which amends his ruling 3 of 24 November for that case only). A stored order whose links make a cycle is refused at the run, by the part that runs it, in words to whoever runs it or can see every pipeline in it. A pipeline that is not one of this dataset's the saver may see (another unit's, another dataset's, one placed in none, a previous version, one that does not exist) is 422 `run_order_refused` in one set of words. An undeployed pipeline may be in the order. A save keeps every stored link naming a pipeline the saver cannot see. Audited (`save_run_order`: the dataset and the number, nothing of the pipelines). Nothing is run
POST   /v1/datasets/{dataset_id}/loads   starts a whole-dataset load as the person (slice IS6b1; ADR-141 Amendment 2 points 1 and 2, and Amendment 4, approved by the owner on 29 November 2026 and not yet applied; ADR-140 Amendment 25: on the dataset, never a case): `{expected_order_version}` (required, a whole number of 0 or more) -> 202 `{load_id, status: "running"}`. Run now's gates, in its order: `run_pipelines` (the Loader role is that right), the dataset's own gate (another unit's dataset and a missing one answer 404 alike), no load into a composite or a drawn dataset. It runs every pipeline of the dataset the person can see (read through their own listing), each at its deployed version, one at a time in the stored order (among the ready, by name with case ignored, then by identifier; with no order stored, by name), each as Run now runs one, as the person, with the trigger `dataset_load`, under Run now's refusals (a source above their clearance, files changed since Test, the quotas). A pipeline that fails, is refused at its own start or is not deployed stops only those set to run after it, each "not run" naming the pipeline it waited for; the rest carry on. **Refused before anything runs, with no load recorded**: a number that has moved on (409 `run_order_refused`); **an order through a pipeline the person cannot see** (409 `dataset_load_refused`, one sentence that names no pipeline, counts none and is the same whatever is hidden, judged on the stored links before any pipeline is read for its version; rule 3); a cycle among their own (422 `run_order_cycle`, naming them); a load of their unit's pipelines of this dataset already running (409 `dataset_load_running`, naming who started it and when; another unit's load is neither checked nor named). The load is kept in `dataset_loads` with its steps, written before each run and after it, and a heartbeat; one whose heartbeat is older than its bound does not hold the next start. Audited under *Datasets* (`start_dataset_load`, `refuse_dataset_load` with its reason's code, `finish_dataset_load` with the counts of ran, failed and not run, all the person's own)
GET    /v1/datasets/{dataset_id}/provenance   Load data's provenance report (FC15; the prototype's `provrep`): `?period=7d|30d|all`; where the dataset's items come from, counted by the graph as the reader (`dataset_items_by_load`, the access step in the store's query), by the pipeline that loaded them (one the reader's own listing holds, by name), merged from cases, other loads (never named) and what no load wrote; and the period's runs of the reader's pipelines, whole, counts withheld where the reader may not view a run's source (each run's Links updated `links_merged` and Rows withdrawn `rows_withdrawn` among them, `null` for a run recorded before them: ADR-110 Amendment 21); audited read_dataset_provenance; the dataset's gate and edit_pipelines
GET    /v1/datasets/{dataset_id}/loads   the dataset's whole-dataset loads the reader may see (slice IS6b2; ADR-141 Amendment 4 item 8), newest first: `{loads: [{load_id, started_by, started_at, finished_at, status, status_words, ran, failed, not_run}], next_before}`, `limit` 1 to 50 (default 50; above it is 422, never cut) and `before`, the cursor a page gave (another is 422). Behind the dataset's own gate and `edit_pipelines`. **A load is listed only for a reader whose own listing holds every pipeline in it** (one with no step, only for its starter's unit), filtered before the page is cut, so a load they may not see is neither listed, counted nor moves the cursor (rule 3). `status` is `did_not_finish`, never `running`, for a running load whose heartbeat is past its bound
GET    /v1/datasets/{dataset_id}/loads/{load_id}   one load's report (IS6b2): who started it and when, the order's number or that none was stored, its status, a summary of how many ran, failed and were not run, `where_it_stopped` in words, and its steps in the order they ran or were planned, each with the pipeline's name in the reader's listing, its version, its outcome in words and `counts`, the ledger's view of its run for this reader (withheld where it wrote at a marking they may not view, with `counts_words` saying so, never 0; said where its record cannot be read). Same gate and right. A load of another dataset, one holding a pipeline the reader cannot see, and one that does not exist are one 404
GET    /v1/investigations/{id}/data-feeds   the pipelines feeding the case (Viewer, read_data_feeds)
GET    /v1/admin/schedules              every schedule (operate_schedules)
GET    /v1/admin/schedules/{rid}/runs   one schedule's run ledger (operate_schedules)
PUT    /v1/admin/schedules/{rid}        change one schedule; 409 `composite_read_only` for a schedule whose case reads a composite or whose recipe's dataset is one (ADR-099 Amendment 15); operate_schedules
POST   /v1/admin/schedules/{rid}/run    run it now; 409 `composite_read_only` for a schedule whose case reads a composite or whose recipe's dataset is one (ADR-099 Amendment 15); operate_schedules
POST   /v1/admin/schedules/{rid}/pause  pause it (operate_schedules)
POST   /v1/admin/schedules/{rid}/resume resume it; 409 `composite_read_only` for a schedule whose case reads a composite or whose recipe's dataset is one (ADR-099 Amendment 15); operate_schedules
POST   /v1/ingest/connector/{name}/run  trigger a configured connector
GET    /v1/handling-scheme              the active deployment's classification/handling-code vocabulary
GET    /v1/yardstick                    the active deployment's probability yardstick (01_DOMAIN_MODEL.md §5)
GET    /v1/grading-scheme               the deployment's grading scheme (`grading.scheme`, ADR-143 decision 11) and each part's grades, for Admin's read-only display; any signed-in person, as the yardstick
GET    /v1/documents/{id}               metadata, provenance, extraction results
GET    /v1/documents/{id}/content       original bytes, access-checked, audited
POST   /v1/documents/{id}/reextract     re-run with a different model version

POST   /v1/investigations/{id}/judgements   Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{id}/judgements   list visible judgements — ADR-046's own hide-in-full rule applies
POST   /v1/investigations/{id}/gaps         a linked entity the saver cannot confirm as a node they may see is refused, 422 `unverifiable_link` naming only the ids they sent; an absent node and one they may not see are refused alike. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{id}/gaps         list, with only the linked entities this reader may see: one they may not is absent, with no count and no placeholder (rule 3, as ADR-046 hides a judgement), checked through `GraphPort.get_node` as the reader
POST   /v1/investigations/{id}/assumptions  a linked judgement the saver is not shown in this case (absent, another case's, or hidden from them by ADR-046) is refused, 422 `unverifiable_link`, alike. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{id}/assumptions  list, with only the linked judgements this reader is shown by `GET .../judgements`: one hidden from them is absent, with no count and no placeholder
GET    /v1/investigations/{id}/links/{edge}/notes   notes on one link, newest first — 404 `link_not_found` unless the link is in the working set and the caller may see it (ADR-075)
POST   /v1/investigations/{id}/links/{edge}/notes   add a note (`{"body": "..."}`), 201; 422 `invalid_note` for empty or over 4,000 characters. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
PUT    /v1/investigations/{id}/links/{edge}/notes/{note}      change the caller's own note; 403 `note_not_yours` for anyone else's. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
DELETE /v1/investigations/{id}/links/{edge}/notes/{note}      remove the caller's own note, 204; 403 `note_not_yours` for anyone else's. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{id}/brief   the case brief (ADR-128 decision 3): the priority information requirement and the information requirements, each open or answered, with only the attachments this reader may read (one they may not is absent, with no title and no count)
PUT    /v1/investigations/{id}/brief/priority   set or clear the priority requirement; this and each brief write below ask `work_cases` and `investigate` at Author: each answers with the whole brief, its attachments' titles included, and the brief is read with `investigate` (R103; R162(3))
POST   /v1/investigations/{id}/brief/requirements   add a requirement; a 21st is 409 `too_many_requirements`
PUT    /v1/investigations/{id}/brief/requirements/{requirement}   change its text
DELETE /v1/investigations/{id}/brief/requirements/{requirement}   remove it with its attachments
PUT    /v1/investigations/{id}/brief/requirements/{requirement}/status   open or answered: the one route that sets a status, a person's (rule 5)
POST   /v1/investigations/{id}/brief/requirements/{requirement}/attachments   attach a trend, pattern, assessment or view the Author may read; absent and unreadable are the same 404 `attachment_not_found`
DELETE /v1/investigations/{id}/brief/requirements/{requirement}/attachments/{kind}/{attachment}   detach
GET    /v1/investigations/{id}/purpose   the case's purpose and up to 20 questions (R97; the draft ADR-128 Amendment 7, Decision 1; `CasePurpose`), read at Viewer with `investigate`, asked before the case is looked for, so a Reports viewer is refused it 403 `right_required` at any level (R100, R103; ADR-112 Amendment 10), as the brief's read: each question open or answered, the status per reader: answered only to a reader who may read at least one of the dossiers it names, and open to any other, exactly as a question never answered (an answer always names a dossier, so an empty list would tell of a hidden one); no time of answer (a re-answer naming a dossier one reader may not read moves it, so that reader would see it move with nothing else changed); each dossier only with the title its own store gives this reader, one they may not read left out with no title, placeholder or count (rule 3); no count, no who, no last-changed time on the wire
PUT    /v1/investigations/{id}/purpose   set or clear the purpose (`PurposeTextBody`; at most 2,000 characters, 422 `invalid_purpose_text`); work_cases and investigate, Author; audited as case_purpose_set by id, one History step "Edited the purpose or questions"
POST   /v1/investigations/{id}/purpose/questions   add a question, open (at most 2,000 characters; a 21st is 409 `too_many_questions`, in words, never cut); work_cases and investigate, Author; audited as case_question_add; one History step. Under `/purpose`: the case's `/questions` are Ask & Chat's
PUT    /v1/investigations/{id}/purpose/questions/{question}   new words for a question, its answer kept; a status sent with them refused (422, rule 5); work_cases and investigate, Author; audited as case_question_edit; one History step
DELETE /v1/investigations/{id}/purpose/questions/{question}   remove a question with its answer; work_cases and investigate, Author; audited as case_question_remove; one History step
PUT    /v1/investigations/{id}/purpose/questions/{question}/status   rule 5's one route: a person marks the question answered naming one to ten dossiers (`QuestionStatusBody`; none is 422 `dossier_required`, an eleventh 409 `too_many_dossiers`, each decided from the request before any dossier is looked up, a dossier named twice counted once), each one this person may read in this case (one they may not, and one that does not exist, are the same 404 `dossier_not_found`), the dossiers they may not read already named kept as they were; or opens it again, naming none (422 `dossiers_with_open` otherwise), which drops the dossiers this person may read and keeps one they may not, the question staying answered for whoever may read it; work_cases and investigate, Author; audited as case_question_answered or case_question_reopened, and no History step (an answer names dossiers a reader may not read, so, as the brief's attach and detach, it is no step every reader sees). A dossier is resolved through the dossiers (FS2, `DossierService.title`); an assessment named before FS2 is a dossier with its id (R97 Decision 3)
GET    /v1/investigations/{id}/dossiers   the case's dossiers this reader is shown (R96, R97; FS2; `DossierList`), read at Viewer with investigate (a Reports viewer reads published versions only, R100): a dossier is shown only to a reader who may view every item it has cited, in any of its versions, decided in the dossier store's query by the items' handlings and then by the graph as the reader (ADR-046's hide-in-full rule, carried over); each row's For and Against counts are of what this reader is shown, a cited dossier they may not read left out with no count (rule 3)
POST   /v1/investigations/{id}/dossiers   start a dossier (`StartDossierBody`: its hypothesis, at most 2,000 characters, and the case question it addresses, one of this case's or 404 `question_not_found`); record_assessment and investigate, Editor; audited as dossier_start by id
GET    /v1/investigations/{id}/dossiers/{dossier}   one dossier now, or at `?version=n` (`DossierView`): its entries for and against, each item named and marked as the graph gives it to this reader now, each cited dossier pinned to a version with its newest version ("a newer version exists"), its gaps and conclusion, and its marking, the highest classification of what this reader is shown (the scheme's lowest when it cites nothing); one the reader may not read, and one not in the case, are the same 404 `dossier_not_found`; investigate, Viewer
GET    /v1/investigations/{id}/dossiers/{dossier}/versions   every version with who, when and what changed, in sentences naming only what this reader is shown ("Changed the dossier" when nothing they are shown changed); investigate, Viewer
GET    /v1/investigations/{id}/dossiers/{dossier}/compare   `?version=n`: version n beside now, row by row (hypothesis, status, items, analysis cited, gaps, conclusion), each marked changed or not; investigate, Viewer
POST   /v1/investigations/{id}/dossiers/{dossier}/items   an item for or against, read through the graph as the person adding it (one they may not see is 404 `item_not_found`, as one that is not there) and stored with the handling the graph gave them; cited once (409 `already_cited`); record_assessment and investigate, Editor; audited as dossier_item_add
POST   /v1/investigations/{id}/dossiers/{dossier}/citations   another dossier of the case the person may read, pinned to a version that exists (404 `cited_dossier_not_found` otherwise), never itself nor one that cites it at any depth, through any version it pins or holds now (409 `citation_loop`), checked under the case's lock; record_assessment and investigate, Editor; audited as dossier_cite
PUT    /v1/investigations/{id}/dossiers/{dossier}/entries/{entry}/comment   an entry's comment; record_assessment and investigate, Editor; audited as dossier_comment_set
PUT    /v1/investigations/{id}/dossiers/{dossier}/entries/{entry}/version   "Use version N": a cited dossier's pin moves, checked as a citation is; nothing moves it silently; record_assessment and investigate, Editor; audited as dossier_pin_moved
DELETE /v1/investigations/{id}/dossiers/{dossier}/entries/{entry}   "Take out": from this version on, the versions before keeping it; record_assessment and investigate, Editor; audited as dossier_entry_take_out
POST   /v1/investigations/{id}/dossiers/{dossier}/gaps   add a gap (at most 2,000 characters); record_assessment and investigate, Editor; audited as dossier_gap_add
DELETE /v1/investigations/{id}/dossiers/{dossier}/gaps/{gap}   take a gap out; record_assessment and investigate, Editor; audited as dossier_gap_remove
PUT    /v1/investigations/{id}/dossiers/{dossier}/conclusion   the conclusion (at most 10,000 characters) and a word of the deployment's yardstick (422 `unknown_confidence` otherwise); a person's, never a model's (rule 5); record_assessment and investigate, Editor; audited as dossier_conclusion_set by id, never by its words
POST   /v1/investigations/{id}/dossiers/{dossier}/close   Supported or Not supported, which needs a conclusion and a confidence (422 `conclusion_needed`); a closed dossier is read-only, every change and restore 409 `dossier_closed`; record_assessment and investigate, Editor; audited as dossier_close
PUT    /v1/investigations/{id}/dossiers/{dossier}/question   the case question it addresses, or none; record_assessment and investigate, Editor; audited as dossier_question_set
POST   /v1/investigations/{id}/dossiers/{dossier}/restore   an earlier version brought back as a new one, nothing lost; record_assessment and investigate, Editor; audited as dossier_restore. Every change is a new version (FS2); `POST …/judgements` also makes the assessment a dossier with its id, once, and every assessment already held is folded so at start (R97 Decision 3)
GET    /v1/investigations/{id}/results   the case's saved results this reader may read, all of each (R96, R97; FS3; `SavedResultList`): a result rests on the handlings of every node and link it holds and every event a trend counted, decided in the store's query, then each node it holds read again through the graph as the reader. Not read again: a link (GraphPort has no `get_edge`), caught only by the handling it was saved with, and a trend's events, so an event reclassified upwards after a trend was saved stays counted in that saved result; a new save of the trend counts as the saver now may; investigate, Viewer
GET    /v1/investigations/{id}/results/{result}   one saved result with what was asked and what was found (`SavedResultView`); one the reader may not read, and one not in the case, are the same 404 `result_not_found`; investigate, Viewer
POST   /v1/investigations/{id}/results   save a result (`SaveResultBody`, `extra="forbid"`: the question only, a How are these connected? request, a query with its title, or a saved trend's id): the answer is computed here as the person by the analysis's own functions (`find_connections`; for a query, the graph's own `match_count` and `match`, never a queued job; `_trend_figures`) and kept whole with its inputs, never changed; a query whose count reaches its own limit is 409 `result_too_large`, measured without queuing any job, so nothing is queued or kept (rule 2); a connections answer is kept without the saver's `more`; a kind with no question is 422 `result_question_missing`; record_assessment and investigate, Editor (the answer is what the analysis found, and each analysis read asks investigate: the F2/C4 third review's S1); audited as result_save by id
POST   /v1/investigations/{id}/dossiers/{dossier}/results   cite a saved result the person may read, for or against (404 `result_not_found` otherwise); its handlings are copied into the entry, so a dossier citing a result a reader may not read is hidden in full from them, as for an item; record_assessment and investigate, Editor; audited as dossier_cite_result
POST   /v1/investigations/{id}/dossiers/{dossier}/publish   R98 (FS4): the dossier's current version, which must be closed (409 `dossier_not_closed`), published once (409 `already_published`) and frozen, since versions never change; record_assessment and investigate, Editor; audited as dossier_publish
POST   /v1/investigations/{id}/dossiers/{dossier}/publications/{version}/withdraw   withdrawn once, with a reason (`WithdrawBody`, at most 2,000 characters), gone from Reports > Published; the version and its publication stay in the case record (404 `publication_not_found` for one not published, or withdrawn already); record_assessment and investigate, Editor; audited as dossier_withdraw by the publication, never the reason's words
POST   /v1/investigations/{id}/dossiers/{dossier}/reopen   a closed dossier working again, as a new version; what was published stays (409 `dossier_not_closed` for one working); record_assessment and investigate, Editor; audited as dossier_reopen
GET    /v1/investigations/{id}/published/dossiers   Reports > Published's dossiers (`PublishedDossierList`): each live publication of a dossier this reader may read, by the dossiers' own rule (hidden in full otherwise), with what it concluded, who published it and when, and its marking as this reader is shown it; read_reports, Viewer (a Reports viewer reads these, R100)
GET    /v1/investigations/{id}/published/dossiers/{dossier}   the newest published version not withdrawn, frozen, as this reader is shown it; one with no live publication this reader may read (a draft, one they may not read, or none at all) is one answer, 404 `publication_not_found`, word for word, so no draft is told to exist (the F2/C4 clearing review's S2); read_reports, Viewer
GET    /v1/investigations/{id}/canvas-reports   the case's reports on the canvas, each its newest version (FS6, R99); investigate, Viewer
POST   /v1/investigations/{id}/canvas-reports   start one with its title; record_assessment and investigate, Editor; audited as report_start, by id
GET    /v1/investigations/{id}/canvas-reports/{report}   the newest version, or with `?version=n` that version, each block's figures computed for this reader now through the ports (rule 3); an event block says withheld as a yes or no (`any_withheld`, R99); investigate, Viewer
PUT    /v1/investigations/{id}/canvas-reports/{report}/title   its title; record_assessment and investigate, Editor; audited by id
POST   /v1/investigations/{id}/canvas-reports/{report}/blocks   a block: a kind of item or event, or a dossier, and its view and dates; a dossier block names a dossier the adder may read, and one they may not and one not in the case are the same 422 `report_refused`, "That dossier is not in this case." (rule 3); at most 24 blocks **per reader**: the cap counts the blocks the adder is shown, never one they may not see, so a report may hold more than 24 in all, each added by someone shown it, and a reader shown every block is shown them all (the F2/C4 re-clearing's N1 and its review's M1); record_assessment and investigate, Editor; audited by id
PUT    /v1/investigations/{id}/canvas-reports/{report}/blocks/{block}   a block's kind, view, property or dates changed (rule 3: a block the person is not shown, a dossier block whose dossier they may not read, is 404 `block_not_found`, word for word one not there); record_assessment and investigate, Editor; audited by id
PUT    /v1/investigations/{id}/canvas-reports/{report}/blocks/{block}/place   a block's place on the grid (the button for every drag, R99) (rule 3: a block the person is not shown, a dossier block whose dossier they may not read, is 404 `block_not_found`, word for word one not there); record_assessment and investigate, Editor; audited by id
POST   /v1/investigations/{id}/canvas-reports/{report}/blocks/{block}/order   Move up or Move down (`direction`, R99): the block changes places with the one before or after it in reading order (top to bottom, then left to right, then as listed), both in one version, each taking the other's place and size; 409 `block_at_end` at an end; a block the person is not shown, a dossier block whose dossier they may not read, is 404 `block_not_found`, word for word one not there, and is never the neighbour changed with (rule 3); record_assessment and investigate, Editor; audited as report_block_move, by id
DELETE /v1/investigations/{id}/canvas-reports/{report}/blocks/{block}   a block taken off (rule 3: a block the person is not shown, a dossier block whose dossier they may not read, is 404 `block_not_found`, word for word one not there); record_assessment and investigate, Editor; audited by id
POST   /v1/investigations/{id}/canvas-reports/{report}/tidy   the blocks the person is shown laid out again, two to a row in their order, as if no other were there; a block they may not see keeps its place (rule 3: neither its place nor a gap tells of it). The trade-off: a block so laid out may land on a hidden block's place, and a reader shown both sees the two stacked until one is moved; record_assessment and investigate, Editor; audited by id
POST   /v1/investigations/{id}/canvas-reports/{report}/publish   the newest version published and frozen for Reports > Published (R99); record_assessment and investigate, Editor; audited by id
POST   /v1/investigations/{id}/canvas-reports/{report}/publications/{version}/withdraw   withdrawn once, with a reason, kept in the case record; record_assessment and investigate, Editor; audited by id, never the reason
GET    /v1/investigations/{id}/published/reports   Reports > Published's reports: each live publication; read_reports, Viewer; audited by count
GET    /v1/investigations/{id}/published/reports/{report}   the newest live publication, frozen (no later version told, R100), its figures computed for this reader; a draft and no report are one answer, 404 `publication_not_found` (review S2); read_reports, Viewer; audited by id
GET    /v1/investigations/{id}/case-history   the case's History (R96, FS7; `CaseHistory`), one list newest first of four kinds for this reader, each with its count of what this reader is shown: case steps (fixed labels, ADR-124 decision 8), each with who made it (`by`, the account, read from `history.list_steps_by`; new on the wire with FS7, shown to every Viewer as the History's "Who" column: ADR-124 decision 8 limits a step's label, not who made it), and `restore_step`, the nearest earlier step holding a snapshot, for "Restore to before this" by `POST …/history/{step}` (none for the first); dossier versions and publications of dossiers this reader may read, worded as their versions are for this reader; data events of submitted items (FS1), `never_undone`, an item the graph does not give this reader left out with no count; case events (made, renamed, handed over, the purpose's edits); investigate, Viewer; audited as get_case_history
POST   /v1/investigations/{id}/links/{edge}/change   change a link's type and/or details (`{"reason": "...", "type"?, "properties"?, "interval"?, "occurrences"?}`) by superseding it; 200 with the new link, the `replace_edge` step and the change record; 404 `link_not_found` as for notes; 422 `invalid_link_change` (no reason, over 1,000 characters, or the ontology refuses), `nothing_changed`, `resolution_link` for a same-as or not-the-same link, either way round (ADR-080); `handling`? and `confirm_lower`? (ADR-102): a raise is an Editor's, a lower handling in any part is an Author's with `confirm_lower`, else 403 `lowering_needs_author` or 409 `confirm_lower_handling`; a handling that moves the units, is above the analyst's own, or names a code the scheme lacks is 422 `invalid_link_change`; 409 `composite_read_only` in a case reading a composite ("do this in a case that reads that dataset"), nothing written (ADR-099 Amendment 15). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{investigation_id}/link-types   the relationship types a link in the case may take: the ontology's (the OspreyFlow default dataset's), those accepted into the model of a dataset the case reads once that version is live, and those proposed in this case alone (`proposal_id` set; ADR-143 decision 9; a proposal made before ADR-099 Amendment 3 keeps ADR-090's case and in-view rule), Viewer (ADR-090)
POST   /v1/investigations/{investigation_id}/link-types   propose a type when none fits (`{"name", "from_types", "to_types", "directed"?, "label"?, "colour"?, "thickness"?, "reason"}`): usable at once in this case alone, probabilistic, belonging to the case's source dataset (never its layer); 422 `proposal_refused` for a name the ontology or the dataset's live model has (never the draft's, which would tell of another case's accepted proposal), or the case already offers, or one that is not a type name, and in a case reading no dataset; 409 in a case reading a composite; `propose_types`, Editor (ADR-090, ADR-143 decision 9 and Amendment 4)
POST   /v1/investigations/{investigation_id}/link-types/{proposal_id}/withdraw   withdraw a pending proposal made in this case (`{"reason"}`), its proposer or an Author; another case's, even of the same dataset, 404 `proposal_not_found`; `propose_types`, Editor (ADR-090)
POST   /v1/investigations/{investigation_id}/link-types/promotable   whether links of each type named (`{"types"}`) can be promoted from this case into its source dataset (`{"types": [{"name", "promotable", "reason"}]}`): a proposed, declined or withdrawn type's cannot, nor one accepted whose model version is not yet live, each said why; another case's proposal answers as a name that is no type; `investigate`, Viewer (ADR-143 decision 9; L3.4's sheet asks the same)
GET    /v1/investigations/{id}/links/{edge}/history  every earlier version of one link and the changes between them, newest first, at most 100 steps (`truncated` says so) — 404 `link_not_found` unless the caller may see the link (ADR-080)
GET    /v1/investigations/{id}/links/{edge}/ends     the entity types of the link's two ends, `{link_id, from_type, to_type}`, and nothing else (not the link's type, its ends' ids, names or markings), for the link-type page to choose them; investigate (403 `right_required`), Viewer; 404 `link_not_found` alike for a link not in the case, one above the caller and one with an end above the caller, judged as `visible_edge` judges it (security batch S5; ruling R23; ADR-152 decision 11 row X11, proposed)
POST   /v1/investigations/{id}/export    runs the handling gate; may return 409 with blockers. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/exports                       the compliance-facing export ledger (ADR-047's own Gap 2) — role-gated, not per-investigation
GET    /v1/investigations/{id}/ingest/candidates   extraction candidates for one document (?document_id=); the unit's, less those kept in another case's analyst layer (a mark made by hand there, ADR-143 Amendment 1 item 5); only for a Document node the caller can read in the case, read through the graph adapter as the caller before any candidate is read, otherwise the 404 of a document that does not exist (the owner's ruling (b) of 5 December 2026) FC10: each row says its state (`pending` a suggestion, `placed` with `placed_board_id` and `placed_item_id`, sent to its placer alone and `null` to anyone else, a board being its maker's own, and `reviewed_by` and `created_by`, accounts, each to its own holder alone (a hand mark's `model`, `analyst:<id>`, is `analyst` to anyone else); so is every finding the questions' conversation sends, and each answer's `author` goes to the asker alone, the others reading `author_name` (`review.py`'s `as_read_by`, `questions.py`'s `answer_as_read_by`); `rejected` dismissed with `review_reason`) and who placed or dismissed it by the directory's name (`reviewed_by_name`; `null` where the directory has none, never an account id); a suggestion's `in_dataset` says whether an item of its type holding one of its identifiers, exactly, is already in the case's datasets as the caller reads them (C-0529 Q2 (a); rule 3: never of what they may not read), `null` once it is not a suggestion. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

**The block above illustrates an earlier, abandoned ingest design — `09_INGEST_STUDIO.md`'s own
recipe-based routes, below, are what the Ingest Studio actually calls.** Neither block is pruned:
the illustrative one predates the Studio and matches no route this app registers under that shape,
but removing it would trade a wrong row for a blank one rather than a correct one, so it stays as a
disclosed historical illustration alongside the real surface.

```
GET    /v1/ingest/connectors                               the connector catalogue (09_INGEST_STUDIO.md §2)
GET    /v1/ingest/packs                                    the domain packs a pipeline's root may name (09 §1.1)
GET    /v1/ingest/connections                              the connections a source is registered on (ADR-140 Amendment 4; SOURCE_AUTHOR)
GET    /v1/admin/connections                               the deployment's connections (administer_system)
GET    /v1/admin/menu                                      Admin › Menu (0.7.5 lane B2, FC13; the owner's ruling R101, which retired Places and views and its `places-shown` routes): the roles' rights shown place by place, `{rows: [{id, name, levels, shown}], roles: [{id, name, built_in, levels: {row: hidden|read|work}}], order}`. Nine rows, each right in exactly one or on the roles page (`services/api/admin_menu.py`); a role's level is worked out from its rights alone, never stored. **Submitted data shows Verify** (C-2205, the owner's option (c), 9 December 2026): the row opens on `verify_submitted` and says so (`shown: ["verify_submitted"]`), a role holding it reading Work there, but Verify stays one of the roles page's finer rights (R94, FS1), so the row offers no level (`levels: []`) and the page draws it as words for every role (manage_people)
PUT    /v1/admin/menu                                      `{changes: [{role, row, level}]}`: custom roles' levels, all or nothing, each changed role written as its next version with every refusal of making a role (a right the giver does not hold, a forbidden pair, the last people manager), audited `change_custom_role` with `via: menu`; 409 `built_in_role` for a built-in role, 409 `admin_needs_an_administrators_role` for Admin's Work to a role holding no Admin right, 422 for a row or level not offered (`level_not_offered` for any level on Submitted data, Hidden included: the grid never gives or takes Verify, before anything is written); answers `{saved, menu}` (manage_people)
PUT    /v1/admin/menu/order                                `{order: [the four places]}`: the menu's order, never the names; Help is always last and not stored; 422 `not_the_places` unless the four places each once; kept in `places_order` and audited `menu_order_change` in one transaction (administer_system). Everyone reads it with their rights, as `GET /v1/me/rights`'s `place_order` (none for a person holding no right)
POST   /v1/admin/connections                               an administrator names a connection, audited: files, or sql, api and json with their settings and a secret's name, never its value (ADR-140 Amendment 13)
POST   /v1/admin/connections/{connection_id}/test          Test connection: a SQL login over TLS found read-only, an API's host allowed and its secret set; nothing read (administer_system)
GET    /v1/datasets/{dataset_id}/source-files              the register wizard's files: the dataset's own, as Connect lists them
GET    /v1/datasets/{dataset_id}/sources                   the dataset's registered sources
POST   /v1/datasets/{dataset_id}/sources                   register a source once: a file the dataset's listing offers, else 422; 409 if registered. On a sql, api or json connection, read once into its own file in the dataset's folder and registered on it only if that read succeeds
POST   /v1/datasets/{dataset_id}/sources/{source_id}/read  Refresh now for a sql, api or json source: read again into its file (an incremental SQL source past its cursor); audited (add_ingest_files)
GET    /v1/datasets/{dataset_id}/screening-subscriptions   the deployment's screening lists, and which this dataset subscribes to, by id (add_ingest_files)
PUT    /v1/datasets/{dataset_id}/screening-subscriptions/{list_id}     subscribe by the list's id (404 for an id no list has); audited
DELETE /v1/datasets/{dataset_id}/screening-subscriptions/{list_id}     unsubscribe; audited
GET    /v1/datasets/{dataset_id}/reference-lists/offered   the lists its rules and Lookups are offered: its own and its subscriptions, exactly as the save gate reads them (edit_pipelines)
GET    /v1/datasets/{dataset_id}/reference-lists      its own lists, named by its live model or created without a Make live, each with its key column and its highest version kept, none before its first rows; R125: that version's rows and when it was kept (from its file, never its rows), and Used by, the labels of the dataset's pipelines that look it up as the recipe store lists them for the reader (rule 3), withheld (null) from a reader without edit_pipelines; audited (edit_target_model; IS2c2)
POST   /v1/datasets/{dataset_id}/reference-lists      a list of its own created without a Make live: its name and key column, no new model version; a name it already has refused in words; 409 for a composite; audited (edit_target_model; ADR-152 X6, IS2c2)
POST   /v1/datasets/{dataset_id}/reference-lists/{list_id}/import      its own list's rows from one of its files, a new version only when they change (add_ingest_files): a list created without a Make live is one of its own, its first import taking the record's name and key column
GET    /v1/studio/screening-lists                          the deployment-wide screening lists (load_screening_lists)
POST   /v1/studio/screening-lists                          a list named with its template and its file in the ingest folder; audited
POST   /v1/studio/screening-lists/{list_id}/refresh        Refresh now: a new version only when the rows change; every attempt recorded in words
GET    /v1/studio/screening-lists/{list_id}/imports        its latest imports, newest first
PUT    /v1/studio/screening-lists/{list_id}/schedule       every day or week at an hour, as the person setting it; or by hand only
GET    /v1/datasets/{dataset_id}/sources/{source_id}        one source (404 through another dataset's route)
GET    /v1/datasets/{dataset_id}/sources/{source_id}/profile   its profile, computed for the reader, never stored
GET    /v1/datasets/{dataset_id}/sources/{source_id}/lineage   the dataset's pipelines that read it
PATCH  /v1/datasets/{dataset_id}/sources/{source_id}/governance   a new version of its governance, audited; deployed pipelines reading it need attention; edit_pipelines with add_ingest_files (its answer is the whole source); a marking the request carries is judged as the default-marking route judges one (ADR-140 Amendment 19, decision 4a): 422 `governance_marking_refused` with `problems` in words, before anything is written, above the editor's clearance, above the deployment's highest marking (named), or below the source's current marking (leaving the marking out of a marked source's handling is a lowering); a marking the edit leaves as it is is not judged; judged against the marking the write replaces, so two edits at once never put back a lower one (the write is conditional on it; judged again, then 409 `source_changed` after three tries)
PUT    /v1/datasets/{dataset_id}/sources/{source_id}/default-marking   the source's declared default marking (`{"default_marking"}`, null clears it), which an unmarked table's rows carry before a join (ADR-140 Amendment 19); 422 `default_marking_refused` in words (a default above the approver is theirs neither to change nor to clear); no change writes nothing; publish_pipelines with add_ingest_files and edit_pipelines; a new version, deployed readers flagged, drafts following; audited as set_dataset_source_default_marking
POST   /v1/datasets/{dataset_id}/sources/{source_id}/refresh/pause   pauses its refresh, with why; not an edit; audited (schedule_pipelines; ADR-110 Amendment 13)
POST   /v1/datasets/{dataset_id}/sources/{source_id}/refresh/resume  resumes it; audited (schedule_pipelines)
PUT    /v1/datasets/{dataset_id}/gazetteers/{gazetteer_id}   copies a gazetteer of the dataset's own unit into it (another unit's answered as none, 404), identifiers withheld and never matched; audited (run_pipelines, the dataset's gate; ADR-147 Amendment 2)
DELETE /v1/datasets/{dataset_id}/gazetteers/{gazetteer_id}   removes it: no copy deleted, its copies no longer refreshed or offered as places, said in fixed words with no count; audited (run_pipelines; ADR-147 Amendment 2)
GET    /v1/datasets/{dataset_id}/model                     its domain model: the live version and the open draft (edit_target_model, ADR-112 Amendment 6)
GET    /v1/datasets/{dataset_id}/ontology                  the dataset's own ontology, in `/v1/ontology`'s shape (backlog B1; ADR-140 Amendment 24, draft for the owner's weekly list, decisions 3 and 4; rulings R8 and R9 of 1 December 2026): the deployment's, as the live model's packs filter it, with the live model's own entity types (drawn as their class says) and its link types that have both ends added; never a draft's, never another dataset's, no proposal's storage label. What the dataset's pipeline editor offers and its map draws, so behind what the map asks: `edit_pipelines` and the dataset's own gate (404, as for a dataset that does not exist, for anyone whose cases do not read it). Schema metadata: no node, no value, no count. Not audited, as `/v1/ontology` is not
GET    /v1/datasets/{dataset_id}/access                    who can work on the dataset (R125; Load data's "Who can work on this dataset"): its owning unit and, for each built-in role that opens it, the work the role does there (load, cases, reports), read from the role's own rights; never a person, a name or a count. Behind `edit_pipelines` and the dataset's own gate; the dataset is read through the store's `list_for`, the reader's units in its own `WHERE`, so another unit's is 404 byte for byte as for none, even past the gate (rule 3). Audited as `read_dataset_access`. `test_dataset_access_route_store.py`
GET    /v1/datasets/{dataset_id}/pipelines/{pipeline_id}/store-commands  the Studio's database commands view (ADR-003 Amendment 2; rulings R6 and R22 of 1 and 2 December 2026): `{described, language, text}`, the write commands the graph adapter sends to load one row of the pipeline's row template, every value a named parameter and no column, row value or source identifier named, as the adapter renders them (`GraphPort` adapters' optional `describe_load`); `described` false where the adapter cannot. Read-only: no route accepts a command. Behind `read_store_commands` (granted singly or in a custom role; no built-in role holds it) and the dataset's own gate; the pipeline is one of this dataset's in the reader's own listing, and any other is answered as one that does not exist (404). Audited (`read_store_commands`: the dataset and the pipeline)
POST   /v1/datasets/{dataset_id}/model/draft               opens the draft, N+1, as a copy of live (v1 bare POLE if none); 409 model_refused for a second
PUT    /v1/datasets/{dataset_id}/model/draft               saves it; an extension removed not retired, a POLE core type, or a type's matching rule naming a field a reference cannot find (an identifier or an indexed property of the type, and no other), 409 model_refused; **a draft is its creator's alone to save into, replace or discard** (C186): anyone else's save is 409 model_refused, in words naming who holds it and never its content, before anything is changed, the same words as an import's refusal over another person's draft. The check is the store's (`TargetModelStore.save_draft` and `discard_draft` both take the principal, in memory and Postgres alike, under the dataset's lock), so the import and every other caller meet it too. **The body carries `expected_version`, the version the person's copy was read at, and it is required** (a body with none is 422, so a client that sends none cannot skip the check; slice IS2a, the owner's ruling of 21 November 2026): the route hands it to the store's `expected_version`, and a draft that is no longer that version is refused 409 model_refused in the store's words ("you meant your draft's version N, but your draft is now version M ... read it again before changing it") with nothing changed. **A copy is also known by its revision** (`TargetModel.revision`: an opaque token the store makes when a draft is opened and on every write into it, never one a draft had before, because a save keeps the version and a draft discarded and opened again at the same live version takes it again): the body may carry `expected_revision`, which the store checks after the version, and a draft that is another copy is refused 409 model_refused ("your copy of the draft ... is out of date") with nothing changed; the Studio page always sends it, and a caller that holds only a version is checked by that version alone. The creator check comes before the version and revision checks. An entity-type extension carries its class (one of the five POLE classes), its identifiers and its matching rule (`reference` or `create`, on one of its identifiers or indexed properties), and a property extension its value type and its `indexed` flag (ADR-140 Amendment 22 item 3). The link-type acceptance's `add_extension` stays the shared, append-only write of ADR-143 decision 9, not a save over the creator's work
DELETE /v1/datasets/{dataset_id}/model/draft               discards it, confirming `?expected_version=` (required: a request with none is 422; a draft that is no longer that version is 409 model_refused in the store's words, the draft still there) and, where sent, `?expected_revision=` (another copy of the draft at that version is refused the same way); its creator's alone (anyone else's is 409 model_refused, naming who holds it, the draft still there); audited
GET    /v1/datasets/{dataset_id}/model/impact              what making it live would change: types, the pipelines writing them, the cases the reader may open and only the composites the reader's cases read
POST   /v1/datasets/{dataset_id}/model/make-live           the named draft live; at the dataset's first, its owners (people the directory holds, enabled, never a service account) named and its home case made first, their Authors, 409 owner_needed in words otherwise, and for a second first Make live at once; the pipelines writing a changed type flagged and paused with the reason; audited
POST   /v1/datasets/{dataset_id}/model/revert              a new draft N+2 copying an earlier version, never a rewrite; 409 no_model_yet for a dataset with none
GET    /v1/datasets/{dataset_id}/model/versions            the versions made live, newest first (live, then previous): each with its packs, its extensions' names, who made it live and when, and the version a revert copied; never a draft, open or discarded; audited (IS2c1; ADR-152 X6)
GET    /v1/datasets/{dataset_id}/model/proposals           the link types analysts proposed for this dataset, newest first, each without its case (rule 3) or storage label (rule 7), with `in_model` (live, draft, or none); to a reader not cleared for the dataset's highest allowed marking (the scheme's highest where none is set), each with `withheld: true` and its words, ends, date and status left empty, and accept and decline refused 422 (ADR-143 Amendment 4's Open, the strict reading); accept_types (ADR-143 decision 9, ADR-090 Amendment 4)
POST   /v1/datasets/{dataset_id}/model/proposals/{proposal_id}/accept    *Add it to the draft model* (`{"basis": "direct"|"probabilistic", "reason"}`, no default for the basis; Direct only from now on): the proposal claimed only from the status read, then a link_type extension appended to the draft (opened if none) under the dataset's model lock (`TargetModelStore.add_extension`), the claim given back if that is refused (409 model_refused); same-name pending proposals of the dataset that fit merged into it; an accepted one lost from the draft and the live model may be added again; its proposer, a name already in the model, or one decided meanwhile 422 proposal_refused; another dataset's 404 proposal_not_found; a composite's 409; audited; accept_types
POST   /v1/datasets/{dataset_id}/model/proposals/{proposal_id}/decline   declined (`{"reason"}`, required): offered no more, its links stay in their case's layer for good; audited; accept_types
POST   /v1/datasets/{dataset_id}/ingest/recipes                                   Connect: create a draft
GET    /v1/datasets/{dataset_id}/ingest/recipes                                   Connect: the author's own unit's drafts
GET    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}                        load one draft
PATCH  /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}                        Connect: edit a draft still in progress
PUT    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/pipeline               the canvas: save the pipeline graph (SOURCE_AUTHOR, Editor); 422 pipeline_invalid, every violation in words
GET    /v1/datasets/{dataset_id}/ingest/source-files                       Connect: the dataset's ingest folder's files a source may be made from (SOURCE_AUTHOR)
POST   /v1/datasets/{dataset_id}/ingest/source-files                       Connect: upload a file into the dataset's ingest folder (SOURCE_AUTHOR; ADR-067)
GET    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/profile                Profile: run and read the automatic source profile
GET    /v1/ingest/transforms                                 Map: the Knowledge Adapter catalogue
GET    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/map/sample-rows/{row_index}   Map: page through a real row bound to the template
PUT    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/row-template            Map: save the row template
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/map/handling-preview    Map: preview an element's handling/provenance override
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/verify                  Verify: the dry run — no write of any kind
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/preview-graph           Preview of a Map or Load step (verify_pipelines, Editor; ADR-140 Amendment 8): Verify's dry run, writing nothing but its own audit row (`preview_studio_recipe_graph`), never marking the draft verified
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/staging-preview         A staging step's live sample (edit_pipelines, Viewer; ADR-140 Amendment 12): the steps up to one over the first ten rows of each source of the saved pipeline, writing nothing; withheld whole from a reader not cleared for every sampled row, or, with a Lookup, from a case not reading the recipe's dataset
GET    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/pipeline/yaml           Show YAML (edit_pipelines, Viewer; ADR-140 decision 3, Amendment 14): the pipeline as YAML, its nodes' settings and lines; the draft's settings, never a row
PUT    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/pipeline/yaml           Expert mode's YAML save (edit_pipelines, Editor): read with safe_load, never run, then the pipeline save's own gates; an expert step changed only with write_sql_transforms (403, in words)
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/sql-check               A SQL step's Check SQL (write_sql_transforms, Editor; ADR-140 decision 12): the sandbox's gate on its SELECT, in words; runs over no row
GET    /v1/datasets/{dataset_id}/ingest/recipe-registry                             the pipelines home and Publish: every recipe the principal's own unit owns, any status (the home hides superseded)
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/publish                 Publish: draft → published; the sign-off itself
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/versions                Publish: reopen a published recipe as a new draft version
PATCH  /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/schedule                Publish: change a published recipe's schedule
(ADR-140 Amendment 25, approved by the owner on 5 December 2026, "move, don't twin": every route above is the dataset's, never a case's. It is reached through the dataset's own gate (a dataset of the reader's unit; another unit's, a case's layer, a drawn dataset and a missing one are one 404), each on top of its right and Studio role. No case is asked: a case that reads the dataset gives no reach into its loading (`test_dataset_studio_routes.py`, at each route). Of all the `/v1/datasets/{dataset_id}/…` routes, only a case's own work on a dataset (a drawn dataset's promotions, merges and release, and a removed case's layer: `dataset_scope.CASE_WORK_ON_A_DATASET`; ADR-143 Amendment 2) is also reached through the case that loads into it. A recipe is its dataset's: found, listed, verified, published and run only through it. A run records no case: **a load's scope is its dataset**, so its run, kept row keys, watermark and events are keyed by the dataset's id, and two datasets' loads of one pipeline never share kept rows. A case's reads of events take its own scope and its datasets' (`EventFilter.dataset_scopes`, set by the Conduit from the case, never from the request). What loading made through a case before is moved to the case's dataset by `scripts.migrate_loads_to_datasets` (dry run first), which then drops `schedule_case`, `studio_external_owners.case_id` and `held_rows.investigation_id`. A schedule keeps none, and its scheduled runs scope the owner to the pipeline's dataset. The checks offered on load are the deployment's alone. No pipeline, source, run or load route is under `/v1/investigations/` (`test_dataset_studio_routes.py`'s guard). The connector and transform catalogues stay global: they describe the system, not data.)
```

**Connect (`POST`/`GET`/`PATCH .../recipes`) is `SOURCE_AUTHOR`-gated**, the studio role that also
gates listing source files (`GET /v1/datasets/{dataset_id}/ingest/source-files`) and uploading one (`POST` to the same path,
ADR-067; under the case since ADR-099 Amendment 4) — creating or editing a draft and
picking a source to point it at are the same action, one step apart. `GET .../recipes/{id}`
rejects (409, via `RecipeNotADraftError`'s own sibling checks elsewhere in this family) once a
recipe has left `draft` status for the edit route, but stays readable regardless of status.

**Profile and Map read the source under the requesting principal's own clearance**, the same
shape-masking §3.6's `explain`/dossier reads already apply: `GET .../profile` calls the
profiler and `GET .../map/sample-rows/{row_index}` reads the identical bounded sample, both masked
identically so a principal who can't see the source's own marking never sees more of it through
one route than the other. `GET /v1/ingest/transforms` and `GET /v1/ingest/connectors` are
deployment metadata (the Knowledge Adapter registry, the connector catalogue) — authenticated but
not investigation-scoped and not audited, the same category `GET /v1/ontology` already is.

**Map's own two writes are gated on the draft already having a profile.** `PUT .../row-template`
(the template save) and `POST .../map/handling-preview` (what an in-progress element's handling
would resolve to) both reject with `RecipeNotReadyForProfileError` until `GET .../profile` has
actually run — an override needs a baseline handling to tighten against, and an incomplete draft
has none. `PUT .../row-template` also checks every element's own handling override actually
tightens, never loosens, the source-level marking Connect set (`validate_handling_tightens`) — the
same independent-minimums rule Profile's own masking already enforces, checked here before the
template is persisted rather than only at read time. `POST .../map/handling-preview` calls the
identical resolver Verify's own dry run calls, so Map and Verify never disagree about what an
override produces.

**Verify is the dry run: no Parquet staging, no graph write, no transaction.** An `on_match:
reference` element's lookup against the existing graph still goes through the ordinary,
principal-scoped `GraphPort.find_node` — an access-filtered miss reads as "would create" exactly
like a genuine miss would, so a dry run cannot be used to discover that a higher-classification
match exists. An `on_match: reference_only` element's miss, access-filtered or genuine alike,
reads as "would hold" (`VerifyReport.would_hold`), never as "would create" (IS4f). The lookup reads with the case's principal, so a value already held only by another
dataset is not found and a new node is made for it in this one: one address loaded into two
datasets by two loads is two nodes, joined only by resolution, unless the loads write the same node
id (ADR-099 Amendment 1 decision 5). A completed run, rejections included, marks the recipe verified; publishing checks
that flag rather than re-running the dry run itself.

**Publish, its schedule, and reopening a version are all `SOURCE_APPROVER`-gated**, a distinct
role from `SOURCE_AUTHOR` — the source-approver's sign-off *is* the publish action, not a separate
step, and reopening a published recipe for a new mapping (`POST .../versions`) needs the identical
sign-off since publishing the new version *is* the approval; there is no separate "approve a
changed mapping" action. `GET /v1/datasets/{dataset_id}/ingest/recipe-registry` is Publish's own
listing, every status the principal's own unit owns, not only drafts, of the case's datasets (and
those made before ADR-099 Amendment 3, which name none, Amendment 5) — a distinct path from
`GET /v1/datasets/{dataset_id}/ingest/recipes`
rather than a query parameter, since the latter already registers `{recipe_id}` in the same
position and a literal suffix there would collide with it. `POST .../publish` writes the recipe's
own YAML and commits it before flipping the registry row to `published` — a published row never
exists without a matching commit, the safer order given the repository is the record. `PATCH
.../schedule` re-commits the same YAML with a new schedule without bumping the version — the
mapping itself is unchanged, only when it runs. `POST .../publish` refuses (422,
`refresh_needs_a_key`) a pipeline with no deduplication key whose file is a registered source with a
refresh policy other than by hand. A refresh would load its rows again (ADR-110 Amendment 6 point
2); the dataset source routes refuse the policy itself in the same words. **A pipeline that writes nothing** (ADR-152 X10; ADR-140
Amendment 23 point 4; the owner's O3 (a), 29 November 2026): `POST .../verify` and `POST .../publish` each refuse (422,
`pipeline_writes_nothing`, "This pipeline writes nothing: it must finish in at least one item or link of the domain model.") a
pipeline whose row template holds no item and no link, Test before its dry run, so such a draft is never marked verified. A missing
template keeps its own refusals (`row_template_missing` at Test, `recipe_not_mapped` at Deploy). Tests:
`tests/services/api/test_pipeline_writes_nothing.py`.

**Unstructured extraction and its review queue — `09_INGEST_STUDIO.md` §7's own mechanism, nested
under an investigation for audit-context consistency with `run_studio_recipe` above, the identical
reasoning:**

```
POST   /v1/investigations/{id}/ingest/extract                          run extraction over a Document the server holds, named by `document_id` (`{document_id, profile, model}`): an upload's stored text file or an email's event, read in the case as the caller; the findings and the stored text take its id and marking, never the request's, each finding is kept in the Document's dataset the case reads, and the model request names the Document's datasets (ADR-136); `text` or `handling` in the body 422; one the caller cannot read the 404 of one that does not exist; an image or a video 422 `document_has_no_text` (§3.6, A12; `test_dossier_access_control.py`). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/ingest/candidates/{candidate_id}/reject reject one candidate, only one of a Document node the caller can read in the case, read as the caller before anything is written (otherwise the 404 of a candidate that does not exist; the review of 5 December 2026). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

The path's case scopes what the principal reads to its datasets, so `investigation_id` is no longer
audit attribution only. `POST .../extract` calls the configured extraction model against the text of
a Document the server holds, under that Document's own marking (§3.6, A12), and returns the raw
candidates for review (`GET .../ingest/candidates`, above, lists them back, only for a Document the
caller can read in the case).

**A document's finding is a suggestion, never data (R94; FC10, the conductor's C-0529).** No route
accepts one into the graph: the review queue's accept, the document reader's accept and its *Accept
all pending* (ADR-108 ruling Q1) are gone, each a path nothing serves, and words marked in a
Document are kept as the person's own suggestion beside the read's. A suggestion becomes data only
when a person places it on the board, as submitted data (Added, another person's Verify, a third's
Merge). Rejecting (*Dismiss*) is single-candidate and writes nothing. A question's and an email's
findings keep their own accept routes (C-0529 Q4 (a): R94 names a document's findings; the owner is
told). No dossier span (§3.6) is made by reading, marking or dismissing.

### 3.5 Resolution

```
GET    /v1/resolution/threshold          current session τ
PUT    /v1/resolution/threshold          set τ; triggers a reproject delta
POST   /v1/resolution/link               analyst-asserted SAME_AS, written in the case's analyst layer (ADR-143 Amendment 1; 409 `no_analyst_layer` when the case reads nothing)
POST   /v1/resolution/split              analyst-asserted NOT_SAME_AS, written in the case's analyst layer (ADR-143 Amendment 1; 409 `no_analyst_layer` when the case reads nothing)
GET    /v1/resolution/explain/{cluster}  the comparison vector and score that produced a cluster
```

**Nested under an investigation, not the bare top-level paths above** — the same shape
`resolution.py`'s own docstring already discloses for `/v1/resolution/link`: every route in this
section is actually nested, since a session threshold and a resolution decision are both scoped to
one investigation's own working set, not global to the principal:

```
GET    /v1/investigations/{id}/resolution/threshold          the same ThresholdResponse PUT sets
PUT    /v1/investigations/{id}/resolution/threshold          set τ; triggers a reproject delta
POST   /v1/investigations/{id}/resolution/link               *Confirm* on a scored SAME_AS alone (C-2309): the pair is read for the reader through the adapter (`edges_among`, SAME_AS) before anything is written; none, or one the reader may not see, is the one 422 `no_link_to_confirm` in the same words, and a new "same as" is drawn on a board (`…/boards/{board}/same-as`); confirmed, it is an analyst-asserted SAME_AS (optional `reason`, kept as the audit justification — ADR-080). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/resolution/split               analyst-asserted NOT_SAME_AS (optional `reason`, as above). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
GET    /v1/investigations/{id}/resolution/explain/{cluster}  the read described just above
```

`explain` is required, not a nicety. An analyst who cannot see why two records were treated as
one person will either trust the merge blindly or distrust the whole system. Return the
per-comparison match weights, not just the total.

**A manual link, unlike a split, can grow a saved pattern's or hotlist's own match set** — `POST
.../link` evaluates every watch this principal's hotlists/monitors/saved patterns declare, the
identical evaluation `run_studio_recipe` (§3.4) already performs on an ingest, since a `SAME_AS`
write and an ingested row are both, from a watch's own point of view, new evidence to check. A watch
is evaluated only against data of its own dataset (ADR-099 Amendment 3).
`POST .../split` never evaluates anything — a `NOT_SAME_AS` write can only shrink a match set, and
a watch has nothing to newly fire on.

**The corpus-wide resolution trigger is a separate route, deliberately not investigation-scoped:**

```
POST   /v1/resolution/{entity_type}/run   re-run resolution for one entity type across the whole corpus
GET    /v1/resolution/jobs/{job_id}       what became of a matching job a run queued, in words (C249, L06)
```

`GET /v1/resolution/jobs/{job_id}` is a read of the job queue, not of the graph: it needs the right
to read reports, is not investigation-scoped (as the run that queued the job is not), and its answer
is in the server's own words and carries no node, count or value. A job that is waiting, running,
overdue (running past the matching lock's life, which is not the same as lost), finished, failed or
gone is each said in words. Records a run left out are not said to a reader, not even as a yes or no
(rule 3: the run reads the whole corpus as the service principal); the run's own result names them
for an operator. An id with no record, an expired one and another kind of job's id get the same
answer, so the route is no oracle for which ids exist.

`ADR-025`'s own mechanism for a resolution comparison config that changed, or a backlog that never
ran — this acts on every entity of the given type regardless of which investigation's working set
it happens to appear in, since the resolution `SAME_AS` edges it writes are corpus-wide facts, not
investigation-scoped ones (§4 already collapses them per-session at read time, at whatever
threshold that session has set). It compares across the corpus, but each `SAME_AS` it writes carries
only the datasets its two records share: a match across two datasets is in none, and no case reads
it (ADR-099 Amendment 2 decision 3). Returns immediately with an accepted job id; the run itself is
the same post-ingest resolution job `run_studio_recipe` (§3.4) also submits per resolvable entity
type.

### 3.6 Dossier

```
GET    /v1/investigations/{id}/dossier/documents/{document_id}   a message, with its entity spans; investigate, Viewer; only where the caller can read a Document node of that id in this case, read through the graph adapter as the caller (the owner's ruling A12 (a) of 5 December 2026: `dossier.readable_document_view`); otherwise, and for a document with no Document node in the case, the same 404 as a document that does not exist
GET    /v1/investigations/{id}/nodes/{node_id}/documents        one item's documents (the dossier page, scenario DS): {node: {id, label, entity_type}, sources_withheld, documents: [{document_id, title, text, spans}], more}; investigate, Viewer; an item the caller may not see is the same 404 as one that is not there; only documents the caller may read in this case, spans narrowed as dossier/documents's; at most 20 documents, `more` counting the rest the caller may read (batch 3's shape of 2 December 2026, built by the security batch's S6: the item and every document it cites are read through the graph adapter as the caller, never by the text store alone)
GET    /v1/investigations/{id}/nodes/{node_id}/provenance       one item's provenance (its Provenance page; FC4, the conductor's ruling C-2135; ADR-112 Amendment 15): {node: {id, label, entity_type}, state, stays_inferred, extracted_by, extraction_confidence, first_seen, last_confirmed, drawn, sources_withheld, sources_per_item, facts: [{name, value}], loaded: {pipeline, run_started_at, run_finished_at} | null, cluster: {members: [{id, label, entity_type}]} | null, in_this_case: [{label, created_at, change}], other_cases: [{name}], other_cases_limited}; investigate, Viewer; the item read through the graph adapter as the caller, so one they may not see is the same 404 as one that is not there (rule 3); `loaded` only where they may open the pipeline, else null as for no run on record (another unit's pipeline is not said to exist); the cluster's other members as the caller's own canvas collapses them; this case's steps read for the item's membership alone; the other cases the caller may open that hold it, by name, never a count of others, cut at 50 and said to be cut (rule 2); no load, recipe, run or source id (rule 7). The dossiers that cite the item are not yet in it (FS2). `services/api/item_provenance.py`; `tests/services/api/test_item_provenance_route_store.py`
```

(B6) The Dossier's own read, backing `apps/workspace/src/dossier/` — "the
shared endpoint's messages... rendered with the entity spans highlighted in place." **Only whoever
can read a Document node of that `document_id` in the case, and holds the text's unit, may read
it** (the owner's ruling A12 (a) of 5 December 2026). The Document node is decided first, in the
graph adapter with the caller's case-scoped principal (rule 3), before any text is read: a
Document above the caller, one in data the case does not read, an id with no node in the case and
a node that is not a Document all answer the 404 of a document that never existed
(`test_dossier_access_control.py`'s A12 cases). Then the document's
raw text (persisted once, at extraction time, keyed by `document_id` and scoped to the extracting
principal's own `owning_unit` — the same `WHERE owning_unit = $2` shape `get_authorized` already
uses for a candidate, a second guard beneath the first: a caller of another unit who can read the
node is answered the same 404) plus the subset of its **accepted** extraction candidates whose
minted node the requesting principal can currently see.

**The review queue reads only a document the server holds** (the owner's A12 rulings of 5 December
2026, about 08:40). `POST .../ingest/extract` names, by `document_id`, a Document the caller can read
in the case, read through the graph adapter as the caller (`document_reader.held_document_text`):
- **What it reads:** an upload's text is its stored file (`content:` and the file's hash; a text
  file only, an image or a video 422 `document_has_no_text`, read from the document itself); an
  email's is the excerpt of the event it was made from, read in the case.
- **What it takes from the server, never the request:** the id the findings and the stored text
  carry, their marking and the text. Each finding is kept in the Document's dataset the case reads
  (`document_reader.held_in`), and the model request names the Document's datasets (ADR-136); an
  accepted finding's node is written into the case's dataset, as every analyst's write is. A body
  still giving `text` or `handling` is refused (422), so no caller believes the text they sent is
  the text read.
- **A document the caller cannot read**, or an id naming no Document, is the 404 of one that does
  not exist, before anything is read or stored. So no caller stores text under, or moves the unit
  of, another's document by naming its id (the older `store_document_text` overwrite, closed).
- **The queue's list and reject read the Document first:** `GET .../ingest/candidates` and
  `POST .../ingest/candidates/{candidate_id}/reject` read the finding's Document as the caller in
  the case (`document_reader.held_document`) before any finding is read or anything written; one
  the caller cannot read is answered as a document, or a finding, that does not exist (the review
  of 5 December 2026, M1). (Its accept went with FC10.)
- **Nor does the Studio pipeline's extract stage** (output `review_queue`) queue a finding above
  its Document: a `handling_override` above the Document's own marking (a higher classification, a
  narrower handling code, or a restricted code kept for another unit or originator; a code the
  scheme does not define) is refused for that Document in the run's own words, and nothing of it is
  queued. For output `inferred_graph` a raising override stands, where the adapter's own access
  reads each node written (`pipeline_run.queues_above`; the recheck of 5 December 2026).
- **The accept writes no Document:** the node already exists. It writes only the finding, a new
  inferred node, through the port's create-only write (`GraphPort.insert_nodes`,
  `04_VAULT_BACKEND.md` §6), which refuses an id already held, so an accept never changes a node
  already recorded.
- Tests: `test_dossier_access_control.py`'s A12 cases (a held upload and an email extracted under
  their own ids and markings; the old body refused; another unit's text and Documents the caller
  cannot read left as they were; extract, preview and two accepts writing nothing new; the list
  and the accept refusing a reader without the Document's code and one in another case alike), and
  `tests/extract/test_writer.py`'s `…through_the_create_only_write`.

The answer:

```json
{
  "document_id": "doc-412",
  "text": "Dana called +441621926368 about the shipment.",
  "spans": [
    {"start": 0, "end": 4, "node_id": "n1", "entity_type": "Person", "provenance_state": "asserted"}
  ]
}
```

A span naming a node the principal cannot see is **omitted from the array entirely, never
returned redacted** — the same rule §3.5's `explain` response already follows for a pairwise
comparison naming an invisible node (`visiblePairs`). A redacted span would still assert "an
entity was extracted here," which is exactly the existence signal access control exists to deny;
omission is the only response shape that doesn't. A **pending** (not yet accepted) or **rejected**
candidate never produces a span at all — that is the still-separate, still-unbuilt review-queue
screen's own concern (`09_INGEST_STUDIO.md` §7), not post-hoc inspection of an already-resolved
message, and a pending candidate has no minted node and no `Handling` to check visibility against
in the first place.

### 3.7 Geospatial admin actions

```
POST   /v1/admin/geospatial/build-basemap   tier-1 pipeline from the files the host fetched: planetiler
                                            (downloads off), gazetteer load — streamed; a missing
                                            file is a 409 in words naming `ospreyflow map build`
POST   /v1/admin/geospatial/verify          attribution and, for a tier-4 provider, a live CRS/zoom probe
```

The two Geospatial-screen actions are structurally unreachable from inside the setup harness image
— disclosed in `harness/geospatial.py`'s own docstring — since `build_local_basemap` needs a live
`GraphPort` transaction, and both it and `verify_map` import `services`/`adapters` modules the
harness image deliberately does not carry. Admin-role-gated (`require_admin_role`,
`osprey-admin`) — the one process that already has every module both actions need. `build-basemap` streams its own real
progress the same way Launch does (`text/event-stream`, one `{"line": ...}` per step, `event:
complete` last); `verify` is fast enough to answer as a plain JSON `{"passed": ..., "issues": [...]}`.
Not yet called from any UI — the post-launch console has no screen built yet.

### 3.8 Hotlists, monitors, alerts

```
POST   /v1/investigations/{id}/hotlists   create, in the case's first dataset; identifier plus a review date, how to match it (match: exact, starts_with, contains or pattern, a regular expression on RE2, at most 200 characters) and where to look (look_in: any identifier or one of kinds), each refused in words when the service will not take it (422 hotlist_value_refused; ADR-038 Amendment 1), and optionally its audience (only_me or team; else the deployment's monitoring.hotlist_audience; another choice refused, 403 hotlist_audience_fixed, when hotlist_audience_editable is false); fires only on that dataset's data, Editor (ADR-099 Amendment 3, ADR-133 ruling 3)
GET    /v1/investigations/{id}/hotlists   the calling principal's own hotlists of the case's datasets, with the deployment's audience default and whether owners may choose, and kinds (the types a hotlist may look in), Viewer
POST   /v1/investigations/{id}/hotlists/check   how many distinct values in the case an entry would match today (values, complete, limit, the first 20 shown), read as the caller through list_nodes scoped to the case's datasets, so an item they may not see is neither counted nor named; complete false past 100,000 items read; the same 422 refusal; audited without the value, Viewer (ADR-038 Amendment 1). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
PUT    /v1/investigations/{id}/hotlists/{hotlist_id}/audience   the owner's change of whom its alerts reach (only_me or team); another's hotlist is not found; 403 hotlist_audience_fixed, in words, when the deployment does not let owners choose, Editor (ADR-133 ruling 3)
POST   /v1/investigations/{id}/monitors   create a standing query the evaluator watches, in its saved pattern's dataset and matched only within it, Editor
GET    /v1/investigations/{id}/monitors   the calling principal's own monitors of the case's datasets, Viewer
PUT    /v1/investigations/{id}/monitors/{monitor_id}/schedule   its owner's schedule for the watched pattern (MonitorScheduleInput: daily, the default, weekly on a day, or never, at a whole hour), run one replica per slot as the owner resolved afresh; another's is not found, Viewer and keep_watches (ADR-146 decision 4, G16; Amendment 4)
POST   /v1/investigations/{id}/raised-alerts   Raise an alert… (RaiseAlertInput): to the case (analyst:case) or the case's dataset (analyst:dataset, into its home case); 403 below Editor, 409 dataset_not_writable, no_home_case or not_the_datasets_own (a drawn item) in words, 404 for an item the raiser may not read, nothing written; investigate (ADR-146 decision 7, Amendment 4)
GET    /v1/alerts/{alert_id}   an alert at its own address: the case it is worked in and its explanation there (AlertAtAddress); 404 alert_not_found alike for a missing alert and one the reader may not see, read_alert_queue (ADR-146 decision 6, Amendment 2); without investigate, the explanation without its graph, as GET …/alert-queue/{alert_id} gives it
```

**Rules and Monitoring's gate (ADR-146 decision 2, Amendment 2).** Every route of this section and of
§3.8a's queue, rules, rule audit, held rows and screening lists asks, after its own right, for
`triage_alerts` or `author_rules`, with the `read_alert_queue` the place's entry needs
(`services/api/rules_place.py`; 403 `place_required`), but the routes used outside the place: `GET
…/alert-queue` (Home), whose rows go only to a reader the place is offered
to and to the Reports Viewer (403 `queue_rows_not_offered` to anyone else); `GET …/alert-queue/counts`,
the queue as counts alone (`AlertQueueCounts`) for any other reader of it, Viewer and `read_alert_queue`.
Held rows are no longer the place's: they are the dataset's, in Load data (§3.4; WP-DS item 3 and Q1,
ADR-140 Amendment 25). `GET /v1/alerts/{alert_id}` answers every
refusal at the end of the quantum it falls in (ADR-146 Amendment 2 point 6).

**Owner-only, and of a dataset** — a hotlist or a monitor is a standing watch that outlives any one
investigation, and an alert belongs to the principal who owns the watch that fired it, not to
whichever investigation happens to be open when it does. Each belongs to a dataset (a hotlist to
the first of the case it was made in, a monitor to its saved pattern's; ADR-099 Amendments 3 and 4)
and is listed only in cases reading that dataset. A match in another dataset writes nothing, not
even a `notify` stub, and an alert's entities are read as its case reads them. The jump's case of its
own went in L2.9 (ADR-146 Amendment 2): an alert is opened at its address, in the case it is worked in.
`GET /v1/alerts/{alert_id}` reads the alert's case (`AlertStore.case_of`), makes the reader's level
check on it (on no case, for a missing id), scopes the reader to that case's datasets
(`scope_to_case`: the path names no case, so `get_principal` reads none), and reads the alert through
the queue's own scope and whole-evidence check (`alert_queue.explain`): an alert of a case the reader may
not open, not in their queue there, or any of whose cited nodes, links or transactions they cannot
read now, is refused exactly as a missing alert (ADR-124 Amendment 17's refusal, now at the address;
rule 3). An alert raised in no case has no address until L2.10's dataset alerts.
`Alert.investigation_id` (the triggering event's own investigation,
where the underlying ingest or resolution that raised the alert happened) may be absent — a
resolution-triggered alert carries no single investigation — and the jump still succeeds. The
case a jump makes reads the alert's dataset, else what the alert's case reads, else a dataset of its
own (Amendment 4 decision 3).

### 3.8a Typology rules, their audit, held rows (ADR-109 phase A)

```
GET    /v1/investigations/{id}/rules   the case's typology rules, retired ones included, Viewer
POST   /v1/investigations/{id}/rules   deploy one: a typology, its parameters, its trigger point and budget, Author
POST   /v1/investigations/{id}/rules/{rule_id}/retire   retire one (never deleted), Author
GET    /v1/investigations/{id}/rules/audit   the rule audit, newest first, paged, Author or the unit's admin
POST   /v1/investigations/{id}/rules/sentence/compile   a rule sentence checked against the ontology and compiled to its drawn pattern, Viewer
POST   /v1/investigations/{id}/rules/sentence/read   a drawn pattern read back as the sentence, its other blanks kept, Viewer
POST   /v1/investigations/{id}/rules/preview   "Preview on the last 90 days": run as the caller, raises and writes nothing, Viewer; with `dataset_id` (the case's own, else 404) within that dataset alone, as Test (ADR-146 Amendment 9)
POST   /v1/investigations/{id}/rules/sentence   deploy a sentence: Editor for "just me", Author for this case, Author and administrator for the deployment
GET    /v1/screening-lists   each screening list's version, entries, last update and failure, read_alert_queue (no refresh counts: its model, ScreeningListsOverview, has no field for them)
GET    /v1/admin/screening-lists   the same, with the latest refreshes and what each changed, re-screened and raised (entries added, changed and delisted — never `removed`, the removal record's name, ADR-124 decision 4), load_screening_lists
POST   /v1/admin/screening-lists   subscribe a list through its connector to a file in the ingest folder, load_screening_lists
POST   /v1/admin/screening-lists/{list_name}/refresh   "Refresh now": apply the list's new version, re-screen against its changed entries, load_screening_lists
PUT    /v1/admin/screening-lists/{list_name}/schedule   set (or stop) the list's refresh schedule, run as the person setting it, load_screening_lists
POST   /v1/investigations/{id}/rules/{rule_id}/approve   a second person approves the change waiting on a whole-deployment rule (never its proposer), Author and administrator; a tested draft waiting to go live under its dataset's second-person policy, another Author with deploy_rules (never its author or whoever asked, ADR-146 Amendment 6)
POST   /v1/investigations/{id}/rules/{rule_id}/reject   reject (or, by its proposer, withdraw) a waiting change, with a reason, Author and administrator; a waiting make-live goes back to its draft, decided by the same people as its approval
POST   /v1/investigations/{id}/rules/{rule_id}/change   a new version of a sentence rule: applied at once, or waiting for approval for a whole-deployment rule, deploy_rules and keep_watches
GET    /v1/investigations/{id}/rules/{rule_id}/versions   every version of a rule, with who proposed and who decided each, Viewer
GET    /v1/investigations/{id}/rules/{rule_id}/runs   a scheduled rule's schedule in words, its next run or why it will not run, its latest runs, Viewer
GET    /v1/investigations/{id}/rules/{rule_id}/export.{kind}   the rule's `.bpmn` or `.dmn` (ADR-146 decision 3, Amendment 5): the files stored with its version; a rule the reader may not see is the same 404 as a missing one, read_alert_queue, Viewer
POST   /v1/investigations/{id}/rules/import   a `.bpmn` and `.dmn` read back to a sentence rule and its dataset, never deployed; an unsupported element refused by name (422 `rule_file_unsupported`), each file capped at 256 KB (413), a dataset not the case's chosen source or composite refused as `dataset_not_found`, author_rules, Author
GET    /v1/investigations/{id}/rules/datasets   the rule editor's datasets: the case's own sources and composites, each with its live model's types and links, the lists it may read and whether Make live waits for a second person (ADR-146 Amendment 6), author_rules and Author
POST   /v1/investigations/{id}/rules/drafts   a new rule saved as a draft on its declared dataset, its .bpmn and .dmn beside it; 404 `dataset_not_found` for any dataset not the case's own source or composite, author_rules and Author
PUT    /v1/investigations/{id}/rules/{rule_id}/draft   the rule's one draft saved again; 409 `rule_dataset_fixed` for another dataset, author_rules and Author
POST   /v1/investigations/{id}/rules/drafts/pattern   a new rule over several items saved as a draft: it names one of its writer's own saved patterns (any other 404 `pattern_not_found`) on the case's own dataset, keeps no `.bpmn` or `.dmn`, tested by matching as the tester within the dataset, never in a drawn case as Author (ADR-146 Amendment 9 part 5), author_rules and Author
PUT    /v1/investigations/{id}/rules/{rule_id}/draft/pattern   the rule's one draft saved again over a saved pattern; the same refusals as the POST and 409 `rule_dataset_fixed` for another dataset, and 409 `rule_change_refused` for a retired rule, author_rules and Author
GET    /v1/investigations/{id}/rules/{rule_id}/draft   the rule's draft, if any; Test's count to its tester alone (rule 7), Viewer
POST   /v1/investigations/{id}/rules/{rule_id}/test   Test: the draft over its dataset's last 30 days as the person testing, kept on the version tested, author_rules and Author
POST   /v1/investigations/{id}/rules/{rule_id}/make-live   the tested draft live at once, deployed by a holder of deploy_rules at Editor who did not write it (ADR-146 Amendment 9: R113 and R90); 409 `rule_writer_cannot_deploy` to its writer, 409 `rule_untested`
POST   /v1/investigations/{id}/alert-queue/{alert_id}/approve-close   a second member approves a proposed close of a high-severity alert (never its proposer), Editor; the same 409 `composite_read_only` as the disposition
POST   /v1/investigations/{id}/alert-queue/{alert_id}/send-back   send a proposed close back to its proposer, with a reason, Editor
GET    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/checks   the pipeline's "Checks on load" step: the rules it may attach and what was chosen, edit_pipelines, Editor
PUT    /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/checks   choose the pipeline's checks and what a hit does there; names rules, never writes one, edit_pipelines, Editor
```

**Stage (d): the scheduled trigger, checks on load, and maker–checker (ADR-133 decisions 1, 6 and 7).**
- **A scheduled rule** is a sentence that runs "on a schedule" (`runs: schedule`, with `schedule`: every
  day, or every week on one day, at a whole hour, read in Europe/London) instead of as data loads; a
  whole-deployment rule cannot be scheduled (it is judged within each loading case). Each slot is claimed
  once (Valkey `SET NX`) and judged as the rule's author resolved afresh — never as the system — over the
  last day or week of stored data, through the same gate and alert path a load uses
  (`services/api/rule_schedule.py`, `sentence_rules.run_scheduled_rule`). The author must still sign in,
  hold `deploy_rules` and be an Author of the case (an Editor for "just me"), or the slot is refused in
  words; three refusals in a row stop the schedule, said on the rule, until it is changed. Every slot is
  recorded (`rule_runs`), with its outcome and the alerts it raised.
- **A screening list's refresh schedule** (Amendment 3 item 4) runs the one refresh as the person who set
  it, resolved afresh; without `load_screening_lists` the slot is refused, recorded with the list's
  refreshes in words, and nothing is read (`services/api/list_schedule.py`).
- **Checks on load** (`services/api/load_checks.py`): a pipeline's chosen rules are kept by the recipe
  (`recipe_load_checks`). Once chosen, its loads are judged by the attached case rules, each doing what was
  chosen for a hit (a hold only before commit), and by every whole-deployment rule and every rule just for
  its author, which no pipeline leaves out. Until chosen, every case rule judges the load, as before. The
  choice names rules (`LoadCheck`, extra fields forbidden); writing a rule needs `keep_watches` as well as
  `deploy_rules`, which a data engineer does not hold. **Verify** judges the sample with the pipeline's
  checks, each as its author, over the rows the person verifying may read in full, through a gate whose
  alert store, quarantine and signature set refuse every call: it writes nothing. It reports the would-be
  alerts beside the rejections, and each check a dry run cannot judge (one reading money movements, events
  or stored links) with why.
- **Maker–checker** (`TypologyRuleStore`): a whole-deployment rule is deployed `pending`, and a change to or
  retirement of one waits beside it as a pending version, the rule running as it stood; a second person
  with `deploy_rules`, the administrator's right and the case's Author level approves or rejects it, never
  the person who proposed it (`403 own_change`). Every change to every rule is kept as a `RuleVersion` with
  who proposed and who decided it; a case rule's change applies at once and is kept the same way, and a
  changed rule runs as the person who wrote the new version. Closing a high-severity alert that a second
  person may read is proposed (`closing`) and approved by another member with `triage_alerts`
  (`alert_queue.approve_close`); an alert its owner alone may read closes as before.
- **A private rule** (one kept just for its owner: the `just_me` column, or a sentence scoped "just me";
  `typology_rules.private_rule_sql`, the one place it is written) is its owner's alone (the owner's
  rulings R202 item 5, R208 and C-1240's S1 and S2, 9 December 2026). It is never shared: a draft or change
  that would share it, with the case or a team, is refused when it is saved, on every route that saves
  one (`PUT …/rules/{rule_id}/draft`, `PUT …/rules/{rule_id}/draft/pattern` and `POST …/rules/{rule_id}/change`),
  with `409 private_rule_cannot_be_shared` and the words "A private rule can't be shared. Make a new rule
  for the case." and nothing else of the rule; nothing is written (no draft, version, drawn pattern or
  audit entry). Its owner makes a new rule for the case instead. A sentence's alerts go by its scope, the
  `just_me` column read only for a rule that is no sentence (`sentence_rules.sentence_alert_fields`), so
  any sentence not scoped "just me" shares a private rule of either shape; a draft that is no sentence (a
  drawn pattern's) keeps a rule private by its column, and shares one private by its sentence alone
  (`typology_rules.would_widen`). The store checks it again under the rule's lock, at a save, a change
  and Make live, so a draft saved before the rule turned private never goes live: `POST
  …/rules/{rule_id}/make-live` answers the same `409 private_rule_cannot_be_shared`. Another person's
  rule found private under that lock is answered as one that does not exist (`404 rule_not_found`), as
  their every read of it is. The alert writer fails safe: a rule private by its column raises its alerts
  for its owner alone whatever its sentence's scope (`sentence_alert_fields`; a rule live before S1 may
  hold a case sentence), so the store's word for a private rule and its alerts' audience agree for
  every rule and draft shape (`test_private_rule_shapes.py`). Alerts a private rule raised as the case's
  before that (Report 1843) are moved to its owner at every start of the Conduit
  (`AlertStore.move_private_rule_alerts_to_owner`), as the writer now writes them, so no other member's
  queue or the alert's own address gives them (404 `alert_not_found`, as for one that does not exist);
  each rule's move is audited once, by the rule's id and the alerts' ids alone, by the platform and so
  shown in no unit's audit, and a start that finds none writes nothing
  (`test_private_rule_old_alerts.py`).

**Screening lists as managed sources (ADR-133 stage (c)).** A list is subscribed through a connector,
a Knowledge Adapter with golden files (`packages/knowledge_adapters/screening_lists.py`: OFAC SDN, OFSI
consolidated (a closed list since 28 January 2026, said so on the Lists tab), UN consolidated, EU
consolidated, OpenSanctions, and the FCDO's UK Sanctions List, OFSI's successor (ADR-133 Amendment 6);
rule 8), to one file inside the ingest
folder (a location outside it, resolved first, is refused). A refresh (`services/api/screening_refresh.py`)
admits the list under rule 9 before reading it into the store — synthetic only when every file is one of
the repository's own, known by its SHA-256 (`packages/demo_fixtures/screening_lists/synthetic.sha256`);
anything else is real and needs this device's `real_data_exceptions.yaml` — then applies it as a version
whose diff names the entries added, changed and removed. Every active `kyc_screening` rule then re-screens,
as its own deployer and within its case's datasets, every person and organisation it may read
(`GraphPort.list_nodes`, paged to the end) against the added and changed entries only; a match is the
onboarding finding — a scored `SAME_AS` written `inferred`, and a `kyc_screening` alert, high severity, in
the case's one queue. Each refresh is recorded in words (updated, unchanged, refused, failed); a refused or
failed one leaves the list as it was. A reader of the alert queue sees each list but not the refreshes:
their counts of customers re-screened and alerts raised are taken across every case (rule 7). A list's
own schedule is stage (d)'s (below); the pipeline scheduler runs Studio recipes only.

**Rules written as sentences (ADR-133 stage (b)).** A sentence (`packages/schemas/sentences.py`) is a
set of closed choices from the ontology — never an expression (rule 8) — refused at validation by its
blank, in words (`422 sentence_refused`), when it names a type, property or link type the ontology does
not declare. It compiles to a drawn pattern, saved as its author's, plus the sentence as the rule's
parameters (`SentenceRuleParams`); the generic `POST …/rules` refuses a sentence. It is judged as its
author (`services/api/rule_sentences.py`): subjects and links through `GraphPort`, frequency and amount
conditions through `AnalyticsPort.event_frequency`, both with the access step in the store's query
(rule 3). The preview counts only what the caller may see, refuses with `409 limit_exceeded` past the
working-set limit (rule 2), and writes no alert, rule or pattern. A deployment-wide sentence watches every
case's loads, judged within the loading case's datasets.

**The AML templates (ADR-133 decision 2, stage (c))** are four more typologies with typed parameters
(`packages/schemas/domain.py`; rule 8), judged over a load's `TRANSACTED` movements the deployer may
read (`services/api/aml_rules.py`): `large_cash` (a CASH_IN or CASH_OUT at or over a threshold),
`high_risk_jurisdiction` (a movement to or from an account whose IBAN country code is on the rule's own
list of two-letter codes — the list is data in the rule, the account read as the deployer),
`dormant_reactivated` (an account moving again after N days without a movement) and `velocity_rise`
(an account's last N days at a factor or more of its own daily rate over the days before, counted or
by amount). The last two read the account's past through `AnalyticsPort.account_activity`, the access
step in the store's query, and run after commit only, since the stored past holds the load's own
movements only once committed. Each raises a medium-severity alert in the case's one queue.

**A rule belongs to its case** and evaluates as its deployer's principal, resolved fresh (ADR-036);
its parameters are a closed vocabulary per typology (structuring, rapid movement, circular flow —
rule 8), refused at the schema otherwise. **Where it runs is the rule's** (ADR-109 ruling 1): a
`pre_commit` rule judges a run's incoming money movements inside the load's graph transaction — a
hit is written there as an `Alert` node with `ALERTED_ON` links, and its queue row follows the
commit; a rule that errors or overruns `budget_ms` holds the rows it could not judge (§5.1). A
`post_commit` rule runs once the load's events are in the analytics store, best-effort. Both read
flows from the analytics store's `TRANSACTED` events (one per transaction; the graph merges a pair's
transactions into one link), with the access step in the query; a rule never fires on an event its
deployer cannot read, and one transaction loaded twice is read once. A finding alerts once (its
signature, per rule, in Valkey).

**An alert a rule raised** is a §3.8 alert row carrying `typology`, `words`, `edge_ids`,
`event_ids`, `window`, `trigger` and `alert_node_id`, plus the `Alert` node, marked no lower than
anything it references: its entities, the transactions and the links it cites, and what it writes
alongside (ADR-146 decision 10: a link marked above its ends counts). In a load's transaction,
what the load itself wrote stands in at its marking as written, anything else the load cannot read
back at the highest marking the recipe could give it; a marking is never guessed. No node is
written, the row still raised and the withholding audited with its reason in words, where
referents with a restricted code belong to different units (no single marking is safe), where a
referent's marking cannot be read in the load, or where a cited link cannot be read when the alert
is raised after the commit (taken back or replaced since it was found; one such link never stops a
sweep). They are also the deployer's §3.8 alerts, and the case team's queue below. Every write that supersedes
a link alerts may cite (a true positive's confirmed `SAME_AS`, a link change, a picture's
replacement or removal) keeps one record in Postgres from before the graph's commit until every
citing alert cites the newest revision, its node is re-marked and renamed, and its working-set
copies are purged, whatever the triage write then does; a record is applied, before every read of
alerts, once the graph's own stored states show its write committed (each link read for its own
type; an id two types hold moves no alert), its re-marks re-run where one never landed, and a
record held open by a writer committing in many transactions is applied only once that writer has
left. A record is dropped only when stale and its write never committed, or closed by its writer
when it records nothing or rolls back before sending its commit. Transactions are read in the
reader's own case.
The queue then checks the new revision for every reader, as it checks any link (ADR-109 Amendments 9
and 10). The rule audit withholds an entry naming a node, link or transaction the reader cannot see
(a firing written before its links were recorded keeps its entry, its words withheld), and a row a rule holds gives the rule's name and
typology, never the finding's words.

**The audit read** returns entries of `rule_deployed`, `rule_retired`, `rule_evaluated`,
`rule_fired`, `rule_failed`, `rows_held`, `rows_released`, `rows_rejected` and
`alert_node_withheld`. An entry naming a node, link or transaction the reader cannot see is withheld
whole, before paging, so the total never counts it (one batched read per kind, the queue's check).
An entry naming another person's private rule (above), by its rule or among a held load's rules, is
given to no reader but the rule's owner, an administrator included, on the case's rule audit and Admin ›
Audit's alike: no entry, so no id, actor or time of it, withheld in the audit store's own query
(`AuditWriter.list_for_case`, as the reader), before paging and counting, so the total counts only what
the reader may see (S2; rule 3).

**The case team's queue (phase B, ruling 3), since ADR-133 stage (a) the one queue for every kind;
since L2.10 the only one (the inbox's `GET …/alerts` and `GET …/alerts/{id}` are gone, ADR-146
decision 1).**
It holds the case's typology alerts (the case's members') and the hotlist and monitor alerts the
reader owns or that are shared with their team — the owner's organisational unit: a monitor's
always, a hotlist's while its audience is `team`, never a `notify` stub — decided in the query
(`services/api/alerts.py::queue_scope`). Each row carries `kind` (typology, hotlist, monitor),
`severity` (low, medium, high; the stored value, else its kind's default) and `audience` (case,
team or owner). The Reports view's typology figures count the typology alerts alone; ADR-134's
monitoring figures (below) count every kind.

```
GET    /v1/investigations/{id}/alert-queue   the one queue; ?status= active (default: open, claimed and closing), open, claimed, closing, closed or all; ?kind= and ?severity=, each repeatable; ?show= mine, team or unassigned (each leaving out an alert suppressed today; none, All, holds them) and ?older_than_days=, in the query (ADR-146 Amendment 4), Viewer; its rows only to a reader Rules and Monitoring is offered to and to the Reports Viewer, 403 queue_rows_not_offered to any other (ADR-146 Amendment 2 point 3)
GET    /v1/investigations/{id}/alert-queue/counts   the queue as counts alone (AlertQueueCounts: open, claimed, closing), counted as the queue is; for a reader of the queue the place is not offered to, Viewer and read_alert_queue (ADR-146 Amendment 2 point 3)
GET    /v1/investigations/{id}/alert-assignees   the case's Editors and Authors by grant, with names: whom an alert may be given to, Editor (ADR-133 stage (a))
POST   /v1/investigations/{id}/alert-queue/{alert_id}/assign   open or claimed → claimed by the member named; a case alert, or a team's alert given by the team's lead (or cover) to a member of the team who holds the case (audited alert_handed_off); one shared with a unit, or an owner's, is claimed; 422 assignment_refused in words otherwise, Editor (ADR-133 stage (a); ADR-146 Amendment 1)
POST   /v1/investigations/{id}/alert-queue/{alert_id}/suppress   Suppress until… (AlertSuppressInput: a day at most 90 days ahead and a reason), the team's lead or cover alone, status unchanged and counted open, 422 suppress_refused in words, Editor (ADR-146 Amendment 1)
GET    /v1/investigations/{id}/alert-teams   the teams a rule's alerts may go to, by name; to a team's lead today, its members who hold the case, Viewer and read_alert_queue (ADR-146 decision 8)
GET    /v1/investigations/{id}/alert-sources   What raises alerts (AlertSources): the case's rules and the reader's own watches, counted from the reader's own queue, with what is suppressed today, Viewer and read_alert_queue (ADR-146 decision 5)
GET    /v1/investigations/{id}/alert-queue/{alert_id}   what fired it: nodes, cited links and ALERTED_ON, each transaction; for a watch alert, the hotlist's entry (to its owner) and each matched node's files and rows (fired_on); a routed alert's team and whether the reader leads it, Viewer. Without investigate (a Rule author; the owner's ruling of 9 December 2026): the alert, its rule and its counts (graph_withheld: entities, links, transactions, each the length of the list a holder of investigate is shown, read as the reader), and no entity, link or transaction: no node, link or event id on the alert, no words or citations (which name entities), no window, fired_on or hotlist entry; the summary from its rule alone (`test_alert_read_without_investigate.py`)
POST   /v1/investigations/{id}/alert-queue/{alert_id}/claim   open → claimed by the caller, Editor
POST   /v1/investigations/{id}/alert-queue/{alert_id}/release   claimed (by the caller) → open, Editor
POST   /v1/investigations/{id}/alert-queue/{alert_id}/disposition   → closed, true or false positive with a reason, Editor. In a case reading a composite, a true positive that would confirm anything not wholly the case's analyst layer's is 409 `composite_read_only` ("do this in a case that reads that dataset"), nothing written and the alert left as it was; one raised there, its node and `SAME_AS` in the layer, is closed (ADR-099 Amendment 15)
POST   /v1/investigations/{id}/alert-queue/{alert_id}/canvas   its node, entities and cited links into the working set, Editor. triage_alerts, then investigate (the owner's ruling of 9 December 2026), then the place
```

**Without `investigate`, no graph and no reason's words, on every alert route** (the owner's R183 items 5 and 6, 9 December
2026). A reader the queue's rights reach without `investigate` (a Rule author, a Reports Viewer on the queue's rows, a custom role
holding the queue's rights) is given, by the queue's rows, claim, release, disposition, approve-close, send-back, assign, suppress,
the explanation and the alert's own address, the alert with none of its references to the graph (its referents, links, events and
own node), no words (which carry entities' ids), no citations and no window (`alert_queue.alert_without_graph`); a row's summary
from its rule alone; and in place of each free-text reason's words (the close's, the proposed close's, the suppression's) one
sentence, `REASON_WITHHELD`, saying a reason was given, only where one was. No count is added but the explanation's, taken over
lists read as the reader. A holder of `investigate` is answered as before. Tests: `test_alert_triage_without_investigate.py`, and
the investigate gate's `WITHOUT_THE_GRAPH` (`test_case_writes_ask_investigate.py`), which also fails for a by-design alert route
neither shaped nor listed as carrying no alert's content.

Every member of the case reads every rule-raised alert of it, whoever deployed the rule; an alert
any of whose entities, cited links or transactions the reader cannot read is left out of the list
and its count, and opening or acting on it answers 404 (ADR-039's all-or-nothing). Every node, link
and transaction the listed alerts cite is read once per kind, in one batch, as the reader, through each
adapter's own access step (`alerts.read_evidence`; transactions in requests cut from the ids cited), so
the reads are the same whatever is hidden, and an alert is dropped before anything is counted, ordered
or returned (ADR-146 decision 10, gap map G2: until 7 November 2026 the list read nodes alone). Claim,
release, disposition, approve-close, send-back, assign and the canvas make the same check, so each
refuses exactly what the list withholds, writing and auditing nothing. The inbox that once
listed the reader's own alerts with their words withheld (G3) is gone (L2.10): the queue withholds such
an alert whole. **A rule's alert routed to a named team** (ADR-146 decision 8, Amendment 4) is read
only by the team's members on the request and the Authors of the home case of its dataset, in the
query (`queue_scope`), for the list, the counts, the detail, the address, every triage write
and alert trends; it writes no `Alert` node. The summary names entities as the reader sees them,
never by id. A move between statuses is one conditional update,
so two members acting at once cannot both win: the loser gets 409 `alert_moved_on`. A true positive
confirms the `Alert` node (asserted, `confirmed_by` the member, rule 5); a false positive leaves it
`inferred`. The canvas route seeds all or, past the cap, nothing (`limit_exceeded`, rule 2).

**Rule 3 in the queue reader, and in the pack store that R124 left unreachable (ADR-134 decision 4, 1 November 2026).** Report packs
were removed by R124 (ADR-113 Amendment 6): no route reads them in 0.7.5, and the store code goes in 0.7.6, so the rest of this
paragraph describes what the queue reader still shares with it. Which pack items a
reader got is decided in the pack store's query (`PackStore.readable_items`, `readable_earlier`,
`readable_version`; the handling check compiled into Postgres by `services/api/handling_sql.py`),
with a second query answering only yes or no that some were left out; a reorder works out the
withheld items' places inside the store. The Conduit then checks each item again — `item_visible`,
which `test_pack_store_query.py` holds to the same answers as the SQL, and against the graph now for
what an entity, assessment or alert item cites. The case queue (`alert_queue.queue`, what the
Reports figures and neighbourhood risk count) reads through the one queue's batched read instead of
each alert's nodes in turn, which had let the work done grow with the alerts the reader may not see
(`test_case_queue_reads.py`).

**Alert facts (ADR-134 decision 3).** Every alert the alert store writes — raised, triaged, closed
by a revert — is kept in the analytics store as it now is (`AnalyticsPort.load_alert_facts`), with
every handling it rests on as read by whoever raised it (`alerts.handlings`); a hotlist's alerts
are kept again when its audience changes, and every alert at each Conduit start. An alert raised
before this was kept carries no handlings and is counted in an alert trend by no one; a failure to
keep one is logged, never fails the alert itself.

**Held rows** are read in the store's query by marking (the adapters' two axes) and case; a
decision names rows by id and decides all or none (an id not held, or not readable, refuses the
whole decision as not found). A release loads the rows under a new load id with their original row
numbers, judged again by the case's rules, but a failure no longer holds them: the release is the
human judgement. A recipe published again since the rows were held is refused in words. A row held
because its "use it only" item was not found (`rule_id` `use_it_only`; `09_INGEST_STUDIO.md` §4,
"Three choices"; IS4f) is released differently: it is run again as the principal the held run ran
as (`RecipeRunStore.run_as_of_load`, resolved afresh; the owner's O4 (a)), never as the releaser,
its case's rules judging it failing closed; a row still not found stays held and is said in the
answer's `release_notes`.

### 3.8b Ultimate beneficial ownership (ADR-109 phase C)

```
GET    /v1/investigations/{id}/ownership/{node_id}   who ultimately owns or controls it; ?threshold= (default 25), Viewer. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/ownership/{node_id}/canvas   its ownership structure into the working set, Editor. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

The structure is read upward from the entity over `BENEFICIAL_OWNER_OF` and `CONTROLS`, one layer
at a time, as the reader (`GraphPort.expand`, access in the traversal): a party or link the reader
cannot see is absent, and the trace is what it would be without it. `ComputePort.ownership` does the
maths (`01_DOMAIN_MODEL.md` §10). The answer (`OwnershipView`) is the trace and the parties and links
it was computed over. Too deep (a chain of more than ten links) or too large (more than 500
parties) is 409 `ownership_too_complex` with the reason — never a part-trace (rule 2). An entity the
reader cannot see is 404. A trace is a view: nothing it concludes is written (ruling 9).

**Drawn patterns as rules (phase D, the no-code typology builder).** A `pattern` rule names a
pattern the deploying Author drew and saved in the query builder (§3.3; deploying another's is 422).
At each evaluation the saved pattern is read again as the deployer (an edited one is evaluated as it
now reads; one no longer theirs stops the rule, audited — ADR-036's discipline), counted and matched
through `GraphPort` as the deployer. It runs after commit only — it is matched against the stored
graph — and a pre-commit `pattern` rule is refused at the schema. The alert cites the whole match
(the pattern language returns one union of what matches, ADR-030); one alert per distinct match (its
signature is the matched nodes and links); more than `max_matches` nodes is refused in words.

### 3.8c KYC: the onboarding gate, status and screening lists (ADR-109 phase F)

```
GET    /v1/investigations/{id}/kyc/{node_id}   a customer's KYC status and baseline risk, computed now, Viewer. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

**The gate is rules** (ruling 6): three more typologies in §3.8a's closed vocabulary, judged over
the customers a load *creates*, at the trigger point each rule declares. `kyc_screening`: each new
person or organisation's name, and — for an organisation — each natural person who ultimately owns
at least `owner_threshold`% of it or controls it (§3.8b's ownership maths over the load's own
ownership links and the stored structure above them), screened against the screening lists; a hit
writes the listed party and a scored, `inferred` `SAME_AS` with the alert. `shared_attributes`: a
new customer's phone, email, IP address or handle already used by `min_others` other customers.
`document_verification`: a new customer with no valid verifying document. A pre-commit KYC rule
judges the load's writes as the engine wrote them (the open transaction cannot be read back), each
filtered by its deployer's access; one that fails holds the rows that created the customers it
could not judge. "Halting onboarding" is the alert, raised with the load (OspreyFlow activates no
accounts).

**The daily sweep** (ruling 7). Each load records the expiry of every verifying document it writes
(`kyc_expiries`); once a day one replica (a Valkey claim per day) re-checks the documents that
lapsed since the last sweep, as each case's `document_verification` rule's deployer, and raises a
review alert where no valid document remains — the deployment's first periodic pass.

**Screening lists** are deployment-wide reference data in `screening_entries`, outside the graph —
only a matched entry enters a case. `python -m scripts.load_screening_list <file>` loads one,
replacing a list of the same name whole; a list not marked synthetic needs the owner's local
real-data exceptions entry (rule 9; spec 00 §7 for OpenSanctions' terms). Names are compared with
the resolution engine's own Jaro-Winkler, over sorted tokens; a disagreeing date of birth rules a
match out.

**The status route** reads, as the reader, the customer's verifying documents, its listed `SAME_AS`
neighbours, its beneficial owners' (for an organisation), its shared contact details, its country
and industry, and returns the status and the weighted factors. Not a customer (anything but a
person or an organisation): 422 `kyc_not_applicable`; unseen: 404. Nothing it computes is stored.

### 3.8d Neighbourhood risk (ADR-109 phase E)

```
GET    /v1/investigations/{id}/risk/{node_id}   the case's alerts near an entity, decayed by distance, Viewer. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

Computed at each read, never stored (a stored propagated score would be model-derived data, rule 5,
and a leak, rule 3): the entity's neighbourhood out to two hops through `GraphPort.expand` as the
reader (an `Alert` node and its links excluded — risk travels along what entities are to one
another); the case's alerts the reader may see whole (the §3.8a queue's all-or-nothing), less those
older than ninety days and those closed as false positives, each adding 1 to every entity it names;
and `ComputePort.propagate` (½ per hop of the shortest distance, each alerted entity counted once).
A reader who cannot see an alerted neighbour, or a node on the way to one, gets exactly the score
of the graph without it (`tests/ingest/test_risk.py`, written before the read). More than 5,000
entities within two hops: 409 `neighbourhood_too_large`, never a part-score.

### 3.9 Sites

```
GET    /v1/investigations/{id}/sites                          the case's site plans the caller may see, oldest first: `[{id, label, marking, calibrated, grid_drawn, page_to_choose}]`, a summary alone (not the image's key or the control points); the owning unit and the marking asked in the store's own `WHERE` as `get_authorized` asks them, a plan stored before the marking read as `unmarked_reads_as` (ADR-010 Amendment 2), so a plan above the caller is never read; investigate (403 `right_required`), Viewer (the security batch's S7, slice A11)
POST   /v1/investigations/{id}/sites                          create; multipart, a label, a marking, the plan (`image`: a PDF, PNG, JPEG or TIFF, at most 50 MB, read by its bytes) and, for a PDF, `page` (from 1); a PDF page or TIFF is kept drawn as a PNG, and a GeoTIFF or GeoPDF is created placed, its four control points from the file (ADR-010 Amendments 2 and 3). Asks `add_site_plans` (ADR-112 Amendment 11), with the case's Editor level. C-0137b (ADR-010 Amendment 3 decision 7): a PDF of more than one page sent with no `page` makes the site with `plan_pages` (each page's number and title), the PDF held at the site's own key, nothing drawn until its page is chosen.
GET    /v1/investigations/{id}/sites/{site_id}                one site's own metadata
GET    /v1/investigations/{id}/sites/{site_id}/image           the site's uploaded image, proxied
PATCH  /v1/investigations/{id}/sites/{site_id}/page          C-0137b: the held PDF's page chosen (`{"page": n}`): drawn as at upload, placed from its own coordinates where it has them, the held PDF deleted; once (409 `plan_page_chosen` after); a page past the end 422 `no_such_page`, nothing changed; until then the site's image, control points and grid answer 409 `plan_page_not_chosen`. Asks `add_site_plans` and the case's Editor level; the site read as the reader (ADR-010 Amendment 3 decision 7). Audited `choose_site_plan_page`. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
PATCH  /v1/investigations/{id}/sites/{site_id}/control-points  set the georeferencing control points Asks `add_site_plans` (ADR-112 Amendment 11). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/sites/{site_id}/grid            place the grid; its cells become real location entities; 409 `composite_read_only` in a case reading a composite, before the grid is stored (ADR-099 Amendment 15). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
```

**A site carries a marking (ADR-010 Amendment 2).** `POST .../sites` takes the form field
`marking`, one classification of the deployment's handling scheme, required and never assumed. It
is refused in words before the image or the record is stored, asked in this order: 422
`not_a_marking` (a missing field or a word the scheme does not define); 409 `above_your_clearance`;
422 `above_the_deployments_highest_marking`; 409 `above_the_ceiling` (the case's ceiling). The
uploader's clearance is asked before either ceiling, so the refusal of a marking above it does not
depend on a ceiling; a refusal names no ceiling above the uploader's clearance (GG4j's rule: they
are told the highest marking both under the ceiling and within their clearance).
No route changes a site's marking. Every site route reads the site with the marking in the store
query's own `WHERE`, beside the owning unit: a reader whose clearance is below it is answered 404
`site_not_found`, the answer and the audit record of a site that does not exist, on all four
routes above, an Editor's writes included. They are sent no site, no image and no count. A route
added later that reads sites uses the same clause and sends no total of what it left out. A site
stored before the marking is read as the marking the shipped site-grid recipe gives its cells
(`OFFICIAL`), or as the scheme's highest where the scheme does not define that word; its `marking`
is sent as `null`, and nothing is written into it.

A **site** is A1's own mechanism (`08_ACCEPTANCE_SCENARIOS.md`): an uploaded floor plan or
diagram, georeferenced by a set of control points, whose grid cells become real location entities
once placed. `POST .../sites` is the first multipart upload in the Conduit — the image's own
dimensions and format are read from the bytes themselves, never trusted from the browser-supplied
content-type header, and an unsupported format is refused (422) before anything is stored. The
image itself is never handed to the browser as a direct object-store URL — `GET .../image` proxies
it, the same reasoning as the tile proxy (§3.7's neighbour in spirit, `00_ARCHITECTURE.md` §1.2):
credentials stay server-side and every read is a request this process can see, not a signed URL
handed to whoever asks. Setting control points is a distinct step from creating the site or placing
its grid — a site can exist, image and all, before it is georeferenced. `POST .../grid` runs the
site-grid connector and the ordinary recipe engine synchronously against the placed grid, loading
one geometry per cell; redrawing the grid is idempotent (`on_match: reference` in the connector's
own recipe) rather than creating duplicate location entities. Each cell and its polygon are marked
at the higher of the site's marking and the recipe's own, from their first write, and an incident
marked below its cell is not geocoded into it (ADR-010 Amendment 2; `01_DOMAIN_MODEL.md` §9).

**A grid's cells take the site's unit (the owner's ruling of 27 November 2026, SE9k).** Each cell
location and its polygon written by a draw carry the site's own `owning_unit` as both `owning_unit`
and `originator`, set in that draw's run defaults, never written under another unit and changed
afterwards. The classification and handling code are the recipe's. Under a handling code that is not
restricted, as the recipe's `P` is not, the unit filters no read (`01_DOMAIN_MODEL.md` §2.2). **A
grid drawn before this keeps `unit-1`**, whichever unit owns its site, on its cells and polygons,
and nothing is backfilled. A later draw gives the site's unit to the new cells and new polygons it
writes only: a cell already stored is matched and keeps its unit, even when its reference moves to a
new polygon (§2.2, ADR-102: the unit stays the first write's), and a polygon already stored is not
loaded again. So a redraw of the same grid changes no unit, and a redraw that moves or refines it
can leave a stored cell naming `unit-1` over a polygon naming the site's unit. A polygon is keyed by
its corners, so two sites with identical corners share one, which keeps the first draw's unit.
(`tests/services/api/test_site_grid_owning_unit.py`.)

### 3.10 Ontology and map

```
GET    /v1/ontology                              entity/edge type names, channels, shapes, identifiers
GET    /v1/admin/link-types                      the proposed relationship types of the administrator's own unit, newest first, `osprey-admin` (ADR-090); promote and reject below refuse one that names a dataset (422 `proposal_refused`: decided on its dataset's Model tab, ADR-090 Amendment 4)
POST   /v1/admin/link-types/{proposal_id}/promote   into the ontology for every case (`{"basis", "reason", "rename_to"?}`): Direct only from now on; merged into a promoted type of its name whose links it fits, or 422 `proposal_refused` (rename it); another unit's is 404 `proposal_not_found`, `osprey-admin` (ADR-090)
POST   /v1/admin/link-types/{proposal_id}/reject    no longer offered; its links stay and keep its name (`{"reason"}`), `osprey-admin` (ADR-090)
POST   /v1/admin/link-types/retire                  a promoted type of the unit no longer offered anywhere (`{"name", "reason"}`); its links stay, `osprey-admin` (ADR-090)
GET    /v1/map/providers                        the deployment's declared map providers, for the layer control
GET    /v1/map/tiles/{provider_id}/{z}/{x}/{y}   the tile proxy for a tier-3/4 provider
GET    /v1/map/local-source/{provider_id}        a tier-1/2 provider's local PMTiles file, over HTTP
POST   /v1/investigations/{id}/map/places       place search over the gazetteer datasets the case reads (`{"query", "limit"?}`), each place with its point and never its gazetteer's identifier; Viewer, `investigate` (ADR-147 Amendment 1)
GET    /v1/investigations/{id}/map/gazetteers   the gazetteers of the case's own dataset's unit, each said added or not (names only, no count); Viewer, `investigate` (ADR-147 Amendment 2)
```

**`GET /v1/ontology`** is what the Glass's channel/shape mapping (`02_GLASS_FRONTEND.md` §4: "Hue
is entity type; shape is entity type too") reads, rather than a hardcoded copy of `packages/
ontology/default.yaml` in the frontend — the ontology already carries `EntityTypeDef.channel`/
`.shape` per type, and duplicating that mapping client-side would drift the moment a deployment's
ontology changes.

**It is the ontology in force, not `default.yaml` alone** (ADR-090): the types analysts proposed and
an administrator promoted are in it, with the `overlay_revision` that rose at each promotion and
retirement, while `version` is still the authored one. A pending proposal is not: it is offered only
by `.../link-types` in the cases it belongs to. The label each proposal's links are stored under
(`<name>__<proposal id>`) and the aliases that make those labels read as a name are the Vault's
business, and this route strips both, as a source-system identifier is kept from the Glass (rule 7).
Every proposal and decision is audited (`link_type_propose`, `_withdraw`, `_promote`, `_reject`,
`_retire`, and on the Model tab `_accept`, naming the basis and the draft version written, and
`_decline`) with its reason.

**The map routes are a real spec silence, not an oversight in this table alone** — `02_
GLASS_FRONTEND.md` requires the layer control this section documents but never named the endpoint
it reads from; recorded as a proposal there, not settled spec. All four routes above are
deployment-wide configuration/infrastructure metadata: authenticated so an unauthenticated
caller learns nothing about this deployment's providers or credentials, but not investigation-
scoped and not audited. `GET .../tiles/...` resolves a `credential: env:VAR` reference server-side
and caches the fetched tile to object storage per the provider's own TTL, so the browser never
holds a tier-3/4 credential or talks to a hosted provider directly. `GET .../local-source/{id}`
exists because a browser cannot fetch a `file://` URI at all — it rewrites a tier-1/2 provider's
local source to this route instead, answers ranged `Range` requests itself (the `pmtiles` protocol
handler reads its directory and tile blocks via ranged fetches against this one file), and 404s
with a named `detail` when the file has not been built, which `apps/workspace/src/map/
basemapAvailability.ts`'s own preflight check depends on to show "basemap not built" rather than a
blank map.

### 3.11 Node provenance actions

```
GET    /v1/me                                              the signed-in person's own principal as the Conduit resolved it (ADR-148 Amendment 8): id, clearance, unit, roles and handling codes, which the Glass shows and gates on, never a claim of the token; nothing of anyone else's and no count; any signed-in person. Also `welcome_seen` (FC16; R100): whether they have seen the Welcome page, their own flag, `null` when it cannot be read; the home page sends a person who has not to it
GET    /v1/me/rights                                       the signed-in person's rights (ADR-112), so the Glass leaves out what it would be refused; any signed-in person. Also `place_order`, Admin › Menu's order of the four places (B2 FC13; R101), empty for a person holding no right
GET    /v1/guides/{guide}                                  the user, developer or administration guide's PDF, the deployment's own (ADR-145 Amendment 10), to a principal whose rights open the guide's place (the Glass, the Ingest Studio, Admin); 403 `place_required` in words otherwise, 404 `no_such_guide` for any other guide, 503 `guide_not_carried`; names no single right
GET    /v1/me/welcome                                      whether the signed-in person has seen the Welcome page, and when they first did (FC16; the owner's ruling R100: a Welcome page for a first sign-in, by role, reopened from Help); their own flag alone, by the principal's id; any signed-in person; 503 welcome_unavailable when the store cannot be read, and the page service then sends no one to the Welcome page (services/api/welcome.py)
POST   /v1/me/welcome/seen                                 marks the Welcome page seen for the signed-in person, once (a second mark keeps the first time); no body: whom it marks is the principal, never a field a request names; any signed-in person; not audited (a lost row only shows the page once more)
GET    /v1/me/needs-you                                    the reader's Needs you (ADR-145 decision 11, A2; L2.7): their Promotions overdue, each served only while they are still a recipient (alerts_for, asking _promotion_recipients now), and, for a holder of accept_types, each dataset their own cases load into whose proposals they may read, with how many they may decide (a count from LinkTypeService.open_proposal_count; a dataset above their clearance is not asked of or listed); any signed-in person, each half gated by what it lists (services/api/needs_you.py)
GET    /v1/models/engines                                  the model engines an analyst may choose for Ask the case and Ask to search (ADR-135): the local engine and each enabled provider with a key, its label, roles and the roles it is the default for; nothing about a key; any signed-in person
GET    /v1/investigations/{id}/models/engines              the same within a case (ADR-136 decision 3): each engine's privacy-contract mark, and an engine the case's datasets may not reach (a dataset at egress none, or contracted and the provider has no contract) listed available: false with the reason in words; Viewer
GET    /v1/admin/people                                    every person in the realm with roles, clearance and unit, no service account (ADR-112); Admin › People's Filter and order (the conductor's ruling of 6 December 2026, 11:07; ADR-152 decision 5): `name` (a part of the name or sign-in name, any case), `unit`, `role` (a role or grant held), `status` (active, invited, disabled; anything else 422) and `order=name` (else by sign-in name), narrowed by the identity adapter over its own read (`find_people`), never by the route or the page; not scoped to the reader's units (ADR-145 Amendment 24 point 5: 0.7.6); manage_people, asked first
PUT    /v1/admin/people/{user_id}/roles                    a person's roles set whole — the built-in roles, custom roles (role:<id>, 422 for one that does not exist), right:<name>, the old role names; anything else 422; 409 in words (ADR-145 Amendment 5): an administration right newly given by someone who does not hold it (beyond_your_rights), a team's role given to a service account (service_account), or a change leaving no enabled person holding manage_people (locks_out_administrators); manage_people
GET    /v1/admin/people/rows                               Admin › People's row (R3, R1): each person's level in each open case of the administrator's own unit, their own or through a team (`through`), and the unit's cases no enabled person is Author of; never another unit's case; manage_people
GET    /v1/admin/cases/{case_id}/author-candidates   *Change Author*'s choice: who may be the Author of a case of the administrator's own unit, as {id, name}; another unit's case is the missing case's 404; administer_system
PUT    /v1/admin/cases/{case_id}/authors/{account_id}   *Change Author* (R90, Admin › Cases): a case of the administrator's own unit gets one new Author, with or without one now, held as Hand over is; another unit's case is the missing case's 404; administer_system
GET    /v1/admin/cases                                     Admin › Cases (R90): every live case of the administrator's unit with the dataset it reads, its unit, its Authors by name and no_author; never its contents; administer_system
GET    /v1/admin/people/{user_id}/reach                    "What <name> can reach" (R90): unit and whether it is on the list, the unit's datasets, works/reads/none, clearance, codes; never a list of cases; another unit's person 404; manage_people
GET    /v1/admin/units                                     Admin › Organisation and units (R89): each declared unit, the reader's own with people, datasets and live cases counted and another unit's uncounted (review S1), every unit counted for a holder of manage_organisation (ADR-145 Amendment 24, R101; asked in the store's query), and the people whose directory unit is not on the list; manage_people
POST   /v1/admin/units                                     a unit added (`{name}`); 422 unit_name, 409 unit_taken (ignoring case and spacing); audited unit_added; manage_organisation and manage_people (ADR-145 Amendment 25, R126)
DELETE /v1/admin/units/{name}                              a unit taken off the list only when no person, dataset or live case belongs to it (409 unit_not_empty); 404 unit_not_found; audited unit_removed; manage_organisation and manage_people (ADR-145 Amendment 24, the owner's ruling R101: unit removal only for holders of Manage the organisation, which no built-in role holds and the installer's first administrator is given)
GET    /v1/admin/dashboards/{client_id}                   one dashboard of the administrator's own unit: its clearance, unit and `cases_read` (FE10, the page that chooses its cases); another unit's and one not registered the same 404; audited read_dashboard; manage_dashboards
GET    /v1/admin/dashboards/{client_id}/cases              the live cases of the dashboard's unit, each chosen or not for it to pull (ADR-052 Amendment 14); another unit's dashboard 404; manage_dashboards
PUT    /v1/admin/dashboards/{client_id}/cases              the cases it pulls, set whole (`{case_ids}`); any not a live case of its unit refuses the whole (422 case_refused); audited choose_dashboard_cases; manage_dashboards
GET    /v1/admin/people/{user_id}/disable-plan             *Disable…* (ADR-145 decision 6, Amendment 5 point 8): everything the person owns today, each with what it is in words (only cases, rules and lists of the administrator's unit are named; never a hotlist's identifier), with L3.8's views, boards, proposed types and drawn watches read by its own SQL in the administrator's unit and clearance, each with its `investigation_id` (L2.5b, ADR-145 Amendment 8); an item they may not see is never listed; `not_yet_listed` names L3.4's promotions; manage_people
GET    /v1/admin/people/{user_id}/ownership                *Disable…*'s second list (ADR-145 decision 6 and A4; L3.8): the views and boards the person made, their link-type proposals waiting for a decision and their drawn-item watches not ended, read in the SQL in the administrator's own unit (through the item's case, and for a proposal its own unit too; a removed case's left out) and, for a proposal or a watch, at its dataset's highest marking (none set, or no dataset, reads as the scheme's highest); each by kind, the Conduit's id and the case's name, never a view's, board's or type's own name (rule 7); `counts` by kind; `withheld` when they own items of these kinds the administrator may not see, never how many or where, and `person_ownership.refuse_if_withheld` is for L2.5b's *Transfer and disable* to call, after the visible transfers commit, which stand, refusing while any remain (`admin_people.DisableRefused`, which the disable route answers 409 withheld_items, words naming nothing of them; the owner's ruling of 9 November: until an administrator of that unit cleared to the item's marking, or its case's Authors, transfers it); `not_yet_listed` names L3.4's promotions; audited as read_person_ownership; manage_people
GET    /v1/admin/roles                                     the built-in roles and the Super user preset (`gives`: the three roles it gives together), never editable, and every custom role at its current version with how many hold it and its team; manage_people
POST   /v1/admin/roles                                     a custom role, v1 (`{"name", "rights"}`); 409 in words for a name already used (built-in names included), no rights, an unknown right, both rights of a forbidden pair, or a right the giver may not give (ADR-145 decision 7, Amendment 5); audited as create_custom_role; manage_people
PUT    /v1/admin/roles/{role_id}                           its next version, the same refusals and the lock-out (locks_out_administrators); audited as change_custom_role, before and after; manage_people
GET    /v1/admin/roles/{role_id}/versions                  every version, with who changed it and when; manage_people
PUT    /v1/admin/roles/{role_id}/team                      *Make this role a team* (`{"display_name", "mailbox"}`, ADR-112 Amendment 5 decision 3), or its name and mailbox changed; 409 service_account while a service account holds the role; audited as make_team; manage_people
PUT    /v1/admin/teams/{role_id}/lead                      name the lead, or hand it over (`{"lead"}`): an enabled member, never a service account (409 not_a_member, service_account); a cover who becomes lead stops covering; audited before and after as set_team_lead; manage_people
PUT    /v1/admin/teams/{role_id}/cover                     a cover until a last day (`{"cover", "until"}`, inclusive; `cover: null` ends it): an enabled member other than the lead, a day today or later (409 cover_is_lead, cover_date, not_a_member, service_account); audited before and after as set_team_cover; manage_people
GET    /v1/admin/sign-in                                   how this deployment's people sign in, keycloak or entra (ADR-148 Amendment 8), so People offers invite or add by object id; manage_people
GET    /v1/admin/sign-in/guests                            whether guest (B2B) accounts are admitted on Entra ID, off until set, who last changed it and when (ADR-148 Amendment 17); 409 not_entra on Keycloak; manage_people
PUT    /v1/admin/sign-in/guests                            admit guests, or no longer (`{"admitted"}`): audited as set_guest_sign_in with before and after; turning it off refused (409 locks_out_administrators) while every people manager is a guest; manage_people
POST   /v1/admin/people/by-object-id                       on Entra ID sign-in, a person added by their Entra object id ahead of their first sign-in, with no roles (ADR-148 Amendment 8): the id checked as an object id (422), one already recorded 409 naming it, refused 409 not_entra elsewhere; audited as add_person_by_object_id; manage_people
POST   /v1/admin/people                                    invite a person (ADR-114 Amendment 5): sign-in by the identity provider's emailed link when the deployment has a mail server and the person an address, else a one-time code in the answer only; clearance and handling codes no higher than the administrator's (403), the unit one on the organisation's list (422 unit_not_on_the_list, R89), a name or address already held 409; audited without the code; manage_people
PUT    /v1/admin/people/{user_id}/access                   clearance, unit and receivable handling codes, the person's other attributes kept; same ceiling; the unit one on the organisation's list (422 unit_not_on_the_list, R89); each handling code the person holds that the giver cannot give is kept as they hold it, never dropped, and the giver changes only their own (the owner's ruling AD3e1 point 1 (a) of 5 December 2026: `identity_admin.codes_kept`, on Keycloak and in the Entra people store alike); manage_people
POST   /v1/admin/people/{user_id}/disable                  *Transfer and disable* (`{"transfers": [{"kind", "id", "to"}]}`, ADR-145 decision 6): every item of the disable plan given to its recipient, in one transaction with an audit entry each (transfer_owned_item), then the account disabled and its sessions ended; 409 in words, nothing changed, while any item has no recipient (untransferred, naming them) or one who cannot take it (recipient_refused: the person, a disabled or unknown account, a service account, a lead who is not a member, someone without the right the item's runs need; for a view, board, proposal or watch, someone of another unit, without the rights its own route asks (investigate; submit_data and investigate; propose_types), without a Viewer level on its case for a view or Editor otherwise, or, for a proposal or watch, not cleared to its dataset's marking, an unmarked one read at the scheme's highest); then, after the transfers commit, which stand, 409 other_unit, or 409 withheld_items while the person owns anything this administrator may not see (`person_ownership.refuse_if_withheld`, words naming nothing; a team cover ends only with the disable itself; L2.5b); never one's own account (409); manage_people
POST   /v1/admin/people/{user_id}/enable                   enabled again; manage_people
POST   /v1/admin/people/{user_id}/reset-sign-in            sessions ended and a new password required at next sign-in — emailed link or one-time code, as for an invitation; manage_people
DELETE /v1/admin/people/{user_id}                          the account deleted from the identity provider (ADR-112 Amendment 3 (a)); audited with who the id was; never one's own, an account OspreyFlow itself uses, nor the last enabled person who can manage people (409, in words); manage_people
GET    /v1/admin/organisation-arrivals                     who the organisation's sign-in refused for a held email in the last seven days and is not yet joined, from Keycloak's record of the refusal (ADR-112 Amendment 3 (b)); empty without an organisation; manage_people
POST   /v1/admin/people/{user_id}/organisation-link        a refused arrival (by the organisation's id for them, which must be on that list) joined to this account with Keycloak's federated identity link; audited; an account already joined, or one OspreyFlow itself uses, refused (409, in words); manage_people
GET    /v1/admin/demo-packs                                each shipped demo pack (ADR-114 Amendment 5, "Show and explain"): what it shows, licence and credit, the command that adds it on the host (PaySim's with `--file`), and the case it is loaded in only when the administrator can open that case; the Conduit runs nothing; audited; administer_system
GET    /v1/admin/dashboards/sign-in                        how this deployment's dashboards sign in, keycloak or entra (ADR-148 Amendment 10), so Dashboards offers a client or an application id; manage_dashboards
GET    /v1/admin/dashboards                                the registered dashboard identities (ADR-111 decision 7), each with how fresh its figures are in the reporting mart — last pulled, standing failure and when, cases pulled; aggregates only, never a case id — and `cases_read`, the live cases chosen for it by name, for a dashboard of the reader's own unit only (None for another unit's: neither which nor how many; FE10); manage_dashboards
POST   /v1/admin/dashboards                                register one: its secret in this answer only; clearance capped at the registrar's (403); its unit one of the registrar's own (403 dashboard_outside_your_unit, before the identity provider is asked: the conductor, 6 December 2026; whether a holder of manage_organisation registers for every unit waits on C3's M2); manage_dashboards
DELETE /v1/admin/dashboards/{client_id}                    remove one — only an osprey-dashboard-* client; another unit's dashboard is the cases route's 404 (dashboard_not_found), refused before any grant is revoked or the mart stamped (rule 3; FE10 review), and one with no unit is nobody's, removable by any holder of the right; manage_dashboards
GET    /v1/admin/system                                    each component asked now: graph, Postgres, Valkey, models, identity provider, and whether the Conduit can act for people (its own credential, kept 30 s; ADR-114 Amendment 36); each model engine, its role defaults and whether its key is present (ADR-135), and its privacy-contract mark and reference (ADR-136); `converted_views` (ADR-144 decision 6): how many views were made from cases made from another, in how many cases, counted in the administrator's own unit's open cases only (none when Postgres does not answer); administer_system
GET    /v1/admin/datasets                                  every dataset of the administrator's own unit (the unit asked in the store's read; an administrator with no unit is listed none; another unit's dataset is never listed, as SE4c answers it on every route on one dataset: the security batch's S8, AD3h), with its unit and its egress — none, contracted or any (ADR-136 decision 2), its kind (source, composite, drawn; never a layer) and promotion policy (ADR-145 decision 8 and Amendment 4 decision 6); names and settings only, no content and no count; administer_system
PUT    /v1/admin/datasets/{dataset_id}/egress              set one dataset's egress (`{"egress": "none"|"contracted"|"any"}`); audited as set_dataset_egress with who, from what and to what; 404 for a dataset that does not exist; administer_system
PUT    /v1/admin/datasets/{dataset_id}/promotion-policy    set its promotion policy (`{"promotion_policy": "author_promotes"|"second_person_reviews"}`, the first the default); audited as set_dataset_promotion_policy, before and after; 404 for a layer or no dataset, 409 `composite_read_only` for a composite; administer_system. L3.4's promotion enforces it
GET    /v1/admin/datasets/{dataset_id}/authors             its Authors, the home case's (ADR-145 Amendment 4 decision 3): account, name and whether each holds review_promotions (ADR-112 Amendment 4), so may approve; has_home_case false until its first Make live; administer_system
PUT    /v1/admin/datasets/{dataset_id}/owners              *Change owner…* (`{"people": [...], "team"?}`, Amendment 4 decision 6): the same refusals as Make live's owner step (409 `owner_needed`: the System setting, a team that does not exist (by its role's id or name), a service account or an account the directory does not hold as a person), 409 for a dataset not yet live; the named people, and the team as `team:<role id>`, become the home case's Authors and every other Author's grant ends, in one transaction with its audit entry (change_dataset_owners, before and after); administer_system
GET    /v1/admin/datasets/{dataset_id}/cases               every linked case, member or not (ADR-143 Amendment 2 decision 2): name, open or removed, whether it is the home case, the composite it reads through, and its layer's items, links and size, counted by the graph store under the administrator's own handling (`GraphPort.dataset_footprints`, numbers only); never a layer's item, label or property; the same fields for an open and a removed case; audited as list_dataset_cases; administer_system
POST   /v1/admin/datasets/{dataset_id}/cases/{investigation_id}/{merge|delete}/dry-run   a removed case's *Merge into the dataset* or *Delete*, run dry (decision 1): its counts and what it would do, in words, and nothing written but the audit entry (dry_run_layer_merge, dry_run_layer_delete); 404 `case_not_linked` for a case not reading it directly, 409 `case_open`, 409 `composite_read_only` to merge into a composite, 403 `not_an_author` to merge for anyone not one of its Authors, naming no person: the level and the right that may act, with `right: investigate` for the Glass to name the roles holding it (ADR-145 Amendment 4 decision 12; L2.5c); another unit's administrator, or one with no unit, answered 404 as for no dataset before anything is read (the owner's ruling (a) of 9 November 2026, as for Admin's Delete; L2.5b); administer_system. The actions themselves are L3.4's; a delete's answer carries `confirm`, what Admin's *Delete* must name, and a merge's none (AD3j)
GET    /v1/admin/models                                    Admin › Models (ADR-135 Amendment 2): each engine with its key's state (set, none, lost) and record, never the key; each job's default; the local models, local_only and the sendable codes (read-only); the add form's providers for this profile and the passed checks waiting for Add (Amendment 14); manage_models
GET    /v1/admin/models/history                            the engines' history: who, when, what, which engine, each edited field's old and new value, the outcome; never a key; manage_models
PUT    /v1/admin/models/engines/{name}                     edit an engine (its name fixed; `{"provider": ModelProviderConfig, "key"?: "…"}`); a changed model name, address or key checked first by the check's one call under the engine's probe name, nothing saved unless every one answers; a changed address takes its key with it, else refused; a label or agreement alone asks nothing; its gateway entries made again; **a change that fails for any reason, or is interrupted, puts the gateway back as the saved settings say, and one that cannot be put back is said in words in the answer and the audit, and the engine is offered to no analyst until it is repaired; a key stored for a new address that the gateway will not then remove is never given an entry at the old address**; manage_models (ADR-135 Amendment 14, the owner's ruling 19)
DELETE /v1/admin/models/engines/{name}                     remove an engine and its key; refused naming the role where it is a default; manage_models
PUT    /v1/admin/models/defaults                           each job's default engine (`{"defaults": {role: engine}}`); manage_models
PUT    /v1/admin/models/ask                                which installed local model Ask runs on (`{"model": name | null}`, ADR-135 Amendment 17); one not installed refused in words, nothing changed; audited `ask_model_changed`; manage_models
PUT    /v1/admin/models/engines/{name}/key                 set, rotate or enter again a key (`{"key": "…"}`), write-only: never returned, logged or audited; the body read by the route, so no refusal echoes it; checked against each of the engine's models before it replaces the one held, a refused key changing nothing (the owner's ruling 19); no key is stored while a gateway entry stands at an address the saved settings do not give, and the Conduit compares every entry's address with the saved settings at start and withdraws what disagrees; manage_models
DELETE /v1/admin/models/engines/{name}/key                 remove an engine's key; the engine is then offered to no analyst; manage_models
POST   /v1/admin/models/engines/{name}/test                one completion of at most one token; the outcome in fixed words, never the gateway's or provider's; audited; manage_models
PUT    /v1/admin/models/engines/{name}/limits              an engine's limits (`{"limits": EngineLimits}`: requests and tokens a minute, a token budget per day or month, both or neither), applied by the gateway to the engine's own key from the next call; audited, each changed value; manage_models (ADR-135 Amendment 3)
GET    /v1/admin/models/usage                              calls and tokens per engine and job from the gateway's own records over whole UTC days (`start`, `end`; the last 30 by default; at most 366, refused in words beyond); counts only, no figure per person; 502 in fixed words where the gateway cannot give it; manage_models
POST   /v1/admin/models/checks                             the check before Add (ADR-135 Amendment 14): an engine not yet added and its key where it has one (`{"provider": ModelProviderConfig, "key": "…"}`), the body read by the route so no refusal echoes it; the key handed straight to the gateway as the engine's credential, each typed model asked one call of at most one token; `EngineCheckResult` in fixed words, its `check` id on a pass, nothing kept on a refusal; a key-shaped label or reference refused; audited; manage_models
POST   /v1/admin/models/checks/{check_id}/add               Add: the engine made from a passed check, never taking the key again; 404 for no such check, 410 after its 15 minutes; the only way an engine is added (the owner's ruling 18); manage_models
DELETE /v1/admin/models/checks/{check_id}                   cancel a passed check: its credential removed; audited; manage_models
GET    /v1/appearance                                      Admin › Themes (ADR-152 Amendment 6): how every page is drawn, **no sign-in** (point 7): exactly brand, govuk_identity (osprey.yaml's, facts no change moves), service_name, organisation, phase and banner_text when set; never the file's path, whether it exists, who changed it or when; Cache-Control: no-cache
PUT    /v1/appearance                                      the whole Themes set (`ThemesSettings`), replacing appearance.yaml (600, the Conduit's appearance-settings volume) whole, a key left out taking its default; brand or govuk_identity, any other key, or a value outside its limits refused in words (422 appearance_refused, the field named), nothing written; one change at a time (409 in words after 30 s); audited appearance_changed with each changed key's old and new value, a row that cannot be written putting the file back (503 audit_unavailable); administer_system
GET    /v1/appearance/logo                                 the logo (Amendment 6 point 5), **no sign-in**: the bytes as checked, Content-Type of what was checked, X-Content-Type-Options: nosniff, Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox, Cache-Control: no-cache, ETag the SHA-256 digest; served only while the bytes match the digest appearance.yaml records and pass the checks again; 404 in words when there is none
PUT    /v1/appearance/logo                                 the logo, raw bytes with Content-Type image/png or image/svg+xml, judged on at most 256 KB and one byte read (413 in words past it); a PNG by its signature and IHDR, an SVG parsed with no DTD, entity or external reference and refused for a script, an on-attribute, a foreignObject, an outside href, an animation setting either, or a processing instruction; at most 2,000 by 2,000 (an SVG by width and height in pixels, else viewBox); each refusal 422 appearance_logo_refused in words, the logo in force kept; audited appearance_logo_changed (its digest, never its bytes); administer_system
DELETE /v1/appearance/logo                                 the logo removed, 404 in words when there is none; audited; administer_system
GET    /v1/admin/maps                                      Admin › Maps (ADR-147): each map provider with its tier, attribution, licence, state and its key's state (set, env, none) and record, never the key; the local basemap, glyphs and builder, and the map folder's tile files, each with the base map using it (WP part A, M1b); the prefetch areas, schedule and next run; manage_geospatial
GET    /v1/admin/maps/history                              the maps' history: who, when, what, which provider, each changed field's old and new value, the outcome; never a key; manage_geospatial
GET    /v1/admin/maps/site-plans                           Admin › Maps' site plans (WP part A, M2): every plan of the reader's units at their clearance, the unit and the marking in the store's own WHERE (`SiteStore.list_of_units`, rule 3); each its label, unit, who added it by name (ADR-106's directory, never an id: rule 7) and when, whether it is pinned, and its case by name only where the reader's own case list holds it; audited read_site_plans; manage_geospatial
DELETE /v1/admin/maps/site-plans/{site_id}                 a site plan removed (M2): out of every read at once; its row and file kept 30 days, then deleted by the daily purge (`site_purge.py`: `SiteStore.purge_removed`'s rows, then each file, one object of the site's own in the site-images bucket, which nothing else holds; R107 as corrected on 6 December 2026); only a plan the reader may see, under `get_authorized`'s own WHERE; another unit's, one marked above the reader and one that does not exist are one 404; audited site_plan_removed; manage_geospatial
POST   /v1/admin/maps/providers                            add a provider (`{"provider": MapProvider}`): no `env:` reference, a tile file on this server or an address on the approved list alone (ADR-147 Amendment 7), an address outside the deployment, a key only on one the Conduit fetches; the maps file replaces osprey.yaml's map: from then on; manage_geospatial A base map from a tile file (`file://`) is one of the map folder's files and reads as tiles first (`check_tile_file`: a PMTiles v3 header, tiles, levels the right way round, its data there), refused in words otherwise; its levels are the file's own (M1b).
PUT    /v1/admin/maps/providers/{provider_id}              edit a provider (its id fixed, an installer's reference kept); a changed address removes its key; manage_geospatial
DELETE /v1/admin/maps/providers/{provider_id}              remove a provider and its key; refused for the default or one a prefetch area uses; manage_geospatial
PUT    /v1/admin/maps/providers/{provider_id}/key          refused for every caller, 403 in words, before any body is read: a map key is entered by the owner on the server, `ospreyflow map key <id>` (R105; ADR-147 Amendment 7); manage_geospatial first
POST   /v1/admin/maps/approved/{server_id}                 a tile server added from the deployment's approved list (`osprey.yaml`'s `map_approved_servers`, empty in 0.7.5) by its entry's id, no body; an id the list does not hold 404 (R105; ADR-147 Amendment 7); manage_geospatial
DELETE /v1/admin/maps/providers/{provider_id}/key          remove the key set in Admin; manage_geospatial
PUT    /v1/admin/maps/default                              the provider the map opens on (`{"default": id}`); manage_geospatial
PUT    /v1/admin/maps/areas                                the prefetch areas (`{"areas": [PrefetchArea]}`), named boxes of at most 5,000 tiles, refused in words with the count; manage_geospatial
PUT    /v1/admin/maps/schedule                             how often every area is fetched (`{"schedule": {"every_hours": n | null}}`); manage_geospatial
POST   /v1/admin/maps/prefetch                             fetch every area now: counts per area, a failure in fixed words; manage_geospatial
GET    /v1/admin/settings/dataset-owners                Admin › System's *Dataset owners may be*: people_and_teams (the default), people_only or teams_only (ADR-145 Amendment 4 decision 7); administer_system
PUT    /v1/admin/settings/dataset-owners                sets it; audited as set_dataset_owner_setting, before and after; it governs *Make live*'s owner step
GET    /v1/admin/audit                                  Admin › Audit's stream (ADR-145 decision 10, Amendment 6): by unit in its WHERE clause; a case's entries for the unit's osprey-admin only; words withheld but People and roles to manage_people and Datasets to administer_system; filters kind, who, case, dataset, since, until narrow only; paged with its total; read_audit; audited as read_audit_section
GET    /v1/admin/audit/rules                            (`?case=`) a case's rule audit for the Administrator: read_audit, read_rule_audit and osprey-admin, declared; through readable_rule_audit behind the case rule-audit route's gate, whole before who, since and until narrow it (the exception to ADR-146 Amendment 2 point 3, Amendment 6)
GET    /v1/admin/audit/models                           the engines' history, paged with its true total: read_audit and manage_models, declared (it names people of every unit)
GET    /v1/admin/operations/ageing                      Operations' What ages (ADR-145 decision 9): the ageing rules, N days, and the promotions waiting for review with their age, read as the reader through L3.4's seam; operate_schedules
PUT    /v1/admin/settings/promotion-alert-days          *Alert the reviewers and administrators after N days* (1 to 90, default 3); operate_schedules; audited as set_promotion_alert_days, before and after
GET    /v1/investigations/{id}/reports                     the Reports view's figures (ADR-111): every figure counted as the reader; KYC figures only for a case with the fibo pack, a POLE summary otherwise, both for a mixed case (ADR-126); held rows for Editors and above; 409 limit_exceeded past the bound; Viewer
GET    /v1/investigations/{id}/reports/feed                the same figures for a dashboard, ?format=json|csv; figures only; every read in the export ledger (artefact_kind report_feed); since ADR-134 decision 2 also the monitoring sections `raised_by_rule` (label typology, hotlists or monitors; a typology rule by its typology, never the rule's own analyst-written name), `closed` (by outcome, per week), `time_to_close` (the open-by-age bands) and `hotlist_matches` (per week), every kind of alert the one queue holds for the reader, so a hotlist kept "only me" is in its owner's figures alone; since L2.12 (ADR-146 decision 9, ADR-145 Amendment 4 decision 9) also `open_by_source` (label `‹group›:‹age band›`, the band closed) and the team view `team_unassigned`, `team_older_than_week`, `team_closed` and `team_not_of_interest` (False positive or No further action), each by rule group — not *mine*, the reader's own claims, which the Glass shows and a board pulling the feed as its identity has none of; the week column holds a date or nothing; Viewer
GET    /v1/investigations/{id}/events/holders          whether the case holds events the reader may count and, when none, which cases the reader can open read one of its datasets and do — never a case without a level, never on a hidden event, never a count (ADR-099 Am. 9); investigate, Viewer
GET    /v1/investigations/{id}/trends/options          the event types and properties a trend may use: the core's temporal link types and those of the case's domain packs (ADR-126; by `type_packs`); numeric and categorical properties, never a high-sensitivity one) — ADR-113; and `alert_fields`, what an alert trend may split and filter by (rule — the case's typology rules by name, hotlists and monitors as one each — typology, severity, outcome; ADR-134 decision 3); run_analysis, Viewer
POST   /v1/investigations/{id}/trends/preview          a trend definition counted for the reader now, through AnalyticsPort.trend — or, for `source: alerts` (ADR-134 decision 3: a count, no event type, split and filtered by the alert fields alone), AnalyticsPort.alert_trend, its series named after (a rule by its name, a severity or outcome by its label); marked at the highest classification counted; 422 trend_refused for anything the ontology does not declare, or a type outside the case's domain packs (ADR-126); 409 limit_exceeded with its options past 104 periods or 12 series; run_analysis, Viewer. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/trends                  save a checked definition to the case, refused for a type outside the case's domain packs (ADR-126); run_analysis, Editor
GET    /v1/investigations/{id}/trends                  the case's saved definitions, each marked `outside_case_domains` when it uses a type outside the case's packs (it still runs); run_analysis, Viewer
GET    /v1/investigations/{id}/trends/{trend}/figures  a saved trend counted for the reader now; another case's trend is 404; run_analysis, Viewer. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
DELETE /v1/investigations/{id}/trends/{trend}          remove a saved definition; run_analysis, Editor
GET    /v1/reports/dashboards                              the Superset boards this person may open: each counted for a dashboard identity whose every figure they could count (unit, clearance, handling codes, a level on each of its cases — ADR-111 Am. 3); read_reports
POST   /v1/reports/dashboards/{slug}/guest-token           a five-minute, read-only Superset guest token for one such board, its rows limited to that identity (row-level rule); otherwise 404; Superset refusing is a 502 in words; read_reports
POST   /v1/investigations/{id}/nodes/{node_id}/confirm   inferred/unresolved → asserted, human-attested; Editor, within the case's datasets (ADR-099); 409 `composite_read_only` in a case reading a composite ("do this in a case that reads that dataset"), nothing written (ADR-099 Amendment 15); a node the caller cannot see is 404 as before. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/nodes/{node_id}/retract   asserted → inferred, the mirror of confirm; Editor (ADR-099); 409 `composite_read_only` in a case reading a composite ("do this in a case that reads that dataset"), nothing written (ADR-099 Amendment 15); a node the caller cannot see is 404 as before. Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/investigations/{id}/nodes/{node_id}/suppression-mark   propose a suppression (R7 step one); `DELETE` withdraws it; Editor (ADR-099 moved both under the case). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
DELETE /v1/investigations/{id}/nodes/{node_id}/suppression-mark   withdraw that proposal; Editor (ADR-099). Also `investigate`, asked after the route's own right (the F2/C4 sweep, R162(3): what it reads, refuses or computes is what `investigate` guards).
POST   /v1/datasets/{dataset_id}/ingest/recipes/{recipe_id}/run   run a published recipe against a file; a recipe with a pipeline runs through the pipeline runner (services/api/pipeline_run.py over services/ingest/pipeline.py) and answers a PipelineRunReport, every branch, extract and enrich stage its own account; the case's rule gate judges each branch (§3.8a)
```

`confirm`/`retract` supersede the node (`GraphPort.supersede_node` — a fresh id, never the original,
since the superseded revision's own index entry is still present) rather than editing it in place;
each is valid from exactly one starting state (`confirm` from `inferred`/`unresolved`; `retract`
only from `asserted`) and raises rather than silently succeeding against the wrong one — a caller
attempting either most likely holds a stale view of the node. Confirming clears the superseded
`extraction_confidence` rather than leaving a stale model-reported figure sitting on a now
human-attested fact; retracting does not attempt to reconstruct the original figure, it reverts
honestly to `inferred` with no confidence value. Both flag any judgement that cites the superseded
node as supporting evidence, within the same session — `08_ACCEPTANCE_SCENARIOS.md`'s own
"retraction propagates" assertion, generalised to every supersede either route performs.

`POST .../ingest/recipes/{recipe_id}/run` is Loader-gated (`StudioRole.LOADER`) — §8's "Loader: run
a published recipe against a file at or below their own clearance." `source_location`, when given
in the request, is that file; omitted, it repeats against the recipe's own recorded location, and
the recipe's own deduplication key makes a re-run idempotent (§6: "re-runnable"): rows whose key the
case kept are skipped whole, so a re-run writes no node, link occurrence or analytics event again
(ADR-127 decision 5, ADR-109 Amendment 8). A recipe with no deduplication key loads every row, and
its events, every time. A load that
actually creates something submits a post-ingest resolution job per resolvable entity type the
recipe declares — the only route through which an ingest can raise a hotlist or saved-pattern
alert against a live deployment, not fixture data assembled by a test harness.

## 4. The Working-Set Service

The most important component in the Conduit.

**Storage.** One Valkey hash per investigation holding the node and edge set in a compact binary
encoding, plus a capped stream of deltas for reconnect. **A case's items stay until removed**
(amended 6 December 2026, a rule-11 correction to the owner's R96: "items are added to or removed
from the case"). Until then the set had a TTL of 24 hours on idle, and a case nobody opened for a
day lost its graph: the Preview's demo case opened empty (B1's finding, `2026-12-06_0941_b1-graph-empty.md`).
No key of a case's set has an expiry: each write removes any (`PERSIST`, in its own script), and the
Conduit's start removes any an older Conduit set (`ValkeyWorkingSetStore.keep_every_case`), in a
background task that logs a failed sweep and tries again, so the start never waits on Valkey: a Conduit
comes up while Valkey is unreachable (`test_the_start_s_sweep_waits_for_no_valkey_and_tries_again`;
`tests/harness/test_postgres_connections_live.py` starts one with Valkey's port closed). Memory is
bounded by the caps below (`working_set/models.py` `MAX_NODES`, `MAX_EDGES`; `working_set/test_service.py`'s
two cap cases), not by time. Tests: `test_valkey_store.py`
(`test_the_index_keys_stay_with_the_case_and_clear_removes_them`,
`test_a_write_keeps_every_key_in_its_own_script_and_needs_no_second_trip`,
`test_an_upgrade_keeps_every_case_set_an_older_conduit_left_to_expire`).

**The durable record (ADR-007 Amendment 1, a draft for the owner; Q4, 7 December 2026: the owner's
word of 05:45; the conductor's C-0956b, C-1009 and C-1010).** PostgreSQL is the record of a case's set and Valkey its cache, so a restart that loses
Valkey's snapshot, or a restore (which carries no Valkey data), loses no case's items.
- **The record holds ids alone** (`working_set/record.py`): `working_set_items (case_id, kind, item_id,
  added_at)` and `working_set_thresholds (case_id, tau)`, in the Conduit's own database, which the
  backup dumps whole. No body, no handling and no name.
- **Every write records first** (`working_set/recorded.py`, `RecordedWorkingSetStore`): adding,
  removing, clearing and the threshold write the record, then the cache. A write the record refuses
  raises and leaves the cache untouched, so the cache never holds what the record does not. Reads stay
  on the cache, filtered by each reader's projection as below (rule 3).
- **A cold cache is rebuilt whenever it went cold** (`working_set/rebuild.py`; ADR-007 Amendment 1,
  decision 3): every call on a case first asks Valkey for the case's ready mark (`ws:{case}:ready`, one
  `EXISTS`), which goes with the case's keys whenever Valkey loses them, while a Conduit runs or not.
  Without it the case is checked against the record before the call goes on, and where its record holds
  ids its cache lacks, the bodies of exactly those ids are read by `system:working-set-rebuild`, the Conduit's own identity, which no token can name and no
  route hands out, and written into the cache alone, each write only while the case's pending mark is
  still the check's own (`write_checked`). One check of a case runs at a time across Conduits: the
  pending mark is taken only if free (`SET NX`, renewed while the check runs), and a second check waits
  for the first's ready mark. A call that cannot see the case checked in time is refused, 503
  `working_set_not_ready` with `Retry-After`, never answered from an unchecked cache (rule 2). It reads first with no restricted handling code;
  then, for each unit the deployment declares (`OrgUnitStore.names()`, read when the rebuild runs), as
  that unit holding the scheme's restricted codes, over only the ids still unread, asking no unit once
  none are left. An item neither of whose units the deployment declares, a link between two units'
  restricted items, and a cached copy the graph no longer holds stay in the record, unread, counted in the audit's `working_set_rebuilt` and on the System screen to administrators alone
  (`GET /v1/admin/system`), never named and never told to a reader.
- **One way to open it** (`working_set/wiring.py`): the Conduit's start and every script that writes a
  case's set (`seed_pid` with its `--starting-graph`, `revert_load`, `revert_promotion`, `remark_alert_nodes`) build the store
  there, each with an audit writer. What an older cache held is adopted into the record once per case,
  in one transaction behind a marker row (`working_set_cases`), by each call's check and by the start's
  `migrate_from_cache` (in the same background task as the expiry sweep, so it never waits on Valkey);
  a remove is always after the adoption and never undone by it.
- **Tests:** `working_set/test_working_set_record.py` (the record's suite, in memory and on Postgres,
  rule 1), `test_working_set_rebuild.py` (record first; the rebuild once, of exactly the recorded ids,
  unit by unit; a cache lost while the Conduit runs, and a write after the loss; a rebuild cut short,
  and a write across a flush; a second Conduit's check overtaking a rebuild; a remove during the
  migration; projection equality; the audit; the identity), `test_valkey_store.py` (the ready mark and
  a check's guarded write on a live Valkey), `test_working_set_wiring.py` (no writer builds the Valkey store bare; each is audited) and `test_working_set_restore.py` (the record in the dumped database;
  its rows alone rebuild a cold cache; a real `pg_dump`/`pg_restore` round trip, which fails in CI
  without the tools: R152).

**Caps.** 50,000 nodes, 250,000 edges. On breach the service does not truncate; it returns a
`limit_exceeded` response naming the two options the Glass offers the analyst (`filter`,
`promote_to_batch`). Encode this as a typed error, not a generic 400, so the client can render the
right dialogue. Saving a view is not an option: the owner's answer of 7 December 2026 (R146; R96
whole) keeps no saved views of any kind in 0.7.5, a slice of a case being kept in a dossier; a way
to keep one beyond that is a future feature (0.7.6 or later).
`promote_to_batch` leads to `POST …/batch-expansions` (ADR-151, Amendment 1). The expansion that was refused is run by
the job worker under the requester's own access. Its result, the ids of what the requester could read, is kept in
the job's own record for the job's day, read only by its requester and counted again as they are now, or the job is
refused with figures if the result alone is past these caps; no view is saved (R146). Nothing joins the working set.

**Projection.** The stored set is source-fidelity. The projection applied on read is: resolution
collapse at the session's τ, the access check for the principal (handling and the case's datasets),
then delta computation against
what the client last acknowledged. Projection is pure and cheap; it runs per request. Resolution
collapse is implemented with Splink; the handling filter and delta computation are implemented
too.

**Why the stored set can hold more than one principal's own view, and why the filter must
therefore run on every read, not once at write time.** An investigation is not single-principal
for its whole life — §3.1's `owning_unit` authorization is unit-wide, not creator-only, so a
shared team investigation, or one principal's view shared with another, means a later reader's own
`Principal` may be different, and less privileged, than whoever's `expand`/`seed` call originally
populated a given node. `GraphPort`'s own access filtering at the point of fetch is still the only
thing that ever decides what gets *written* to the store — nothing re-derives or second-guesses
that. What the access check re-applies on every read (`ontology.handling.principal_may_read`: handling,
`principal_may_view`, and the case's datasets, `in_case_datasets`, ADR-099 Amendment 1 decision 3 —
the same predicates the adapter's compiled Gremlin is built from) is a *second*, independent check
for whoever is *reading* the store back: a node one principal was entitled to fetch is not
disclosed to a different principal who is not. This applies uniformly to the reconnect snapshot,
replayed missed deltas, a live WebSocket push, and a case view opened — a view cannot show what
its reader cannot see, either. The stream's principal comes from a ticket minted outside any case, so the
stream scopes it to its own case before the first read.

**Why server-side rather than browser-only.** Three reasons that each independently decide it.
An investigation must survive a tab crash. A write to the working set must be atomic. And the resolution
threshold must re-project against the full source-fidelity set, which the browser does not hold
— the browser holds the projection.

## 5. Pipelines

### 5.1 Ingest

```
upload/connector → identify → stage(raw) → normalise → deduplicate → stage(normalised)
                                                     → extract? → resolve → load → index
```

- **identify** — MIME sniffing, not extension trust. Container formats unpacked one level.
- **normalise** — the Knowledge Adapters from `01_DOMAIN_MODEL.md` §7. Originals retained.
- **deduplicate** — content hash per record type; the CDR rule is specified in the domain model.
- **stage(raw)** — the source rows land in Parquet *before* any transform touches them, every
  field as it appeared, typed as text. Immutable, never rewritten.
- **stage(normalised)** — the post-transform rows land in a second Parquet dataset, partitioned
  the same way and carrying the raw row's identifier.
- **judge (ADR-109 ruling 1)** — between load and commit, the case's `pre_commit` typology rules
  (§3.8a) judge the run's money movements in the open transaction. A hit loads with its `Alert`
  node; a rule that errors or overruns its budget fails closed: the transaction is rolled back, the
  rows it could not judge go to the `held_rows` quarantine with their original row numbers, and the
  load runs again without them. The run report says how many were held and why (`rows_held`,
  `rule_notes`) — never a silent part-load. After the commit, once the events are in the analytics
  store, the `post_commit` rules run, best-effort.

**Two staging datasets, not one, and the order matters.** Staging exists so that re-extraction,
re-resolution and schema migration are possible without re-uploading — and only the raw dataset
delivers that. If normalisation runs before the only stage step, a normaliser bug found in month
six is correctable only for fields the recipe happened to bind twice, and an ontology version
that wants a property the original recipe never captured has nowhere to read it from. Both cases
end in a re-upload, which is the outcome staging is meant to prevent.

Raw staging is cheap — text columns, compressed — and it is the layer that makes every other
recovery path work. Skipping it is the most expensive shortcut available in this design.
- **extract** — only for unstructured material; see §5.2.
- **resolve** — Splink, writing `SAME_AS` edges; see §5.3.
- **load** — batched writes through `GraphPort` and `AnalyticsPort` in one logical transaction
  per document.

  > **A run writes each link once, in one transaction (ADR-058 Amendment 11; ADR-127 Amendment 19).** The engine
  > combines a run's writes per link and writes them through `upsert_edges` inside the run's one graph transaction,
  > so ADR-109's pre-commit rules can judge the load whole and roll it back. ADR-058 D2's bulk-load capability, which
  > commits per chunk and is reverted and re-run on failure (D6), stays the seeds' path (ADR-058 Amendment 10).
- **index** — full text and embeddings into OpenSearch.

**Geospatial reference data uses the same pipeline with two differences.** Gazetteers, boundary
files and OSM extracts enter through `services/ingest/connectors/geo/` (GeoPackage, Shapefile,
GeoJSON, CSV-with-coordinates, OSM PBF, and WFS). They skip extraction entirely, since they are
already structured, and they load into a **reference partition** that is versioned as a whole
rather than per-document — a gazetteer refresh replaces a version, it does not merge into the
previous one, and investigations record which gazetteer version was in force.

Geometry is stored once, not twice: the geometry column lives in the analytics store where
spatial predicates are cheap, and the graph holds the `Location` node with a `geometry_ref`
pointing at that row — never `lon`, `lat` or a source easting and northing as node properties.
A `Location` with no single point, such as a jurisdiction or an administrative boundary, can carry
a polygon-shaped `geometry_ref` instead of a point one (`schemas/analytics.py`'s `GeometryRecord.
kind`) — or none at all, so coordinates can never be a required property on the type.
Putting geometry in the graph store would make spatial filtering a traversal, which is the wrong
shape of query and constrains engine choice for no gain.

The **geocoder is a local service** over that reference partition. An address or place name
extracted from a document resolves against the ingested gazetteer inside the deployment. No
hosted geocoder is called, ever: an air-gapped deployment could not, and sending intelligence
material to one would breach the handling model regardless of connectivity. A gazetteer match is
written as `inferred` with its match score, confirmable by an analyst like any other derived
link.

### 5.2 Extraction

Four modalities behind one `ModelPort`, each the deployment's own model chosen from a pinned list
(`osprey.yaml` `models.*`, ADR-095), plus a fast recogniser in front of the text path:

| Input | Model class | Default local | Output |
| --- | --- | --- | --- |
| Text, first pass | Named-entity recogniser (`RecognisePort`) | Stanza 1.10.1, in the `ner` sidecar (ADR-098) | People, organisations, places (GPE, LOC, FAC), and email addresses and phone numbers by pattern as `Endpoint`s; no score; dates and money are not proposed |
| Text, on request | Instruction-tuned LLM | `models.extraction`: `qwen2.5:7b-instruct` (or the 14b) via Ollama, 32,768-token context | Typed nodes and edges, each with a confidence |
| Audio and video | ASR | `models.transcription`: `Systran/faster-whisper-tiny.en` | Transcript with word timings; a video's audio, time as the locator, frames not analysed (ADR-094) |
| Image | Vision-language | `models.vision`: `moondream:1.8b-v2-q4_K_M` | Description and OCR, the image region as the locator (ADR-094) |
| Document | Layout + text | Text path after layout parse | As text, plus table structure |

*Extract entities* and the extraction routes run the recogniser by default and the model pass only
when asked (`using: model`, ADR-098 Amendment 1 decision 4). Text longer than one extraction window
is read in overlapping windows and the findings joined, so nothing past a window is dropped unread
(ADR-095 decision 2). Embeddings use `models.embedding` (`all-minilm:22m-l6-v2-fp16`).

**Structured output is enforced, not requested.** The extraction call passes a JSON Schema
generated from the active ontology and uses constrained decoding — vLLM guided decoding on the
cluster profile, Ollama's format parameter locally. A model that cannot be constrained is not a
supported extraction model. Parsing free text for JSON and hoping is the single largest source
of silent data corruption in pipelines of this kind.

Each extracted element carries the model identifier and version, the character span or timestamp
it came from, and the model's reported confidence (none for a recogniser finding, which reads *found
by Stanza*). All of it is `inferred` until confirmed.

**The golden set is a build artefact.** `tests/golden/` holds documents with hand-labelled
expected extractions. Changing a prompt or a model runs the set and reports precision and recall
per entity type against the previous version. A change that degrades recall on any type fails
the build unless explicitly accepted with a recorded reason. This is the evaluation harness the
Gemini specification asks for, and it needs to exist from the first extraction commit, not
later — retrofitting a golden set means hand-labelling against a corpus you have already come to
believe in.

**Extraction never writes directly to the graph.** It writes candidates to the staging layer.
Resolution and load are separate stages so that a bad extraction run is revertible.

### 5.3 Resolution

Splink, running on DuckDB locally and Spark on the cluster, configured from the ontology's
per-type `resolution` block. Output is `SAME_AS` edges with the match probability, the model
version and the full comparison vector. Nothing is merged in storage — see
`01_DOMAIN_MODEL.md` §4 for why this overrides the Gemini specification.

Deterministic identifiers bypass the probabilistic path. Two endpoints with the same normalised
E.164 are the same endpoint; do not spend a Fellegi–Sunter model on it.

Analyst decisions are permanent and beat the model, in the case that made them: a `NOT_SAME_AS`
edge is never overridden by a later resolution run for that case, and a later run that would have
merged the pair records the conflict for review. A split written before ADR-143 Amendment 1, in the
source, stops the run's merge for every case, as before. One held only in a case's analyst layer
does not: the source `SAME_AS` goes ahead for every other case, the conflict is recorded on the
split (so in that layer, for that case's review alone), and that case's projection still keeps the
pair apart (ADR-025 Amendment 1).

## 6. Access control and audit

**Principal resolution.** OIDC via Keycloak (Apache-2.0). The session token resolves to a
`Principal` carrying identity, unit, roles, clearance, and the handling codes the principal may
receive, and, for a request whose path names a case, that case's datasets (none otherwise, so it
reads nothing). `get_principal` adds them; every principal a route is given comes through it
(ADR-099 decision 5, Amendment 1 decision 1).

**Rights (ADR-112).** What a principal may *do* is a set of named rights, from the roles in its
token (`schemas/rights.py`: Analyst, Data Engineer, Admin — `osprey-admin` — and Reports Viewer; a
right granted singly as `right:<name>`; the old Studio roles and `compliance` kept to their own rights
for the transition). Every route declares the right it needs in its decorator
(`require_right(Right.X)`), checked before anything else; eighteen routes need none — reference
catalogues, the case list, health, the stream ticket — and `test_route_rights.py`'s table names each
route's right, every right refused both ways (the right without the case level, the level without
the right). A right never confers visibility: what the principal then sees is still the access step
below. `GET /v1/me/rights` tells the Glass which rights a person holds, so it leaves out what it would
only be refused. **Admin routes:** `GET /v1/admin/people`, `PUT /v1/admin/people/{id}/roles`
(manage_people), `GET|POST /v1/admin/dashboards`, `DELETE /v1/admin/dashboards/{client_id}`
(manage_dashboards; a dashboard's clearance capped at its registrar's), `GET /v1/admin/system`
(administer_system) — through the Conduit's own identity-provider account (ADR-112 Amendment 1).

**Enforcement at the port.** The `Principal` is a required argument on every read path in
`GraphPort` and `AnalyticsPort`. Adapters inject the filter into the traversal or the `WHERE`
clause. Filtering in the Conduit after retrieval is forbidden — it leaks existence through
counts and timing, and it is the mistake this rule exists to prevent.

**Existence, not just content.** The conformance suite asserts that an unauthorised principal
cannot detect a filtered node's existence: not through a path length, not through a degree
count, not through a histogram bucket. Aggregate endpoints apply the filter before aggregation.

**Audit.** Append-only, to a stream the Conduit cannot rewrite. Every read, expansion, path
query, pattern run, document view and export records principal, timestamp, the resolved query,
result cardinality, and — where the action crosses a handling boundary — the justification the
analyst supplied. Audit write failure fails the request; an unaudited read in this domain is
worse than a refused one.

**Scope of the audit (DC1c, 20 November 2026, from the DC1a truth check of that date;
a note on the paragraph above, which it does not replace).** "Every read ... records" holds for reads and writes
of case data, less what follows. *Unaudited by design:* deployment metadata (the ontology, map providers, ingest
connectors, packs and transforms, the tile proxy); some reads on a case (link types, promotable items, link
history, the case brief); the export ledger's own listing. *Refusals* other than refusals of case access,
connector reads and Studio recipes are not audited (`06_DECISIONS.md` says so; a test holds that a refused removal
is not audited). *Model calls:* asking, extraction, email extraction, document designation and the pattern ask
record the person and the case, and asking does not record the engine; transcription, image description and
embedding leave no audit row; the model gateway's own usage record is per engine and job per day, with no person
or case. One record of every model call (who asked, for which case, to which engine) is SE8's, not built, and no test
fails today when a model call is not recorded. *Sign-in:* the Conduit and the `pages` service record no sign-in
or session event; recording them is SE8's, not built. *Exports:* the export
ledger (`export_ledger`) records who, when, the case (empty for an export that has none), what the export
concerns (`subject_kind` and `subject_id`, an id and never a name: a case, a case's report, a dataset or a
rule), the handling level (empty where the export has none: a dataset release holding no pipeline) and the
withheld flag, for every export the Conduit makes: a report or assessment export, the report feed, the
Reports view's figures, a dataset release and a rule file. A ledger row is written before the artefact is
returned, and a row that cannot be written fails the export with a 503, as the audit writer does. A report's
withheld flag is true when the reader's rights lowered one of its alert or held figures: an alert the queue left out
because the reader cannot read what it cites, an alert on the layer a case borrows read-only from its original case when the
reader holds no level on that original (the one refusal in a case's read set that is the reader's own rights), or (for an
editor's held figures) a held row their marking or reach leaves out. The case's own dataset scope is not the reader's rights and sets nothing: an
owned or team monitor or hotlist alert raised on a dataset the case does not read is not a figure of that case (the owner's ruling of
23 November 2026, option A, which covers the alert part of the flag). **The flag is a floor, not a ceiling.** It does not yet see the
KYC and POLE figures, which are counted as the reader, so the reader's rights can lower them: a lowered KYC or POLE total is
recorded `withheld=False` today. This is a known gap, not a design decision (the conductor's finding, reported to the owner on
24 November 2026), and **the floor is the owner's to accept or to replace by the port change; until then a lowered KYC or POLE
total is recorded `withheld=False`.** Only the graph adapter can say what its own count left out (rule 3: the Conduit may not compute an unfiltered count and
compare), so the complete fix is a port change in a part of its own, SE8e: the counts result gains a `withheld` boolean from the
adapter, and the report's flag becomes one `any` over every figure source. `test_report_figures_withheld.py` pins today's answer
(`..._is_a_known_floor_until_SE8e`); when SE8e lands those are the tests that flip. `GET /v1/exports`
reads them all by its one right, as it reads every case's, with one condition on a row that has no case:
a dataset's release row is in the read only for a reader who may know the dataset, the condition being in the query's
`WHERE`. At `GET /v1/exports` that reader is the administrator alone, who lists every dataset: the route takes the plain
principal, which outside a case carries no dataset reach, whatever the token holds, so the compliance role by itself, with
or without a reach of its own, is given no release row and no sign that one was left out, until the owner gives that role
a reach to be read at this route (the store's own reach condition is there for that day, and no request meets it now). A held document's file shown in the document reader is
an access audited per read, not an export. A platform backup and an object transfer are an operator's commands
(the cloud profile's CronJob; `ospreyflow backup`), run outside the Conduit with no principal and no ledger
connection: they write no ledger row, and nothing the Conduit can record says that one ran.
`test_export_ledger_completeness.py` fails if an export route writes no row. *The table:* append-only in
intent: the database does not yet refuse an UPDATE or a DELETE from another role, and there is no hash chain.
The guides say "coming" for the two unbuilt records, until SE8 merges.

**Sign-ins and sign-outs are recorded by the product, never by a change to an identity provider**
(SE8c). The Conduit writes `sign_in_seen` the first time it sees a session, whatever client the
person signed in through; the page service reports its own callback and sign-out by the one route
below:

```
POST   /v1/session-events                 the page service's report of a person's sign-in or sign-out
```

The body is one field, `kind`, from a closed list (`sign_in`, `sign_out`); any other field is a 422
and nothing in the body is stored. The event is recorded for the person the token names and no one
else, once for each report, at most a fixed number a person a minute. It needs no right, because it
is accepted **only from the page service's own client** (the token's own client claim against the
page service's configured client, for Keycloak and Entra ID alike): a token issued to any other
client, a person's own workspace token among them, is refused with one 403 in the same words
whatever the reason, and writes nothing. Like every audit write it fails closed (503). Refused
sign-in attempts never reach the Conduit and are in the identity provider's own log.

**Export gate.** `POST /export` evaluates every node and edge in the selection against the
handling scheme. A `consult_originator` item blocks the export and is named specifically.
Override requires a justification and an originator reference, both recorded. Exports carry the
Osprey mark, the investigation reference, the export timestamp, the resolution threshold in
force, and a manifest that says only whether material is withheld (ADR-124 decision 9). A disclosed limit (ADR-099 Amendment 1 decision 6):
export of a link checks the link's handling as the client submitted it, not its datasets.

## 7. Caching

Four layers, four different invalidation stories. Keep them separate or you will invalidate
the wrong one.

| Layer | Store | Key | Invalidation |
| --- | --- | --- | --- |
| Working set | Valkey hash | `ws:{investigation_id}` | Explicit, on mutation |
| Working-set access index (ADR-124 Amendment 4) | Valkey hashes and a sorted set beside the working set, maintained by Lua scripts | `ws:{investigation_id}:access_*` | Moved atomically by every write; checked on read and rebuilt from the bodies if damaged; expires with the working set; Valkey must be `noeviction` |
| Readable signatures (ADR-124 Amendment 4) | In process | (case, epoch, signature version, principal_class) | None needed: a write or rebuild changes the version or the epoch, so a stale entry is never asked for |
| Query result | Valkey string | hash of (query, principal_class, τ) | TTL 300s + on graph write to touched types |
| Analytics result | Valkey string | hash of (query, principal_class) | TTL 900s + on partition load |

`principal_class` rather than `principal_id`: cache by what the principal may read — clearance, unit,
the handling codes it may receive and the case's datasets (ADR-099; `tests/services/api/
test_cache_access_class.py`) — not by the person. Otherwise the cache is useless at scale — and caching by person
while keying on query is how access-control leaks happen.

## 8. Failure behaviour

Stated explicitly because the default behaviours are all wrong for this domain.

- **A source is offline.** Return the partial result with an explicit notice naming how many
  sources contributed and how many did not. Never return a partial result silently.
- **A query times out.** Return the partial traversal with its depth, and a message naming the
  narrowing action. Never return an empty result for a timeout.
- **A model is unavailable.** Extraction jobs queue rather than fail. The document is ingested
  and searchable; extraction is marked pending and visible as such.
- **The graph store rejects a write.** The staged Parquet is intact; the job is retryable with
  no data loss. This is the property the staging layer buys.
- **The audit stream is unavailable.** Reject reads. This is the one case where the platform
  fails closed.
- **The object store does not answer** (item 1 of the 0.7.5 UX phase; the owner's rulings R222,
  R226 and R228). How long a call waits follows who waits for it, never the client's type
  (`conduit_common.s3`): a person's read is `interactive`, 5 s with no byte back, 3 s to connect,
  two tries, so a hung store ends it in about 10 s; a person's write (a picture, a document, a site
  plan, a list's rows, a cached map tile) is `interactive_write`, 15 s, 3 s, two tries, about 30 s;
  install, ingest (a Studio run started
  by a request included), backup, seed, schedules and every other job are `background`, 30 s, 10 s,
  five tries, a store quiet for about two and a half minutes. The limit is on silence as the client
  sees it, not on the whole request: an upload that runs past it passes while bytes keep moving
  from the client. But the client writes a part into the kernel's socket buffers well before the
  store has read it, and the store's reading of those buffered bytes is silence to the client, so
  the limit acts as a minimum speed for the store: about the bytes still in flight (1.5 to 2.7 MB a
  part in Linux, about 0.5 MB on macOS) divided by the request limit. Measured in Linux with a
  store reading at a steady rate (3 MB and 12 MB puts alike; B-izi's report
  `2026-12-10_1516_B-izi-item1-drip-matrix-and-run4.md`, item 1 of the 0.7.5 UX phase):
  `interactive` passes at 1 MB/s and fails at 200 KB/s and 50 KB/s; `background` passes at 1 MB/s
  and 200 KB/s and fails at 50 KB/s. So a person's write takes 15 s, which passes a store at 200 KB/s:
  a 3 MB write in 15.7 s, measured in Linux at 15 s (B-izi's report
  `2026-12-10_1638_B-izi-live-fetch-and-drip-row-lease-back.md`). These are the store's speeds, not a person's
  connection's: a person's upload reaches the Conduit whole before the store is asked. Who waits is
  the caller's to say; whether a call reads or writes is the store's own, whose write path builds
  its client with `for_writing` (`tests/conduit_common/test_s3_write_profile.py` holds each). Where
  one client serves both, each use builds its own. A person is told in words, `503` with `file_store_unavailable` and a
  message naming what was not fetched or kept, never a bare 500 and never that a file is missing:
  the media port keeps `MediaNotFoundError` for a file the store does not hold and raises
  `MediaUnavailableError` for a store that did not answer (ADR-094 Amendment 4, accepted in R228; §04's
  MediaStore suite). Each such call is made off the event loop, so one person's wait never holds
  the Conduit's other requests. A map tile fetched but not kept in the tile cache is still given.
