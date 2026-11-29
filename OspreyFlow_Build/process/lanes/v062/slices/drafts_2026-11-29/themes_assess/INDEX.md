# Away drafts of 29 November 2026: stream T, Themes (AD4), with the AD4-0 diff, and stream E, assessment and export

**Status: drafts, not ruled.** Written on 29 November 2026 by an away drafting session on the server's build account, on
the owner's word of 29 November. Worktree `~/away-dthemes`, branch `drafts/themes-assess`, cut from `origin/main` at
`cb78fbec1` (the merge of SE4c). The streams are the gap paper's §7 (`drafts/gap-2026-11-28:…/drafts_2026-11-28/GOVUK_GAP.md`):
**T** (§4) and **E** (§3.3, the `assessment-export` row). Stream T rests on **the owner's answers of 29 November to the AD4
decision draft** (`slices/drafts_2026-11-25/AD4_DECISION_DRAFT.md`), every question (a).

**What was done and not done.** Nine briefs and one diff, each committed on its own; nothing pushed, merged or rebased; no
row in `slices.tsv`; no product code; **no test was run and no container was started**. Nothing was written outside this
folder. `spec/06_DECISIONS.md`, `spec/ADR_RESERVATIONS.md`, the Makefile and `ci.yml` were not touched: the ADR-152
amendment and its reservation row are **a diff for the owner to apply**. All data named is synthetic; no client is named
(a UK government department); no password, key, code or secret is printed. **No brief puts the crown, the GOV.UK logotype
or GDS Transport into a default build:** the identity switch stays a build-time deployment setting (Amendment 6 point 4),
and nothing here changes GF2's or PL7c's rule. Every citation was re-read against this tree; **re-read again before
cutting**, since lines move.

**Read from:** the AD4 draft; the gap paper's §3.3, §4 and §7; the Admin and frame drafts' INDEX and its AD3c, AD3s, GF1
and GF2 (`drafts/admin-frame`); ADR-152 decision 14, X8 and Amendments 1 and 4; `RULINGS.md` (28 and 29 November); three
read-only scouts (the Conduit side of AD4, the front ends and harness of AD4, assessment and export), each claim then
re-read by this session at its line.

## The diff: AD4-0

| File | What | sha256 |
| --- | --- | --- |
| [`AD4_0_ADR152_AMENDMENT.diff`](AD4_0_ADR152_AMENDMENT.diff) | **ADR-152 Amendment 6** (Proposed): decision 14 and X8 as the owner's answers 1 to 10 settle them; decision 14's menu loses the identity switch (answer 3); six points marked **[for approval]** (T-1 below); X8's row and decision 14 each gain a pointer; the reservation row `ADR-152 Amendment 6`, status `reserved` | `5f54f75166aef507a0b3a3ef7d9d122602f17c5706cb20deb90d4ba6aff2f297` |

- **Checked:** `git apply --check` against `origin/main` at `cb78fbec1` (in a scratch index read from `origin/main`), clean.
- **Not run (this session runs no test):** the tests that read these two files, for the conductor to run on a scratch tree
  with the diff applied before the owner applies it (the owner's lesson of 28 November, about 22:10 UTC, item 5):
  `OspreyFlow_Build/tests/test_adr_reservations.py`, `tests/test_decision_log_publication_check.py`,
  `tests/test_doc_citations_check.py`.
- **The number:** Amendments 1 to 4 are written; **Amendment 5 is PL7f's**, proposed in
  `process/lanes/v062/PL7f_diffs/PL7f_ADR152_AM5.diff`, not applied, and no longer applying to main at its lines. So this is
  6 (T-2).
- **Placement:** the amendment sits directly after Amendment 4, before ADR-143 Amendment 8. The two other pending
  decision-log diffs in `process/lanes/v062/` (`GG4j_ADR_AMENDMENT.diff`, `SE9I_LEGAL_BASIS_AMENDMENT.diff`) do not apply
  to main as it stands either, so no order between them and this one could be checked.

## Where each scenario goes in `spec/08`

| Stream | Its section and anchor | Then |
| --- | --- | --- |
| T | **Scenario TH**, directly after **Scenario AM** (`:821`, before TS at :849) | AD4a2, AD4b, AD4c, AD4e add rows inside TH; AD4b adds AX16 inside AD3c's AX |
| E | **Scenario AS**, directly after **Scenario CS** (`:928`, before BD at :1024) | AE2 and AE3 add rows inside AS |

No part on main or on the other drafting branches (`drafts/2026-11-28`, `drafts/admin-frame`, `drafts/graph-rest`,
`drafts/reports-alerts`, `drafts/studio`, `drafts/studio-editor`) inserts directly after AM or CS, and neither TH nor AS is
used as an id anywhere. **For the conductor:** the reports drafts add rows inside AM (GR3c, GR3d) and the Cases stream inside
CS (GR1f1 to GR1e2): check with `git merge-tree` when both are cut.

## The parts, in build order

Sizes are the line's: S is one round, M one or two. **(owner)** marks a question in "For the owner".

| Part | What (size) | After | Below the Glass | Owner's word needed |
| --- | --- | --- | --- | --- |
| **AD4-0** | The ADR-152 Amendment 6 diff (not a build part) | the owner's answers (given) | **yes** (the decision log) | **T-1, T-2** (apply) |
| **Stream T** | | | | |
| [AD4a1](AD4a1.md) | The Conduit's store: `appearance.yaml` (600) in its own volume, `GET /v1/appearance` before sign-in, `PUT` behind `administer_system` replacing the file whole and refusing `brand` and `govuk_identity` in words; the lock; **the routes with no principal pinned by a new test** (M) | AD4-0 applied | **yes** (X8) | — |
| [AD4a2](AD4a2.md) | The logo checked, kept and served with `nosniff` and its own policy; the general audit; `show`, `reset` and `logo` on the command line; the operator's sentence; backup and restore (M) | AD4a1 | **yes** (X8) | **T-1** (its [for approval] points) |
| [AD4b](AD4b.md) | `/admin?section=themes` on the GOV.UK tree: the form, the logo's upload and removal, the brand and the identity as facts, the restart sentence (S to M) | AD4a2, AD3c | no | — |
| [AD4c](AD4c.md) | The GOV.UK frame from the route (30 seconds' cache; the last good answer, then GF1's variables); the logo in the header with its own policy through the forwarder; the sign-in page at the next re-render (M; its sign-in half may split as AD4c2) | AD4a2, GF1 (lane Q1, after SB1) | no | **T-5** |
| [AD4e](AD4e.md) | The wider list: header and footer links, the three wording slots, the statement links, typed in the Conduit and drawn through the tree's macros (M) | AD4c, AD4b | **yes** (X8's key list) | **T-3, T-4, T-6** |
| [AD4d](AD4d.md) | (optional) the React section and the workspace reading the route: **proposed not to be cut** (S if cut) | AD4a2, AD4c | no | **T-5** |
| **Stream E** | | | | |
| [AE1](AE1.md) | `/cases/assessment?case=…`: judgements, gaps and assumptions read, then recorded by form, evidence from a chosen saved view (M; may split AE1a reads, AE1b forms) | nothing unmerged | no | **E-1** |
| [AE2](AE2.md) | Subgraph and report export from the same page: the view as the selection, one gated and ledgered `POST`, the file built by React's builders moved to `glass-shared`; blocked items and the override (M) | AE1 | no | **E-1, E-2** |
| [AE3](AE3.md) | The chart from the live graph page, scripts on: the gate, then `@sigma/export-image`'s marked PNG; **closes the `assessment-export` row** at `/cases/assessment` (S; merges after WS4b) | AE2, GG2e1, WS4b | no | **E-3** |

**The longest chain:** AD4-0 → AD4a1 → AD4a2 → AD4c → AD4e (AD4c also waits for lane Q1 up to SB1). Stream E: AE1 → AE2
can start now; AE3 waits for the spine (GG2e1, WS4b).

**What can run now:** AE1, then AE2 (no unmerged dependency, no Conduit change). AD4a1 as soon as the owner applies AD4-0.

## Findings for the conductor (not the owner's kind; each is answered or recorded in its brief)

- **`ospreyflow check` does not exist.** The owner's answer 9 names it; the verbs are `doctor`, `status` and others
  (`OspreyFlow_Core/cli/ospreyflow/main.py:238-432`). AD4a2 puts the sentence in `status` (T-1f).
- **No test pins which routes answer without a principal.** `liveness_route` calls itself "the single exception"
  (`services/api/app.py:9385-9392`) and `spec/03_CONDUIT_MIDDLEWARE.md:82` says no page answers without sign-in but
  `/healthz`; `GET /v1/appearance` will be the first `/v1` route with none. AD4a1 adds `test_only_these_routes_answer_without_a_principal`
  and edits `spec/03:82` (rule 11).
- **No logo setting was ever built**, though decision 14 says "This record adds `appearance.logo`" (T-1c).
- **The page service drops the logo's own policy.** The forwarder copies back only three headers (`apps/pages/server/forward.ts:89`)
  and helmet sets the service's policy on every answer. AD4c copies the Conduit's policy for the logo's one path.
- **The Welcome page already has `welcome.accessibility` and `welcome.privacy`** (`packages/schemas/deployment.py:1633-1648`),
  so AD4e's statement links duplicate two existing settings (T-6).
- **Nothing on a default deployment draws the appearance's names**: the workspace draws them only in its GOV.UK frame
  (`apps/workspace/src/brand/BrandFrame.tsx:91-108`). That is why AD4d is proposed not to be cut.
- **The working set has no HTTP read**, as GG2e1 found (`slices/GG2e1.md:35-36`), and **there is no read of one node**
  (`slices/GG3d1.md:39`). So with scripts off, neither the judgement form's evidence picker nor the export's selection can
  be React's. Both briefs use a chosen saved view (E-1).
- **The export route answers only the mark, the manifest and the ledger entry** (`services/api/export.py:555-563`). The
  artefact is built by the client: AE2 builds it on the server with React's own builders, moved to `glass-shared`.
- **The export takes a link's handling as the client sends it** (`export.py:20-34`, disclosed in the module). AE2 and AE3
  each have a case proving the page sends the handling exactly as it was read.
- **The export's manifest is the working set's, whatever the selection** (`app.py:9044-9045`) (E-2).
- **`create_site`, the Conduit's one `UploadFile` route, reads the whole upload with no limit in the route**
  (`services/api/app.py:10314`; it calls no `max_upload_bytes`). A limit at the front proxy was not checked. AD4a2 does not
  copy that shape. **It is not this stream's to fix**; recorded for a security part if the conductor confirms it.
- **AD4b's section is drawn only for a holder of `administer_system`, from AD3c's rights read**, because its own read is
  public and refuses nobody. That is an offer, not the control: every write is refused by the Conduit's own check.
- **Default twins for 0.7.5** (the 28 November ruling, item 6; for the conductor to add to `DEFAULT_TWINS_0.7.5.md`, which this
  session did not edit): AE1 to AE3 (the Default tree's assessment page). **Not AD4b**, under T-5 (a).
- **Build ids:** AD4 for stream T, which is the plan's id. **R7** for stream E, the `assessment-export` row's own slice
  (`apps/pages/FUNCTIONS.yaml:284-290`); the plan's page is not on this machine, so the conductor confirms it.

## For the owner

Each question has its options, with the recommendation first. Its brief gives the full text and the citations.

| # | Question (brief) | Options, recommended first | Holds |
| --- | --- | --- | --- |
| **T-1** | **Apply AD4-0 (ADR-152 Amendment 6)?** It writes down your answers 1 to 10. Six points in it go beyond your answers and are marked [for approval]: | **(a) Apply it as written.** (b) Strike any of T-1a to T-1f first (each is a separate sentence or bullet). | AD4a1's cut |
| T-1a | An SVG logo holding a document type declaration or an entity is refused (AD4a2) | **(a) Refused, and the parser fetches nothing.** (b) Only the four refusals you named. | AD4a2 |
| T-1b | How an SVG's "2,000 by 2,000 pixels" is read (AD4a2) | **(a) Its `width` and `height`, else its `viewBox`; an SVG with none of them is refused.** (b) SVGs are not size-checked. | AD4a2 |
| T-1c | The logo is set by Admin and the command line only; decision 14's "logo file in the deployment folder" is withdrawn, since it was never built (AD4a2) | **(a) Admin and the command line only.** (b) Also a logo file named in `osprey.yaml`, which the Conduit would then have to read from the deployment folder. | AD4a2 |
| T-1d | How "no markup and no template syntax" is checked (AD4e) | **(a) No `<`, `>`, `{{`, `{%`, `{#` or line break, refused in words.** (b) Escaping alone, with those characters printed as text. | AD4e |
| T-1e | `GET /v1/appearance` also tells `brand` and `govuk_identity`, as facts no `PUT` changes (both are already public in `/deployment.json`) (AD4a1) | **(a) Told.** (b) Not told: each front end keeps reading them from its own deployment settings. | AD4a1 |
| T-1f | The sentence of your answer 9 goes in `ospreyflow status`, because there is no `check` verb (AD4a2) | **(a) `ospreyflow status`.** (b) A new `ospreyflow check` verb for this one sentence. (c) `ospreyflow doctor`, which checks the machine, not the deployment. | AD4a2 |
| **T-2** | **The amendment's number.** Amendment 5 is held by PL7f's proposed diff, which you have not applied. | **(a) 6, as written.** (b) 5, if you withdraw PL7f's: the conductor renumbers the heading, the reservation row and the two pointers. | AD4-0 |
| **T-3** | **The draft's question 0: is AD4 decision 14's list (less the brand and the identity) plus the wider list?** Amendment 1 decision 4 and your answer 5 both imply yes. | **(a) Yes, as Amendment 6 point 1 records it.** (b) Decision 14's list only, with AD4e left out of 0.7.0. | AD4e |
| **T-4** | **The standard wording's slots.** The draft left them to you, and your answer 5 took the draft as written (AD4e). | **(a) Three: the banner's words, a footer statement and the sign-in page's sentence.** (b) Name others: each one is a key, a limit and a macro. | AD4e |
| **T-5** | **The React workspace and Themes.** Decision 14 says both front ends read the route; your ruling of 28 November says to build the GOV.UK page only. On a GOV.UK deployment the workspace is gone once the tree is complete (I22), which 0.7.0 needs. On a default deployment nothing draws these settings. (AD4c, AD4d) | **(a) No React part in 0.7.0, and AD4d not cut or listed as a 0.7.5 twin.** (b) AD4d cut for 0.7.5. (c) The React read of the route in AD4c, against the ruling's words. | AD4c's React half; AD4d |
| **T-6** | **The Welcome page's two existing statement links** (`welcome.accessibility`, `welcome.privacy`) (AD4e) | **(a) When Themes' link is unset, the GOV.UK footer uses the Welcome setting if it is `https://`, then the service's own page, and `status` says which link is in force.** (b) The Welcome settings are ignored on the GOV.UK tree. | AD4e |
| **E-1** | **Choosing evidence, and the export's selection, with scripts off.** React uses the live working set, and nothing can read it over HTTP. (AE1, AE2) | **(a) One saved view of the case, chosen on the page. No change below the Glass; a live picker can come later, on the live page after WS4b.** (b) A new Conduit read of the working set: a decision 11 exception, with its own diff. | AE1's forms; AE2 |
| **E-2** | **The export's manifest is the working set's, whatever the selection** (`app.py:9044-9045`). With a saved view as the selection, the manifest may name withheld items that are not in the view (AE2). | **(a) Recorded, not changed in 0.7.0. It is the stricter of the two: it may name more than the view held, never fewer.** (b) A security part to compute the manifest from the selection. | AE2's merge |
| **E-3** | **The chart with scripts off** (AE3) | **(a) Covered by GG2e1's parity line, if its words (yours) cover a picture of the live drawing; the conductor checks them.** (b) One more line in the same class, as a diff with its sha256 for you to apply. | AE3's merge, which closes the row |
